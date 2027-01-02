const assert = require("node:assert/strict");
const test = require("node:test");
const { chooseCounterPrinter } = require("./printerRouting");
const wifi = "192.168.1.108";
test("bill counter: wifi default skipped, USB picked", () => {
  const r = chooseCounterPrinter([{ name: "MP-80 192.168.1.108", isDefault: true }, { name: "POS-80 USB" }], "", wifi);
  assert.equal(r.name, "POS-80 USB");
});
test("bill counter: saved wifi name auto-picks USB, never wifi", () => {
  const r = chooseCounterPrinter([{ name: "POS-80" }], "HF-LPT230", wifi);
  assert.equal(r.name, "POS-80"); assert.match(r.warning, /Wi-Fi/);
});
test("bill counter: only wifi printer = error, no fallback", () => {
  assert.match(chooseCounterPrinter([{ name: "Printer 192.168.1.108", isDefault: true }], "", wifi).error, /blocked/);
});
test("bill counter: normal default kept", () => {
  assert.equal(chooseCounterPrinter([{ name: "XP-80", isDefault: true }, { name: "Other" }], "", wifi).name, "XP-80");
});
test("stale saved name auto-picks E11 main, not dead-block", () => {
  const r = chooseCounterPrinter([{ name: "E11-N32-PAR-2510" }, { name: "HF-LPT230 192.168.1.108", isDefault: true }], "Old POS Printer", wifi);
  assert.equal(r.name, "E11-N32-PAR-2510"); assert.match(r.warning, /auto-picked/);
});
test("renamed copy suffix matches saved", () => {
  assert.equal(chooseCounterPrinter([{ name: "E11-N32 (Copy 1)" }], "E11-N32", wifi).name, "E11-N32 (Copy 1)");
});
test("saved wifi auto-picks USB instead of error", () => {
  assert.equal(chooseCounterPrinter([{ name: "E11-N32" }], "HF-LPT230", wifi).name, "E11-N32");
});
