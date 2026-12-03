import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { toUnits, unitsOfPack } from "./boxUnits";

describe("receipt lines counted in single units", () => {
  it("should turn boxes and the price of a box into units and the price of one", () => {
    assert.deepEqual(toUnits(5, 24, 130000), { qty: 120, unitCost: 5416.67 });
  });

  it("should leave a line counted by the piece as it is", () => {
    assert.deepEqual(toUnits(264, 1, 18541.67), { qty: 264, unitCost: 18541.67 });
  });

  it("should know how many units a pack item stands for", () => {
    assert.equal(unitsOfPack({ bundleItemId: 46, bundleQty: 24 }), 24);
  });

  it("should treat an ordinary item as no pack", () => {
    assert.equal(unitsOfPack({ bundleItemId: null, bundleQty: null }), 0);
  });
});
