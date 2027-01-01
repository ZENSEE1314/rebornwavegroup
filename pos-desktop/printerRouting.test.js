const assert = require("node:assert/strict");
const test = require("node:test");
const { chooseCounterPrinter } = require("./printerRouting");
const wifi = "192.168.1.108";
test("bill counter: wifi default skipped, USB picked", () => {
  const r = chooseCounterPrinter([{ name: "MP-80 192.168.1.108", isDefault: true }, { name: "POS-80 USB" }], "", wifi);
  assert.equal(r.name, "POS-80 USB");
});
test("bill counter: saved wifi name blocked", () => {
  assert.match(chooseCounterPrinter([{ name: "POS-80" }], "HF-LPT230", wifi).error, /Wi-Fi/);
});
test("bill counter: only wifi printer = error, no fallback", () => {
  assert.match(chooseCounterPrinter([{ name: "Printer 192.168.1.108", isDefault: true }], "", wifi).error, /blocked/);
});
test("bill counter: normal default kept", () => {
  assert.equal(chooseCounterPrinter([{ name: "XP-80", isDefault: true }, { name: "Other" }], "", wifi).name, "XP-80");
});
