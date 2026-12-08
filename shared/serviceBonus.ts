// The monthly service fee bonus (the "Monthly service fee bonus" clause of the letter): a share of the month's revenue, less lost and damaged items,
// divided equally among the staff who qualify. MC / leave days and late arrivals come off a person's share unless the admin excuses them.

/** The share of each period's revenue that goes into the pool. */
export const SERVICE_BONUS_PERCENT = 5;
/** The MC / leave day, and the late arrival, of the period that takes the whole bonus away. */
export const SERVICE_BONUS_DAY_LOSES_ALL = 3;
export const SERVICE_BONUS_LATE_LOSES_ALL = 3;

const DEFAULT_SHIFT_HOURS = 8;
const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_MINUTES = 24 * HOUR_MINUTES;
/** A check-in this long before or after a shift's start belongs to that shift. */
const EARLIEST_CHECK_IN_MINUTES = 6 * HOUR_MINUTES;
const LATEST_CHECK_IN_MINUTES = 12 * HOUR_MINUTES;

export interface Shift { date: string; startTime: string; endTime: string }
export interface Late { date: string; minutes: number; hours: number; shiftHours: number }
export type BonusItemKind = "day" | "late" | "absent";
export interface BonusItem { key: string; kind: BonusItemKind; date: string; type?: string; minutes?: number; hours?: number; amount: number; isExcused: boolean }

const minutesOf = (clock: string) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * HOUR_MINUTES + minutes;
};
const wallMinutes = (date: string, clock: string) => Date.parse(`${date}T00:00:00Z`) / MINUTE_MS + minutesOf(clock);

/** The length of a shift in hours; it may pass midnight. */
export function shiftHoursOf(startTime: string, endTime: string): number {
  const length = (minutesOf(endTime) - minutesOf(startTime) + DAY_MINUTES) % DAY_MINUTES;
  return length > 0 ? length / HOUR_MINUTES : DEFAULT_SHIFT_HOURS;
}

/** The late arrivals: for each shift the first check-in near its start. `checkIns` are the venue's own wall clock, "YYYY-MM-DD HH:mm". A part of an hour counts as a full hour. */
export function lateArrivals(shifts: Shift[], checkIns: string[]): Late[] {
  const arrivals = checkIns.map((text) => wallMinutes(text.slice(0, 10), text.slice(11, 16))).sort((a, b) => a - b);
  return shifts.flatMap((shift) => {
    const start = wallMinutes(shift.date, shift.startTime);
    const first = arrivals.find((at) => at >= start - EARLIEST_CHECK_IN_MINUTES && at <= start + LATEST_CHECK_IN_MINUTES);
    if (first === undefined || first <= start) return [];
    const minutes = first - start;
    return [{ date: shift.date, minutes, hours: Math.ceil(minutes / HOUR_MINUTES), shiftHours: shiftHoursOf(shift.startTime, shift.endTime) }];
  });
}

export interface BonusPerson {
  userId: string;
  /** Takes part in the bonus at all (set by the admin). */
  isMember: boolean;
  /** The admin took this period's bonus away (warnings, complaints, breach of rules…). */
  isForfeited: boolean;
  /** One day of pay; 0 when unknown. */
  dayPay: number;
  leaveDays: { date: string; type: string }[];
  lates: Late[];
  absentDates: string[];
}

export interface PersonBonus { isMember: boolean; isForfeited: boolean; isLostAll: boolean; items: BonusItem[]; share: number; deduction: number; amount: number }

/** What a person's days and late arrivals take off, and whether they lose the whole bonus. Excused items count for nothing. */
export function bonusItems(person: BonusPerson, excused: ReadonlySet<string>): { items: BonusItem[]; isLostAll: boolean; deduction: number } {
  const item = (kind: BonusItemKind, date: string, amount: number, extra: Partial<BonusItem> = {}): BonusItem => {
    const key = `${person.userId}|${kind}|${date}`;
    return { key, kind, date, amount, isExcused: excused.has(key), ...extra };
  };
  const items = [
    ...person.leaveDays.map((day) => item("day", day.date, person.dayPay, { type: day.type })),
    ...person.lates.map((late) => item("late", late.date, (person.dayPay / late.shiftHours) * late.hours, { minutes: late.minutes, hours: late.hours })),
    ...person.absentDates.map((date) => item("absent", date, 0)),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const counted = items.filter((x) => !x.isExcused);
  const countOf = (kind: BonusItemKind) => counted.filter((x) => x.kind === kind).length;
  const isLostAll = person.isForfeited || countOf("absent") > 0 || countOf("day") >= SERVICE_BONUS_DAY_LOSES_ALL || countOf("late") >= SERVICE_BONUS_LATE_LOSES_ALL;
  return { items, isLostAll, deduction: counted.reduce((total, x) => total + x.amount, 0) };
}

export interface BonusResult { pool: number; qualified: number; share: number; people: Map<string, PersonBonus> }

export function serviceBonus(input: { revenue: number; losses: number; people: BonusPerson[]; excused: ReadonlySet<string>; round: (value: number) => number }): BonusResult {
  const { round } = input;
  const pool = round(Math.max(0, (input.revenue * SERVICE_BONUS_PERCENT) / 100 - input.losses));
  const worked = input.people.map((person) => ({ person, ...bonusItems(person, input.excused) }));
  const qualified = worked.filter((x) => x.person.isMember && !x.isLostAll).length;
  const share = qualified > 0 ? round(pool / qualified) : 0;
  const people = new Map(worked.map(({ person, items, isLostAll, deduction }) => {
    const isPaid = person.isMember && !isLostAll;
    const taken = isPaid ? Math.min(share, round(deduction)) : 0;
    return [person.userId, {
      isMember: person.isMember, isForfeited: person.isForfeited, isLostAll,
      items: items.map((x) => ({ ...x, amount: round(x.amount) })),
      share: isPaid ? share : 0, deduction: taken, amount: isPaid ? round(share - taken) : 0,
    }] as const;
  }));
  return { pool, qualified, share, people };
}
