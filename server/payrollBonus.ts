// Gathers what the service fee bonus of a pay period needs (revenue, losses, MC / leave, late and absent days) and works it out (shared/serviceBonus.ts).
import { sql } from "drizzle-orm";
import { db } from "./db";
import { datesInRange } from "@shared/payrollLeave";
import { lateArrivals, serviceBonus, type BonusPerson } from "@shared/serviceBonus";

const HOURS_OF_AN_HOURLY_DAY = 8;
const MEMBER_ROLES = ["staff", "manager"];

export interface BonusSettings {
  /** Items the admin excused: "userId|kind|date". */
  excused: string[];
  /** Who takes part, where the admin chose something other than the default (staff and managers do). */
  members: Record<string, boolean>;
  /** Whole bonus taken away by the admin: "userId|month". */
  forfeited: string[];
}

export interface PayrollStaff { user_id: string; role: string; status: string; pay_type: string | null; base_salary: unknown; hourly_rate: unknown; needs_attendance: boolean }

const rowsOf = (result: any): any[] => result.rows || result;

/** A UTC moment as the venue's wall clock, "YYYY-MM-DD HH:mm". */
const wallClock = (utc: string, timeZone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(`${utc}Z`));

export async function payrollBonus(input: { month: string; from: string; to: string; companyId: number; staff: PayrollStaff[]; settings: BonusSettings; payDays: number; timeZone: string; venueDayOf: (column: any) => any; round: (value: number) => number }) {
  const { from, to, companyId } = input;
  const own = sql`(company_id=${companyId} OR company_id IS NULL)`;
  const paidDay = input.venueDayOf(sql`paid_at`);
  const lostDay = input.venueDayOf(sql`created_at`);
  const [revenueRows, lossRows, leaveRows, shiftRows, attendRows] = await Promise.all([
    db.execute(sql`SELECT COALESCE(sum(total::numeric),0) total FROM pos_tickets WHERE status='paid' AND ${paidDay}>=${from}::date AND ${paidDay}<${to}::date`),
    db.execute(sql`SELECT COALESCE(sum(amount::numeric),0) total FROM ledger_entries WHERE kind='expense' AND category='loss' AND ${lostDay}>=${from}::date AND ${lostDay}<${to}::date`),
    db.execute(sql`SELECT user_id,type,start_date,end_date FROM leave_requests WHERE status='approved' AND start_date<${to} AND end_date>=${from} AND ${own}`),
    db.execute(sql`SELECT user_id,shift_date,start_time,end_time FROM worker_shifts WHERE shift_date>=${from} AND shift_date<${to} AND ${own}`),
    db.execute(sql`SELECT user_id,work_date,to_char(check_in_at,'YYYY-MM-DD"T"HH24:MI:SS') at FROM staff_attendance WHERE work_date>=${from} AND work_date<=${to} AND check_in_at IS NOT NULL AND ${own}`),
  ]);
  // A shift of today may not have started yet, so only earlier days can count as absent.
  const today = wallClock(new Date().toISOString().slice(0, 19), input.timeZone).slice(0, 10);
  const revenue = Number(rowsOf(revenueRows)[0]?.total) || 0;
  const losses = Number(rowsOf(lossRows)[0]?.total) || 0;
  const people: BonusPerson[] = input.staff.filter((person) => person.status !== "resigned").map((person) => {
    const mine = (result: unknown) => rowsOf(result).filter((row) => row.user_id === person.user_id);
    const leaveDays = new Map<string, string>();
    for (const leave of mine(leaveRows)) for (const date of datesInRange(leave.start_date, leave.end_date, from, to)) leaveDays.set(date, leave.type);
    const shifts = person.needs_attendance === false ? [] : mine(shiftRows).filter((shift) => !leaveDays.has(shift.shift_date));
    const attended = new Set(mine(attendRows).map((row) => row.work_date));
    return {
      userId: person.user_id,
      isMember: input.settings.members[person.user_id] ?? MEMBER_ROLES.includes(person.role),
      isForfeited: input.settings.forfeited.includes(`${person.user_id}|${input.month}`),
      dayPay: person.pay_type === "hourly" ? Number(person.hourly_rate) * HOURS_OF_AN_HOURLY_DAY : Number(person.base_salary) / input.payDays,
      leaveDays: Array.from(leaveDays, ([date, type]) => ({ date, type })),
      lates: lateArrivals(shifts.map((s) => ({ date: s.shift_date, startTime: s.start_time, endTime: s.end_time })), mine(attendRows).map((row) => wallClock(row.at, input.timeZone))),
      absentDates: Array.from(new Set(shifts.map((s) => s.shift_date as string))).filter((date) => date < today && !attended.has(date)),
    };
  });
  return { revenue: input.round(revenue), losses: input.round(losses), ...serviceBonus({ revenue, losses, people, excused: new Set(input.settings.excused), round: input.round }) };
}
