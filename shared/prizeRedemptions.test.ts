import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { mergeRedemptionQueue, redemptionSourceOf } from "./prizeRedemptions";

const names = (id: string) => ({ u1: "Indah Pirawan", u2: "Budi" } as Record<string, string>)[id] || "Member";

describe("prize redemption queue", () => {
  it("puts Puzzle & Telur winners in the same queue as Lucky Spin, labelled by source", () => {
    const rows = mergeRedemptionQueue(
      [{ id: 5, userId: "u1", prizeLabel: "Free can of beer", createdAt: "2026-12-27T10:00:00Z" }],
      [{ id: 9, userId: "u2", prizeName: "Heineken beer pint", createdAt: "2026-12-26T12:00:00Z" }],
      names,
    );
    assert.deepEqual(rows.map((r) => [r.key, r.source, r.prizeLabel, r.memberName]), [
      ["spin-5", "spin", "Free can of beer", "Indah Pirawan"],
      ["puzzle-9", "puzzle", "Heineken beer pint", "Budi"],
    ]);
  });

  it("keeps same-numbered rows from both games apart and newest first", () => {
    const rows = mergeRedemptionQueue(
      [{ id: 7, userId: "u1", prizeLabel: "Spin prize", createdAt: "2026-12-26T09:00:00Z" }],
      [{ id: 7, userId: "u1", prizeName: "Puzzle prize", createdAt: "2026-12-27T09:00:00Z" }],
      names,
    );
    assert.deepEqual(rows.map((r) => r.key), ["puzzle-7", "spin-7"]);
  });

  it("routes approve/reject taps to the right table, defaulting to the old spin flow", () => {
    assert.equal(redemptionSourceOf("puzzle"), "puzzle");
    assert.equal(redemptionSourceOf("event"), "puzzle");
    assert.equal(redemptionSourceOf("spin"), "spin");
    assert.equal(redemptionSourceOf(undefined), "spin");
    assert.equal(redemptionSourceOf("anything-else"), "spin");
  });
});
