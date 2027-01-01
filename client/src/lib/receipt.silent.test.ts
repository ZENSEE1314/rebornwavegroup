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
  const targets: string[] = [];
  (globalThis as any).window.rebornDesktop = { printHtml: async (_h: string, target: string) => { targets.push(target); return { ok: true }; } };
  assert.equal(canPrintSilently(), true);
  assert.equal(await printKitchen({ orderNo: "TEST", items: [] } as any, undefined, { target: "wifi" }), true);
  await printReceipt({ orderNo: "B1", items: [], total: 1 } as any, {} as any);
  await printBill({ orderNo: "B1", items: [], total: 1 } as any, {} as any);
  assert.deepEqual(targets, ["wifi", "counter", "counter"]); // bill/receipt counter only
});
