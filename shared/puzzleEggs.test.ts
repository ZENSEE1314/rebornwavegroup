import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import {
  DEFAULT_EGG_CONFIG, cleanPieceCount, readPieces, MAX_PET_LEVEL, addPiece, cleanEggConfig, eggTierFor, emptyPieces, expFor, expForLevel,
  hatchAtFor, levelCurve, levelOf, pickPrize, slotFromRoll, spendOf,
} from "./puzzleEggs";

const cfg = DEFAULT_EGG_CONFIG;

describe("eggTierFor", () => {
  it("should give no egg below the minimum spend", () => {
    assert.equal(eggTierFor(99_999, cfg), null);
  });

  it("should give a bronze egg from the minimum up to 500k", () => {
    assert.equal(eggTierFor(100_000, cfg), "bronze");
    assert.equal(eggTierFor(500_000, cfg), "bronze");
  });

  it("should give a silver egg above 500k up to 1 million", () => {
    assert.equal(eggTierFor(500_001, cfg), "silver");
    assert.equal(eggTierFor(1_000_000, cfg), "silver");
  });

  it("should give a gold egg from just over 1 million to under 5 million", () => {
    assert.equal(eggTierFor(1_000_001, cfg), "gold");
    assert.equal(eggTierFor(4_999_999, cfg), "gold");
  });

  it("should give a rainbow egg from 5 million", () => {
    assert.equal(eggTierFor(5_000_000, cfg), "rainbow");
  });

  it("should give no egg when the feature is off", () => {
    assert.equal(eggTierFor(2_000_000, { ...cfg, on: false }), null);
  });
});

describe("expFor", () => {
  it("should give 1 EXP for every 1000 spent", () => {
    assert.equal(expFor(500_000, cfg), 500);
  });

  it("should leave out the part below 1000", () => {
    assert.equal(expFor(1_999, cfg), 1);
  });

  it("should give no EXP when the feature is off", () => {
    assert.equal(expFor(500_000, { ...cfg, on: false }), 0);
  });
});

describe("spendOf", () => {
  it("should take the discount off the subtotal", () => {
    assert.equal(spendOf({ subtotal: 600_000, discount: 100_000 }), 500_000);
  });

  it("should never go below zero", () => {
    assert.equal(spendOf({ subtotal: 10, discount: 50 }), 0);
  });
});

describe("levelCurve", () => {
  it("should start level 1 at zero and level 2 at the base", () => {
    const curve = levelCurve(cfg);
    assert.equal(curve[1], 0);
    assert.equal(curve[2], 500);
  });

  it("should keep rising to level 99", () => {
    const curve = levelCurve(cfg);
    for (let level = 2; level <= MAX_PET_LEVEL; level++) assert.ok(curve[level] > curve[level - 1]);
  });

  it("should add a bigger step with each level", () => {
    const curve = levelCurve(cfg);
    assert.equal(curve[3] - curve[2], 550);
    assert.equal(curve[4] - curve[3], 600);
  });

  it("should use an exact list where the admin typed one", () => {
    const curve = levelCurve({ ...cfg, levelList: [100, 250] });
    assert.equal(curve[2], 100);
    assert.equal(curve[3], 250);
  });

  it("should keep rising even when the typed list does not", () => {
    const curve = levelCurve({ ...cfg, levelList: [100, 50] });
    assert.equal(curve[3], 101);
  });
});

describe("levelOf", () => {
  const curve = levelCurve(cfg);

  it("should be level 1 with no EXP", () => {
    assert.equal(levelOf(0, curve).level, 1);
  });

  it("should reach level 2 exactly at the base", () => {
    assert.equal(levelOf(500, curve).level, 2);
    assert.equal(levelOf(499, curve).level, 1);
  });

  it("should stop at level 99", () => {
    assert.equal(levelOf(1e12, curve).level, MAX_PET_LEVEL);
    assert.equal(levelOf(1e12, curve).nextAt, null);
  });

  it("should report progress inside a level", () => {
    assert.equal(levelOf(775, curve).progress, 0.5);
  });

  it("should not break on a negative number", () => {
    assert.equal(levelOf(-5, curve).level, 1);
  });
});

describe("expForLevel", () => {
  it("should be the EXP where that level starts", () => {
    const curve = levelCurve(cfg);
    assert.equal(levelOf(expForLevel(40, curve), curve).level, 40);
  });

  it("should keep a typed level inside 1..99", () => {
    const curve = levelCurve(cfg);
    assert.equal(expForLevel(500, curve), curve[MAX_PET_LEVEL]);
    assert.equal(expForLevel(0, curve), 0);
  });
});

describe("hatchAtFor", () => {
  it("should hatch a bronze egg 2 hours later and a rainbow egg 24 hours later", () => {
    const start = new Date("2026-11-30T10:00:00Z");
    assert.equal(hatchAtFor("bronze", start, cfg).toISOString(), "2026-11-30T12:00:00.000Z");
    assert.equal(hatchAtFor("rainbow", start, cfg).toISOString(), "2026-12-01T10:00:00.000Z");
  });
});

describe("pickPrize", () => {
  const prizes = [
    { id: 1, weight: 90, left: null },
    { id: 2, weight: 10, left: null },
  ];

  it("should pick by weight", () => {
    assert.equal(pickPrize(prizes, 0.5)?.id, 1);
    assert.equal(pickPrize(prizes, 0.95)?.id, 2);
  });

  it("should never pick a prize that has none left", () => {
    const gone = [{ id: 1, weight: 90, left: 0 }, { id: 2, weight: 10, left: 3 }];
    assert.equal(pickPrize(gone, 0.1)?.id, 2);
  });

  it("should never pick a prize with zero weight", () => {
    assert.equal(pickPrize([{ id: 1, weight: 0, left: null }, { id: 2, weight: 5, left: null }], 0)?.id, 2);
  });

  it("should give nothing when no prize is open", () => {
    assert.equal(pickPrize([], 0.3), null);
  });
});

describe("addPiece", () => {
  it("should count a first piece as new", () => {
    const result = addPiece(emptyPieces(), 2);
    assert.deepEqual(result.pieces, [0, 0, 1, 0]);
    assert.equal(result.isNew, true);
    assert.equal(result.wins, 0);
  });

  it("should win the prize when the fourth different piece arrives", () => {
    const result = addPiece([1, 1, 1, 0], 3);
    assert.equal(result.wins, 1);
    assert.deepEqual(result.pieces, [0, 0, 0, 0]);
  });

  it("should keep a repeat piece for the next copy", () => {
    const result = addPiece([2, 1, 1, 0], 3);
    assert.equal(result.wins, 1);
    assert.deepEqual(result.pieces, [1, 0, 0, 0]);
  });

  it("should not call a repeat piece new", () => {
    assert.equal(addPiece([1, 0, 0, 0], 0).isNew, false);
  });

  it("should win twice when two full sets are held", () => {
    const result = addPiece([2, 2, 2, 1], 3);
    assert.equal(result.wins, 2);
  });
});

describe("slotFromRoll", () => {
  it("should map a roll onto the four slots", () => {
    assert.equal(slotFromRoll(0), 0);
    assert.equal(slotFromRoll(0.26), 1);
    assert.equal(slotFromRoll(0.999), 3);
  });
});

describe("cleanEggConfig", () => {
  it("should fall back to the defaults for nothing", () => {
    assert.deepEqual(cleanEggConfig(undefined), DEFAULT_EGG_CONFIG);
  });

  it("should keep the amounts in order", () => {
    const cleaned = cleanEggConfig({ minSpend: 200_000, bronzeMax: 100, silverMax: 50, rainbowFrom: 10 });
    assert.ok(cleaned.bronzeMax >= cleaned.minSpend);
    assert.ok(cleaned.silverMax >= cleaned.bronzeMax);
    assert.ok(cleaned.rainbowFrom > cleaned.silverMax);
  });

  it("should leave staff bills off unless switched on", () => {
    assert.equal(cleanEggConfig({}).staffBills, false);
    assert.equal(cleanEggConfig({ staffBills: true }).staffBills, true);
  });

  it("should stay on when the saved value says nothing about it", () => {
    assert.equal(cleanEggConfig({}).on, true);
    assert.equal(cleanEggConfig({ on: false }).on, false);
  });

  it("should drop junk from the level list", () => {
    assert.deepEqual(cleanEggConfig({ levelList: [100, "x", -5, 300] }).levelList, [100, 300]);
  });
});

describe("puzzles with more pieces", () => {
  it("should win a 6-piece puzzle only when all six are held", () => {
    assert.equal(addPiece([1, 1, 1, 1, 1, 0], 4, 6).wins, 0);
    assert.equal(addPiece([1, 1, 1, 1, 1, 0], 5, 6).wins, 1);
  });

  it("should pick a slot inside the piece count", () => {
    assert.equal(slotFromRoll(0.999, 9), 8);
  });

  it("should fall back to 4 pieces for an unknown count", () => {
    assert.equal(cleanPieceCount(7), 4);
    assert.equal(cleanPieceCount(12), 12);
  });

  it("should read the old four columns when no list is saved", () => {
    assert.deepEqual(readPieces(null, [1, 0, 2, 0], 6), [1, 0, 2, 0, 0, 0]);
  });

  it("should prefer the saved list over the old columns", () => {
    assert.deepEqual(readPieces("[0,3,0,0,1,0]", [9, 9, 9, 9], 6), [0, 3, 0, 0, 1, 0]);
  });
});
