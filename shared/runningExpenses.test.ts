import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { runningExpenses } from "./runningExpenses";

const line = (id: number, category: string, amount: number, extra: { kind?: string; refType?: string; refId?: string } = {}) => ({ id, kind: "expense", category, amount, createdAt: new Date(), ...extra });

describe("running expenses taken off the sales profit", () => {
  it("should put supplies under use items", () => {
    const spent = runningExpenses([line(1, "other", 50, { refType: "expense_upload" })], [{ id: 9, ledgerEntryId: 1, category: "supplies" }]);
    assert.equal(spent.useItem, 50);
  });

  it("should keep lost and damaged items apart from the other expenses", () => {
    const spent = runningExpenses([line(1, "loss", 30), line(2, "rental", 100)], []);
    assert.deepEqual([spent.lost, spent.total], [30, 100]);
  });

  it("should leave out stock bought, commission and refunds", () => {
    const spent = runningExpenses([line(1, "purchase", 5), line(2, "commission", 6), line(3, "refund", 7)], []);
    assert.equal(spent.total + spent.lost, 0);
  });

  it("should take the commission out of a payroll", () => {
    const spent = runningExpenses([line(1, "salary", 1000, { refType: "payroll", refId: "u:2026-11" })], [], new Map([["u:2026-11", 200]]));
    assert.equal(spent.salary, 800);
  });

  it("should take a voided upload off again", () => {
    const uploads = [{ id: 9, ledgerEntryId: 1, category: "water" }];
    const spent = runningExpenses([line(1, "utilities", 40, { refType: "expense_upload" }), line(2, "expense_reversal", 40, { kind: "income", refId: "9" })], uploads);
    assert.equal(spent.utilities, 0);
  });
});
