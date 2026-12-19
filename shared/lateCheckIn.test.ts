import test from "node:test";
import assert from "node:assert/strict";
import { cleanLateReason, lateMinutesAt } from "./lateCheckIn";

const shift = { date: "2026-12-20", startTime: "18:00", endTime: "02:00" };
const WIB = "Asia/Jakarta";

test("a check-in 20 minutes after the start is 20 minutes late", () => {
  assert.equal(lateMinutesAt(shift, new Date("2026-12-20T11:20:00Z"), WIB), 20);
});

test("a check-in on time or early is not late", () => {
  assert.equal(lateMinutesAt(shift, new Date("2026-12-20T11:00:00Z"), WIB), 0);
  assert.equal(lateMinutesAt(shift, new Date("2026-12-20T10:30:00Z"), WIB), 0);
});

test("no shift means nobody is late", () => {
  assert.equal(lateMinutesAt(undefined, new Date("2026-12-20T14:00:00Z"), WIB), 0);
});

test("the reason is tidied and a too short one is refused", () => {
  assert.equal(cleanLateReason("  Motor   broke down "), "Motor broke down");
  assert.equal(cleanLateReason("ok"), null);
  assert.equal(cleanLateReason(undefined), null);
});
