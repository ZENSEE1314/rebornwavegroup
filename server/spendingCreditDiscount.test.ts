import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { getTableName } from "drizzle-orm";

process.env.DATABASE_URL ||= "postgres://unused@127.0.0.1:1/unused"; // never connected: the reads are answered below
const { db } = await import("./db");
const { quoteBill } = await import("./memberPackages");

const BEER = { id: 1, packageKind: null, creditOk: true, bundleItemId: null, appDiscountOk: true, noDiscount: false, cost: "40000", price: "100000" };
const spendingCredit = (left: number) => ({ id: 1, kind: "credit", status: "active", creditLeft: String(left), creditTotal: String(left), fullPriceOnly: true, expiresAt: null, itemIds: null, perkPercent: "0", perkFrom: null });
const perk = { id: 2, kind: "credit", status: "used", creditLeft: "0", creditTotal: "0", fullPriceOnly: false, expiresAt: null, itemIds: null, perkPercent: "10", perkFrom: new Date(), perkUntil: null };

function holding(packages: object[]) {
  const answer = (rows: object[]) => Object.assign(Promise.resolve(rows), { orderBy: () => Promise.resolve(rows) });
  Object.defineProperty(db, "select", { configurable: true, value: () => ({ from: (table: any) => ({ where: () => answer(getTableName(table) === "pos_products" ? [BEER] : packages) }) }) });
}

const bill = (extra: object = {}) => quoteBill({ lines: [{ productId: 1, lineTotal: 1_000_000, qty: 10 }], manualDiscount: 0, userId: "m", usePackageCredit: true, serviceFeePercent: 0, taxPercent: 0, ...extra });

describe("spending credit gets no discount", () => {
  it("should ignore a typed discount when the spending credit pays the whole bill", async () => {
    holding([spendingCredit(25_000_000)]);
    const q = await bill({ manualDiscount: 200_000 });
    assert.deepEqual([q.discount, q.creditUse, q.due], [0, 1_000_000, 0]);
  });

  it("should discount only the part the spending credit does not pay", async () => {
    holding([spendingCredit(400_000), perk]);
    const q = await bill();
    assert.deepEqual([q.discount, q.creditUse, q.due], [60_000, 400_000, 540_000]);
  });

  it("should give no app-order discount on what the spending credit pays", async () => {
    holding([spendingCredit(25_000_000)]);
    const q = await bill({ lines: [{ productId: 1, lineTotal: 1_000_000, qty: 10, fromApp: true }], appPercent: 5 });
    assert.deepEqual([q.appDiscount, q.due], [0, 0]);
  });

  it("should keep the discounts when the spending credit is not used", async () => {
    holding([spendingCredit(25_000_000), perk]);
    const q = await bill({ usePackageCredit: false });
    assert.deepEqual([q.discount, q.due], [100_000, 900_000]);
  });

  it("should pay the whole bill to the last rupiah with service fee and tax", async () => {
    holding([spendingCredit(25_000_000)]);
    const q = await bill({ lines: [{ productId: 1, lineTotal: 100_005, qty: 1 }], serviceFeePercent: 5, taxPercent: 10 });
    assert.equal(q.due, 0);
  });

  it("should not use the spending credit on a staff price", async () => {
    holding([spendingCredit(25_000_000)]);
    const q = await bill({ staffHalf: true });
    assert.deepEqual([q.creditUse, q.due], [0, 500_000]);
  });
});
