import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { costOfSoldUnits } from "./soldCost.ts";

describe("cost of the units on the bills", () => {
  it("should not grow when a sale was taken back and rung up again", () => {
    assert.equal(costOfSoldUnits([{ qty: 24, cost: 20000 }, { qty: 24, cost: 20000 }], 24), 480000);
  });

  it("should use the average when the units came from deliveries at two prices", () => {
    assert.equal(costOfSoldUnits([{ qty: 1, cost: 10 }, { qty: 1, cost: 30 }], 2), 40);
  });

  it("should be nothing when no sale was recorded", () => {
    assert.equal(costOfSoldUnits([], 5), 0);
  });
});
