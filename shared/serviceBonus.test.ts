import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lateArrivals, serviceBonus, type BonusPerson, type Late } from "./serviceBonus";

const DAY_PAY = 3_000_000 / 26;
const person = (userId: string, over: Partial<BonusPerson> = {}): BonusPerson => ({ userId, isMember: true, isForfeited: false, dayPay: DAY_PAY, leaveDays: [], lates: [], absentDates: [], ...over });
const mc = (...dates: string[]) => dates.map((date) => ({ date, type: "mc" }));
const late = (date: string, hours = 1): Late => ({ date, hours, minutes: hours * 60, shiftHours: 8 });
const run = (people: BonusPerson[], excused: string[] = []) => serviceBonus({ revenue: 100_000_000, losses: 1_000_000, people, excused: new Set(excused), round: Math.round });

describe("service fee bonus", () => {
  it("should make the pool 5% of revenue less losses", () => {
    assert.equal(run([person("a")]).pool, 4_000_000);
  });

  it("should take one day of pay off for each MC day", () => {
    const result = run([person("a", { leaveDays: mc("2026-11-02", "2026-11-03") })]);
    assert.equal(result.people.get("a")!.amount, 4_000_000 - Math.round(DAY_PAY * 2));
  });

  it("should lose the whole bonus on the third MC day", () => {
    const result = run([person("a", { leaveDays: mc("2026-11-02", "2026-11-03", "2026-11-04") }), person("b")]);
    assert.equal(result.people.get("a")!.amount, 0);
  });

  it("should divide the pool among those who still qualify", () => {
    const result = run([person("a", { absentDates: ["2026-11-02"] }), person("b")]);
    assert.equal(result.share, 4_000_000);
  });

  it("should take the hourly rate off for each hour late", () => {
    const result = run([person("a", { lates: [late("2026-11-02", 2)] })]);
    assert.equal(result.people.get("a")!.deduction, Math.round((DAY_PAY / 8) * 2));
  });

  it("should lose the whole bonus on the third late arrival", () => {
    const result = run([person("a", { lates: [late("2026-11-02"), late("2026-11-03"), late("2026-11-04")] })]);
    assert.equal(result.people.get("a")!.isLostAll, true);
  });

  it("should count nothing for an item the admin excused", () => {
    const result = run([person("a", { lates: [late("2026-11-02")] })], ["a|late|2026-11-02"]);
    assert.equal(result.people.get("a")!.amount, 4_000_000);
  });

  it("should give nothing to someone who is not in the bonus", () => {
    const result = run([person("a", { isMember: false }), person("b")]);
    assert.equal(result.people.get("a")!.amount, 0);
  });
});

describe("late arrivals", () => {
  const shift = { date: "2026-11-02", startTime: "18:00", endTime: "02:00" };

  it("should count a part of an hour as a full hour", () => {
    assert.equal(lateArrivals([shift], ["2026-11-02 19:01"])[0].hours, 2);
  });

  it("should not count an on-time check-in", () => {
    assert.deepEqual(lateArrivals([shift], ["2026-11-02 18:00"]), []);
  });

  it("should find a check-in after midnight for a late evening shift", () => {
    assert.equal(lateArrivals([{ ...shift, startTime: "23:00" }], ["2026-11-03 00:30"])[0].minutes, 90);
  });
});
