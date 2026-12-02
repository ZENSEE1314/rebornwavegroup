// Admin › Inventory › "Stock out": what left the shelf in a period. Sold = bills (a line edited up counts too), minus what came back (rejected / cancelled / refunded
// / line removed); Removed = taken out by hand (damaged, expired, spilled, staff use, count correction ...). Stock coming in is never counted.
export interface OutMove { productId: number; delta: number; reason: string; note?: string | null }
export type OutClass = { kind: "sold" | "returned" | "removed"; qty: number; why: string };

const BILL_EDIT = /^(Edit item|Removed item) #/;
export function classifyOut(m: OutMove): OutClass | null {
  const delta = Number(m.delta) || 0;
  if (!delta) return null;
  const note = String(m.note || "").trim();
  if (m.reason === "sale" || m.reason === "refund_undo") return delta < 0 ? { kind: "sold", qty: -delta, why: "" } : null;
  if (m.reason === "order_reject" || m.reason === "order_cancel" || m.reason === "refund") return delta > 0 ? { kind: "returned", qty: delta, why: "" } : null;
  if (m.reason === "adjustment") {
    if (BILL_EDIT.test(note)) return delta < 0 ? { kind: "sold", qty: -delta, why: "" } : { kind: "returned", qty: delta, why: "" };
    if (delta < 0) return { kind: "removed", qty: -delta, why: (note.split(":")[0] || "").trim() || "Other" };
  }
  return null;
}

export interface StockOutRow { productId: number; name: string; category: string; cost: number; sold: number; returned: number; removed: number; why: Record<string, number>; netSold: number; total: number; value: number }
export function summarizeOut(moves: OutMove[], products: Map<number, { name: string; category: string; cost: number }>): { rows: StockOutRow[]; totals: { sold: number; removed: number; total: number; value: number } } {
  const by = new Map<number, StockOutRow>();
  for (const m of moves) {
    const c = classifyOut(m);
    const p = products.get(m.productId);
    if (!c || !p) continue;
    const row = by.get(m.productId) ?? { productId: m.productId, name: p.name, category: p.category, cost: p.cost, sold: 0, returned: 0, removed: 0, why: {}, netSold: 0, total: 0, value: 0 };
    if (c.kind === "sold") row.sold += c.qty; else if (c.kind === "returned") row.returned += c.qty; else { row.removed += c.qty; row.why[c.why] = (row.why[c.why] || 0) + c.qty; }
    by.set(m.productId, row);
  }
  const rows = Array.from(by.values()).map((r) => { const netSold = Math.max(0, r.sold - r.returned); const total = netSold + r.removed; return { ...r, netSold, total, value: Math.round(total * r.cost * 100) / 100 }; }).filter((r) => r.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { rows, totals: rows.reduce((t, r) => ({ sold: t.sold + r.netSold, removed: t.removed + r.removed, total: t.total + r.total, value: t.value + r.value }), { sold: 0, removed: 0, total: 0, value: 0 }) };
}
