import { test } from "node:test";
import assert from "node:assert/strict";
import { printClaimedOrders, printRetryDelayMs, stockDayRows, type ClaimedOrder } from "./orderTicket.ts";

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

test("retry wait grows then caps at a minute", () => {
  assert.equal(printRetryDelayMs(0), 0);
  assert.equal(printRetryDelayMs(1), 15_000);
  assert.equal(printRetryDelayMs(2), 30_000);
  assert.equal(printRetryDelayMs(5), 60_000);
});

test("stock slip: in today, net out today, left — only items that moved", () => {
  const rows = stockDayRows(
    [
      { id: 1, name: "Bintang Beer", stock: 40 },
      { id: 2, name: "Heineken Beer", stock: 7 },
      { id: 3, name: "Cola", stock: 24 },
    ],
    [
      { productId: 1, delta: 24, reason: "stock_in" },
      { productId: 1, delta: -10, reason: "sale" },
      { productId: 1, delta: 2, reason: "order_reject" }, // came back: not out
      { productId: 2, delta: -5, reason: "sale" },
      { productId: 2, delta: -3, reason: "adjustment" }, // count correction: not an order out
      { productId: 3, delta: 12, reason: "stock_in" },
    ],
  );
  assert.deepEqual(rows, [
    { name: "Bintang Beer", left: 40, inToday: 24, outToday: 8 },
    { name: "Cola", left: 24, inToday: 12, outToday: 0 },
    { name: "Heineken Beer", left: 7, inToday: 0, outToday: 5 },
  ]);
});
