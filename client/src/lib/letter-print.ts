// A contract / letter of appointment as a printable page on the company's letterhead, for the phone app: its web view cannot open or save a PDF
// made in the page, but it can hand a page to the phone's print window (preview, then "Save as PDF" or share). Browsers use the real PDF instead.
import { localeTag } from "@/lib/i18n";

type Lang = "en" | "zh" | "id";

export interface LetterText { title: string; intro: string; clauses: { heading: string; body: string }[]; closing: string }
export interface LetterHead { name: string; address: string; logo: string }
export interface LetterSignature { name: string; at?: string | null }

const LABELS: Record<Lang, { ref: string; date: string; to: string; signedBy: string; approvedBy: string; notSigned: string; page: string }> = {
  en: { ref: "Ref", date: "Date", to: "To", signedBy: "Employee signature", approvedBy: "Approved for the Company", notSigned: "Not signed yet", page: "Page" },
  zh: { ref: "编号", date: "日期", to: "致", signedBy: "员工签名", approvedBy: "公司批准", notSigned: "尚未签名", page: "第" },
  id: { ref: "No.", date: "Tanggal", to: "Kepada", signedBy: "Tanda tangan Karyawan", approvedBy: "Disetujui untuk Perusahaan", notSigned: "Belum ditandatangani", page: "Halaman" },
};

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (text: string) => esc(text).replace(/\n/g, "<br/>");

const CSS = `
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; font-size: 11pt; line-height: 1.4; color: #000; margin: 0; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 8px; border-bottom: 3px double #b8860b; margin-bottom: 12px; }
  .head img { max-height: 18mm; max-width: 60mm; object-fit: contain; }
  .head .name { font-size: 17pt; font-weight: 700; }
  .head .addr { font-size: 8.5pt; color: #555; text-align: right; max-width: 90mm; }
  .meta { display: flex; justify-content: space-between; font-size: 10pt; margin-bottom: 4px; }
  h1 { text-align: center; font-size: 15pt; text-decoration: underline; text-transform: uppercase; margin: 14px 0; }
  h2 { font-size: 11pt; margin: 10px 0 2px; page-break-after: avoid; }
  p { margin: 0 0 6px; text-align: justify; }
  .sign { display: flex; justify-content: space-between; gap: 24px; margin-top: 28px; page-break-inside: avoid; }
  .sign div { width: 48%; font-size: 10pt; }
  .sign .line { border-bottom: 1px solid #000; height: 48px; margin: 6px 0 4px; }
`;

export function letterHtml(o: { lang: Lang; text: LetterText; head: LetterHead; ref: string; date: string; to: string; signature?: LetterSignature | null; approval?: LetterSignature | null }): string {
  const l = LABELS[o.lang];
  const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(localeTag()) : "");
  const logo = o.head.logo ? `<img src="${esc(o.head.logo)}" alt=""/>` : `<div class="name">${esc(o.head.name)}</div>`;
  const clauses = o.text.clauses.map((c, i) => `<h2>${i + 1}. ${esc(c.heading)}</h2><p>${lines(c.body)}</p>`).join("");
  const signed = o.signature ? `${esc(o.signature.name)}<br/>${l.date}: ${esc(day(o.signature.at))}` : esc(l.notSigned);
  const approved = o.approval ? `${esc(o.approval.name)}<br/>${l.date}: ${esc(day(o.approval.at))}` : "";
  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8"><title>${esc(o.text.title)}</title><style>${CSS}</style></head><body>
    <div class="head">${logo}<div class="addr">${esc(o.head.address)}</div></div>
    <div class="meta"><span>${l.ref}: ${esc(o.ref)}</span><span>${l.date}: ${esc(day(o.date))}</span></div>
    <div class="meta"><span>${l.to}: <b>${esc(o.to)}</b></span></div>
    <h1>${esc(o.text.title)}</h1>
    <p>${lines(o.text.intro)}</p>
    ${clauses}
    <p>${lines(o.text.closing)}</p>
    <div class="sign"><div><b>${esc(l.signedBy)}</b><div class="line"></div>${signed}</div><div><b>${esc(l.approvedBy)}</b><div class="line"></div>${approved}</div></div>
  </body></html>`;
}

// True inside the phone app: the page was handed to the phone's print window. False in a browser (use the real PDF there).
export function printLetterInApp(html: string, title: string): boolean {
  const bridge = (window as any).ReactNativeWebView;
  if (!bridge?.postMessage) return false;
  bridge.postMessage(JSON.stringify({ type: "PRINT_HTML", html, title }));
  return true;
}

export const isPhoneApp = (): boolean => !!(window as any).ReactNativeWebView?.postMessage;
