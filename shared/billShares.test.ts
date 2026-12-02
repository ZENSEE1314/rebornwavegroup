import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { shareOut } from "./billShares";

describe("sharing a bill's money over its lines", () => {
  it("should share by what each line came to", () => {
    assert.deepEqual(shareOut([{ group: "a", weight: 300 }, { group: "a", weight: 100 }], new Map([["a", 40]])), [30, 10]);
  });

  it("should keep one bill's money off another bill", () => {
    assert.deepEqual(shareOut([{ group: "a", weight: 5 }, { group: "b", weight: 5 }], new Map([["b", 10]])), [0, 10]);
  });

  it("should split evenly when the lines came to nothing", () => {
    assert.deepEqual(shareOut([{ group: "a", weight: 0 }, { group: "a", weight: 0 }], new Map([["a", 8]])), [4, 4]);
  });
});
