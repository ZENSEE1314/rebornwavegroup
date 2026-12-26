import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { toUnits, unitsOfPack, enteredFromUnits, boxSuffix, parseBoxSuffix } from "./boxUnits";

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
  it("should show a saved box line as it was keyed in (14 boxes of 24 at 480,000)", () => {
    const note = `Receipt SL2026.12.00191 from CV Sinar Bintang Batam (2026-12-18)${boxSuffix(14, 24)}`;
    assert.deepEqual(parseBoxSuffix(note), { boxes: 14, unitsInOne: 24 });
    assert.deepEqual(enteredFromUnits({ units: 336, unitCost: 20000, note }), { qty: 14, unitsInOne: 24, unitCost: 480000 });
  });

  it("should rebuild an older flattened line only when the pack divides it exactly", () => {
    assert.deepEqual(enteredFromUnits({ units: 336, unitCost: 20000, unitsPerPack: 24, packPrice: 480000 }), { qty: 14, unitsInOne: 24, unitCost: 480000 });
    assert.deepEqual(enteredFromUnits({ units: 330, unitCost: 20000, unitsPerPack: 24, packPrice: 480000 }), { qty: 330, unitsInOne: 1, unitCost: 20000 });
    assert.deepEqual(enteredFromUnits({ units: 336, unitCost: 21000, unitsPerPack: 24, packPrice: 480000 }), { qty: 336, unitsInOne: 1, unitCost: 21000 });
  });

  it("should round-trip keyed-in boxes through units and back unchanged", () => {
    const units = toUnits(14, 24, 480000);
    assert.deepEqual(units, { qty: 336, unitCost: 20000 });
    assert.deepEqual(enteredFromUnits({ units: units.qty, unitCost: units.unitCost ?? null, note: `Receipt X${boxSuffix(14, 24)}` }), { qty: 14, unitsInOne: 24, unitCost: 480000 });
  });
});
