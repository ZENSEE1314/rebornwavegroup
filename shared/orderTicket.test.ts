import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPrintCopies, formatReceiptDateTime, groupByKind, printClaimedOrders, printOrderCopies, printRetryDelayMs, receiptKind, stockDayRows, stockDaySections, type ClaimedOrder } from "./orderTicket.ts";

const order = (orderId: number, itemIds: number[]): ClaimedOrder => ({
  orderId, orderNo: `RW-${orderId}`, tableNumber: "5",
  items: itemIds.map((id) => ({ id, name: `Item ${id}`, qty: 1, station: "bar" })),
});

test("every claimed docket prints once, in order", async () => {
  const seen: number[] = [];
  const run = await printClaimedOrders([order(1, [11, 12]), order(2, [21])], async (o) => { seen.push(o.orderId); return true; });
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(run.printedItemIds, [11, 12, 21]);
  assert.deepEqual(run.failedItemIds, []);
});

test("a printer failure stops the run and hands the rest back, nothing lost", async () => {
  const run = await printClaimedOrders([order(1, [11]), order(2, [21]), order(3, [31, 32])], async (o) => o.orderId !== 2);
  assert.deepEqual(run.printedItemIds, [11]);
  assert.deepEqual(run.failedItemIds, [21, 31, 32]);
});

test("a throwing printer counts as a failure, not a crash", async () => {
  const run = await printClaimedOrders([order(1, [11])], async () => { throw new Error("printer offline"); });
  assert.deepEqual(run.failedItemIds, [11]);
});

test("copies: 2 by default, adjustable 1-3, junk falls back to 2", () => {
  assert.equal(cleanPrintCopies(undefined), 2);
  assert.equal(cleanPrintCopies("2"), 2);
  assert.equal(cleanPrintCopies(1), 1);
  assert.equal(cleanPrintCopies(3), 3);
  assert.equal(cleanPrintCopies(9), 3);
  assert.equal(cleanPrintCopies(0), 2);
  assert.equal(cleanPrintCopies("x"), 2);
});

test("a confirmed order prints copy 1 then copy 2, no press needed", async () => {
  const seen: string[] = [];
  const ok = await printOrderCopies(order(1, [11]), 2, async (o, copy, total) => { seen.push(`${o.orderId}:${copy}/${total}`); return true; });
  assert.equal(ok, true);
  assert.deepEqual(seen, ["1:1/2", "1:2/2"]);
});

test("copy 2 failing fails the docket so both copies retry together", async () => {
  const seen: number[] = [];
  const ok = await printOrderCopies(order(1, [11]), 2, async (_o, copy) => { seen.push(copy); return copy === 1; });
  assert.equal(ok, false);
  assert.deepEqual(seen, [1, 2]);
  // Through the claim run, that failure hands the items back for the retry.
  const run = await printClaimedOrders([order(1, [11]), order(2, [21])], (o) => printOrderCopies(o, 2, async (_x, copy) => !(o.orderId === 1 && copy === 2)));
  assert.deepEqual(run.printedItemIds, []);
  assert.deepEqual(run.failedItemIds, [11, 21]);
});

test("retry wait grows then caps at a minute", () => {
  assert.equal(printRetryDelayMs(0), 0);
  assert.equal(printRetryDelayMs(1), 15_000);
  assert.equal(printRetryDelayMs(2), 30_000);
  assert.equal(printRetryDelayMs(5), 60_000);
});

test("stock slip: in today, net out today, left — only items that moved", () => {
  const rows = stockDayRows(
    [
      { id: 1, name: "Bintang Beer", stock: 40, category: "Beer" },
      { id: 2, name: "Heineken Beer", stock: 7, category: "Beer" },
      { id: 3, name: "Cola", stock: 24, category: "Drinks" },
      { id: 4, name: "Fried Rice", stock: 9, category: "Food" },
    ],
    [
      { productId: 1, delta: 24, reason: "stock_in" },
      { productId: 1, delta: -10, reason: "sale" },
      { productId: 1, delta: 2, reason: "order_reject" }, // came back: not out
      { productId: 2, delta: -5, reason: "sale" },
      { productId: 2, delta: -3, reason: "adjustment" }, // count correction: not an order out
      { productId: 3, delta: 12, reason: "stock_in" },
      { productId: 4, delta: -6, reason: "sale" },
    ],
  );
  // FOOD section first, then DRINK, A-Z inside each section.
  assert.deepEqual(rows, [
    { name: "Fried Rice", kind: "food", left: 9, inToday: 0, outToday: 6 },
    { name: "Bintang Beer", kind: "drink", left: 40, inToday: 24, outToday: 8 },
    { name: "Cola", kind: "drink", left: 24, inToday: 12, outToday: 0 },
    { name: "Heineken Beer", kind: "drink", left: 7, inToday: 0, outToday: 5 },
  ]);
  assert.deepEqual(stockDaySections(rows).map((s) => [s.kind, s.totalIn, s.totalOut]), [["food", 0, 6], ["drink", 36, 13]]);
});

test("receipt kind: bar is drink, kitchen/dessert is food, service/package/no product is other", () => {
  assert.equal(receiptKind({ productId: 1, category: "Beer", station: "bar" }), "drink");
  assert.equal(receiptKind({ productId: 2, category: "Food", station: "kitchen" }), "food");
  assert.equal(receiptKind({ productId: 3, category: "Dessert", station: "dessert" }), "food");
  assert.equal(receiptKind({ productId: 4, category: "Beer", station: "bar", isService: true }), "other");
  assert.equal(receiptKind({ productId: 5, category: "Packages", isPackage: true }), "other");
  assert.equal(receiptKind({ productId: null, station: "kitchen" }), "other"); // custom line, no product
  // A bundle ("6 beers") is classified by its own category/station, not the base item.
  assert.equal(receiptKind({ productId: 6, category: "Beer Bucket", station: "bar" }), "drink");
  assert.equal(receiptKind({ productId: 7, category: "Food Platter", station: "kitchen" }), "food");
  // Category alone (no station override) and station-only older payloads still split.
  assert.equal(receiptKind({ productId: 8, category: "Cocktails" }), "drink");
  assert.equal(receiptKind({ station: "bar" }), "drink");
  assert.equal(receiptKind({}), "other");
});

test("grouping: food only, drink only, mixed with other — empty sections hidden, nothing dropped", () => {
  const line = (name: string, kind: "food" | "drink" | "other") => ({ name, kind });
  assert.deepEqual(groupByKind([line("Rice", "food")], (i) => i.kind).map((s) => s.kind), ["food"]);
  assert.deepEqual(groupByKind([line("Beer", "drink")], (i) => i.kind).map((s) => s.kind), ["drink"]);
  const mixed = [line("Beer", "drink"), line("Rice", "food"), line("Corkage", "other"), line("Cola", "drink")];
  const sections = groupByKind(mixed, (i) => i.kind);
  assert.deepEqual(sections.map((s) => [s.kind, s.items.map((i) => i.name)]), [
    ["food", ["Rice"]],
    ["drink", ["Beer", "Cola"]],
    ["other", ["Corkage"]],
  ]);
  assert.equal(sections.flatMap((s) => s.items).length, mixed.length);
});

test("receipt date + time is always Batam time (WIB), whatever the device timezone", () => {
  // 10:46 UTC = 17:46 in Batam the same day; 17:05 UTC is already 00:05 next day in Batam.
  assert.equal(formatReceiptDateTime("2026-12-27T10:46:00.000Z"), "Sun 27 Dec 2026, 17:46 WIB");
  assert.equal(formatReceiptDateTime("2026-12-27T17:05:00.000Z"), "Mon 28 Dec 2026, 00:05 WIB");
  assert.equal(formatReceiptDateTime("not-a-date"), "");
  assert.equal(formatReceiptDateTime(null), "");
  assert.equal(formatReceiptDateTime(undefined), "");
});

test("ready/served items still claim a docket; pending/rejected/old backlog do not", async () => {
  const { isClaimableItem, AUTO_PRINT_WINDOW_MS } = await import("./orderTicket.ts");
  const now = Date.parse("2026-12-27T18:31:00+07:00");
  assert.equal(isClaimableItem("accepted", now - 60_000, now), true);
  assert.equal(isClaimableItem("ready", now - 60_000, now), true);
  assert.equal(isClaimableItem("served", now - 60_000, now), true);
  assert.equal(isClaimableItem("pending", now - 60_000, now), false);
  assert.equal(isClaimableItem("rejected", now - 60_000, now), false);
  assert.equal(isClaimableItem("lost", now - 60_000, now), false);
  assert.equal(isClaimableItem("served", now - AUTO_PRINT_WINDOW_MS - 1, now), false);
});

test("counter Accept triggers an immediate print; other statuses do not", async () => {
  const { shouldPrintOnItemStatus, ACCEPT_PRINT_EVENT } = await import("./orderTicket.ts");
  assert.equal(shouldPrintOnItemStatus("accepted"), true);
  for (const s of ["pending", "ready", "served", "rejected", "lost"]) assert.equal(shouldPrintOnItemStatus(s), false);
  assert.ok(ACCEPT_PRINT_EVENT.length > 0);
});

test("accept during a running claim queues exactly one re-run, force wins", async () => {
  const { createCoalescedRunner } = await import("./orderTicket.ts");
  const runs: boolean[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const trigger = createCoalescedRunner(async (force) => { runs.push(force); if (runs.length === 1) await gate; });
  trigger(); trigger(true); trigger(); trigger(true);
  release();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(runs, [false, true]);
  trigger();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(runs, [false, true, false]);
});

test("diagnostic error is short, no raw SQL shown to staff", async () => {
  const { shortPrintError } = await import("./orderTicket.ts");
  assert.equal(shortPrintError("Failed query: UPDATE pos_ticket_items i SET printed_at=now() params: 1,all,all"), "server claim failed — update/redeploy needed");
  assert.equal(shortPrintError("500: printer offline"), "printer offline");
  assert.equal(shortPrintError(""), "check failed");
});
