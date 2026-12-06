import { dutiesForRole } from "@shared/jobDuties";
import { LetterheadLogo } from "@/components/LetterheadLogo";
import { isPhoneApp, letterHtml, printLetterInApp, type LetterText } from "@/lib/letter-print";
import { PROBATION_CHOICES } from "@shared/probation";
import type { ContractLang } from "@shared/staffContract";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation, localeTag } from "@/lib/i18n";

const DRAFT_DELAY_MS = 800;
const DEFAULT_PROBATION_MONTHS = 3;
const OTHER_JOB = "__other__";
const MAX_PHOTO_SIDE = 1400;
const PHOTO_QUALITY = 0.8;

// A phone photo is many MB: shrink it in the browser to a picture the server accepts.
function shrinkPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const picture = new Image();
    picture.onload = () => {
      const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", PHOTO_QUALITY));
    };
    picture.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image")); };
    picture.src = url;
  });
}

const inp = "rounded-lg bg-white/10 px-2.5 py-2 text-sm text-white";
const STATUS_STYLE: Record<string, string> = { none: "bg-white/5 text-white/50", awaiting_staff: "bg-amber-400/15 text-amber-200", awaiting_approval: "bg-sky-500/20 text-sky-200", approved: "bg-emerald-500/20 text-emerald-300" };

// Admin › Payroll › a staff member › Contract: see the ID they uploaded, set the role, send the employment contract for them to sign,
// then approve it (the PDF is e-mailed to them and to the approving admin).
export function StaffContractPanel({ userId, name, role }: { userId: string; name: string; role?: string }) {
  const { t, language } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [idImage, setIdImage] = useState<string | null>(null);
  const [form, setForm] = useState<{ jobTitle: string; startDate: string; lang: string; kind: string; probationMonths: number; legalName: string; idNumber: string; address: string; payBasis: string; extraTerms: string; jobScope: string } | null>(null);
  const [note, setNote] = useState("");
  const listKey = ["/api/reborn/admin/contracts"];
  const key = ["/api/reborn/admin/contracts", userId];
  const { data: list } = useQuery<any[]>({ queryKey: listKey, queryFn: () => apiRequest("GET", "/api/reborn/admin/contracts").then((r) => r.json()) });
  const { data } = useQuery<any>({ queryKey: key, enabled: open, queryFn: () => apiRequest("GET", `/api/reborn/admin/contracts/${userId}`).then((r) => r.json()) });
  const status: string = (open && data?.status) || list?.find((c) => c.userId === userId)?.status || "none";
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: listKey }); };
  const fail = (e: any) => toast({ title: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" });
  const post = (path: string, body: any = {}) => apiRequest("POST", `/api/reborn/admin/contracts/${userId}/${path}`, body).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; });
  const { data: positions = [] } = useQuery<Array<{ id: number; name: string }>>({ queryKey: ["/api/reborn/admin/staff-positions"], enabled: open, queryFn: () => apiRequest("GET", "/api/reborn/admin/staff-positions").then((r) => r.json()) });
  const scopesKey = ["/api/reborn/admin/job-scopes"];
  const { data: scopes = {} } = useQuery<Record<string, string>>({ queryKey: scopesKey, enabled: open, queryFn: () => apiRequest("GET", "/api/reborn/admin/job-scopes").then((r) => r.json()) });
  // Untouched form: the contract's own duties, else the duties saved for this job (so they are there again after a refresh).
  const savedScopeOf = (title: string) => { const position = positions.find((p) => p.name === title); return (position && scopes[String(position.id)]) || ""; };
  const startTitle: string = data?.jobTitle || role || "";
  const f = form || { jobTitle: startTitle, startDate: data?.startDate || "", lang: data?.lang || data?.countryLang || (language as string) || "en", kind: data?.kind || "contract", legalName: data?.legalName || "", idNumber: data?.idNumber || "", address: data?.address || "", payBasis: data?.payBasis || "", probationMonths: data?.status && data.status !== "none" ? Number(data.probationMonths) || 0 : data?.probationMonths ?? DEFAULT_PROBATION_MONTHS, extraTerms: data?.extraTerms || "", jobScope: data?.jobScope || savedScopeOf(startTitle) || (startTitle ? dutiesForRole(startTitle, (data?.lang || data?.countryLang || (language as string) || "en") as ContractLang) : "") };
  const set = (patch: Partial<typeof f>) => setForm({ ...f, ...patch });
  const chosen = positions.find((p) => p.name === f.jobTitle);
  const isOther = !!f.jobTitle && !chosen;
  const [wantsOther, setWantsOther] = useState(false);
  // Picking a job fills in the duties saved for it (kept when the admin has already typed some).
  const pickJob = (name: string) => {
    if (name === OTHER_JOB) { setWantsOther(true); set({ jobTitle: "" }); return; }
    setWantsOther(false);
    const position = positions.find((p) => p.name === name);
    set({ jobTitle: name, jobScope: f.jobScope.trim() ? f.jobScope : (position && scopes[String(position.id)]) || dutiesForRole(name, f.lang as ContractLang) });
  };
  const saveScope = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/reborn/admin/job-scopes/${chosen!.id}`, { text: f.jobScope }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: scopesKey }); }, onError: fail,
  });

  // The form is saved as a draft a moment after the last change (until the contract is sent), so it is still there after a refresh.
  const [draftSaved, setDraftSaved] = useState(false);
  useEffect(() => {
    if (!form || status !== "none") return;
    setDraftSaved(false);
    const timer = setTimeout(() => { post("draft", form).then(() => setDraftSaved(true)).catch(() => {}); }, DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);
  const [preview, setPreview] = useState<any>(null);
  // In the phone app the letter goes to the phone's print window (preview, Save as PDF, share); a browser opens / downloads the real PDF.
  const printInApp = async (text: LetterText, o: { lang: string; ref: string; date: string; signedName?: string; signedAt?: string | null; approvedAt?: string | null }) => {
    const head = await apiRequest("GET", "/api/reborn/letterhead").then((r) => r.json());
    const html = letterHtml({ lang: o.lang as "en" | "zh" | "id", text, head, ref: o.ref, date: o.date, to: [name, f.jobTitle].filter(Boolean).join(" · "), signature: o.signedName ? { name: o.signedName, at: o.signedAt } : null, approval: o.approvedAt ? { name: "", at: o.approvedAt } : null });
    printLetterInApp(html, text.title);
  };
  const openPdf = async (path: string, method: "GET" | "POST", mode: "view" | "download", fileName: string) => {
    try {
      if (isPhoneApp()) {
        if (method === "POST") await printInApp(preview, { lang: f.lang, ref: preview.ref, date: new Date().toISOString() });
        else await printInApp(data.text, { lang: data.lang, ref: data.ref, date: data.createdAt, signedName: data.signedName, signedAt: data.signedAt, approvedAt: data.approvedAt });
        return;
      }
      const popup = mode === "view" ? window.open("", "_blank") : null;
      const r = await apiRequest(method, `/api/reborn/admin/contracts/${userId}/${path}`, method === "POST" ? f : undefined);
      const url = URL.createObjectURL(await r.blob());
      if (popup) popup.location.href = url;
      else { const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { fail(e); }
  };
  useEffect(() => setPreview(null), [form]);
  const showPreview = useMutation({ mutationFn: () => post("preview", f), onSuccess: (d: any) => setPreview({ ...d.text, ref: d.ref }), onError: fail });
  const send = useMutation({ mutationFn: () => post("send", f), onSuccess: (d: any) => { toast({ title: d.message }); setForm(null); setPreview(null); refresh(); }, onError: fail });
  const approve = useMutation({
    mutationFn: () => post("approve"),
    onSuccess: (d: any) => {
      const mail = d.emailed || {};
      toast({ title: d.message, description: mail.staff && mail.admin ? t("admin.ctr.emailedBoth") : mail.staff || mail.admin ? t("admin.ctr.emailedSome") : t("admin.ctr.emailedNone") });
      refresh();
    }, onError: fail,
  });
  const sendBack = useMutation({ mutationFn: () => post("return", { note }), onSuccess: (d: any) => { toast({ title: d.message }); setNote(""); refresh(); }, onError: fail });
  const email = useMutation({ mutationFn: () => post("email"), onSuccess: (d: any) => toast({ title: d.emailed?.staff || d.emailed?.admin ? t("admin.ctr.emailedSome") : t("admin.ctr.emailedNone") }), onError: fail });
  const viewId = useMutation({
    mutationFn: () => apiRequest("GET", `/api/reborn/admin/contracts/${userId}/id`).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => setIdImage(d.image), onError: fail,
  });
  const uploadId = useMutation({
    mutationFn: async (file: File) => {
      const image = await shrinkPhoto(file);
      return post("id", { image, idNumber: data?.idNumber || "" });
    },
    onSuccess: (d: any) => { toast({ title: d.message }); setIdImage(null); refresh(); }, onError: fail,
  });
  const download = async () => {
    try {
      if (isPhoneApp()) { await openPdf("pdf", "GET", "download", ""); return; }
      const r = await apiRequest("GET", `/api/reborn/admin/contracts/${userId}/pdf`);
      if (!r.ok) throw new Error((await r.json()).message);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a"); a.href = url; a.download = `contract-${name.replace(/\W+/g, "_")}.pdf`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { fail(e); }
  };
  const date = (v?: string) => (v ? new Date(v).toLocaleDateString(localeTag(language)) : "");
  const text = data?.text;

  return (
    <div className="mt-3 rounded-xl border border-white/10">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left">
        <span className="text-sm font-bold">{t("admin.ctr.title")}</span>
        <span className={`rounded-lg px-2 py-1 text-[11px] font-bold ${STATUS_STYLE[status] || STATUS_STYLE.none}`}>{t(`admin.ctr.status.${status}`)}</span>
      </button>
      {open && data && (
        <div className="space-y-3 border-t border-white/10 p-3">
          <LetterheadLogo />
          <div>
            <p className="text-xs text-white/60">{data.hasId ? t("admin.ctr.idDone", { d: date(data.idUploadedAt) }) : t("admin.ctr.noId")}{data.idNumber ? ` · ${data.idNumber}` : ""}</p>
            <label className="mt-1 ml-2 inline-block cursor-pointer rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">{uploadId.isPending ? t("admin.ctr.uploading") : t("admin.ctr.uploadFor")}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadId.mutate(file); e.target.value = ""; }} /></label>
            {data.hasId && <button type="button" onClick={() => (idImage ? setIdImage(null) : viewId.mutate())} className="mt-1 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">{idImage ? t("admin.ctr.hideId") : t("admin.ctr.viewId")}</button>}
            {idImage && <img src={idImage} alt="" className="mt-2 max-h-72 rounded-lg" />}
          </div>

          {status !== "approved" && status !== "awaiting_approval" && (
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.role")}<select value={wantsOther || isOther ? OTHER_JOB : f.jobTitle} onChange={(e) => pickJob(e.target.value)} className={inp + " w-full"}><option value="">{t("admin.ctr.pickJob")}</option>{positions.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}<option value={OTHER_JOB}>{t("admin.ctr.otherJob")}</option></select>
                {(wantsOther || isOther) && <input value={f.jobTitle} maxLength={120} onChange={(e) => set({ jobTitle: e.target.value })} placeholder={t("admin.ctr.rolePh")} className={inp + " mt-1 w-full"} />}</label>
              <label className="text-[11px] text-white/50">{t("admin.ctr.start")}<input type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.legalName")}<input value={f.legalName} maxLength={120} onChange={(e) => set({ legalName: e.target.value })} placeholder={name} className={inp + " w-full"} /></label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.idNo")}<input value={f.idNumber} maxLength={60} onChange={(e) => set({ idNumber: e.target.value })} className={inp + " w-full"} /></label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.address")}<textarea value={f.address} rows={2} maxLength={300} onChange={(e) => set({ address: e.target.value })} className={inp + " w-full"} /></label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.payBasis")}<select value={f.payBasis} onChange={(e) => set({ payBasis: e.target.value })} className={inp + " w-full"}><option value="">{t("admin.ctr.payBasis.auto")}</option><option value="basic">{t("admin.ctr.payBasis.basic")}</option><option value="target">{t("admin.ctr.payBasis.target")}</option></select><span className="mt-1 block text-[11px] text-white/40">{t("admin.ctr.payBasis.hint")}</span></label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.kind")}<select value={f.kind} onChange={(e) => set({ kind: e.target.value })} className={inp + " w-full"}><option value="contract">{t("admin.ctr.kind.contract")}</option><option value="appointment">{t("admin.ctr.kind.appointment")}</option></select>{f.kind === "appointment" && <span className="mt-1 block text-[11px] text-white/40">{t("admin.ctr.kind.appointmentHint")}</span>}</label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.probation")}<select value={f.probationMonths} onChange={(e) => set({ probationMonths: Number(e.target.value) })} className={inp + " w-full"}>{PROBATION_CHOICES.map((months) => <option key={months} value={months}>{months === 0 ? t("admin.ctr.probation.none") : t("admin.ctr.probation.months", { n: months })}</option>)}</select></label>
              <label className="text-[11px] text-white/50">{t("admin.ctr.lang")}<select value={f.lang} onChange={(e) => set({ lang: e.target.value })} className={inp + " w-full"}><option value="en">English</option><option value="zh">中文</option><option value="id">Bahasa Indonesia</option></select></label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.scope")}<textarea value={f.jobScope} rows={4} maxLength={2000} onChange={(e) => set({ jobScope: e.target.value })} placeholder={t("admin.ctr.scopePh")} className={inp + " w-full"} />
                {f.jobTitle.trim() && <button type="button" onClick={() => set({ jobScope: dutiesForRole(f.jobTitle, f.lang as ContractLang) })} className="mt-1 mr-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">{t("admin.ctr.suggestDuties", { job: f.jobTitle })}</button>}
                {chosen && <button type="button" onClick={() => saveScope.mutate()} disabled={saveScope.isPending} className="mt-1 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold disabled:opacity-40">{scopes[String(chosen.id)] ? t("admin.ctr.saveScopeUpdate", { job: chosen.name }) : t("admin.ctr.saveScope", { job: chosen.name })}</button>}</label>
              <label className="col-span-2 text-[11px] text-white/50">{t("admin.ctr.extra")}<textarea value={f.extraTerms} rows={3} maxLength={4000} onChange={(e) => set({ extraTerms: e.target.value })} placeholder={t("admin.ctr.extraPh")} className={inp + " w-full"} /></label>
              <p className="col-span-2 text-[11px] text-white/40">{t("admin.ctr.fromPayroll")}{draftSaved ? ` · ✓ ${t("admin.ctr.draftSaved")}` : ""}</p>
              {!preview && <button type="button" onClick={() => showPreview.mutate()} disabled={!f.jobTitle.trim() || showPreview.isPending} className="col-span-2 rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black disabled:opacity-40">{showPreview.isPending ? "…" : t("admin.ctr.preview")}</button>}
              {preview && (
                <div className="col-span-2 space-y-2">
                  <p className="text-[11px] font-bold text-amber-200">{t("admin.ctr.previewNote")}</p>
                  <div className="max-h-80 overflow-auto rounded-xl bg-white/5 p-3 text-xs space-y-1.5">
                    <p className="font-bold">{preview.title}</p>
                    <p className="whitespace-pre-line">{preview.intro}</p>
                    {preview.clauses.map((c: any, i: number) => <div key={i}><p className="font-semibold">{i + 1}. {c.heading}</p><p className="text-white/70 whitespace-pre-line">{c.body}</p></div>)}
                    <p className="pt-1 text-white/60">{preview.closing}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => openPdf("preview-pdf", "POST", "view", "")} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-bold">📄 {t("admin.ctr.viewPdf")}</button>
                    <button type="button" onClick={() => openPdf("preview-pdf", "POST", "download", `contract-${name.replace(/\W+/g, "_")}.pdf`)} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-bold">⬇ {t("admin.ctr.downloadPdf")}</button>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setPreview(null)} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("admin.ctr.previewEdit")}</button>
              <button type="button" onClick={() => send.mutate()} disabled={!f.jobTitle.trim() || send.isPending} className="flex-1 rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black disabled:opacity-40">{status === "none" ? t("admin.ctr.send") : t("admin.ctr.resend")}</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {text && (
            <div className="max-h-60 overflow-auto rounded-xl bg-white/5 p-3 text-xs space-y-1.5">
              <p className="font-bold">{text.title}</p>
              <p>{text.intro}</p>
              {text.clauses.map((c: any, i: number) => <div key={i}><p className="font-semibold">{i + 1}. {c.heading}</p><p className="text-white/70 whitespace-pre-line">{c.body}</p></div>)}
            </div>
          )}

          {status === "awaiting_staff" && <p className="text-xs text-amber-200">{t("admin.ctr.waitingStaff")}</p>}

          {status === "awaiting_approval" && (
            <div className="space-y-2">
              <p className="text-xs text-sky-200">{t("admin.ctr.signed", { n: data.signedName, d: date(data.signedAt) })}</p>
              <button type="button" onClick={() => approve.mutate()} disabled={approve.isPending} className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-black disabled:opacity-40">{t("admin.ctr.approve")}</button>
              <div className="flex gap-2">
                <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={t("admin.ctr.returnNote")} className={inp + " min-w-0 flex-1"} />
                <button type="button" onClick={() => sendBack.mutate()} disabled={sendBack.isPending} className="rounded-xl bg-white/10 px-3 text-sm font-bold">{t("admin.ctr.return")}</button>
              </div>
            </div>
          )}

          {status === "approved" && <p className="text-xs text-emerald-200">{t("admin.ctr.approvedOn", { d: date(data.approvedAt) })}</p>}
          {status !== "none" && data.text && (
            <div className="flex gap-2">
              <button type="button" onClick={() => openPdf("pdf", "GET", "view", "")} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-bold">📄 {t("admin.ctr.viewPdf")}</button>
              <button type="button" onClick={download} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-bold">⬇ {t("admin.ctr.downloadPdf")}</button>
              {status === "approved" && <button type="button" onClick={() => email.mutate()} disabled={email.isPending} className="flex-1 rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("admin.ctr.emailAgain")}</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
