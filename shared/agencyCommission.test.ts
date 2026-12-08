import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { agencyBase, cleanAgencyRates } from "./agencyCommission";

const line = (over = {}) => ({ name: "Beer", qty: 1, price: 100_000, lineTotal: 100_000, regularPrice: 100_000, isReferralOk: true, isPackage: false, ...over });

describe("agency commission", () => {
  it("should leave out promo-priced and no-commission items", () => {
    assert.equal(agencyBase([line(), line({ price: 80_000, lineTotal: 80_000 }), line({ isReferralOk: false })], 280_000, 0), 100_000);
  });

  it("should lower the base by the bill discount", () => {
    assert.equal(agencyBase([line()], 100_000, 10_000), 90_000);
  });

  it("should keep the default rates when nothing is saved", () => {
    assert.deepEqual(cleanAgencyRates(null), { agencyPercent: 15, bringerPercent: 5 });
  });
});
