// Admin › Inventory: how much of each item was sold, damaged and otherwise removed, read from the stock history (every change is written there).
export interface SummaryMove { productId: number; delta: number; reason: string; note: string | null }
export interface LostUnits { productId: number; units: number }
export interface StockSummary { sold: number; damaged: number; removed: number }

// A sale and everything that takes it back again.
const SALE_REASONS = new Set(["sale", "order_cancel", "order_reject", "refund", "refund_undo", "bill_edit"]);
const BILL_CHANGE_NOTE = /^(Removed item|Edit item)/;
const DAMAGE_NOTE = /^(Damaged \/ broken|Expired|Spilled|Loss removed)/;
// Not stock leaving the shelf: the numbers were reset, or a delivery entered by mistake was taken back.
const IGNORED_NOTE = /^(Main-admin reset|Delivery removed|Receipt )/;

type Kind = keyof StockSummary | null;

function kindOf(move: SummaryMove): Kind {
  if (SALE_REASONS.has(move.reason)) return "sold";
  if (move.reason !== "adjustment") return null;
  const note = move.note ?? "";
  if (BILL_CHANGE_NOTE.test(note)) return "sold";
  if (DAMAGE_NOTE.test(note)) return "damaged";
  if (IGNORED_NOTE.test(note) || move.delta > 0) return null;
  return "removed";
}

/** `lost`: units marked Lost on a bill. Their stock left as a sale, so they move from sold to damaged. */
export function summariseStock(moves: SummaryMove[], lost: LostUnits[]): Map<number, StockSummary> {
  const result = new Map<number, StockSummary>();
  const of = (id: number) => result.get(id) ?? result.set(id, { sold: 0, damaged: 0, removed: 0 }).get(id)!;
  for (const move of moves) {
    const kind = kindOf(move);
    if (kind) of(move.productId)[kind] -= move.delta;
  }
  for (const { productId, units } of lost) {
    of(productId).damaged += units;
    of(productId).sold -= units;
  }
  return result;
}
