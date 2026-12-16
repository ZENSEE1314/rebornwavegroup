import test from "node:test";
import assert from "node:assert/strict";
import { bonusDueDate, bonusPeriodDue, isBonusReminderDue } from "./bonusPay";

test("calendar month: November's bonus is paid on 5 December", () => {
  assert.equal(bonusDueDate("2026-11", 1), "2026-12-05");
});

test("December's bonus is paid on 5 January of the next year", () => {
  assert.equal(bonusDueDate("2026-12", 1), "2027-01-05");
});

test("pay period 16th to 15th: the period ending 15 Nov pays its bonus on 5 December", () => {
  assert.equal(bonusDueDate("2026-11", 16), "2026-12-05");
});

test("the period due on 5 January is the one that ended in December", () => {
  assert.equal(bonusPeriodDue({ year: 2027, month: 1, day: 5 }, 1), "2026-12");
  assert.equal(bonusPeriodDue({ year: 2026, month: 12, day: 5 }, 16), "2026-11");
});

test("the due period and its date agree", () => {
  for (const startDay of [1, 16, 25]) {
    for (const month of [1, 6, 12]) {
      const label = bonusPeriodDue({ year: 2027, month, day: 5 }, startDay);
      assert.equal(bonusDueDate(label, startDay), `2027-${String(month).padStart(2, "0")}-05`);
    }
  }
});

test("no reminder before the 5th or before 9 am, one on the 5th, none twice", () => {
  assert.equal(isBonusReminderDue({ year: 2027, month: 1, day: 4, hour: 12 }, 1, null), false);
  assert.equal(isBonusReminderDue({ year: 2027, month: 1, day: 5, hour: 8 }, 1, null), false);
  assert.equal(isBonusReminderDue({ year: 2027, month: 1, day: 5, hour: 9 }, 1, null), true);
  assert.equal(isBonusReminderDue({ year: 2027, month: 1, day: 9, hour: 3 }, 1, null), true);
  assert.equal(isBonusReminderDue({ year: 2027, month: 1, day: 5, hour: 9 }, 1, "2026-12"), false);
});
