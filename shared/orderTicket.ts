// Counter item receipts + end-of-day stock slip: the pure logic shared by the POS page, the kitchen screen and the server.

// One claimed docket: an order and the new items on it that still have to be served.
export interface ClaimedOrder {
  orderId: number;
  orderNo: string;
  tableNumber?: string | null;
  orderMode?: string | null;
  memberName?: string | null;
  createdAt?: string;
  addedAt?: string | null;
  orderedByName?: string | null;
  items: Array<{ id: number; name: string; qty: number; station?: string }>;
}

export interface PrintRun {
  printedItemIds: number[];
  // The order that failed plus every order after it: these go back to the server (unclaim) so nothing is lost.
  failedItemIds: number[];
  printedOrders: ClaimedOrder[];
}

/** Prints claimed dockets one by one, in order. Stops at the first failure so a dead printer is not hammered. */
export async function printClaimedOrders(orders: ClaimedOrder[], printOne: (order: ClaimedOrder) => Promise<boolean>): Promise<PrintRun> {
  const printedOrders: ClaimedOrder[] = [];
  for (let i = 0; i < orders.length; i++) {
    let ok = false;
    try { ok = await printOne(orders[i]); } catch { ok = false; }
    if (!ok) {
      return {
        printedOrders,
        printedItemIds: printedOrders.flatMap((o) => o.items.map((it) => it.id)),
        failedItemIds: orders.slice(i).flatMap((o) => o.items.map((it) => it.id)),
      };
    }
    printedOrders.push(orders[i]);
  }
  return { printedOrders, printedItemIds: printedOrders.flatMap((o) => o.items.map((it) => it.id)), failedItemIds: [] };
}

/** How long to wait before claiming again after a print failure: 15s, 30s, then 60s. */
export function printRetryDelayMs(consecutiveFailures: number): number {
  if (consecutiveFailures <= 0) return 0;
  return Math.min(60_000, 15_000 * 2 ** (consecutiveFailures - 1));
}

// ── End-of-day stock slip: per item only IN today, OUT today, LEFT. No prices, no revenue. ──
export interface StockMovementLike { productId: number; delta: number; reason: string }
export interface StockProductLike { id: number; name: string; stock: number }
export interface StockDayRow { name: string; inToday: number; outToday: number; left: number }

// Reasons that mean stock physically left for a sale, net of the ones that put it back (rejected / cancelled / refunded).
const OUT_REASONS = new Set(["sale", "order_reject", "order_cancel", "refund", "refund_undo"]);

/**
 * IN = stock received today (reason "stock_in"). OUT = net units that left for orders today
 * (a rejected/cancelled/refunded item comes back, so it does not count as out). LEFT = on hand now.
 * Only items that moved today are listed, A-Z.
 */
export function stockDayRows(products: StockProductLike[], movements: StockMovementLike[]): StockDayRow[] {
  const byId = new Map<number, { inToday: number; outToday: number }>();
  for (const m of movements) {
    const row = byId.get(m.productId) || byId.set(m.productId, { inToday: 0, outToday: 0 }).get(m.productId)!;
    if (m.reason === "stock_in" && m.delta > 0) row.inToday += m.delta;
    else if (OUT_REASONS.has(m.reason)) row.outToday -= m.delta; // sale delta is negative, returns positive
  }
  return products
    .map((p) => ({ name: p.name, left: p.stock ?? 0, ...(byId.get(p.id) || { inToday: 0, outToday: 0 }) }))
    .filter((r) => r.inToday > 0 || r.outToday > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}
