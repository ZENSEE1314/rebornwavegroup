// Supplier receipts (Admin › Inventory / Accounting › "Scan a supplier receipt"): the AI reads the photo, and these
// helpers tidy what it read and match each line to an item already in the inventory, so the admin only checks and saves.

export interface ReadLine { name: string; qty: number; unitCost: number; lineTotal?: number; matchedProduct?: string; unit?: string; packSize?: number; learnedProductId?: number | null }
// goods = things bought for the stock room; expense = a bill for rent, electricity, repairs ... (no stock, one accounting line per bill).
export type ReceiptKind = "goods" | "expense";
export const EXPENSE_CATEGORIES = ["rental", "utilities", "salary", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const expenseCategoryOf = (v: unknown): ExpenseCategory => (EXPENSE_CATEGORIES as readonly string[]).includes(String(v)) ? (String(v) as ExpenseCategory) : "other";
export interface ReadReceipt { supplier: string; supplierPhone: string; supplierAddress: string; time: string; invoiceNo: string; date: string; total: number; items: ReadLine[]; kind: ReceiptKind; category: ExpenseCategory }
export interface ProductLite { id: number; name: string }
// qty and unitCost are as the receipt prices them (e.g. 30 boxes at 480,000); packSize = units in one of those (24), so stock gets qty × packSize units at unitCost ÷ packSize each.
export interface ReceiptLine { name: string; qty: number; unitCost: number; productId: number | null; packSize: number }

const MAX_LINES = 80;
const MAX_PACK_SIZE = 1000;
// A unit word on a receipt that means a pack of several: Dus, Ctn, Karton, Box, Krat, Pack.
export const PACK_UNIT_RE = /\b(dus|dos|ctn|carton|karton|box|krat|pack|pak)\b/i;
const MATCH_AT = 0.6;

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const text = (v: unknown, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Lowercase, punctuation out, "620 ML" → "620ml", so the same item written two ways compares equal. */
export function normName(s: string): string {
  return s.toLowerCase()
    .replace(/[^0-9a-z\u00c0-\uffff]+/g, " ")
    .replace(/(\d)\s+(ml|l|ltr|g|gr|kg|cl|oz|pcs|pc|btl)\b/g, "$1$2")
    .replace(/\s+/g, " ").trim();
}

const bigrams = (s: string) => { const t = s.replace(/ /g, ""); const out: string[] = []; for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2)); return out; };

/** 0..1: how alike two item names are (whole words first, then letter pairs for short / abbreviated names). */
export function nameScore(a: string, b: string): number {
  const x = normName(a), y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const wx = new Set(x.split(" ")), wy = new Set(y.split(" "));
  const shared = Array.from(wx).filter((w) => wy.has(w)).length;
  const words = shared / Math.max(wx.size, wy.size);
  const bx = bigrams(x), by = bigrams(y);
  const pool = [...by];
  let hits = 0;
  for (const g of bx) { const i = pool.indexOf(g); if (i >= 0) { hits++; pool.splice(i, 1); } }
  const letters = bx.length + by.length ? (2 * hits) / (bx.length + by.length) : 0;
  return Math.max(words, letters);
}

/** The inventory item a receipt line is, or null for a new item: the AI's own pick when it names a real item, else the closest name. */
export function matchProduct(line: Pick<ReadLine, "name" | "matchedProduct">, products: ProductLite[]): number | null {
  const pick = normName(line.matchedProduct || "");
  if (pick) { const exact = products.find((p) => normName(p.name) === pick); if (exact) return exact.id; }
  let best: ProductLite | null = null, bestScore = 0;
  for (const p of products) { const s = nameScore(line.name, p.name); if (s > bestScore) { best = p; bestScore = s; } }
  return best && bestScore >= MATCH_AT ? best.id : null;
}

// ---- What the reader has learned from saved receipts -------------------------------------------------
// A row per supplier + printed line (which item it is, its pack size) and one per supplier (goods or an expense category).
export interface MemoryRow { supplierKey: string; lineKey: string; productId: number | null; packSize: number; kind: string | null; category: string | null; uses: number }
export const supplierKeyOf = (supplier: string) => normName(supplier);
export const lineKeyOf = (name: string) => normName(name);
// A bill repeats every month with another month or number in it ("Electricity October", "Listrik 10/2026"): those words are left out of its key.
const MONTH_WORDS = /\b(jan(uary|uari)?|feb(ruary|ruari)?|mar(ch|et)?|apr(il)?|may|mei|jun(e|i)?|jul(y|i)?|aug(ust)?|agu(stus)?|sep(t|tember)?|oct(ober)?|okt(ober)?|nov(ember)?|nop(ember)?|dec(ember)?|des(ember)?)\b/g;
export const expenseKeyOf = (name: string) => normName(name).replace(MONTH_WORDS, " ").replace(/\d+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Fill a freshly read receipt from memory: a line seen before (this supplier first, else the most used elsewhere) gets the item and pack size the
 * admin chose last time; a supplier seen before gets its kind (goods / expense) and category. Rows pointing at an item that is gone are ignored.
 */
export function applyMemory(read: ReadReceipt, rows: MemoryRow[], validProductIds: Set<number>): { read: ReadReceipt; learned: number } {
  const supplierKey = supplierKeyOf(read.supplier);
  const best = (key: string): MemoryRow | null => {
    const hits = rows.filter((r) => r.lineKey === key && r.productId && validProductIds.has(r.productId));
    const same = hits.filter((r) => r.supplierKey === supplierKey);
    const pool = same.length ? same : hits;
    return pool.sort((a, b) => b.uses - a.uses)[0] || null;
  };
  let learned = 0;
  const items = read.items.map((it) => {
    const hit = it.name ? best(lineKeyOf(it.name)) : null;
    if (!hit) return it;
    learned++;
    return { ...it, learnedProductId: hit.productId, packSize: hit.packSize > 0 ? hit.packSize : it.packSize };
  });
  // Our own expenses: a bill line seen before ("Electricity" whatever the month) says which category it is; else the supplier's own kind.
  const expenseHits = read.items.map((it) => (it.name ? rows.filter((r) => r.kind === "expense" && !r.productId && r.lineKey === "x:" + expenseKeyOf(it.name)) : [])).flat();
  const expenseHit = expenseHits.sort((a, b) => b.uses - a.uses)[0];
  if (expenseHit) learned += 1;
  const supplierRow = supplierKey ? rows.find((r) => r.supplierKey === supplierKey && r.lineKey === "") : undefined;
  const isExpense = !!expenseHit || supplierRow?.kind === "expense";
  const kind: ReceiptKind = isExpense ? "expense" : supplierRow?.kind === "goods" ? "goods" : read.kind;
  const category = expenseHit ? expenseCategoryOf(expenseHit.category) : supplierRow?.kind === "expense" ? expenseCategoryOf(supplierRow.category) : read.category;
  return { read: { ...read, items, kind, category }, learned };
}

/** What the AI read, made safe to show: no empty lines, whole quantities, a unit price on every line. */
export function cleanReceipt(raw: any): ReadReceipt {
  const items: ReadLine[] = [];
  for (const it of Array.isArray(raw?.items) ? raw.items : []) {
    const name = text(it?.name);
    if (!name) continue;
    const qty = Math.max(1, Math.round(num(it?.qty) || 1));
    const lineTotal = num(it?.lineTotal);
    const unitCost = num(it?.unitCost) || (lineTotal ? lineTotal / qty : 0);
    items.push({ name, qty, unitCost, lineTotal: lineTotal || unitCost * qty, matchedProduct: text(it?.matchedProduct), unit: text(it?.unit, 20), packSize: Math.floor(num(it?.packSize)) });
    if (items.length >= MAX_LINES) break;
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text(raw?.date)) ? text(raw.date) : "";
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(text(raw?.time)) ? text(raw.time) : "";
  return { supplier: text(raw?.supplier), supplierPhone: text(raw?.supplierPhone, 40), supplierAddress: text(raw?.supplierAddress, 200), time, invoiceNo: text(raw?.invoiceNo, 60), date, total: num(raw?.total), items, kind: raw?.kind === "expense" ? "expense" : "goods", category: expenseCategoryOf(raw?.category) };
}

/** Lines the admin sends back to save: name, quantity ≥ 1, a price ≥ 0, and an item or a new name. */
export function cleanSaveLines(raw: unknown): ReceiptLine[] {
  const out: ReceiptLine[] = [];
  for (const it of Array.isArray(raw) ? raw : []) {
    const name = text((it as any)?.name);
    const qty = Math.floor(Number((it as any)?.qty) || 0);
    const unitCost = Math.max(0, Number((it as any)?.unitCost) || 0);
    const productId = Number((it as any)?.productId) > 0 ? Number((it as any).productId) : null;
    if (qty < 1 || (!productId && !name)) continue;
    const packSize = Math.max(1, Math.min(MAX_PACK_SIZE, Math.floor(Number((it as any)?.packSize) || 1)));
    out.push({ name, qty, unitCost, productId, packSize });
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

/** The accounting line for a saved receipt: "Receipt INV-1 from PT Bir (14 Oct): 24 × Bintang, 6 × Cola". */
export function receiptNote(r: { supplier: string; invoiceNo: string; date: string }, lines: Array<{ name: string; qty: number }>): string {
  const head = `Receipt${r.invoiceNo ? ` ${r.invoiceNo}` : ""}${r.supplier ? ` from ${r.supplier}` : ""}${r.date ? ` (${r.date})` : ""}`;
  const body = lines.map((l) => `${l.qty} × ${l.name}`).join(", ");
  return `${head}: ${body}`.slice(0, 900);
}

// A receipt paid at once ends in how it was paid ("… 2 × Es Kristal · cash"): not part of the last item's name.
const PAID_SUFFIX_RE = / · (cash|card|transfer)$/;
export function splitPaidSuffix(note: string | null): { body: string; suffix: string } {
  const text = note || "";
  const suffix = PAID_SUFFIX_RE.exec(text)?.[0] ?? "";
  return { body: text.slice(0, text.length - suffix.length), suffix };
}

/** Reads the heading of a receipt note back into its parts: "Receipt INV-1 from PT Bir (2026-10-14): ..." */
export function parseReceiptHead(note: string | null): { supplier: string; invoiceNo: string; date: string } {
  const head = (note || "").split(": ")[0];
  const m = head.match(/^Receipt(?: (?!from )(.*?))?(?: from (.*?))?(?: \((\d{4}-\d{2}-\d{2})\))?$/);
  return { invoiceNo: m?.[1] || "", supplier: m?.[2] || "", date: m?.[3] || "" };
}

/** The same supplier bill keyed in twice: same kind, supplier, invoice (or, with none, the same day) and amount. */
export function payableDupKey(row: { kind: string; supplier: string | null; invoiceNo: string | null; spentOn: string | null; amount: string }): string {
  return [row.kind, supplierKeyOf(row.supplier || ""), (row.invoiceNo || "").trim().toLowerCase() || row.spentOn || "", Number(row.amount)].join("|");
}

/** The lines of an unpaid bill: an expense keeps them as JSON, a stock receipt in its note ("Receipt INV-1 from PT Bir (day): 24 × Bintang, 6 × Cola"). */
export function payableItemsOf(row: { kind: string; note: string | null }, uploadedItems: string | null | undefined): { name: string; qty: number; unitCost: number | null }[] {
  if (row.kind === "expense" && uploadedItems) {
    try { return (JSON.parse(uploadedItems) as any[]).map((it) => ({ name: String(it.name), qty: Number(it.qty) || 1, unitCost: Number(it.unitCost) || 0 })); } catch { /* unreadable lines: fall back to the note */ }
  }
  const note = splitPaidSuffix(row.note).body;
  const body = note.includes(": ") ? note.slice(note.indexOf(": ") + 2) : "";
  return body.split(/, (?=\d+ × )/).map((part) => part.match(/^(\d+(?:\.\d+)?) × (.+)$/)).filter((m): m is RegExpMatchArray => !!m).map((m) => ({ name: m[2], qty: Number(m[1]), unitCost: null }));
}
