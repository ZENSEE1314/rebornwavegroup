import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { toBoxGender } from "./singerGender";

describe("male and female singers on the song system", () => {
  it("should ask the box for its other group when a member opens male singers", () => {
    assert.equal(toBoxGender("m"), "f");
  });

  it("should ask the box for its other group when a member opens female singers", () => {
    assert.equal(toBoxGender("f"), "m");
  });

  it("should ask for everyone when no gender is given", () => {
    assert.equal(toBoxGender(undefined), "");
  });
});
