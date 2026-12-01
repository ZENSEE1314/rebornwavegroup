// Which festival the app is dressed for on a given day. Every date is worked out from the calendar
// itself (the Chinese and Islamic calendars come from Intl, Easter and Deepavali are calculated), so
// nothing has to be updated each year.

export type FestivalId =
  | "christmas" | "newyear" | "cny" | "cnylead" | "valentine" | "ramadan" | "eidfitr" | "eidadha"
  | "indonesia" | "singapore" | "malaysia" | "midautumn" | "dragonboat" | "deepavali" | "halloween" | "easter";

const DAY_MS = 86_400_000;
const NEW_YEAR_LAST_DAY = 3;
const CNY_FIRST_LEAD_DAY = 4;
const LANTERN_FESTIVAL_DAY = 15;
const SYNODIC_MONTH = 29.530588861;
const NEW_MOON_EPOCH_JD = 2451550.09766;
const UNIX_EPOCH_JD = 2440587.5;
const INDIA_UTC_OFFSET_MS = 5.5 * 3_600_000;
const COUNTRY_OF_CURRENCY: Record<string, string> = { IDR: "ID", SGD: "SG", MYR: "MY" };

interface LunarDate { month: string; day: number }

interface DayFacts {
  month: number;
  day: number;
  dayNumber: number;
  chinese: LunarDate;
  islamic: LunarDate;
  easterNumber: number;
  deepavaliNumber: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function lunarDate(calendar: string, date: Date): LunarDate {
  let formatter = formatters.get(calendar);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { timeZone: "UTC", month: "numeric", day: "numeric" });
    formatters.set(calendar, formatter);
  }
  const parts = formatter.formatToParts(date);
  return {
    month: parts.find((part) => part.type === "month")?.value ?? "",
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

const dayNumberOf = (year: number, month: number, day: number) => Math.round(Date.UTC(year, month - 1, day) / DAY_MS);

// Gregorian Easter Sunday (the "anonymous" algorithm).
function easterDayNumber(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return dayNumberOf(year, month, day);
}

// Deepavali falls on the new moon between mid-October and mid-November (mean new moon, good to a day).
function deepavaliDayNumber(year: number): number {
  const earliest = dayNumberOf(year, 10, 16);
  const latest = dayNumberOf(year, 11, 15);
  const firstGuess = Math.floor((year + 9.5 / 12 - 2000) * 12.3685);
  let found = earliest;
  for (let k = firstGuess - 2; k <= firstGuess + 2; k++) {
    const julianDay = NEW_MOON_EPOCH_JD + SYNODIC_MONTH * k;
    const day = Math.floor(((julianDay - UNIX_EPOCH_JD) * DAY_MS + INDIA_UTC_OFFSET_MS) / DAY_MS);
    if (day >= earliest && day <= latest) found = day;
  }
  return found;
}

function factsFor(date: Date): DayFacts {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12));
  return {
    month, day,
    dayNumber: dayNumberOf(year, month, day),
    chinese: lunarDate("chinese", noonUtc),
    islamic: lunarDate("islamic-umalqura", noonUtc),
    easterNumber: easterDayNumber(year),
    deepavaliNumber: deepavaliDayNumber(year),
  };
}

const between = (value: number, first: number, last: number) => value >= first && value <= last;

interface Rule { id: FestivalId; country?: string; isOn: (f: DayFacts) => boolean }

// The first rule that matches wins, so a short festival sits before the longer one it falls inside.
const RULES: Rule[] = [
  { id: "christmas", isOn: (f) => f.month === 12 },
  { id: "newyear", isOn: (f) => f.month === 1 && f.day <= NEW_YEAR_LAST_DAY },
  { id: "cny", isOn: (f) => f.chinese.month === "1" && f.chinese.day <= LANTERN_FESTIVAL_DAY && f.month <= 3 },
  { id: "valentine", isOn: (f) => f.month === 2 && between(f.day, 10, 14) },
  { id: "cnylead", isOn: (f) => f.month <= 3 && !(f.month === 1 && f.day < CNY_FIRST_LEAD_DAY) && (f.chinese.month === "12" || (f.chinese.month === "11" && f.month === 1)) },
  { id: "eidfitr", isOn: (f) => f.islamic.month === "10" && f.islamic.day <= 3 },
  { id: "ramadan", isOn: (f) => f.islamic.month === "9" },
  { id: "eidadha", isOn: (f) => f.islamic.month === "12" && between(f.islamic.day, 7, 12) },
  { id: "indonesia", country: "ID", isOn: (f) => f.month === 8 && between(f.day, 10, 17) },
  { id: "singapore", country: "SG", isOn: (f) => f.month === 8 && between(f.day, 2, 9) },
  { id: "malaysia", country: "MY", isOn: (f) => f.month === 8 && between(f.day, 24, 31) },
  { id: "midautumn", isOn: (f) => f.chinese.month === "8" && between(f.chinese.day, 10, 16) },
  { id: "dragonboat", isOn: (f) => f.chinese.month === "5" && f.chinese.day <= 6 },
  { id: "deepavali", isOn: (f) => between(f.dayNumber, f.deepavaliNumber - 3, f.deepavaliNumber + 1) },
  { id: "halloween", isOn: (f) => f.month === 10 && f.day >= 24 },
  { id: "easter", isOn: (f) => between(f.dayNumber, f.easterNumber - 3, f.easterNumber + 1) },
];

export function activeFestival(date: Date = new Date(), currency = "IDR"): FestivalId | null {
  const country = COUNTRY_OF_CURRENCY[currency] ?? "ID";
  const facts = factsFor(date);
  return RULES.find((rule) => (!rule.country || rule.country === country) && rule.isOn(facts))?.id ?? null;
}
