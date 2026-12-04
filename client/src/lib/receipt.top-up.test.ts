import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
let printed = "";
(globalThis as any).window = { rebornDesktop: { printHtml: (html: string) => { printed = html; } }, addEventListener: () => {}, setInterval: () => 0, clearInterval: () => {} };
const { loadTranslations } = await import("./i18n");
await loadTranslations("staff");
const { printReceipt } = await import("./receipt");

const ORDER = {
  orderNo: "TMX63SNK0", memberName: "Candy Heng", subtotal: "0", total: "0", paymentMethod: "split", paymentReference: "633617636552",
  paymentSplit: JSON.stringify([{ method: "card", amount: 43_000_000 }, { method: "cash", amount: 7_000_000 }]), cashReceived: "7000000", changeGiven: "0",
  topupCash: "50000000", topupCredit: "25000000", paidAt: "2026-12-02T12:30:00Z", receiptSeq: 1, receiptDay: "2026-12-02", items: [],
};
const textOf = (html: string) => html.slice(html.indexOf("<body>")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const print = (order: object) => { printReceipt(order as any, {}); if (process.env.RECEIPT_OUT) writeFileSync(process.env.RECEIPT_OUT, printed); return textOf(printed); };

describe("receipt of a top-up", () => {
  it("should list the promo package as an item", () => {
    assert.match(print(ORDER), /1× Promo Package RP.50.000.000 \+ RP.25.000.000 RP.50.000.000/i);
  });

  it("should count the top-up in the total", () => {
    assert.match(print(ORDER), /TOTAL RP.50.000.000/);
  });

  it("should add no top-up item to an ordinary bill", () => {
    assert.doesNotMatch(print({ ...ORDER, topupCash: "0", topupCredit: "0" }), /Promo Package|top-up/i);
  });
});
