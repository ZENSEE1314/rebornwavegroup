import assert from "node:assert/strict";
import test from "node:test";

// Phone app bridge must never count as silent Wi-Fi printing (false "printed", no paper,
// dockets stolen from counter PC). Only Windows desktop bridge may claim/test.
test("canPrintSilently: phone bridge false, desktop true", async () => {
  (globalThis as any).window = { ReactNativeWebView: { postMessage: () => {} }, addEventListener: () => {}, setInterval: () => 0, clearInterval: () => {} };
  (globalThis as any).location = { hostname: "rebornwave.group" };
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  const { canPrintSilently, printKitchen, printReceipt, printBill, lastPrintError } = await import("./receipt.ts");
  assert.equal(canPrintSilently(), false);
  assert.equal(await printKitchen({ orderNo: "TEST", items: [] } as any), false);
  assert.match(lastPrintError(), /counter PC/);
  const targets: string[] = []; const htmls: string[] = [];
  (globalThis as any).window.rebornDesktop = { printerRouting: 3, printHtml: async (_h: string, target: string) => { htmls.push(_h); targets.push(target); return { ok: true, printer: target, version: "1.3.0" }; } };
  assert.equal(canPrintSilently(), true);
  assert.equal(await printKitchen({ orderNo: "TEST", items: [] } as any, undefined, { target: "wifi" }), true);
  await printReceipt({ orderNo: "B1", items: [], total: 1 } as any, {} as any);
  await printBill({ orderNo: "B1", tableNumber: "Ko aming", salesStaffName: "Felix", subtotal: 300000, serviceFee: 15000, serviceFeePercent: 5, total: 315000, items: [{ name: "HEINEKEN Beer PINT 330ml", qty: 16, price: 18750, lineTotal: 300000 }] } as any, {} as any);
  const bill = htmls[htmls.length - 1];
  assert.match(bill, /receipt-logo\.svg/); // logo on top even with no saved logo
  assert.match(bill, /@media print \{ @page \{ margin:0; \} \}/); // prior design exact: no forced page size
  assert.equal(bill.split("HEINEKEN").length - 1, 1); // item once, not duplicated side-by-side
  assert.match(bill, /RP 300,000/); assert.match(bill, /RP 315,000/);
  assert.deepEqual(targets, ["wifi", "counter", "counter"]); // bill/receipt counter only
  (globalThis as any).window.rebornDesktop = { printerRouting: 2, printHtml: async (_h: string, target: string) => { htmls.push(_h); targets.push(target); return { ok: true }; } };
  assert.equal(await printBill({ orderNo: "B2", items: [], total: 1 } as any, {} as any), false); // old app: bill blocked, never Wi-Fi
  assert.match(lastPrintError(), /v1\.3\.1/);
  assert.deepEqual(targets, ["wifi", "counter", "counter"]);
});
