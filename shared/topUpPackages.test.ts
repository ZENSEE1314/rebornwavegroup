import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanTopUpPackages } from "./topUpPackages";

describe("top-up packages", () => {
  it("should keep paid and bonus as whole amounts, biggest first", () => {
    assert.deepEqual(cleanTopUpPackages([{ paid: "10000000", bonus: "1000000" }, { paid: 50_000_000, bonus: 25_000_000 }]), [{ paid: 50_000_000, bonus: 25_000_000 }, { paid: 10_000_000, bonus: 1_000_000 }]);
  });
  it("should drop entries with nothing paid and repeats", () => {
    assert.deepEqual(cleanTopUpPackages([{ paid: 0, bonus: 5 }, { paid: 10, bonus: -1 }, { paid: 10, bonus: 0 }]), [{ paid: 10, bonus: 0 }]);
  });
  it("should read anything that is not a list as no packages", () => {
    assert.deepEqual(cleanTopUpPackages("oops"), []);
  });
});
