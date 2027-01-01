import assert from "node:assert/strict";
import test from "node:test";

// Phone app bridge must never count as silent Wi-Fi printing (false "printed", no paper,
// dockets stolen from counter PC). Only Windows desktop bridge may claim/test.
test("canPrintSilently: phone bridge false, desktop true", async () => {
  (globalThis as any).window = { ReactNativeWebView: { postMessage: () => {} }, addEventListener: () => {}, setInterval: () => 0, clearInterval: () => {} };
  (globalThis as any).location = { hostname: "rebornwave.group" };
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  const { canPrintSilently, printKitchen, lastPrintError } = await import("./receipt.ts");
  assert.equal(canPrintSilently(), false);
  assert.equal(await printKitchen({ orderNo: "TEST", items: [] } as any), false);
  assert.match(lastPrintError(), /counter PC/);
  (globalThis as any).window.rebornDesktop = { printHtml: async () => ({ ok: true }) };
  assert.equal(canPrintSilently(), true);
  assert.equal(await printKitchen({ orderNo: "TEST", items: [] } as any), true);
});
