import test from "node:test";
import assert from "node:assert/strict";
import { isChristmasSeason } from "./christmas";

test("should be on during December", () => {
  assert.equal(isChristmasSeason(new Date(2026, 11, 1)), true);
});

test("should be on in the first days of January", () => {
  assert.equal(isChristmasSeason(new Date(2027, 0, 6)), true);
});

test("should be off after 6 January", () => {
  assert.equal(isChristmasSeason(new Date(2027, 0, 7)), false);
});

test("should be off in November", () => {
  assert.equal(isChristmasSeason(new Date(2026, 10, 30)), false);
});
