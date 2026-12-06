// Staff employment contracts. Flow: the staff member uploads their ID in the app (app › Profile › My employment) → the admin writes the
// letter from the payroll profile with the role they set (Admin › Payroll › Contract) → the staff member reads it and signs → the admin
// approves → the PDF is e-mailed to the staff member and the approving admin. The ID photo and the signature are kept in the company's own
// database and are only returned to the person themself and to an admin.
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { appSettings, staffContracts } from "@shared/schema";
import { asContractLang, buildContractText, type ContractFields, type ContractLang, type ContractText } from "@shared/staffContract";
import { asContractKind, buildAppointmentText, languageOfCountry } from "@shared/appointmentLetter";
import { cleanProbationMonths } from "@shared/probation";
import { cleanPayBasis, usesTargetPay } from "@shared/payBasis";
import { companyCountry } from "./companyMoney";
import { logoBuffer, renderContractPdf } from "./contractPdf";
import { tr, pick, userLang, type Tri } from "./i18n";
import { sendEmailDetailed } from "./emailService";
import { secret } from "./secrets";

type Handler = (req: Request, res: Response) => Promise<unknown>;
type Wrap = (handler: Handler) => (req: Request, res: Response) => unknown;

export interface StaffProfileInfo {
  name: string; email: string | null; employmentType: string; payType: string; baseSalary: number; hourlyRate: number;
  commissionRate: number; deposit: number; depositNote: string; salesTarget: number;
}
export interface StaffContractDeps {
  requireStaff: Wrap;
  requireAdmin: Wrap;
  userId(req: Request): string;
  companyId(req: Request): Promise<number>;
  companyName(): Promise<string>;
  /** The company's name, address and logo (a data URL, may be empty) for the letterhead of the PDF. */
  letterhead(): Promise<{ name: string; address: string; logoDataUrl: string }>;
  profile(userId: string): Promise<StaffProfileInfo | null>;
  money(amount: number): string;
  notifyUser(userId: string, type: string, text: Tri, data?: Record<string, unknown>): Promise<unknown>;
  notifyAdmins(type: string, text: Tri, data?: Record<string, unknown>): Promise<unknown>;
  adminEmail(req: Request): Promise<string | null>;
  adminName(req: Request): Promise<string>;
  log(req: Request, entry: { targetUserId: string; action: string; description: string }): Promise<unknown>;
}

const AI_MODEL = "claude-haiku-4-5-20251001";
const AI_TIMEOUT_MS = 30_000;
const AI_MAX_TOKENS = 700;
const MAX_JOB_SCOPE_CHARS = 2000;
const MAX_DUTIES_CHARS = 2500;
const LANGUAGE_NAMES: Record<ContractLang, string> = { en: "English", zh: "Simplified Chinese", id: "Bahasa Indonesia" };
const LETTERHEAD_LOGO_KEY = "letterheadLogo";
const MAX_LETTERHEAD_LOGO_CHARS = 400_000;
const LETTERHEAD_LOGO_FORMAT = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MAX_ID_CHARS = 3_000_000;       // a ~2 MB photo as base64
const MAX_SIGNATURE_CHARS = 400_000;
const IMAGE_URL = /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;

const LABELS: Record<ContractLang, { signedBy: string; date: string; approvedBy: string; notSigned: string; ref: string; to: string; page: string }> = {
  en: { signedBy: "Employee signature", date: "Date", approvedBy: "Approved for the Company", notSigned: "Not signed yet", ref: "Ref", to: "To", page: "Page" },
  zh: { signedBy: "员工签名", date: "日期", approvedBy: "公司批准", notSigned: "尚未签名", ref: "编号", to: "致", page: "第" },
  id: { signedBy: "Tanda tangan Karyawan", date: "Tanggal", approvedBy: "Disetujui untuk Perusahaan", notSigned: "Belum ditandatangani", ref: "No.", to: "Kepada", page: "Halaman" },
};

const parseText = (json: string | null | undefined): ContractText | null => { try { return json ? JSON.parse(json) as ContractText : null; } catch { return null; } };

/** The duties as a tidy list: the AI writes it from the admin's job scope when a key is set, else the admin's own lines are used as they are. */
async function dutiesFrom(lang: ContractLang, jobTitle: string, jobScope: string): Promise<string> {
  const own = jobScope.split(/\r?\n/).map((line) => line.trim().replace(/^[-•*]\s*/, "")).filter(Boolean).map((line) => `- ${line}`).join("\n");
  const apiKey = secret("ANTHROPIC_API_KEY");
  if (!own || !apiKey) return own;
  const prompt = `Rewrite the job scope below as a short, clear list of duties for an employment contract, in ${LANGUAGE_NAMES[lang]}. Position: ${jobTitle}. One duty per line starting with "- ". Use only what is written; do not add duties, amounts, dates or legal references. Output the list only.\n\nJob scope:\n${jobScope}`;
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: AI_MODEL, max_tokens: AI_MAX_TOKENS, messages: [{ role: "user", content: prompt }] }),
    });
    const data: any = await response.json();
    const text = String(data?.content?.[0]?.text || "").trim();
    return text ? text.slice(0, MAX_DUTIES_CHARS) : own;
  } catch { return own; }
}

type Row = typeof staffContracts.$inferSelect;

// The reference printed on a letter. Before the first save there is no row yet: the number is left to write by hand.
const UNSAVED_REF_NUMBER = "____";
const refOf = (row: Row | undefined, now = new Date()) =>
  `HR/${(row?.createdAt || now).getUTCFullYear()}/${row ? String(row.id).padStart(4, "0") : UNSAVED_REF_NUMBER}`;

function summary(row: Row | undefined) {
  if (!row) return { status: "none" as const, hasId: false, kind: "contract" as const };
  return {
    ref: refOf(row), createdAt: row.createdAt,
    status: row.status, kind: asContractKind(row.kind), probationMonths: row.probationMonths, legalName: row.legalName || "", address: row.address || "", payBasis: row.payBasis || "", hasId: !!row.idImage, idUploadedAt: row.idUploadedAt, idNumber: row.idNumber || "", lang: row.lang, jobTitle: row.jobTitle || "", jobScope: row.jobScope || "",
    startDate: row.startDate || "", extraTerms: row.extraTerms || "", text: parseText(row.terms), signedAt: row.signedAt, signedName: row.signedName || "",
    approvedAt: row.approvedAt, returnNote: row.returnNote || "", emailedAt: row.emailedAt,
  };
}

export function registerStaffContractRoutes(app: Express, deps: StaffContractDeps) {
  const find = async (cid: number, userId: string): Promise<Row | undefined> =>
    (await db.select().from(staffContracts).where(and(eq(staffContracts.companyId, cid), eq(staffContracts.userId, userId))).limit(1))[0];

  async function fieldsFor(userId: string, input: { jobTitle: string; startDate: string; extraTerms: string; idNumber: string; jobScope: string; probationMonths: number; legalName: string; address: string; payBasis: string }): Promise<ContractFields | null> {
    const p = await deps.profile(userId);
    if (!p) return null;
    const targetPay = usesTargetPay(input.payBasis, input.jobTitle);
    return {
      company: await deps.companyName(), staffName: p.name, jobTitle: input.jobTitle, employmentType: p.employmentType, startDate: input.startDate,
      payType: p.payType, baseSalary: deps.money(p.baseSalary), hourlyRate: deps.money(p.hourlyRate), commissionRate: p.commissionRate,
      deposit: p.deposit > 0 ? deps.money(p.deposit) : "", depositNote: p.depositNote, extraTerms: input.extraTerms, idNumber: input.idNumber, jobScope: input.jobScope, probationMonths: input.probationMonths, countryCode: companyCountry(),
      legalName: input.legalName, address: input.address, payBasis: input.payBasis,
      salesTarget: targetPay && p.salesTarget > 0 ? deps.money(p.salesTarget) : "", targetSalary: targetPay && p.baseSalary > 0 ? deps.money(p.baseSalary) : "",
    };
  }

  // The company's letterhead for the PDF: logo, name and address.
  async function letterheadOf() {
    const head = await deps.letterhead();
    const own = (await db.select().from(appSettings).where(eq(appSettings.key, LETTERHEAD_LOGO_KEY)).limit(1))[0]?.value || "";
    return { name: head.name, address: head.address, logo: await logoBuffer(own || head.logoDataUrl) };
  }

  // What the page version of a letter (the phone app prints this instead of a PDF) needs: company name, address and logo.
  app.get("/api/reborn/letterhead", deps.requireStaff(async (_req, res) => {
    const head = await deps.letterhead();
    const own = (await db.select().from(appSettings).where(eq(appSettings.key, LETTERHEAD_LOGO_KEY)).limit(1))[0]?.value || "";
    res.setHeader("Cache-Control", "no-store");
    res.json({ name: head.name, address: head.address, logo: own || head.logoDataUrl });
  }));

  // The logo printed on contracts and letters (a PNG or JPEG the admin uploads); with none the company logo is used.
  app.get("/api/reborn/admin/letterhead-logo", deps.requireAdmin(async (_req, res) => {
    const saved = (await db.select().from(appSettings).where(eq(appSettings.key, LETTERHEAD_LOGO_KEY)).limit(1))[0]?.value || "";
    res.setHeader("Cache-Control", "no-store");
    res.json({ logo: saved });
  }));
  app.put("/api/reborn/admin/letterhead-logo", deps.requireAdmin(async (req, res) => {
    const logo = String(req.body?.logo || "");
    if (logo && (logo.length > MAX_LETTERHEAD_LOGO_CHARS || !LETTERHEAD_LOGO_FORMAT.test(logo))) {
      return res.status(400).json({ message: tr(req, { en: "Use a PNG or JPEG picture, not too large.", zh: "请使用不太大的 PNG 或 JPEG 图片。", id: "Gunakan gambar PNG atau JPEG yang tidak terlalu besar." }) });
    }
    await db.insert(appSettings).values({ key: LETTERHEAD_LOGO_KEY, value: logo, updatedAt: new Date() }).onConflictDoUpdate({ target: appSettings.key, set: { value: logo, updatedAt: new Date() } });
    res.json({ message: tr(req, { en: logo ? "Letterhead logo saved." : "Letterhead logo removed.", zh: logo ? "信头标志已保存。" : "信头标志已移除。", id: logo ? "Logo kop surat disimpan." : "Logo kop surat dihapus." }) });
  }));

  async function pdfOf(row: Row): Promise<Buffer | null> {
    const text = parseText(row.terms);
    if (!text) return null;
    const lang = asContractLang(row.lang);
    const approver = row.approvedBy ? await deps.profile(row.approvedBy) : null;
    const staff = await deps.profile(row.userId);
    const sentAt = row.createdAt || new Date();
    return renderContractPdf({
      lang, text, labels: LABELS[lang], letterhead: await letterheadOf(),
      meta: { date: sentAt, ref: `HR/${sentAt.getUTCFullYear()}/${String(row.id).padStart(4, "0")}`, to: [staff?.name, row.jobTitle].filter(Boolean).join(" · ") },
      signature: row.signedAt ? { image: row.signature, name: row.signedName || "", at: row.signedAt } : null,
      approval: row.approvedAt ? { name: approver?.name || "", at: row.approvedAt } : null,
    });
  }

  const sendPdf = (res: Response, pdf: Buffer, name: string) => {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${name.replace(/[^\w.-]+/g, "_")}.pdf"`);
    res.send(pdf);
  };

  // ── The staff member ──────────────────────────────────────────────────────────────────────
  app.get("/api/reborn/my-employment", deps.requireStaff(async (req, res) => {
    const cid = await deps.companyId(req);
    res.json({ ...summary(await find(cid, deps.userId(req))), staffName: (await deps.profile(deps.userId(req)))?.name || "" });
  }));

  // The admin's form is kept as a draft while they type, so a refresh or coming back later finds it again (never touches a contract already sent).
  app.post("/api/reborn/admin/contracts/:userId/draft", deps.requireAdmin(async (req, res) => {
    const cid = await deps.companyId(req); const userId = String(req.params.userId);
    const existing = await find(cid, userId);
    if (existing && existing.status !== "none") return res.json({ saved: false });
    const draft = {
      jobTitle: String(req.body?.jobTitle || "").trim().slice(0, 120) || null,
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.startDate || "")) ? String(req.body.startDate) : null,
      lang: asContractLang(req.body?.lang),
      kind: asContractKind(req.body?.kind),
      probationMonths: cleanProbationMonths(req.body?.probationMonths),
      legalName: String(req.body?.legalName || "").trim().slice(0, 120) || null,
      address: String(req.body?.address || "").trim().slice(0, 300) || null,
      payBasis: cleanPayBasis(req.body?.payBasis),
      ...(String(req.body?.idNumber || "").trim() ? { idNumber: String(req.body.idNumber).trim().slice(0, 60) } : {}),
      extraTerms: String(req.body?.extraTerms || "").slice(0, 4000) || null,
      jobScope: String(req.body?.jobScope || "").slice(0, MAX_JOB_SCOPE_CHARS) || null,
      updatedAt: new Date(),
    };
    if (existing) await db.update(staffContracts).set(draft).where(eq(staffContracts.id, existing.id));
    else await db.insert(staffContracts).values({ companyId: cid, userId, status: "none", ...draft });
    res.json({ saved: true });
  }));

  app.post("/api/reborn/my-employment/id", deps.requireStaff(async (req, res) => {
    const image = String(req.body?.image || "");
    const idNumber = String(req.body?.idNumber || "").trim().slice(0, 60);
    if (!IMAGE_URL.test(image) || image.length > MAX_ID_CHARS) return res.status(400).json({ message: tr(req, { en: "Please upload a clear photo of your ID (a smaller picture if it is too big).", zh: "请上传清晰的证件照片（太大请缩小）。", id: "Unggah foto ID yang jelas (perkecil jika terlalu besar)." }) });
    const cid = await deps.companyId(req); const userId = deps.userId(req);
    const existing = await find(cid, userId);
    const now = new Date();
    if (existing) await db.update(staffContracts).set({ idImage: image, idNumber: idNumber || existing.idNumber, idUploadedAt: now, updatedAt: now }).where(eq(staffContracts.id, existing.id));
    else await db.insert(staffContracts).values({ companyId: cid, userId, status: "none", idImage: image, idNumber, idUploadedAt: now });
    const me = await deps.profile(userId);
    void deps.notifyAdmins("staff_id_uploaded", { en: `🪪 ${me?.name || "A staff member"} uploaded their ID.`, zh: `🪪 ${me?.name || "一位员工"} 已上传证件。`, id: `🪪 ${me?.name || "Seorang staf"} mengunggah ID.` }, { userId }).catch(() => {});
    res.json({ message: tr(req, { en: "ID uploaded", zh: "证件已上传", id: "ID diunggah" }) });
  }));

  // The admin helps a staff member who cannot upload: same picture rules as their own upload.
  app.post("/api/reborn/admin/contracts/:userId/id", deps.requireAdmin(async (req, res) => {
    const image = String(req.body?.image || "");
    const idNumber = String(req.body?.idNumber || "").trim().slice(0, 60);
    if (!IMAGE_URL.test(image) || image.length > MAX_ID_CHARS) return res.status(400).json({ message: tr(req, { en: "Please upload a clear photo of the ID (a smaller picture if it is too big).", zh: "请上传清晰的证件照片（太大请缩小）。", id: "Unggah foto ID yang jelas (gambar yang lebih kecil jika terlalu besar)." }) });
    const cid = await deps.companyId(req); const userId = String(req.params.userId);
    if (!(await deps.profile(userId))) return res.status(404).json({ message: tr(req, { en: "Staff member not found", zh: "找不到该员工", id: "Staf tidak ditemukan" }) });
    const existing = await find(cid, userId);
    const now = new Date();
    if (existing) await db.update(staffContracts).set({ idImage: image, idNumber: idNumber || existing.idNumber, idUploadedAt: now, updatedAt: now }).where(eq(staffContracts.id, existing.id));
    else await db.insert(staffContracts).values({ companyId: cid, userId, status: "none", idImage: image, idNumber, idUploadedAt: now });
    await deps.log(req, { targetUserId: userId, action: "admin_uploaded_staff_id", description: "ID uploaded by an admin for the staff member" });
    res.json({ message: tr(req, { en: "ID saved", zh: "证件已保存", id: "ID tersimpan" }) });
  }));

  app.post("/api/reborn/my-employment/sign", deps.requireStaff(async (req, res) => {
    const cid = await deps.companyId(req); const userId = deps.userId(req);
    const row = await find(cid, userId);
    const signature = String(req.body?.signature || "");
    const name = String(req.body?.name || "").trim().slice(0, 120);
    if (!row || row.status !== "awaiting_staff" || !row.terms) return res.status(409).json({ message: tr(req, { en: "There is no contract waiting for your signature.", zh: "没有等待您签名的合同。", id: "Tidak ada kontrak yang menunggu tanda tangan Anda." }) });
    if (!row.idImage) return res.status(409).json({ message: tr(req, { en: "Upload your ID first.", zh: "请先上传您的证件。", id: "Unggah ID Anda terlebih dahulu." }) });
    if (!name || !IMAGE_URL.test(signature) || signature.length > MAX_SIGNATURE_CHARS) return res.status(400).json({ message: tr(req, { en: "Please type your full name and draw your signature.", zh: "请输入全名并手写签名。", id: "Ketik nama lengkap dan gambar tanda tangan Anda." }) });
    const now = new Date();
    await db.update(staffContracts).set({ signature, signedName: name, signedAt: now, status: "awaiting_approval", returnNote: null, updatedAt: now }).where(eq(staffContracts.id, row.id));
    void deps.notifyAdmins("staff_contract_signed", { en: `✍️ ${name} signed the employment contract — waiting for your approval (Admin › Payroll).`, zh: `✍️ ${name} 已签署雇佣合同——等待您批准（管理 › 薪资）。`, id: `✍️ ${name} menandatangani kontrak kerja — menunggu persetujuan Anda (Admin › Gaji).` }, { userId }).catch(() => {});
    res.json({ message: tr(req, { en: "Signed. The admin will approve it soon.", zh: "已签名，管理员将尽快批准。", id: "Ditandatangani. Admin akan segera menyetujui." }) });
  }));

  app.get("/api/reborn/my-employment/pdf", deps.requireStaff(async (req, res) => {
    const row = await find(await deps.companyId(req), deps.userId(req));
    if (!row || row.status !== "approved") return res.status(404).json({ message: tr(req, { en: "The contract is not approved yet.", zh: "合同尚未批准。", id: "Kontrak belum disetujui." }) });
    const pdf = await pdfOf(row);
    if (!pdf) return res.status(404).json({ message: "No contract" });
    sendPdf(res, pdf, "employment-contract");
  }));

  // ── The admin ───────────────────────────────────────────────────────────────────────────
  // One line per person with a contract record, for the badges in Admin › Payroll.
  app.get("/api/reborn/admin/contracts", deps.requireAdmin(async (req, res) => {
    const rows = await db.select().from(staffContracts).where(eq(staffContracts.companyId, await deps.companyId(req)));
    res.json(rows.map((r) => ({ userId: r.userId, status: r.status, hasId: !!r.idImage })));
  }));

  app.get("/api/reborn/admin/contracts/:userId", deps.requireAdmin(async (req, res) => {
    res.json({ ...summary(await find(await deps.companyId(req), String(req.params.userId))), countryLang: languageOfCountry(companyCountry()) });
  }));

  app.get("/api/reborn/admin/contracts/:userId/id", deps.requireAdmin(async (req, res) => {
    const row = await find(await deps.companyId(req), String(req.params.userId));
    if (!row?.idImage) return res.status(404).json({ message: tr(req, { en: "No ID uploaded yet", zh: "尚未上传证件", id: "Belum ada ID diunggah" }) });
    res.setHeader("Cache-Control", "no-store");
    res.json({ image: row.idImage, idNumber: row.idNumber || "", uploadedAt: row.idUploadedAt });
  }));

  // The letter as it will be written from the form, the payroll profile and the company's country (nothing is saved or sent).
  async function writeLetter(req: Request, userId: string, existing: Row | undefined) {
    const jobTitle = String(req.body?.jobTitle || "").trim().slice(0, 120);
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.startDate || "")) ? String(req.body.startDate) : "";
    const extraTerms = String(req.body?.extraTerms || "").slice(0, 4000);
    const lang = asContractLang(req.body?.lang);
    const kind = asContractKind(req.body?.kind);
    const probationMonths = cleanProbationMonths(req.body?.probationMonths);
    const legalName = String(req.body?.legalName || "").trim().slice(0, 120);
    const address = String(req.body?.address || "").trim().slice(0, 300);
    const payBasis = cleanPayBasis(req.body?.payBasis);
    const idNumber = String(req.body?.idNumber || "").trim().slice(0, 60) || existing?.idNumber || "";
    const jobScope = String(req.body?.jobScope || "").slice(0, MAX_JOB_SCOPE_CHARS);
    if (!jobTitle) return { error: { status: 400, message: tr(req, { en: "Set the role (job title) first.", zh: "请先填写职位。", id: "Isi jabatan terlebih dahulu." }) } };
    if (existing?.status === "approved") return { error: { status: 409, message: tr(req, { en: "This contract is already approved.", zh: "该合同已批准。", id: "Kontrak ini sudah disetujui." }) } };
    const fields = await fieldsFor(userId, { jobTitle, startDate, extraTerms, idNumber, jobScope: await dutiesFrom(lang, jobTitle, jobScope), probationMonths, legalName, address, payBasis });
    if (!fields) return { error: { status: 404, message: tr(req, { en: "Staff member not found", zh: "找不到该员工", id: "Staf tidak ditemukan" }) } };
    const letter = kind === "appointment" ? buildAppointmentText(lang, fields, companyCountry()) : buildContractText(lang, fields);
    return { error: undefined, letter, fields, lang, kind, probationMonths, legalName, address, payBasis, idNumber, jobTitle, startDate, extraTerms, jobScope };
  }

  app.post("/api/reborn/admin/contracts/:userId/preview", deps.requireAdmin(async (req, res) => {
    const userId = String(req.params.userId);
    const written = await writeLetter(req, userId, await find(await deps.companyId(req), userId));
    if (written.error) return res.status(written.error.status).json({ message: written.error.message });
    res.json({ text: written.letter, ref: refOf(await find(await deps.companyId(req), userId)) });
  }));

  // The same preview as a PDF on the company's letterhead (unsigned), to read or download before sending.
  app.post("/api/reborn/admin/contracts/:userId/preview-pdf", deps.requireAdmin(async (req, res) => {
    const userId = String(req.params.userId);
    const row = await find(await deps.companyId(req), userId);
    const written = await writeLetter(req, userId, row);
    if (written.error) return res.status(written.error.status).json({ message: written.error.message });
    const pdf = await renderContractPdf({
      lang: written.lang, text: written.letter, labels: LABELS[written.lang], letterhead: await letterheadOf(),
      meta: { date: new Date(), ref: refOf(row), to: [written.fields.staffName, written.jobTitle].filter(Boolean).join(" · ") },
    });
    sendPdf(res, pdf, written.kind === "appointment" ? "letter-of-appointment" : "employment-contract");
  }));

  // Write the letter from the payroll profile and the role the admin set, and send it to the staff member to sign.
  app.post("/api/reborn/admin/contracts/:userId/send", deps.requireAdmin(async (req, res) => {
    const cid = await deps.companyId(req); const userId = String(req.params.userId);
    const existing = await find(cid, userId);
    const written = await writeLetter(req, userId, existing);
    if (written.error) return res.status(written.error.status).json({ message: written.error.message });
    const { fields, lang, kind, probationMonths, legalName, address, payBasis, idNumber, jobTitle, startDate, extraTerms, jobScope } = written;
    const text = JSON.stringify(written.letter);
    const now = new Date();
    const patch = { status: "awaiting_staff", lang, kind, probationMonths, legalName: legalName || null, address: address || null, payBasis, idNumber: idNumber || null, jobTitle, startDate, extraTerms, jobScope: jobScope || null, terms: text, signature: null, signedName: null, signedAt: null, returnNote: null, updatedAt: now };
    if (existing) await db.update(staffContracts).set(patch).where(eq(staffContracts.id, existing.id));
    else await db.insert(staffContracts).values({ companyId: cid, userId, ...patch });
    void deps.notifyUser(userId, "staff_contract", { en: "📄 Your employment contract is ready. Open Profile › My employment to read and sign it.", zh: "📄 您的雇佣合同已准备好。请打开 我的 › 我的雇佣 阅读并签名。", id: "📄 Kontrak kerja Anda sudah siap. Buka Profil › Pekerjaan saya untuk membaca dan menandatangani." }).catch(() => {});
    await deps.log(req, { targetUserId: userId, action: "send_contract", description: `Employment contract sent to ${fields.staffName} as ${jobTitle}` });
    res.json({ message: tr(req, { en: "Contract sent to the staff member to sign.", zh: "合同已发给员工签名。", id: "Kontrak dikirim ke staf untuk ditandatangani." }) });
  }));

  // Send it back to the staff member (wrong details): they see the note and sign again.
  app.post("/api/reborn/admin/contracts/:userId/return", deps.requireAdmin(async (req, res) => {
    const cid = await deps.companyId(req); const userId = String(req.params.userId);
    const row = await find(cid, userId);
    if (!row || row.status !== "awaiting_approval") return res.status(409).json({ message: tr(req, { en: "Nothing to send back.", zh: "没有可退回的内容。", id: "Tidak ada yang bisa dikembalikan." }) });
    const note = String(req.body?.note || "").trim().slice(0, 500);
    await db.update(staffContracts).set({ status: "awaiting_staff", returnNote: note || null, signature: null, signedName: null, signedAt: null, updatedAt: new Date() }).where(eq(staffContracts.id, row.id));
    void deps.notifyUser(userId, "staff_contract", { en: "📄 Your contract was sent back for a change. Open Profile › My employment.", zh: "📄 您的合同被退回修改。请打开 我的 › 我的雇佣。", id: "📄 Kontrak Anda dikembalikan untuk diperbaiki. Buka Profil › Pekerjaan saya." }).catch(() => {});
    res.json({ message: tr(req, { en: "Sent back to the staff member.", zh: "已退回给员工。", id: "Dikembalikan ke staf." }) });
  }));

  async function emailPdf(req: Request, row: Row): Promise<{ staff: boolean; admin: boolean }> {
    const pdf = await pdfOf(row);
    const out = { staff: false, admin: false };
    if (!pdf) return out;
    const staff = await deps.profile(row.userId);
    const adminTo = await deps.adminEmail(req);
    const lang = asContractLang(row.lang);
    const company = await deps.companyName();
    const isLetter = asContractKind(row.kind) === "appointment";
    const subject = isLetter
      ? pick(lang, { en: "Your letter of appointment — {company}", zh: "您的任命书 — {company}", id: "Surat pengangkatan Anda — {company}" }, { company })
      : pick(lang, { en: "Your employment contract — {company}", zh: "您的雇佣合同 — {company}", id: "Kontrak kerja Anda — {company}" }, { company });
    const body = pick(lang, { en: "Dear {name},\n\nYour employment contract with {company} is approved. The signed contract is attached as a PDF.", zh: "{name} 您好，\n\n您与 {company} 的雇佣合同已获批准，已签署的合同见附件 PDF。", id: "Yth. {name},\n\nKontrak kerja Anda dengan {company} telah disetujui. Kontrak yang sudah ditandatangani terlampir dalam PDF." }, { name: staff?.name || "", company });
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px">${body.split("\n").map((l) => `<p>${l.replace(/[<>&]/g, "")}</p>`).join("")}</div>`;
    const attachments = [{ filename: isLetter ? "letter-of-appointment.pdf" : "employment-contract.pdf", content: pdf, contentType: "application/pdf" }];
    if (staff?.email) out.staff = (await sendEmailDetailed({ to: staff.email, subject, text: body, html, attachments })).ok;
    if (adminTo) out.admin = (await sendEmailDetailed({ to: adminTo, subject: `${subject} (${staff?.name || ""})`, text: body, html, attachments })).ok;
    if (out.staff || out.admin) await db.update(staffContracts).set({ emailedAt: new Date() }).where(eq(staffContracts.id, row.id));
    return out;
  }

  app.post("/api/reborn/admin/contracts/:userId/approve", deps.requireAdmin(async (req, res) => {
    const cid = await deps.companyId(req); const userId = String(req.params.userId);
    const row = await find(cid, userId);
    if (!row || row.status !== "awaiting_approval") return res.status(409).json({ message: tr(req, { en: "This contract is not waiting for approval.", zh: "该合同不在待批准状态。", id: "Kontrak ini tidak menunggu persetujuan." }) });
    const now = new Date();
    await db.update(staffContracts).set({ status: "approved", approvedBy: deps.userId(req), approvedAt: now, updatedAt: now }).where(eq(staffContracts.id, row.id));
    const fresh = (await find(cid, userId))!;
    const emailed = await emailPdf(req, fresh);
    void deps.notifyUser(userId, "staff_contract", { en: "✅ Your employment contract is approved. The PDF was sent to your email.", zh: "✅ 您的雇佣合同已批准，PDF 已发送到您的邮箱。", id: "✅ Kontrak kerja Anda disetujui. PDF dikirim ke email Anda." }).catch(() => {});
    await deps.log(req, { targetUserId: userId, action: "approve_contract", description: `Employment contract approved by ${await deps.adminName(req)}` });
    res.json({ emailed, message: tr(req, { en: "Contract approved.", zh: "合同已批准。", id: "Kontrak disetujui." }) });
  }));

  app.post("/api/reborn/admin/contracts/:userId/email", deps.requireAdmin(async (req, res) => {
    const row = await find(await deps.companyId(req), String(req.params.userId));
    if (!row || row.status !== "approved") return res.status(409).json({ message: tr(req, { en: "Only an approved contract is e-mailed.", zh: "只有已批准的合同才会发送邮件。", id: "Hanya kontrak yang disetujui yang dikirim lewat email." }) });
    res.json({ emailed: await emailPdf(req, row) });
  }));

  app.get("/api/reborn/admin/contracts/:userId/pdf", deps.requireAdmin(async (req, res) => {
    const row = await find(await deps.companyId(req), String(req.params.userId));
    const pdf = row ? await pdfOf(row) : null;
    if (!pdf) return res.status(404).json({ message: tr(req, { en: "No contract yet", zh: "还没有合同", id: "Belum ada kontrak" }) });
    sendPdf(res, pdf, "employment-contract");
  }));
}
