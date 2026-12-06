// The employment contract as a PDF (pdfkit). Latin text uses the built-in Helvetica; 中文 needs a CJK font, looked up on the server
// (the Dockerfile installs fonts-wqy-zenhei). With no CJK font the PDF is written in English instead of printing empty boxes.
import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import type { ContractLang, ContractText } from "@shared/staffContract";

const CJK_FONTS = [
  process.env.CONTRACT_CJK_FONT || "",
  "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
  "/usr/share/fonts/wqy-zenhei/wqy-zenhei.ttc",
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
  "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
].filter(Boolean);

export const cjkFontPath = (): string | null => CJK_FONTS.find((p) => existsSync(p)) || null;

// A .ttc holds several fonts: pdfkit needs the PostScript name of the one to use.
const TTC_NAMES = ["WenQuanYiZenHei", "NotoSansCJKsc-Regular", "NotoSansCJKjp-Regular"];
export function registerCjk(doc: InstanceType<typeof PDFDocument>): boolean {
  const path = cjkFontPath();
  if (!path) return false;
  for (const name of path.endsWith(".ttc") ? TTC_NAMES : [undefined]) {
    try { doc.registerFont("cjk", path, name as string); doc.font("cjk"); return true; } catch { /* try the next name */ }
  }
  return false;
}

export interface Letterhead { name: string; address: string; logo: Buffer | null }

export interface ContractPdfInput {
  lang: ContractLang;
  text: ContractText;
  letterhead?: Letterhead;
  /** The letter's own date, its reference number and who it is for. */
  meta?: { date: Date; ref: string; to: string };
  signature?: { image: string | null; name: string; at: Date } | null;
  approval?: { name: string; at: Date } | null;
  labels: { signedBy: string; date: string; approvedBy: string; notSigned: string; ref?: string; to?: string; page?: string };
}

const dataUrlBuffer = (v: string | null | undefined): Buffer | null => {
  const m = /^data:image\/(?:png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(v || "");
  return m ? Buffer.from(m[1], "base64") : null;
};

// The company's logo as a PNG / JPEG buffer pdfkit can draw. A WebP logo is converted when sharp is installed; without it the letterhead shows the name only.
export async function logoBuffer(dataUrl: string | null | undefined): Promise<Buffer | null> {
  const plain = dataUrlBuffer(dataUrl);
  if (plain) return plain;
  const webp = /^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  if (!webp) return null;
  try {
    const sharp = (await import("sharp")).default;
    return await sharp(Buffer.from(webp[1], "base64")).png().toBuffer();
  } catch { return null; }
}

const MARGIN = 56;
const PAGE_WIDTH = 595.28;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const LOGO_SIZE = 54;
const WIDE_LOGO_RATIO = 2.2;   // wider than this the logo holds the company name itself
const WIDE_LOGO_MAX_WIDTH = 190;
const BRAND_LINE = "#b8860b";
const GREY = "#555555";
const FOOTER_FROM_BOTTOM = 36;
const SIGNATURE_BLOCK_HEIGHT = 120;
const SIGNATURE_LINE_WIDTH = 190;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function renderContractPdf(input: ContractPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const cjk = input.lang === "zh" ? registerCjk(doc) : false;
    const regular = cjk ? "cjk" : "Helvetica";
    const bold = cjk ? "cjk" : "Helvetica-Bold";
    const { letterhead, meta, labels } = input;

    // Letterhead: logo, company name and address, then a gold rule.
    const headTop = MARGIN - 14;
    let logoSize: { width: number; height: number } | null = null;
    if (letterhead?.logo) { try { const opened = (doc as any).openImage(letterhead.logo); logoSize = { width: opened.width, height: opened.height }; } catch { /* unreadable logo: the name below still shows */ } }
    const isWideLogo = !!logoSize && logoSize.width / logoSize.height >= WIDE_LOGO_RATIO;
    const logoBoxWidth = isWideLogo ? WIDE_LOGO_MAX_WIDTH : LOGO_SIZE;
    const textLeft = logoSize ? MARGIN + (isWideLogo ? logoBoxWidth : LOGO_SIZE) + 14 : MARGIN;
    let logoBottom = headTop;
    if (logoSize && letterhead?.logo) {
      try {
        doc.image(letterhead.logo, MARGIN, headTop, { fit: [logoBoxWidth, LOGO_SIZE] });
        logoBottom = headTop + Math.min(LOGO_SIZE, logoBoxWidth * logoSize.height / logoSize.width);
      } catch { logoBottom = headTop; }
    }
    if (letterhead) {
      const textWidth = PAGE_WIDTH - MARGIN - textLeft;
      if (isWideLogo) {
        // The logo already shows the name: the address stands on the right, aligned to the edge.
        if (letterhead.address) doc.font(regular).fontSize(8.5).fillColor(GREY).text(letterhead.address, textLeft, headTop + 8, { width: textWidth, align: "right" });
      } else {
        doc.font(bold).fontSize(17).fillColor("#111111").text(letterhead.name, textLeft, headTop + 2, { width: textWidth });
        if (letterhead.address) doc.font(regular).fontSize(8.5).fillColor(GREY).text(letterhead.address, textLeft, doc.y + 2, { width: textWidth });
      }
      const ruleY = Math.max(doc.y, logoBottom, headTop + LOGO_SIZE) + 10;
      doc.moveTo(MARGIN, ruleY).lineTo(PAGE_WIDTH - MARGIN, ruleY).lineWidth(2).strokeColor(BRAND_LINE).stroke();
      doc.moveTo(MARGIN, ruleY + 3).lineTo(PAGE_WIDTH - MARGIN, ruleY + 3).lineWidth(0.5).strokeColor(BRAND_LINE).stroke();
      doc.x = MARGIN; doc.y = ruleY + 18;
    }
    doc.fillColor("#000000");

    if (meta) {
      const rowY = doc.y;
      doc.font(regular).fontSize(10).text(`${labels.ref || "Ref"}: ${meta.ref}`, MARGIN, rowY, { width: CONTENT_WIDTH / 2 });
      doc.text(`${labels.date}: ${isoDay(meta.date)}`, MARGIN + CONTENT_WIDTH / 2, rowY, { width: CONTENT_WIDTH / 2, align: "right" });
      doc.x = MARGIN; doc.y = rowY + 18;
      doc.font(regular).fontSize(10).text(`${labels.to || "To"}: `, MARGIN, doc.y, { continued: true }).font(bold).text(meta.to);
      doc.moveDown(0.9);
    }

    doc.font(bold).fontSize(15).text(input.text.title.toUpperCase(), MARGIN, doc.y, { align: "center", underline: true, width: CONTENT_WIDTH }).moveDown(1);
    doc.font(regular).fontSize(10.5).text(input.text.intro, { align: "justify", lineGap: 2 }).moveDown(0.9);
    input.text.clauses.forEach((c, i) => {
      doc.font(bold).fontSize(10.5).text(`${i + 1}. ${c.heading}`).moveDown(0.15);
      doc.font(regular).fontSize(10.5).text(c.body, { align: "justify", lineGap: 2 }).moveDown(0.75);
    });
    doc.moveDown(0.3).font(regular).fontSize(10.5).text(input.text.closing, { align: "justify", lineGap: 2 });

    // Signatures side by side, kept together on one page.
    if (doc.y > doc.page.height - MARGIN - SIGNATURE_BLOCK_HEIGHT - FOOTER_FROM_BOTTOM) doc.addPage();
    const top = doc.y + 24;
    const sig = input.signature;
    const img = sig ? dataUrlBuffer(sig.image) : null;
    const rightX = PAGE_WIDTH - MARGIN - SIGNATURE_LINE_WIDTH;
    doc.font(bold).fontSize(10).text(labels.signedBy, MARGIN, top);
    if (sig && img) { try { doc.image(img, MARGIN, top + 14, { fit: [SIGNATURE_LINE_WIDTH - 10, 50] }); } catch { /* unreadable image: the typed name below still shows */ } }
    doc.moveTo(MARGIN, top + 70).lineTo(MARGIN + SIGNATURE_LINE_WIDTH, top + 70).lineWidth(0.7).strokeColor("#000000").stroke();
    doc.font(regular).fontSize(10).text(sig ? `${sig.name}
${labels.date}: ${isoDay(sig.at)}` : labels.notSigned, MARGIN, top + 76, { width: SIGNATURE_LINE_WIDTH });
    doc.font(bold).fontSize(10).text(labels.approvedBy, rightX, top, { width: SIGNATURE_LINE_WIDTH });
    doc.moveTo(rightX, top + 70).lineTo(rightX + SIGNATURE_LINE_WIDTH, top + 70).lineWidth(0.7).strokeColor("#000000").stroke();
    if (input.approval) doc.font(regular).fontSize(10).text(`${input.approval.name}
${labels.date}: ${isoDay(input.approval.at)}`, rightX, top + 76, { width: SIGNATURE_LINE_WIDTH });

    // Footer on every page: company name and page number.
    const range = doc.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index++) {
      doc.switchToPage(index);
      const footerY = doc.page.height - FOOTER_FROM_BOTTOM;
      doc.page.margins.bottom = 0;
      doc.moveTo(MARGIN, footerY - 6).lineTo(PAGE_WIDTH - MARGIN, footerY - 6).lineWidth(0.4).strokeColor("#999999").stroke();
      doc.font(regular).fontSize(8).fillColor(GREY);
      doc.text(letterhead?.name || "", MARGIN, footerY, { width: CONTENT_WIDTH / 2, lineBreak: false });
      doc.text(`${labels.page || "Page"} ${index - range.start + 1} / ${range.count}`, MARGIN + CONTENT_WIDTH / 2, footerY, { width: CONTENT_WIDTH / 2, align: "right", lineBreak: false });
    }
    doc.end();
  });
}
