import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { summariseStock } from "./stockSummary";

const move = (delta: number, reason: string, note = "") => ({ productId: 1, delta, reason, note });
const of = (moves: ReturnType<typeof move>[], lost: { productId: number; units: number }[] = []) => summariseStock(moves, lost).get(1);

describe("stock sold, damaged and removed", () => {
  it("should take a removed bill line and a cancelled bill off the sold number", () => {
    assert.equal(of([move(-10, "sale"), move(2, "adjustment", "Removed item #4"), move(3, "order_cancel")])?.sold, 5);
  });

  it("should count broken, expired and spilled stock as damaged", () => {
    assert.equal(of([move(-2, "adjustment", "Damaged / broken: fell"), move(-1, "adjustment", "Expired"), move(-3, "adjustment", "Spilled")])?.damaged, 6);
  });

  it("should count staff use and a lower count as removed", () => {
    assert.equal(of([move(-4, "adjustment", "Staff / free use"), move(-1, "adjustment", "Count changed 9 → 8")])?.removed, 5);
  });

  it("should leave out resets and deliveries that were deleted", () => {
    assert.equal(of([move(-500, "adjustment", "Main-admin reset: stock set to 0"), move(-24, "adjustment", "Delivery removed: x")]), undefined);
  });

  it("should move units lost on a bill from sold to damaged", () => {
    assert.deepEqual(of([move(-10, "sale")], [{ productId: 1, units: 2 }]), { sold: 8, damaged: 2, removed: 0 });
  });
});
