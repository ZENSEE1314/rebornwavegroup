import { describe, expect, test } from "bun:test";
import { bulkFreeDrinkPlan, cleanBulkProductIds, cleanFreeChoices, freeAllowance, freeDrinkConfig, parseFreeDrinkIds, withFreeIdsPicked } from "./freeDrinks";

describe("free drinks with a bottle", () => {
  test("allowance scales with bottles ordered", () => {
    expect(freeAllowance(4, 1)).toBe(4);
    expect(freeAllowance(4, 2)).toBe(8);
    expect(freeAllowance(0, 3)).toBe(0);
    expect(freeAllowance(999, 1)).toBe(50);
  });

  test("mixing is allowed and duplicates merge", () => {
    const r = cleanFreeChoices(
      [{ productId: 10, qty: 2 }, { productId: 11, qty: 1 }, { productId: 10, qty: 1 }],
      [10, 11, 12],
      4,
    );
    expect(r.error).toBeUndefined();
    expect(r.total).toBe(4);
    expect(r.choices).toEqual([{ productId: 10, qty: 3 }, { productId: 11, qty: 1 }]);
  });

  test("any split mixes: 1 + 2 + 1 across three drinks", () => {
    const r = cleanFreeChoices(
      [{ productId: 10, qty: 1 }, { productId: 11, qty: 2 }, { productId: 12, qty: 1 }],
      [10, 11, 12],
      4,
    );
    expect(r.error).toBeUndefined();
    expect(r.total).toBe(4);
    expect(r.choices).toEqual([
      { productId: 10, qty: 1 },
      { productId: 11, qty: 2 },
      { productId: 12, qty: 1 },
    ]);
  });

  test("select all adds every id once, keeping what was already picked", () => {
    expect(withFreeIdsPicked([11], [10, 11, 12])).toEqual([11, 10, 12]);
    expect(withFreeIdsPicked([], [10, 10, 0, -1])).toEqual([10]);
    expect(withFreeIdsPicked([10, 11], [])).toEqual([10, 11]);
  });

  test("fewer or none is fine", () => {
    expect(cleanFreeChoices([{ productId: 10, qty: 1 }], [10], 4).total).toBe(1);
    expect(cleanFreeChoices([], [10], 4)).toEqual({ choices: [], total: 0 });
    expect(cleanFreeChoices(undefined, [10], 4)).toEqual({ choices: [], total: 0 });
  });

  test("over the allowance is refused", () => {
    const r = cleanFreeChoices([{ productId: 10, qty: 3 }, { productId: 11, qty: 2 }], [10, 11], 4);
    expect(r.error).toBe("over-allowance");
    expect(r.total).toBe(5);
  });

  test("a drink the admin did not allow is refused", () => {
    expect(cleanFreeChoices([{ productId: 99, qty: 1 }], [10, 11], 4).error).toBe("not-allowed");
    // No allowance configured at all: any pick is over.
    expect(cleanFreeChoices([{ productId: 10, qty: 1 }], [10], 0).error).toBe("over-allowance");
  });

  test("junk quantities are dropped, ids parse from stored JSON", () => {
    expect(cleanFreeChoices([{ productId: 10, qty: 0 }, { productId: 10, qty: -2 }, { productId: "x", qty: 1 }], [10], 4))
      .toEqual({ choices: [], total: 0 });
    expect(parseFreeDrinkIds("[10, 11, 10, 0, -1]")).toEqual([10, 11]);
    expect(parseFreeDrinkIds("not json")).toEqual([]);
    expect(parseFreeDrinkIds(null)).toEqual([]);
  });

  test("admin config: qty without items (or items without qty) means off; self is removed", () => {
    expect(freeDrinkConfig(4, [10, 11])).toEqual({ freeDrinkQty: 4, freeDrinkItemIds: "[10,11]" });
    expect(freeDrinkConfig(4, [])).toEqual({ freeDrinkQty: 0, freeDrinkItemIds: null });
    expect(freeDrinkConfig(0, [10])).toEqual({ freeDrinkQty: 0, freeDrinkItemIds: null });
    expect(freeDrinkConfig(4, [10, 7], 7)).toEqual({ freeDrinkQty: 4, freeDrinkItemIds: "[10]" });
  });

  test("bulk apply: same setting to many bottles, self removed from choices", () => {
    const plan = bulkFreeDrinkPlan([1, 2, 2, 0, -3], 4, [10, 11, 1]);
    expect(plan.invalidIds).toEqual([]);
    expect(plan.updates).toEqual([
      { productId: 1, freeDrinkQty: 4, freeDrinkItemIds: "[10,11]" },
      { productId: 2, freeDrinkQty: 4, freeDrinkItemIds: "[10,11,1]" },
    ]);
    expect(cleanBulkProductIds("nope")).toEqual([]);
  });

  test("bulk apply: qty 0 turns free drinks off for all selected", () => {
    expect(bulkFreeDrinkPlan([1, 2], 0, [10]).updates).toEqual([
      { productId: 1, freeDrinkQty: 0, freeDrinkItemIds: null },
      { productId: 2, freeDrinkQty: 0, freeDrinkItemIds: null },
    ]);
  });

  test("bulk apply: a product whose only choice is itself is invalid, others still planned", () => {
    const plan = bulkFreeDrinkPlan([10, 2], 4, [10]);
    expect(plan.invalidIds).toEqual([10]);
    expect(plan.updates).toEqual([{ productId: 2, freeDrinkQty: 4, freeDrinkItemIds: "[10]" }]);
  });
});
