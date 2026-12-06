import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cashEffectOf, drawerAmount, drawerDifference, expectedCash } from "./drawerCount";

describe("cash drawer count", () => {
  it("should count a cash bill with the cash kept as member credits", () => {
    assert.equal(cashEffectOf({ paymentMethod: "cash", total: "90000", topupCash: "10000" }), 100000);
  });
  it("should leave package credit out of a cash bill", () => {
    assert.equal(cashEffectOf({ paymentMethod: "cash", total: "90000", packageCreditUsed: "40000" }), 50000);
  });
  it("should take cash handed out against a card from the drawer", () => {
    assert.equal(cashEffectOf({ paymentMethod: "card", total: "100000", extraMoney: "200000" }), -200000);
  });
  it("should count only the cash part of a split bill", () => {
    const split = JSON.stringify([{ method: "card", amount: 43000 }, { method: "cash", amount: 7000 }]);
    assert.equal(cashEffectOf({ paymentMethod: "split", total: "50000", paymentSplit: split }), 7000);
  });
  it("should count nothing for a bill paid with RP credits", () => {
    assert.equal(cashEffectOf({ paymentMethod: "credits", total: "50000" }), 0);
  });
  it("should work out the cash that should be in the drawer", () => {
    assert.equal(expectedCash({ opening: 500000, cashSales: 300000, cashRefunds: 50000, cashAdded: 20000, cashTakenOut: 100000 }), 670000);
  });
  it("should show missing money as a difference below zero", () => {
    assert.equal(drawerDifference(660000, 670000), -10000);
  });
  it("should not read an empty box as zero", () => {
    assert.equal(drawerAmount(""), null);
  });
  it("should refuse a negative amount", () => {
    assert.equal(drawerAmount(-1), null);
  });
});
