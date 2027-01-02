import assert from "node:assert/strict";
import test from "node:test";
import { cleanNetworkPrinterIp, networkPrinterLabel } from "./networkPrinter.ts";

test("venue Wi-Fi printer address is accepted and labelled with the ESC/POS port", () => {
  assert.equal(cleanNetworkPrinterIp(" 192.168.1.79 "), "192.168.1.79");
  assert.equal(networkPrinterLabel("192.168.1.79"), "192.168.1.79:9100");
});

test("public or malformed printer addresses are refused", () => {
  assert.equal(cleanNetworkPrinterIp("8.8.8.8"), "");
  assert.equal(cleanNetworkPrinterIp("192.168.1.999"), "");
  assert.equal(cleanNetworkPrinterIp("printer.local"), "");
  assert.equal(networkPrinterLabel("8.8.8.8"), "192.168.1.108:9100");
});

test("placeholder text saved as counter IP sanitizes to blank (USB main)", () => {
  assert.equal(cleanNetworkPrinterIp("Blank for USB/default"), "");
  assert.equal(cleanNetworkPrinterIp("Leave blank for USB"), "");
});
