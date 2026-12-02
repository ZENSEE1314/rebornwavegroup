import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { payableItemsOf, splitPaidSuffix } from "./receiptLogic.ts";

const NOTE = "Receipt from MITRA RAYA (2026-12-01): 2 × Gula, 1 × Beras · cash";

describe("a receipt that was paid at once", () => {
  it("should not take the way it was paid into the last item's name", () => {
    assert.deepEqual(payableItemsOf({ kind: "stock", note: NOTE }, null).map((line) => line.name), ["Gula", "Beras"]);
  });

  it("should keep the way it was paid so it can be put back", () => {
    assert.equal(splitPaidSuffix(NOTE).suffix, " · cash");
  });
});
