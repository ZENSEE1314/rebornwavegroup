// Builds and prints 80mm receipts / kitchen dockets via the browser's print
// dialog. Set your thermal printer as the default printer (or "Save as PDF").
import { translate as tr, localeTag } from "@/lib/i18n";
import { money } from "@/lib/money";
import { apiRequest } from "@/lib/queryClient";
import { qrSvgNow } from "@/lib/qr-download";
import { itemsOfKind, kindTotals } from "@shared/closingKind";
import { readSplit } from "@shared/payments";
import { formatReceiptDateTime, groupByKind, receiptKind, stockDaySections, type MenuKind } from "@shared/orderTicket";
import { percentOf } from "@shared/taxFees";
import rwgLogo from "@assets/rwg-logo.png";

interface Item { name: string; qty: number; price: string | number; lineTotal: string | number; status?: string; isFree?: boolean; commissionStaffName?: string | null; commissionPercent?: string | number | null; station?: string | null; kind?: MenuKind; productId?: number | null; category?: string | null; }
// Lines that left the bill (rejected, lost) are not on the receipt: they are not in its total either.
const OFF_RECEIPT = ["rejected", "lost", "cancelled"];
interface Order {
  orderNo: string; tableNumber?: string; memberName?: string; salesStaffName?: string; orderedByName?: string;
  taxPercent?: string | number | null; serviceFeePercent?: string | number | null; // the rates this bill was opened with
  paymentSplit?: string | null; // JSON list of what each method paid when payment_method is "split"
  orderMode?: string; paymentMethod?: string; subtotal?: string | number; discount?: string | number;
  paymentReference?: string;
  cashReceived?: string | number; changeGiven?: string | number; status?: string;
  topupCash?: string | number; topupCredit?: string | number; // a top-up on this bill: kept as the member's credits / spending credit
  serviceFee?: string | number; tax?: string | number; total?: string | number; items?: Item[]; createdAt?: string; addedAt?: string | null; paidAt?: string;
  packageCreditUsed?: string | number; discountReason?: string | null;
  extraMoney?: string | number | null; // cash handed to the customer against their card: on top of the total, not part of the sale
  receiptSeq?: number; receiptDay?: string; // the paid bill's number within its venue day (1, 2, 3 ...) and that day's date
  commissionLabel?: string | null; commissionPayee?: string | null; commissionAmount?: string | number | null; commissionBase?: string | number | null; bringerName?: string | null; bringerPercent?: string | number | null; bringerAmount?: string | number | null; // commission paid out of this sale: the sales copy shows it, the customer's copy never does
  referralPayee?: string | null; referralBase?: string | number | null; referralPercent?: string | number | null; referralAmount?: string | number | null; referralNote?: string | null; // the referrer's commission on this bill (sales copy only)
}
interface ReceiptMeta { clubName?: string; logoUrl?: string; footer?: string; serviceFeePercent?: number; taxPercent?: number; qr?: { text: string; caption?: string } | null; }

const rp = (n: any) => money(n);
const mode = (m?: string) => (m === "take_away" ? tr("pos.rc.takeAway") : tr("pos.rc.dineIn"));
// Translated payment method, falling back to the raw value for unknown methods.
const payLabel = (p: string) => { const k = `pos.rc.${p}`; const v = tr(k); return v === k ? p : v; };
const RECEIPT_NUMBER_DIGITS = 3;
const receiptNumber = (o: Order) => (o.receiptSeq ? String(o.receiptSeq).padStart(RECEIPT_NUMBER_DIGITS, "0") : "");
// What "Save as PDF" proposes as the file name: Receipt_2026-10-17_001 (the venue day and the customer's number of that day).
const receiptFileName = (o: Order) => (o.receiptSeq && o.receiptDay ? `Receipt_${o.receiptDay}_${receiptNumber(o)}` : undefined);
const logoSrc = (_u?: string) => (rwgLogo.startsWith("data:") || rwgLogo.startsWith("http") ? rwgLogo : `https://rebornwave.group${rwgLogo.startsWith("/") ? "" : "/"}${rwgLogo}`); // RWG logo only (Zen): never the gold house logo, saved or fallback
const shortDate = (v:any) => { const d=new Date(v||Date.now()); return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Jakarta",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(d).replace(",",""); }; // 02/01/2027 19:37 one line, narrow front paper
const esc = (s: any) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));

// The roll in this printer: its width and how far the print is moved to the right. A 58 mm roll in an 80 mm printer often sits against one side, so the left of every line would print in the air.
// Kept in this browser for the printing code, and shared through the server (syncReceiptSettings) so every browser of the shop prints the same.
export interface ReceiptPaper { widthMm: number; shiftMm: number }
const PAPER_KEY = "rw.receipt.paper";
const DEFAULT_PAPER: ReceiptPaper = { widthMm: 80, shiftMm: 0 };
export function getReceiptPaper(): ReceiptPaper {
  try {
    const saved = JSON.parse(localStorage.getItem(PAPER_KEY) || "null");
    if (saved && Number(saved.widthMm) >= 40 && Number(saved.widthMm) <= 120) return { widthMm: Number(saved.widthMm), shiftMm: Math.max(0, Math.min(40, Number(saved.shiftMm) || 0)) };
  } catch { /* storage blocked or bad value: use the default */ }
  return DEFAULT_PAPER;
}
// How many copies a receipt prints on this PC: one (the customer's) or two (a sales copy + the customer's). A bill with a commission always gets the sales copy, which is where the commission is shown.
const COPIES_KEY = "rw.receipt.copies";
export type ReceiptCopies = "one" | "two";
export function getReceiptCopies(): ReceiptCopies {
  try { return localStorage.getItem(COPIES_KEY) === "two" ? "two" : "one"; } catch { return "one"; }
}
export function saveReceiptCopies(copies: ReceiptCopies) {
  try { localStorage.setItem(COPIES_KEY, copies); } catch { /* storage blocked: the choice lasts until the page is closed */ }
  void shareReceiptSettings();
}
export function saveReceiptPaper(paper: ReceiptPaper) {
  try { localStorage.setItem(PAPER_KEY, JSON.stringify(paper)); } catch { /* storage blocked: the choice lasts until the page is closed */ }
  void shareReceiptSettings();
}

const PAPER_URL = "/api/reborn/pos/receipt-paper";
const hasOwnPaper = () => { try { return localStorage.getItem(PAPER_KEY) !== null; } catch { return false; } };
// Tells the server what this browser prints with (a failure is ignored: the browser keeps its own choice).
async function shareReceiptSettings() {
  const paper = getReceiptPaper();
  try { await apiRequest("PUT", PAPER_URL, { widthMm: paper.widthMm, shiftMm: paper.shiftMm, copies: getReceiptCopies() }); } catch { /* offline or not allowed */ }
}
// Opening the POS: take the shop's saved roll and copies (a browser that never set them prints the same as the others); a browser that has its own
// choice while the shop has none teaches the server, so the first good setting reaches every other browser.
export async function syncReceiptSettings(): Promise<boolean> {
  try {
    const saved = await (await apiRequest("GET", PAPER_URL)).json();
    if (saved && Number(saved.widthMm) >= 40) {
      localStorage.setItem(PAPER_KEY, JSON.stringify({ widthMm: Number(saved.widthMm), shiftMm: Number(saved.shiftMm) || 0 }));
      localStorage.setItem(COPIES_KEY, saved.copies === "two" ? "two" : "one");
      return true;
    }
    if (hasOwnPaper()) await shareReceiptSettings();
  } catch { /* offline: keep what this browser has */ }
  return false;
}
const NARROW_PAPER_MM = 60;
const NARROW_SIDE_PADDING_MM = 3; // front narrow paper: keep prices off the right edge (clipped in Zen photo)
const buildCss = (fullWidth = false) => {
  // fullWidth = the paper test ruler: the whole 80 mm head, no shift, so it shows where the paper really is.
  const { widthMm, shiftMm } = fullWidth ? { widthMm: 80, shiftMm: 0 } : getReceiptPaper();
  const sidePaddingMm = !fullWidth && widthMm < NARROW_PAPER_MM ? NARROW_SIDE_PADDING_MM : 4; // a narrow print area keeps its width for the text
  return `
  * { margin:0; padding:0; box-sizing:border-box; font-family:'Courier New',monospace; }
  /* A thermal printer turns grey into faint dots, so everything is solid black, bold and slightly thickened. */
  body { width:${widthMm}mm; margin-left:${shiftMm}mm; padding:6mm ${sidePaddingMm}mm; color:#000; font-weight:700; -webkit-text-stroke:0.35px #000; }
  .c { text-align:center; } .b { font-weight:bold; }
  img.logo { max-width:30mm; max-height:18mm; object-fit:contain; margin:0 auto 4px; display:block; }
  .name { font-size:15px; font-weight:bold; }
  .row { display:flex; justify-content:space-between; font-size:11px; line-height:1.5; }
  .row.date { font-size:10px; letter-spacing:-0.2px; white-space:nowrap; } .row.date > span:first-child { overflow-wrap:normal; }
  /* The amount stays on one line ("RP 300,000" never splits); a long name wraps instead. */
  .row > span:last-child { white-space:nowrap; flex-shrink:0; margin-left:2mm; }
  .row > span:first-child { min-width:0; overflow-wrap:anywhere; }
  .muted { font-size:11px; color:#000; }
  hr { border:none; border-top:2px dashed #000; margin:6px 0; }
  .big { font-size:15px; font-weight:bold; }
  .qr svg { width:42mm; height:42mm; display:block; margin:4px auto; }
  .mode { border:2px solid #000; display:inline-block; padding:2px 8px; font-weight:bold; margin:4px 0; font-size:13px; }
  h1.k { font-size:20px; text-align:center; margin:4px 0; }
  .kitem { font-size:16px; font-weight:bold; line-height:1.7; border-bottom:2px dotted #000; }
  .ksec { font-size:15px; font-weight:bold; letter-spacing:2px; margin-top:8px; border-bottom:3px solid #000; }
  @media print { @page { margin:0; } }
`;
};

// What one bill line pays the staff member picked for it: on the sales copy only, never the customer's.
function lineCommission(it: Item, showCommission: boolean) {
  const percent = Number(it.commissionPercent);
  if (!showCommission || !it.commissionStaffName || !(percent > 0)) return "";
  return `<div class="row muted"><span>↳ ${esc(tr("pos.rc.commission"))} · ${esc(it.commissionStaffName)} ${percent}%</span><span>${rp(Math.round(Number(it.lineTotal) * percent) / 100)}</span></div>`;
}

// A top-up taken with a bill shows as an item and counts in the receipt's total (it is paid money). In the accounts it stays
// prepaid credit, not a sale: the stored bill total leaves it out.
function topUpLine(o: Order) {
  if (!(Number(o.topupCash) > 0)) return "";
  const name = Number(o.topupCredit) > 0 ? tr("pos.rc.promoPackage", { paid: rp(o.topupCash), bonus: rp(o.topupCredit) }) : tr("pos.rc.topupItem");
  return `<div class="row"><span>1× ${esc(name)}</span><span>${rp(o.topupCash)}</span></div>`;
}

function receiptHtml(o: Order, m: ReceiptMeta, copyLabel: string, withQr = false, showCommission = false, duplicate = false) {
  const when = formatReceiptDateTime(o.paidAt || o.createdAt || Date.now(), localeTag());
  const items = (o.items || []).filter((it) => !OFF_RECEIPT.includes(String(it.status))).map((it) => it.isFree
    ? `<div class="row"><span>&nbsp;&nbsp;↳ ${it.qty}× ${esc(it.name)} — ${esc(tr("pos.rc.free"))}</span><span>${esc(tr("pos.rc.free"))} ${rp(0)}</span></div>`
    : `<div class="row"><span>${it.qty}× ${esc(it.name)}</span><span>${rp(it.lineTotal)}</span></div>${lineCommission(it, showCommission)}`).join("");
  const disc = Number(o.discount) > 0 ? `<div class="row"><span>${tr("pos.rc.discount")}${o.discountReason ? ` (${esc(o.discountReason)})` : ""}</span><span>- ${rp(o.discount)}</span></div>` : "";
  const topUp = Number(o.topupCash) || 0;
  // Part of the bill paid with the member's package credit, and what was left to pay.
  const pkg = Number(o.packageCreditUsed) > 0 ? `<div class="row"><span>${tr("pos.rc.packageCredit")}</span><span>- ${rp(o.packageCreditUsed)}</span></div><div class="row b"><span>${tr("pos.rc.toPay")}</span><span>${rp(Number(o.total) + topUp - Number(o.packageCreditUsed))}</span></div>` : "";
  const billBase = Number(o.subtotal ?? o.total) - Number(o.discount || 0);
  const servicePct = percentOf(o.serviceFeePercent, Number(o.serviceFee), billBase, m.serviceFeePercent ?? 0);
  const taxPct = percentOf(o.taxPercent, Number(o.tax), billBase, m.taxPercent ?? 0);
  const service = Number(o.serviceFee) > 0 ? `<div class="row"><span>${servicePct ? tr("pos.rc.serviceFeePct", { n: servicePct }) : tr("pos.rc.serviceFee")}</span><span>${rp(o.serviceFee)}</span></div>` : "";
  const tax = Number(o.tax) > 0 ? `<div class="row"><span>${taxPct ? tr("pos.rc.taxPct", { n: taxPct }) : tr("pos.rc.tax")}</span><span>${rp(o.tax)}</span></div>` : "";
  const commission = showCommission && Number(o.commissionAmount) > 0
    ? `<div class="row"><span>${tr("pos.rc.commissionBase")}</span><span>${rp(o.commissionBase ?? Number(o.subtotal ?? o.total) - Number(o.discount || 0))}</span></div><div class="row"><span>${tr("pos.rc.commission")}${o.commissionLabel ? ` ${esc(o.commissionLabel)}` : ""}${o.commissionPayee ? ` · ${esc(o.commissionPayee)}` : ""}</span><span>${rp(o.commissionAmount)}</span></div><div class="c muted">${tr("pos.rc.commissionNote")}</div>`
    : "";
  const bringer = showCommission && Number(o.bringerAmount) > 0
    ? `<div class="row"><span>${tr("pos.rc.bringer", { p: Number(o.bringerPercent) || 0 })} · ${esc(o.bringerName || "")}</span><span>${rp(o.bringerAmount)}</span></div><div class="c muted">${tr("pos.rc.commissionNote")}</div>`
    : "";
  const referral = showCommission && o.referralPayee
    ? `<div class="row"><span>${tr("pos.rc.referralBase", { pct: Number(o.referralPercent) || 0 })}</span><span>${rp(o.referralBase)}</span></div><div class="row"><span>${tr("pos.rc.referral")} · ${esc(o.referralPayee)}</span><span>${rp(o.referralAmount)}</span></div>${o.referralNote ? `<div class="c muted">${esc(tr("pos.rc.referralLeftOut", { items: o.referralNote }))}</div>` : ""}<div class="c muted">${tr("pos.rc.commissionNote")}</div>`
    : "";
  return `
    <div class="c">
      <img class="logo" src="${logoSrc(m.logoUrl)}" />
      <div class="name">${esc(m.clubName || "Reborn Wave Group")}</div>
      <div class="mode">${mode(o.orderMode)}</div>
      ${duplicate ? `<div class="mode" style="letter-spacing:2px;">${esc(tr("pos.rc.duplicate"))}</div><div class="muted">${esc(tr("pos.rc.reprinted", { when: formatReceiptDateTime(Date.now(), localeTag()) }))}</div>` : ""}
    </div>
    <hr/>
    ${o.receiptSeq ? `<div class="row"><span>${tr("pos.rc.no")}</span><span class="b">${esc(receiptNumber(o))}</span></div>` : ""}
    <div class="row"><span>${tr("pos.rc.order")}</span><span class="b">${esc(o.orderNo)}</span></div>
    ${o.tableNumber ? `<div class="row"><span>${tr("pos.rc.table")}</span><span>${esc(o.tableNumber)}</span></div>` : ""}
    ${o.memberName ? `<div class="row"><span>${tr("pos.rc.member")}</span><span>${esc(o.memberName)}</span></div>` : ""}
    ${o.salesStaffName ? `<div class="row"><span>${tr("pos.rc.servedBy")}</span><span>${esc(o.salesStaffName)}</span></div>` : ""}
    <div class="row date"><span>${tr("pos.rc.date")}</span><span>${esc(shortDate(o.paidAt || o.createdAt))}</span></div>
    <hr/>
    ${items}${topUpLine(o)}
    <hr/>
    <div class="row"><span>${tr("pos.rc.subtotal")}</span><span>${rp(Number(o.subtotal ?? o.total) + topUp)}</span></div>
    ${disc}${service}${tax}
    <div class="row big"><span>${tr("pos.rc.total")}</span><span>${rp(Number(o.total) + topUp)}</span></div>
    ${pkg}
    ${Number(o.extraMoney) > 0 ? `<div class="row"><span>${tr("pos.rc.extraMoney")}</span><span>+ ${rp(o.extraMoney)}</span></div><div class="row b"><span>${tr("pos.rc.extraToPay")}</span><span>${rp(Number(o.total) - Number(o.packageCreditUsed || 0) + Number(o.extraMoney))}</span></div>` : ""}
    ${o.paymentMethod ? `<div class="row"><span>${tr("pos.rc.paid")}</span><span class="b">${esc(payLabel(String(o.paymentMethod)).toUpperCase())}</span></div>` : ""}
    ${o.paymentReference ? `<div class="row"><span>${tr("pos.rc.cardRef")}</span><span class="b">${esc(o.paymentReference)}</span></div>` : ""}
    ${o.paymentMethod === "split" ? readSplit(o.paymentSplit).map((part) => `<div class="row"><span>${esc(payLabel(part.method))}</span><span>${rp(part.amount)}</span></div>`).join("") : ""}
    ${o.paymentMethod === "split" && Number(o.cashReceived) > 0 ? `<div class="row"><span>${tr("pos.rc.cashReceived")}</span><span class="b">${rp(o.cashReceived)}</span></div><div class="row"><span>${tr("pos.rc.change")}</span><span class="b">${rp(o.changeGiven)}</span></div>` : ""}
    ${o.paymentMethod === "cash" ? `<div class="row"><span>${tr("pos.rc.cashReceived")}</span><span class="b">${rp(o.cashReceived)}</span></div><div class="row"><span>${tr("pos.rc.change")}</span><span class="b">${rp(o.changeGiven)}</span></div>` : ""}
    ${Number(o.topupCash) > 0 ? `<div class="row"><span>${tr("pos.rc.topupCash")}</span><span class="b">${rp(o.topupCash)}</span></div>` : ""}
    ${Number(o.topupCredit) > 0 ? `<div class="row"><span>${tr("pos.rc.topupCredit")}</span><span class="b">${rp(o.topupCredit)}</span></div><div class="muted">${tr("pos.rc.topupNote")}</div>` : ""}
    ${o.status === "refunded" ? `<div class="c b" style="font-size:18px;margin-top:6px;">${tr("pos.rc.refunded")}</div>` : ""}
    ${commission}${bringer}${referral}
    <hr/>
    ${withQr && m.qr?.text ? `<div class="c qr">${qrSvgNow(m.qr.text)}${m.qr.caption ? `<div class="muted b">${esc(m.qr.caption)}</div>` : ""}</div>` : ""}
    <div class="c muted">${esc(m.footer || tr("pos.rc.thanks"))}</div>
    <div class="c muted b" style="margin-top:4px;">— ${copyLabel} —</div>
  `;
}

// The item receipt staff serve from: big table, date + time, who ordered, then items big, split FOOD / DRINK / OTHER. No prices.
const kindLabel = (kind: MenuKind) => tr(kind === "food" ? "pos.rc.food" : kind === "drink" ? "pos.rc.drink" : "pos.rc.otherKind");
function kitchenHtml(o: Order, title?: string, reprint = false, copy = 1, copies = 1) {
  const when = formatReceiptDateTime(o.addedAt || o.createdAt || Date.now(), localeTag());
  const items = groupByKind((o.items || []).filter((it) => receiptKind(it) !== "other"), (it) => receiptKind(it)) // Zen: service/other items never print; food+drink kitchen only
    .map((section) => `<div class="ksec">${esc(kindLabel(section.kind))}</div>` + section.items.map((it) => `<div class="kitem">${it.qty} × ${esc(it.name)}${it.isFree ? ` — ${esc(tr("pos.rc.free"))}` : ""}</div>`).join(""))
    .join("");
  return `
    <h1 class="k">${esc(title || tr("pos.rc.kitchen"))}</h1>
    ${reprint ? `<div class="c mode" style="letter-spacing:2px;">${esc(tr("pos.rc.reprint"))}</div><div class="c muted">${esc(tr("pos.rc.reprinted", { when: formatReceiptDateTime(Date.now(), localeTag()) }))}</div>` : ""}
    ${copies > 1 ? `<div class="c mode" style="letter-spacing:2px;">${esc(tr("pos.rc.copyOf", { copy, copies }))}</div>` : ""}
    <div class="c" style="font-size:30px;font-weight:bold;line-height:1.2;">${esc(tr("pos.rc.tableN", { n: o.tableNumber || "-" }))}</div>
    <div class="c mode">${mode(o.orderMode)}</div>
    <hr/>
    <div class="row b" style="font-size:14px;"><span>${esc(when)}</span><span>${esc(o.orderNo)}</span></div>
    ${o.memberName || o.orderedByName ? `<div class="row muted"><span>${esc(o.memberName || "")}</span><span>${esc(o.orderedByName || "")}</span></div>` : ""}
    <hr/>
    ${items}
  `;
}

// True only when the slip really went to a printer: the Windows POS app answers ok/error, so an auto-printed
// item receipt that failed can be handed back and tried again instead of being lost.
// Why the last print failed, in the printer/app's own words, for the auto-print status line.
// A silent false left staff with "ON but nothing prints" and no clue which step broke.
let lastPrintErrorText = "";
export function lastPrintError(): string { return lastPrintErrorText; }
let lastPrintDestinationText = "";
export function lastPrintDestination(): string { return lastPrintDestinationText; }

export type PrintTarget = "counter" | "wifi";
async function printDoc(inner: string, fileName?: string, fullWidth = false, target: PrintTarget = "counter"): Promise<boolean> {
  const title = fileName || tr("pos.rc.docTitle");
  const fullHtml = `<!doctype html><html lang="${localeTag()}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${buildCss(fullWidth)}</style></head><body>${inner}</body></html>`;
  // The Windows POS app (pos-desktop/) prints with no dialog on the printer chosen in its settings.
  const desktop = (window as any).rebornDesktop;
  if (desktop?.printHtml) {
    // Old desktop apps ignore target and send bills to Wi-Fi: block counter prints until v1.3.0 (routing 3).
    if (target === "counter" && !(desktop.printerRouting >= 3)) {
      lastPrintErrorText = "Old POS app sends bills to Wi-Fi printer — install POS app v1.3.1 from rebornwave.group/pos-app, close old app, reopen";
      return false;
    }
    try {
      const result = await desktop.printHtml(fullHtml, target);
      lastPrintDestinationText = String(result?.printer || (target === "wifi" ? "Wi-Fi printer" : "counter printer")) + (result?.version ? ` (POS app v${result.version})` : "") + (result?.warning ? ` — ${result.warning}` : "");
      lastPrintErrorText = result?.ok === false ? String(result?.error || "printer refused the job") : "";
      return result?.ok !== false;
    } catch (e: any) { lastPrintErrorText = String(e?.message || e || "desktop print failed"); return false; }
  }
  const nativeBridge = (window as any).ReactNativeWebView;
  if (nativeBridge?.postMessage) {
    // Phone app: Android system print only, fire-and-forget with no printer acknowledgement.
    // Never report this as printed to the Wi-Fi ESC/POS printer (false success, no paper).
    lastPrintErrorText = "phone cannot print to the Wi-Fi printer — use the Windows POS app on the counter PC";
    return false;
  }
  if (/Android|iPhone|iPad|iPod|; wv\)/i.test(navigator.userAgent)) return false;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) { frame.remove(); return false; }
  doc.open();
  doc.write(fullHtml);
  doc.close();
  // Chrome names the PDF after the page being printed: use the receipt's name while the print window is open.
  const pageTitle = document.title;
  frame.onload = () => {
    if (fileName) document.title = fileName;
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => { document.title = pageTitle; frame.remove(); }, 3000);
  };
  return true;
}

// Prints a merchant copy + customer copy in one job.
// `duplicate` = a reprint from the sales history: every copy is marked DUPLICATE with the time it was printed again.
export function printReceipt(order: Order, meta: ReceiptMeta, opts: { duplicate?: boolean } = {}) {
  const dup = !!opts.duplicate;
  const withSalesCopy = getReceiptCopies() === "two" || Number(order.commissionAmount) > 0 || Number(order.bringerAmount) > 0 || !!order.referralPayee || (order.items || []).some((it) => !!it.commissionStaffName && Number(it.commissionPercent) > 0);
  const salesCopy = withSalesCopy ? receiptHtml(order, meta, tr("pos.rc.merchantCopy"), false, true, dup) + `<div style="page-break-after:always;height:8mm;"></div>` : "";
  return printDoc(salesCopy + receiptHtml(order, meta, tr("pos.rc.customerCopy"), true, false, dup), dup && receiptFileName(order) ? `${receiptFileName(order)}_duplicate` : receiptFileName(order), false, "counter"); // billing: counter printer only, never new Wi-Fi
}
// The bill handed to the customer before they pay: what they ordered and the total due. Not a receipt (no payment, no commission, no QR).
export function printBill(order: Order, meta: ReceiptMeta) {
  return printDoc(receiptHtml(order, meta, tr("pos.rc.billNote")), `Bill_${order.orderNo}`, false, "counter"); // Zen: no "BILL — please pay" line
}
// A bill the customer has not paid (kept on account): says who owes it, so the slip can be kept or handed over.
export function printOnAccountBill(order: Order, meta: ReceiptMeta, who: { customer: string; phone?: string; day?: string }) {
  const whoLines = `<div class="row"><span>${esc(tr("pos.acct.customer"))}</span><span>${esc(who.customer)}</span></div>${who.phone ? `<div class="row"><span>${esc(tr("pos.acct.phone"))}</span><span>${esc(who.phone)}</span></div>` : ""}${who.day ? `<div class="row"><span>${esc(tr("pos.acct.since"))}</span><span>${esc(who.day)}</span></div>` : ""}<hr/>`;
  return printDoc(`<div class="c b" style="font-size:14px;margin-bottom:4px;">${tr("pos.acct.title")}</div>` + whoLines + receiptHtml(order, meta, tr("pos.acct.note")), `OnAccount_${order.orderNo}`);
}
// A small slip with one or two QR codes (a table, the Wi-Fi) for the receipt printer.
export function printQrSlip(title: string, subtitle: string, parts: Array<{ svg: string; label: string }>) {
  const body = parts.map((part) => `<div class="c qr">${part.svg}<div class="b" style="font-size:13px;margin:2px 0 10px;">${esc(part.label)}</div></div>`).join("");
  return printDoc(`<div class="c"><div class="name">${esc(title)}</div>${subtitle ? `<div class="muted">${esc(subtitle)}</div>` : ""}</div><hr/>${body}`, `qr-${title}`);
}
export interface BottleSlip { slipNo: string; name: string; quantity: number; memberName?: string | null; type?: string | null; note?: string | null; storedAt?: string | null; expiresAt?: string | null }
// The slip the customer keeps for a bottle left with us: what, whose, until when, and the number (also as a QR) that staff type or scan to find the bottle and redeem it.
export function printBottleSlip(b: BottleSlip, meta: ReceiptMeta = {}) {
  const day = (value?: string | null) => formatReceiptDateTime(value, localeTag());
  const row = (label: string, value: string) => (value ? `<div class="row"><span>${esc(label)}</span><span class="b">${esc(value)}</span></div>` : "");
  const body = `
    <div class="c"><div class="name">${esc(meta.clubName || "Reborn Wave Group")}</div><div class="mode">${esc(tr("pos.bk.title"))}</div></div>
    <hr/>
    ${row(tr("pos.bk.no"), b.slipNo)}
    ${row(tr("pos.bk.customer"), b.memberName || "")}
    ${row(tr("pos.bk.drink"), b.name)}
    ${row(tr("pos.bk.qty"), String(b.quantity))}
    ${row(tr("pos.bk.stored"), day(b.storedAt))}
    ${row(tr("pos.bk.until"), day(b.expiresAt))}
    ${b.note ? `<div class="muted">${esc(b.note)}</div>` : ""}
    <hr/>
    <div class="c qr">${qrSvgNow(b.slipNo)}<div class="b" style="font-size:15px;margin-top:2px;">${esc(b.slipNo)}</div></div>
    <div class="c muted">${esc(tr("pos.bk.howTo"))}</div>
  `;
  return printDoc(body, `Bottle_${b.slipNo}`);
}
// A short slip with a ruler, to set the roll width and shift on this PC.
// The ruler is printed across the whole head (0–80 mm): the first and last number the cashier can read are where the roll starts and ends.
const RULER_MM = 80;
const RULER_LABEL_EVERY_MM = 10;
export function printPaperTest() {
  const marks: string[] = [];
  for (let mm = 0; mm <= RULER_MM; mm += 2) {
    const isLabel = mm % RULER_LABEL_EVERY_MM === 0;
    marks.push(`<div style="position:absolute;left:${mm}mm;top:0;height:${isLabel ? 8 : 4}mm;border-left:${isLabel ? 2 : 1}px solid #000"></div>`);
    if (isLabel) marks.push(`<div style="position:absolute;left:${Math.max(0, mm - 2)}mm;top:9mm;font-size:12px;font-weight:700">${mm}</div>`);
  }
  return printDoc(`<div style="position:relative;width:${RULER_MM}mm;height:16mm;margin-left:-4mm">${marks.join("")}</div><div class="c b" style="font-size:11px;margin-top:2mm;">${esc(tr("pos.rc.paperTestTitle"))}</div><div class="muted" style="margin-top:2mm;">${esc(tr("pos.rc.paperTestHelp"))}</div>`, undefined, true);
}
export function printKitchen(order: Order, title?: string, opts: { reprint?: boolean; copy?: number; copies?: number; target?: PrintTarget } = {}) {
  if (!(order.items || []).some((it) => receiptKind(it) !== "other")) return Promise.resolve(true); // service-only: no paper anywhere
  return printDoc(kitchenHtml(order, title, !!opts.reprint, opts.copy || 1, opts.copies || 1), undefined, false, opts.target || "wifi");
}

/**
 * True ONLY in the Windows POS app: it alone sends ESC/POS straight to the Wi-Fi printer
 * (TCP :9100) and answers ok/error. The phone app bridge (ReactNativeWebView) is Android
 * system print, fire-and-forget — counting it here let a phone CLAIM auto-print dockets,
 * report "printed", and produce no paper while starving the counter PC. A plain browser
 * likewise must never claim a docket.
 */
export function canPrintSilently(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as any).rebornDesktop?.printHtml;
}

// End-of-day stock slip: FOOD then DRINK (then OTHER), per item ONLY in today, out today, left, subtotal per section. No prices, no revenue.
export interface StockDayPrintRow { name: string; kind?: MenuKind; inToday: number; outToday: number; left: number }
export function printStockDay(day: string, rows: StockDayPrintRow[]) {
  const lines = stockDaySections(rows.map((r) => ({ ...r, kind: r.kind ?? "other" }))).map((section) =>
    `<div class="ksec">${esc(kindLabel(section.kind))}</div>`
    + section.rows.map((r) => `<div class="row" style="font-size:14px;line-height:1.7;"><span>${esc(r.name)}</span><span class="b">${r.inToday} / ${r.outToday} / ${r.left}</span></div>`).join("")
    + `<div class="row b" style="font-size:14px;line-height:1.7;border-top:2px dotted #000;"><span>${esc(kindLabel(section.kind))} ${esc(tr("pos.rc.stockTotal"))}</span><span>${section.totalIn} / ${section.totalOut}</span></div>`,
  ).join("");
  return printDoc(`
    <h1 class="k">${esc(tr("pos.rc.stockDay"))}</h1>
    <div class="c muted b">${esc(day)} · ${esc(formatReceiptDateTime(Date.now(), localeTag()))}</div>
    <hr/>
    <div class="row muted"><span>${esc(tr("pos.rc.stockItem"))}</span><span>${esc(tr("pos.rc.stockIn"))} / ${esc(tr("pos.rc.stockOut"))} / ${esc(tr("pos.rc.stockLeft"))}</span></div>
    <hr/>
    ${lines || `<div class="c muted">${esc(tr("pos.rc.stockNone"))}</div>`}
  `, `Stock_${day}`);
}

// `only` prints just the food or just the drinks of the day: the items of that kind with their sales, cost and profit (bill-level tax, fees and payments are not split by item).
/** The stock list of one kind (or all) as an A4 table with a blank "Counted" column for the month-end count. */
export function printStockList(title: string, rows: { category: string; name: string; stock: number; cost: number; value: number }[], labels: { category: string; item: string; stock: string; cost: string; value: string; counted: string; total: string }, meta: ReceiptMeta = {}) {
  const body = rows.map((row) => `<tr><td>${esc(row.category)}</td><td>${esc(row.name)}</td><td class="n">${row.stock}</td><td class="n">${rp(row.cost)}</td><td class="n">${rp(row.value)}</td><td class="count"></td></tr>`).join("");
  const units = rows.reduce((sum, row) => sum + row.stock, 0);
  const value = rows.reduce((sum, row) => sum + row.value, 0);
  const css = "table.stock{width:100%;border-collapse:collapse;font-size:12px}table.stock th,table.stock td{border:1px solid #999;padding:4px 6px;text-align:left}table.stock .n{text-align:right;white-space:nowrap}table.stock td.count{width:90px}table.stock tr{page-break-inside:avoid}";
  return printDoc(`<style>${css}</style><div class="name">${esc(meta.clubName || "Reborn Wave Group")}</div><div class="mode">${esc(title)} · ${esc(formatReceiptDateTime(Date.now(), localeTag()))}</div><table class="stock"><thead><tr><th>${esc(labels.category)}</th><th>${esc(labels.item)}</th><th>${esc(labels.stock)}</th><th>${esc(labels.cost)}</th><th>${esc(labels.value)}</th><th>${esc(labels.counted)}</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th colspan="2">${esc(labels.total)}</th><th class="n">${units}</th><th></th><th class="n">${rp(value)}</th><th></th></tr></tfoot></table>`, `${title}_${new Date().toISOString().slice(0, 10)}`, true);
}

// The cash drawer counts of the day on the closing report.
function drawerRows(sessions: any[] | undefined): string {
  return (sessions || []).map((d) => {
    const difference = Number(d.difference);
    const verdict = difference === 0 ? tr("pos.drawer.tally") : tr(difference < 0 ? "pos.drawer.short" : "pos.drawer.over", { amount: rp(Math.abs(difference)) });
    return `<hr/><div class="row"><span>${esc(tr("pos.drawer.opening"))}</span><span>${rp(d.openingAmount)}</span></div><div class="row"><span>${esc(tr("pos.drawer.expected"))}</span><span>${rp(d.expected)}</span></div><div class="row"><span>${esc(tr("pos.drawer.counted"))}</span><span>${rp(d.counted)}</span></div><div class="row big"><span>${esc(tr("pos.drawer.title"))}</span><span>${esc(verdict)}</span></div>${d.closingNote ? `<div class="muted">${esc(d.closingNote)}</div>` : ""}`;
  }).join("") + ((sessions || []).length ? "<hr/>" : "");
}

export function printClosingReport(report: any, meta: ReceiptMeta = {}, only: "food" | "drink" | "" = "") {
  const shown = itemsOfKind(report.items || [], only);
  const items = shown.map((item: any) => `<div class="row"><span>${item.quantity}× ${esc(item.name)}</span><span>${rp(item.sales)}</span></div>`).join("");
  if (only) {
    const { sales, cost, profit } = kindTotals(shown);
    return printDoc(`<div class="c"><img class="logo" src="${logoSrc(meta.logoUrl)}" /><div class="name">${esc(meta.clubName || "Reborn Wave Group")}</div><div class="mode">${tr("pos.rc.endOfDay")} · ${tr(only === "food" ? "pos.rc.foodOnly" : "pos.rc.drinksOnly")}</div><div class="muted">${esc(report.day || "")}</div></div><hr/>${items || `<div class="c muted">${tr("pos.rc.noItems")}</div>`}<hr/><div class="row big"><span>${tr("pos.rc.itemSales")}</span><span>${rp(sales)}</span></div>${only === "drink" ? `<div class="row"><span>${tr("pos.rc.productCost")}</span><span>- ${rp(cost)}</span></div><div class="row big"><span>${tr("pos.rc.grossProfit")}</span><span>${rp(profit)}</span></div>` : ""}<hr/><div class="c muted">${esc(tr("pos.rc.closed", { when: formatReceiptDateTime(report.closedAt || Date.now(), localeTag()) }))}</div>`);
  }
  const t = report.totals || {};
  return printDoc(`<div class="c"><img class="logo" src="${logoSrc(meta.logoUrl)}" /><div class="name">${esc(meta.clubName || "Reborn Wave Group")}</div><div class="mode">${tr("pos.rc.endOfDay")}</div><div class="muted">${esc(report.day || "")}</div></div><hr/><div class="row"><span>${tr("pos.rc.paidOrders")}</span><span>${Number(report.ticketCount || 0)}</span></div><hr/>${items || `<div class="c muted">${tr("pos.rc.noItems")}</div>`}<hr/><div class="row"><span>${tr("pos.rc.grossSales")}</span><span>${rp(t.subtotal)}</span></div>${Number(t.commission) > 0 ? `<div class="row"><span>${tr("pos.rc.commissionBase")}</span><span>${rp(t.salesNet)}</span></div><div class="row"><span>${tr("pos.rc.commission")}</span><span>- ${rp(t.commission)}</span></div>` : ""}<div class="row"><span>${tr("pos.rc.discounts")}</span><span>- ${rp(t.discount)}</span></div><div class="row"><span>${tr("pos.rc.serviceFee")}</span><span>${rp(t.serviceFee)}</span></div><div class="row"><span>${tr("pos.rc.tax")}</span><span>${rp(t.tax)}</span></div><div class="row big"><span>${tr("pos.rc.totalRevenue")}</span><span>${rp(t.revenue)}</span></div><div class="row"><span>${tr("pos.rc.cash")}</span><span>${rp(t.cash)}</span></div><div class="row"><span>${tr("pos.rc.card")}</span><span>${rp(t.card)}</span></div>${drawerRows(report.drawer)}${Number(t.credits) ? `<div class="row"><span>${tr("pos.pay.credits")}</span><span>${rp(t.credits)}</span></div>` : ""}${Number(t.packageCredit) ? `<div class="row"><span>${tr("pos.rc.packageCredit")}</span><span>${rp(t.packageCredit)}</span></div>` : ""}<hr/><div class="row"><span>${tr("pos.rc.productCost")}</span><span>- ${rp(t.cost)}</span></div><div class="row big"><span>${tr("pos.rc.grossProfit")}</span><span>${rp(t.profit)}</span></div>${Number(report.onAccount?.count) > 0 ? `<hr/><div class="row big"><span>${esc(tr("pos.acct.carried", { n: report.onAccount.count }))}</span><span>${rp(report.onAccount.total)}</span></div>${(report.onAccount.bills || []).map((b: any) => `<div class="row"><span>${esc(b.customer || b.orderNo)}${b.since ? ` · ${esc(b.since)}` : ""}</span><span>${rp(b.total)}</span></div>`).join("")}` : ""}<hr/><div class="c muted">${esc(tr("pos.rc.closed", { when: formatReceiptDateTime(report.closedAt || Date.now(), localeTag()) }))}</div>`);
}
