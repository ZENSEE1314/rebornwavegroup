import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hardLiquorReport, isHardLiquor, type LiquorLine } from "./hardLiquor";

const line = (over: Partial<LiquorLine>): LiquorLine => ({ name: "Chivas Regal 12", category: "Drinks", qty: 1, revenue: 1_500_000, day: "2026-12-26", ...over });

describe("what counts as hard liquor", () => {
  it("counts a spirits category whatever the name", () => assert.equal(isHardLiquor({ name: "House Special", category: "Spirits" }), true));
  it("counts a brand name under a neutral category", () => assert.equal(isHardLiquor({ name: "Hennessy VSOP", category: "Drinks" }), true));
  it("counts spirit words and Chinese names", () => {
    assert.equal(isHardLiquor({ name: "Single Malt Whisky", category: "Bar" }), true);
    assert.equal(isHardLiquor({ name: "茅台白酒", category: "酒水" }), true);
    assert.equal(isHardLiquor({ name: "Jinro Soju", category: "Drinks" }), true);
  });
  it("never counts beer, wine, sake or cocktails", () => {
    assert.equal(isHardLiquor({ name: "Heineken Beer PINT 330ml", category: "Beer" }), false);
    assert.equal(isHardLiquor({ name: "Red Wine Bottle", category: "Wine" }), false);
    assert.equal(isHardLiquor({ name: "Whisky Sour Cocktail", category: "Cocktails" }), false);
    assert.equal(isHardLiquor({ name: "Junmai Sake", category: "Sake" }), false);
  });
});

describe("hard liquor report", () => {
  const report = hardLiquorReport([
    line({ qty: 2, revenue: 3_000_000, day: "2026-12-26" }),
    line({ name: "Chivas Regal 12 (free)", qty: 1, revenue: 0, day: "2026-12-20" }),
    line({ name: "Absolut Vodka", category: "Spirits", qty: 3, revenue: 2_400_000, day: "2026-11-15" }),
    line({ name: "Heineken Beer PINT 330ml", category: "Beer", qty: 24, revenue: 480_000, day: "2026-12-26" }),
  ], "2026-12-26");
  it("totals all time by item, free units included, beer left out", () => {
    assert.equal(report.allTime.qty, 6);
    assert.equal(report.allTime.revenue, 5_400_000);
    assert.deepEqual(report.allTime.items.map((i) => [i.name, i.qty]), [["Chivas Regal 12", 3], ["Absolut Vodka", 3]]);
  });
  it("splits this month and today", () => {
    assert.equal(report.thisMonth.qty, 3);
    assert.equal(report.today.qty, 2);
    assert.equal(report.today.revenue, 3_000_000);
  });
});
