// Counter item receipts + end-of-day stock slip: the pure logic shared by the POS page, the kitchen screen and the server.
import { kindOf, MENU_KINDS, type MenuKind } from "./itemProfit";

export type { MenuKind };

/**
 * Date + time for printed receipts, always Batam time (Asia/Jakarta / WIB) whatever timezone the
 * printing PC or phone is set to: "Sun 27 Dec 2026, 17:46 WIB". Invalid/missing value -> "".
 */
export function formatReceiptDateTime(value: string | number | Date | null | undefined, locale = "en-GB"): string {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Jakarta", weekday: "short", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")} WIB`;
}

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
  items: Array<{ id: number; name: string; qty: number; station?: string; kind?: MenuKind; isFree?: boolean }>;
}

/**
 * Food / drink / other for a receipt line, the same split the reports use (kindOf):
 * bar station = drink, kitchen/dessert = food, service/package/no product = other.
 * A bundle is classified by its own category/station (its stock moves on the base item).
 * Lines that only carry a station (older payloads) fall back to that station.
 */
export function receiptKind(line: { productId?: number | null; category?: string | null; station?: string | null; isService?: boolean; isPackage?: boolean; kind?: MenuKind | null }): MenuKind {
  if (line.kind === "food" || line.kind === "drink" || line.kind === "other") return line.kind;
  if (line.productId === null) return "other"; // a custom line with no product behind it
  if (line.productId || line.category || line.isService || line.isPackage) return kindOf(line);
  if (line.station === "bar") return "drink";
  if (line.station === "kitchen" || line.station === "dessert") return "food";
  return "other";
}

export interface KindSection<T> { kind: MenuKind; items: T[] }

/** Groups lines FOOD, then DRINK, then OTHER — a section only appears when it has lines. Nothing is dropped. */
export function groupByKind<T>(items: T[], kindOfItem: (item: T) => MenuKind): KindSection<T>[] {
  return MENU_KINDS
    .map((kind) => ({ kind, items: items.filter((item) => kindOfItem(item) === kind) }))
    .filter((section) => section.items.length > 0);
}

/**
 * Which item statuses may still claim an auto-print docket. Staff often tap Ready/Served within
 * seconds of confirming (drinks go straight out), and a claim that only took "accepted" then never
 * printed those orders at all — the counter saw ON and nothing came out. Recent ready/served items
 * therefore still print; the age window stops an old unprinted backlog flooding the printer.
 */
export const CLAIMABLE_ITEM_STATUSES = ["accepted", "ready", "served"] as const;
export const AUTO_PRINT_WINDOW_MS = 18 * 60 * 60 * 1000;
export function isClaimableItem(status: string, addedAt: string | number | Date | null | undefined, now = Date.now()): boolean {
  if (!(CLAIMABLE_ITEM_STATUSES as readonly string[]).includes(status)) return false;
  if (addedAt === null || addedAt === undefined || addedAt === "") return true;
  const at = addedAt instanceof Date ? addedAt.getTime() : new Date(addedAt).getTime();
  return Number.isNaN(at) || now - at <= AUTO_PRINT_WINDOW_MS;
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

/** Item-receipt copies per confirmed order: 2 by default (one to serve from, one spare), adjustable 1-3. */
export function cleanPrintCopies(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(3, n) : 2;
}

/**
 * Prints every copy of one docket in order (COPY 1, then COPY 2...). Stops at the first failure and
 * reports false, so the caller hands the items back (unclaim) and BOTH copies retry together —
 * a copy that already came out is marked with its copy number, so staff can spot the repeat.
 */
export async function printOrderCopies<T>(order: T, copies: unknown, printOne: (order: T, copy: number, total: number) => Promise<boolean>): Promise<boolean> {
  const total = cleanPrintCopies(copies);
  for (let copy = 1; copy <= total; copy++) {
    let ok = false;
    try { ok = await printOne(order, copy, total); } catch { ok = false; }
    if (!ok) return false;
  }
  return true;
}

/** How long to wait before claiming again after a print failure: 15s, 30s, then 60s. */
export function printRetryDelayMs(consecutiveFailures: number): number {
  if (consecutiveFailures <= 0) return 0;
  return Math.min(60_000, 15_000 * 2 ** (consecutiveFailures - 1));
}

// ── End-of-day stock slip: per item only IN today, OUT today, LEFT. No prices, no revenue. ──
export interface StockMovementLike { productId: number; delta: number; reason: string }
export interface StockProductLike { id: number; name: string; stock: number; category?: string | null; station?: string | null; isService?: boolean; isPackage?: boolean }
export interface StockDayRow { name: string; kind: MenuKind; inToday: number; outToday: number; left: number }

// Reasons that mean stock physically left for a sale, net of the ones that put it back (rejected / cancelled / refunded).
const OUT_REASONS = new Set(["sale", "order_reject", "order_cancel", "refund", "refund_undo"]);

/**
 * IN = stock received today (reason "stock_in"). OUT = net units that left for orders today
 * (a rejected/cancelled/refunded item comes back, so it does not count as out). LEFT = on hand now.
 * Only items that moved today are listed, A-Z within their FOOD / DRINK / OTHER section.
 */
export function stockDayRows(products: StockProductLike[], movements: StockMovementLike[]): StockDayRow[] {
  const byId = new Map<number, { inToday: number; outToday: number }>();
  for (const m of movements) {
    const row = byId.get(m.productId) || byId.set(m.productId, { inToday: 0, outToday: 0 }).get(m.productId)!;
    if (m.reason === "stock_in" && m.delta > 0) row.inToday += m.delta;
    else if (OUT_REASONS.has(m.reason)) row.outToday -= m.delta; // sale delta is negative, returns positive
  }
  const rows = products
    .map((p) => ({ name: p.name, kind: receiptKind({ productId: p.id, category: p.category, station: p.station, isService: p.isService, isPackage: p.isPackage }), left: p.stock ?? 0, ...(byId.get(p.id) || { inToday: 0, outToday: 0 }) }))
    .filter((r) => r.inToday > 0 || r.outToday > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return groupByKind(rows, (r) => r.kind).flatMap((section) => section.items);
}

export interface StockDaySection { kind: MenuKind; rows: StockDayRow[]; totalIn: number; totalOut: number }

/** The stock slip split FOOD / DRINK / OTHER, each section with its total in and total out. */
export function stockDaySections(rows: StockDayRow[]): StockDaySection[] {
  return groupByKind(rows, (r) => r.kind ?? "other").map((section) => ({
    kind: section.kind,
    rows: section.items,
    totalIn: section.items.reduce((sum, r) => sum + r.inToday, 0),
    totalOut: section.items.reduce((sum, r) => sum + r.outToday, 0),
  }));
}

/**
 * Counter Accept prints at once: tapping Accept on a pending app/QR item fires this event on the
 * same screen, and the counter auto-print card claims + prints immediately instead of waiting for
 * its next poll. Accept on another phone/browser still lands via the poll (seconds). Exactly-once
 * stays with the server claim (printed_at), so an immediate claim racing the poll cannot double-print.
 */
export const ACCEPT_PRINT_EVENT = "rw:item-accepted-print";
export function shouldPrintOnItemStatus(status: string): boolean {
  return status === "accepted";
}

/**
 * Coalescing runner for claim checks: a trigger while one is already running queues exactly one
 * re-run (the just-accepted item may not have been in the running claim), never a pile-up.
 */
export function createCoalescedRunner(run: (force: boolean) => Promise<void>): (force?: boolean) => void {
  let running = false;
  let queued: boolean | null = null;
  const trigger = (force = false) => {
    if (running) { queued = queued || force; return; }
    running = true;
    void (async () => {
      try { await run(force); } catch { /* run reports its own errors */ }
      running = false;
      if (queued !== null) { const next = queued; queued = null; trigger(next); }
    })();
  };
  return trigger;
}

/** Staff-facing auto-print error: one short line, never raw SQL/params on the counter screen. */
export function shortPrintError(message: unknown): string {
  const text = String((message as any)?.message || message || "").replace(/^\d{3}:\s*/, "").trim();
  if (/failed query|UPDATE pos_ticket_items|params:/i.test(text)) return "server claim failed — update/redeploy needed";
  const first = text.split("\n")[0].slice(0, 120);
  return first || "check failed";
}
