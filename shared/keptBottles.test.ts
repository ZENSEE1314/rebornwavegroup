import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { keptBottleTotals } from "./keptBottles";

describe("kept bottle totals", () => {
  it("adds up every drink being held, most bottles first", () => {
    const totals = keptBottleTotals([
      { name: "carlsberg", type: "beer", quantity: 3, status: "kept" },
      { name: "Heineken", type: "beer", quantity: 6, status: "kept" },
      { name: "Heineken", type: "beer", quantity: 4, status: "kept" },
      { name: "carlsberg", type: "beer", quantity: 2, status: "kept" },
    ]);
    assert.equal(totals.total, 15);
    assert.equal(totals.keeps, 4);
    assert.deepEqual(totals.byDrink, [
      { name: "Heineken", type: "beer", quantity: 10, keeps: 2 },
      { name: "carlsberg", type: "beer", quantity: 5, keeps: 2 },
    ]);
  });

  it("counts the same drink keyed in differently as one drink", () => {
    const totals = keptBottleTotals([
      { name: "  Carlsberg ", type: "beer", quantity: 3 },
      { name: "carlsberg", type: "beer", quantity: 1 },
      { name: "Heineken  Beer", type: "beer", quantity: 2 },
      { name: "heineken beer", type: "beer", quantity: 2 },
    ]);
    assert.deepEqual(totals.byDrink, [
      { name: "Carlsberg", type: "beer", quantity: 4, keeps: 2 },
      { name: "Heineken Beer", type: "beer", quantity: 4, keeps: 2 },
    ]);
  });

  it("keeps different types of the same name apart", () => {
    const totals = keptBottleTotals([
      { name: "House Red", type: "wine", quantity: 1 },
      { name: "House Red", type: "other", quantity: 2 },
    ]);
    assert.equal(totals.byDrink.length, 2);
    assert.equal(totals.total, 3);
  });

  it("ignores bottles no longer kept and empty quantities", () => {
    const totals = keptBottleTotals([
      { name: "Heineken", type: "beer", quantity: 5, status: "collected" },
      { name: "Heineken", type: "beer", quantity: 5, status: "expired" },
      { name: "Heineken", type: "beer", quantity: 0, status: "kept" },
      { name: "Heineken", type: "beer", quantity: 2, status: "kept" },
    ]);
    assert.deepEqual(totals, {
      total: 2,
      keeps: 1,
      byDrink: [{ name: "Heineken", type: "beer", quantity: 2, keeps: 1 }],
    });
  });

  it("is empty when nothing is kept", () => {
    assert.deepEqual(keptBottleTotals([]), { total: 0, keeps: 0, byDrink: [] });
    assert.deepEqual(keptBottleTotals(null), { total: 0, keeps: 0, byDrink: [] });
    assert.deepEqual(keptBottleTotals(undefined), { total: 0, keeps: 0, byDrink: [] });
  });
});
