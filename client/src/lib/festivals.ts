// Which festival the app is dressed for on a given day. Every date is worked out from the calendar
// itself (the Chinese and Islamic calendars come from Intl; Easter, the moon festivals and the
// Mother's / Father's Day Sundays are calculated), so nothing has to be updated each year.

export type FestivalId =
  | "christmas" | "newyear" | "cny" | "cnylead" | "valentine" | "ramadan" | "eidfitr" | "eidadha"
  | "islamicnewyear" | "maulid" | "isra" | "thaipusam" | "vesak" | "qingming" | "qixi" | "zhongyuan"
  | "midautumn" | "dragonboat" | "deepavali" | "halloween" | "easter" | "mothersday" | "fathersday"
  | "indonesia" | "singapore" | "malaysia" | "malaysiaday" | "kartini" | "pancasila" | "heroesday";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const CHRISTMAS_LAST_DAY = 27;
const NEW_YEAR_LAST_DAY = 3;
const CNY_FIRST_LEAD_DAY = 4;
const LANTERN_FESTIVAL_DAY = 15;
const SYNODIC_MONTH = 29.530588861;
const NEW_MOON_EPOCH_JD = 2451550.09766;
const UNIX_EPOCH_JD = 2440587.5;
const FULL_MOON_PHASE = 0.5;
const INDIA_UTC_OFFSET_MS = 5.5 * HOUR_MS;
const SINGAPORE_UTC_OFFSET_MS = 8 * HOUR_MS;
const SUNDAY_OF_EPOCH_OFFSET = 4; // 1 January 1970 was a Thursday
const DAYS_IN_WEEK = 7;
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
  vesakNumber: number;
  thaipusamNumber: number;
  mothersDayNumber: number;
  fathersDayNumber: number;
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

// The first new moon (phase 0) or full moon (phase 0.5) on or after `earliest`, as a day number in
// the time zone `offsetMs` east of UTC. It is the mean moon, good to about a day.
function moonDayNumber(phase: number, earliest: number, offsetMs: number): number {
  const earliestJulianDay = earliest + UNIX_EPOCH_JD;
  const firstLunation = Math.floor((earliestJulianDay - NEW_MOON_EPOCH_JD) / SYNODIC_MONTH) - 1;
  for (let lunation = firstLunation; ; lunation++) {
    const julianDay = NEW_MOON_EPOCH_JD + SYNODIC_MONTH * (lunation + phase);
    const day = Math.floor(((julianDay - UNIX_EPOCH_JD) * DAY_MS + offsetMs) / DAY_MS);
    if (day >= earliest) return day;
  }
}

// The day number of the nth Sunday of a month.
function nthSundayNumber(year: number, month: number, nth: number): number {
  const first = dayNumberOf(year, month, 1);
  const weekday = (first + SUNDAY_OF_EPOCH_OFFSET) % DAYS_IN_WEEK;
  return first + ((DAYS_IN_WEEK - weekday) % DAYS_IN_WEEK) + DAYS_IN_WEEK * (nth - 1);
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
    // The new moon between mid-October and mid-November.
    deepavaliNumber: moonDayNumber(0, dayNumberOf(year, 10, 16), INDIA_UTC_OFFSET_MS),
    // The first full moon from 6 May on (the second one when the first falls in the first days of May or in April).
    vesakNumber: moonDayNumber(FULL_MOON_PHASE, dayNumberOf(year, 5, 6), SINGAPORE_UTC_OFFSET_MS),
    // The full moon between mid-January and mid-February.
    thaipusamNumber: moonDayNumber(FULL_MOON_PHASE, dayNumberOf(year, 1, 17), INDIA_UTC_OFFSET_MS),
    mothersDayNumber: nthSundayNumber(year, 5, 2),
    fathersDayNumber: nthSundayNumber(year, 6, 3),
  };
}

const between = (value: number, first: number, last: number) => value >= first && value <= last;
const around = (dayNumber: number, centre: number, before: number, after: number) => between(dayNumber, centre - before, centre + after);

interface Rule { id: FestivalId; countries?: string[]; isOn: (f: DayFacts) => boolean }

// The first rule that matches wins, so a short festival sits before the longer one it falls inside.
const RULES: Rule[] = [
  { id: "christmas", isOn: (f) => f.month === 12 && f.day <= CHRISTMAS_LAST_DAY },
  { id: "newyear", isOn: (f) => (f.month === 12 && f.day > CHRISTMAS_LAST_DAY) || (f.month === 1 && f.day <= NEW_YEAR_LAST_DAY) },
  { id: "cny", isOn: (f) => f.chinese.month === "1" && f.chinese.day <= LANTERN_FESTIVAL_DAY && f.month <= 3 },
  { id: "valentine", isOn: (f) => f.month === 2 && between(f.day, 10, 14) },
  { id: "thaipusam", countries: ["SG", "MY"], isOn: (f) => around(f.dayNumber, f.thaipusamNumber, 2, 1) },
  { id: "isra", isOn: (f) => f.islamic.month === "7" && between(f.islamic.day, 25, 28) },
  { id: "cnylead", isOn: (f) => f.month <= 3 && !(f.month === 1 && f.day < CNY_FIRST_LEAD_DAY) && (f.chinese.month === "12" || (f.chinese.month === "11" && f.month === 1)) },
  { id: "eidfitr", isOn: (f) => f.islamic.month === "10" && f.islamic.day <= 3 },
  { id: "ramadan", isOn: (f) => f.islamic.month === "9" },
  { id: "eidadha", isOn: (f) => f.islamic.month === "12" && between(f.islamic.day, 7, 12) },
  { id: "islamicnewyear", isOn: (f) => f.islamic.month === "1" && f.islamic.day <= 3 },
  { id: "maulid", isOn: (f) => f.islamic.month === "3" && between(f.islamic.day, 10, 13) },
  { id: "easter", isOn: (f) => around(f.dayNumber, f.easterNumber, 3, 1) },
  { id: "qingming", isOn: (f) => f.month === 4 && between(f.day, 3, 6) },
  { id: "kartini", countries: ["ID"], isOn: (f) => f.month === 4 && between(f.day, 19, 21) },
  { id: "vesak", isOn: (f) => around(f.dayNumber, f.vesakNumber, 1, 1) },
  { id: "dragonboat", isOn: (f) => f.chinese.month === "5" && f.chinese.day <= 6 },
  { id: "mothersday", isOn: (f) => around(f.dayNumber, f.mothersDayNumber, 3, 0) },
  { id: "pancasila", countries: ["ID"], isOn: (f) => (f.month === 5 && f.day >= 30) || (f.month === 6 && f.day === 1) },
  { id: "fathersday", isOn: (f) => around(f.dayNumber, f.fathersDayNumber, 3, 0) },
  { id: "singapore", countries: ["SG"], isOn: (f) => f.month === 8 && between(f.day, 2, 9) },
  { id: "indonesia", countries: ["ID"], isOn: (f) => f.month === 8 && between(f.day, 10, 17) },
  { id: "malaysia", countries: ["MY"], isOn: (f) => f.month === 8 && between(f.day, 24, 31) },
  { id: "malaysiaday", countries: ["MY"], isOn: (f) => f.month === 9 && between(f.day, 14, 16) },
  { id: "qixi", isOn: (f) => f.chinese.month === "7" && between(f.chinese.day, 6, 7) },
  { id: "zhongyuan", isOn: (f) => f.chinese.month === "7" && between(f.chinese.day, 13, 15) },
  { id: "midautumn", isOn: (f) => f.chinese.month === "8" && between(f.chinese.day, 10, 16) },
  { id: "halloween", isOn: (f) => f.month === 10 && f.day >= 24 },
  { id: "heroesday", countries: ["ID"], isOn: (f) => f.month === 11 && between(f.day, 9, 10) },
  { id: "deepavali", isOn: (f) => around(f.dayNumber, f.deepavaliNumber, 3, 1) },
];

let lastLookup: { key: string; id: FestivalId | null } | null = null;

export function activeFestival(date: Date = new Date(), currency = "IDR"): FestivalId | null {
  const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${currency}`;
  if (lastLookup?.key === key) return lastLookup.id;
  const country = COUNTRY_OF_CURRENCY[currency];
  const facts = factsFor(date);
  const id = RULES.find((rule) => (!rule.countries || (country !== undefined && rule.countries.includes(country))) && rule.isOn(facts))?.id ?? null;
  lastLookup = { key, id };
  return id;
}
