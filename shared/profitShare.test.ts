import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { percentOf, stockBoughtByKind } from "./profitShare";

const delivery = (category: string, units: number, unitCost: number | null) => ({ productId: 1, category, station: null, units, unitCost });

describe("percentages of revenue", () => {
  it("should give a part of the whole to one decimal", () => {
    assert.equal(percentOf(1, 3), 33.3);
  });

  it("should give nothing when there is no revenue", () => {
    assert.equal(percentOf(5, 0), null);
  });
});

describe("stock bought in the dates", () => {
  it("should split the cost into drinks and food", () => {
    assert.deepEqual(stockBoughtByKind([delivery("Beer", 10, 20000), delivery("Mains", 2, 5000)]), { food: 10000, drink: 200000, other: 0, total: 210000 });
  });

  it("should count a delivery with no price as nothing", () => {
    assert.equal(stockBoughtByKind([delivery("Beer", 10, null)]).total, 0);
  });
});
