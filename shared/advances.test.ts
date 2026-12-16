import test from "node:test";
import assert from "node:assert/strict";
import { advancesOwed, coveredAdvances } from "./advances";

const open = [{ id: 3, amount: 200000 }, { id: 1, amount: 500000 }, { id: 2, amount: 100000 }];

test("a deduction that covers everything repays every advance", () => {
  assert.deepEqual(coveredAdvances(open, 800000), [1, 2, 3]);
});

test("a short deduction repays the oldest advances only, never part of one", () => {
  assert.deepEqual(coveredAdvances(open, 650000), [1, 2]);
  assert.deepEqual(coveredAdvances(open, 400000), []);
});

test("nothing is repaid with no deduction", () => {
  assert.deepEqual(coveredAdvances(open, 0), []);
});

test("the owed total adds up without rounding noise", () => {
  assert.equal(advancesOwed([{ id: 1, amount: 0.1 }, { id: 2, amount: 0.2 }]), 0.3);
  assert.equal(advancesOwed(open), 800000);
});
