// The service fee bonus is not part of the salary: it is paid on the 5th of the month after the pay period has ended.
// A period is named as in shared/payPeriod.ts (start day 1: "2026-11" = November; start day 16: "2026-11" = 16 Oct to 15 Nov).
import { clampStartDay, periodOf, type PeriodClock } from "./payPeriod";

export const BONUS_PAY_DAY = 5;
export const BONUS_REMINDER_HOUR = 9;

const isoDay = (year: number, monthIndex: number, day: number) => new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
const labelOf = (year: number, monthIndex: number) => isoDay(year, monthIndex, 1).slice(0, 7);

/** The day the bonus of a period is paid: the 5th of the month after the period's last day. */
export function bonusDueDate(label: string, startDay: number): string {
  const { to } = periodOf(label, startDay);
  const [year, month, day] = to.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1, day - 1));
  return isoDay(lastDay.getUTCFullYear(), lastDay.getUTCMonth() + 1, BONUS_PAY_DAY);
}

/** The period whose bonus is due in the month of `clock` (its last day fell in the month before). */
export function bonusPeriodDue(clock: PeriodClock, startDay: number): string {
  const start = clampStartDay(startDay);
  const lastDay = start === 1 ? isoDay(clock.year, clock.month - 1, 0) : isoDay(clock.year, clock.month - 2, start - 1);
  const [year, month, day] = lastDay.split("-").map(Number);
  return start > 1 && day >= start ? labelOf(year, month) : labelOf(year, month - 1);
}

/** Whether to remind the admins now: the 5th has come (morning) or passed this month, and this period has not been reminded yet. */
export function isBonusReminderDue(clock: PeriodClock & { hour: number }, startDay: number, lastRemindedLabel: string | null): boolean {
  if (lastRemindedLabel === bonusPeriodDue(clock, startDay)) return false;
  if (clock.day < BONUS_PAY_DAY) return false;
  return clock.day > BONUS_PAY_DAY || clock.hour >= BONUS_REMINDER_HOUR;
}
