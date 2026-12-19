// A check-in after the shift's start is late: the staff member says why (the check-in itself is never blocked).
import { lateArrivals, type Shift } from "./serviceBonus";

export const MIN_LATE_REASON_CHARS = 3;
export const MAX_LATE_REASON_CHARS = 300;

/** The venue's wall clock at `at`, "YYYY-MM-DD HH:mm". */
export const wallClockAt = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(at);

/** Minutes late for a check-in against the day's shift; 0 when on time, early, or there is no shift. */
export function lateMinutesAt(shift: Shift | undefined, checkInAt: Date, timeZone: string): number {
  if (!shift?.startTime) return 0;
  return lateArrivals([shift], [wallClockAt(checkInAt, timeZone)])[0]?.minutes ?? 0;
}

/** The reason as it is saved, or null when it is too short to say anything. */
export function cleanLateReason(raw: unknown): string | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LATE_REASON_CHARS);
  return text.length >= MIN_LATE_REASON_CHARS ? text : null;
}
