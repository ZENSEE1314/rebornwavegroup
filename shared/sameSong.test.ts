import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { isSameSong } from "./sameSong";

describe("the same song asked for twice", () => {
  it("should be the same whatever the capitals and spaces", () => {
    assert.equal(isSameSong({ title: "Perfect ", artist: "Ed  Sheeran" }, { title: "perfect", artist: "ed sheeran" }), true);
  });

  it("should be a different song when another singer has the same title", () => {
    assert.equal(isSameSong({ title: "我不难过", artist: "孙燕姿" }, { title: "我不难过", artist: "周杰伦" }), false);
  });

  it("should treat a missing singer like an empty one", () => {
    assert.equal(isSameSong({ title: "Perfect", artist: null }, { title: "Perfect", artist: "" }), true);
  });
});
