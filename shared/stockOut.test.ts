import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyOut, summarizeOut } from "./stockOut";

test("sales and bill edits are sold; rejects, cancels, refunds and removed lines come back", () => {
  assert.deepEqual(classifyOut({ productId: 1, delta: -2, reason: "sale", note: "Ticket T1" }), { kind: "sold", qty: 2, why: "" });
  assert.deepEqual(classifyOut({ productId: 1, delta: -1, reason: "adjustment", note: "Edit item #5" }), { kind: "sold", qty: 1, why: "" });
  assert.deepEqual(classifyOut({ productId: 1, delta: 3, reason: "adjustment", note: "Removed item #9" }), { kind: "returned", qty: 3, why: "" });
  assert.equal(classifyOut({ productId: 1, delta: 1, reason: "order_reject" })?.kind, "returned");
  assert.equal(classifyOut({ productId: 1, delta: 5, reason: "stock_in" }), null);
});
test("stock taken out by hand is removed, with its reason", () => {
  assert.deepEqual(classifyOut({ productId: 1, delta: -4, reason: "adjustment", note: "Damaged / broken: fell" }), { kind: "removed", qty: 4, why: "Damaged / broken" });
  assert.equal(classifyOut({ productId: 1, delta: -1, reason: "adjustment", note: "" })?.why, "Other");
});
test("summary: net sold + removed, value at cost, biggest first", () => {
  const products = new Map([[1, { name: "Beer", category: "Drinks", cost: 100 }], [2, { name: "Nuts", category: "Snack", cost: 10 }]]);
  const { rows, totals } = summarizeOut([
    { productId: 1, delta: -5, reason: "sale" }, { productId: 1, delta: 1, reason: "refund" }, { productId: 1, delta: -2, reason: "adjustment", note: "Expired" },
    { productId: 2, delta: -1, reason: "sale" }, { productId: 2, delta: 9, reason: "stock_in" },
  ], products);
  assert.equal(rows[0].name, "Beer");
  assert.equal(rows[0].netSold, 4); assert.equal(rows[0].removed, 2); assert.equal(rows[0].total, 6); assert.equal(rows[0].value, 600);
  assert.deepEqual(totals, { sold: 5, removed: 2, total: 7, value: 610 });
});

test("Inventory has the Stock out report with a date range, backed by the stock-out route", async () => {
  const { readFileSync } = await import("node:fs");
  const admin = readFileSync(new URL("../client/src/pages/reborn-admin.tsx", import.meta.url), "utf8");
  const server = readFileSync(new URL("../server/rebornGame.ts", import.meta.url), "utf8");
  assert.match(admin, /\{canChange && <StockOutReport \/>\}/);
  assert.match(server, /\/api\/reborn\/admin\/inventory\/stock-out/);
});
