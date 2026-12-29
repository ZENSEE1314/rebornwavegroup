// Buddy Table 拼桌 (AI drinking-buddy table): strangers matched into one table
// of 2, 4 or 6 (admin picks per session, default 4; a logged-in member can
// also host their own table and approve joiners) at Reborn Wave House
// (Level 1 KTV lounge). No questionnaire (Zen 2026-12-29: "Remove this"):
// guests book/join directly, server fills booking defaults. Hosts set
// table preferences (gender/bill/age/drink) at create. Route stays /table-six.
// Pure logic only — the server (server/tableForSix.ts) and the page
// (client/src/pages/reborn-table-six.tsx) share this file, and the matching
// rules are unit-tested in shared/tableForSix.test.ts.

export const T6_TABLE_SIZES = [2, 4, 6] as const;
export type T6TableSize = (typeof T6_TABLE_SIZES)[number];
/** New sessions default to 4 (Zen 2026-12-28: "make can 4 or 2 no need 6"). */
export const T6_DEFAULT_TABLE_SIZE: T6TableSize = 4;
/** Legacy size: sessions created before table_size existed stay 6. */
export const T6_TABLE_SIZE = 6;

/** Only 2/4/6 are valid; anything else falls back (4 new, 6 for old rows). */
export function cleanTableSize(raw: unknown, fallback: T6TableSize = T6_DEFAULT_TABLE_SIZE): T6TableSize {
  const n = Number(raw);
  return (T6_TABLE_SIZES as readonly number[]).includes(n) ? (n as T6TableSize) : fallback;
}
/** Total seats a session can sell: tables x people per table. */
export const sessionCapacity = (capacityTables: number, tableSize: unknown): number =>
  Math.max(0, Math.round(Number(capacityTables) || 0)) * cleanTableSize(tableSize, T6_TABLE_SIZE);
export const T6_WHATSAPP = "+6281336361314";
export const T6_VENUE = { en: "Reborn Wave House · Level 1 KTV Lounge · Sun–Thu 5pm–2am, Fri–Sat 5pm–3am", zh: "重声音屋 · 一楼 KTV 休息厅 · 周日至周四 17:00–02:00，周五周六 17:00–03:00", id: "Reborn Wave House · Lounge KTV Lantai 1 · Min–Kam 17.00–02.00, Jum–Sab 17.00–03.00" };

export const T6_AGE_RANGES = ["18-24", "25-34", "35-44", "45+"] as const;
export const T6_GENDERS = ["female", "male", "other"] as const;
export const T6_LANGUAGES = ["zh", "en", "id"] as const;
export const T6_VIBES = ["chill", "party", "singing"] as const;
export const T6_DRINKS = ["beer", "cocktail", "whisky", "wine", "soju", "soft"] as const;
export const T6_GROUP_PREFS = ["mixed", "all_women"] as const;

export type T6AgeRange = (typeof T6_AGE_RANGES)[number];
export type T6Gender = (typeof T6_GENDERS)[number];
export type T6Language = (typeof T6_LANGUAGES)[number];
export type T6Vibe = (typeof T6_VIBES)[number];
export type T6Drink = (typeof T6_DRINKS)[number];
export type T6GroupPref = (typeof T6_GROUP_PREFS)[number];

export interface T6Questionnaire {
  ageRange: T6AgeRange;
  gender: T6Gender;
  language: T6Language;
  vibe: T6Vibe;
  drink: T6Drink;
  groupPref: T6GroupPref;
}

export interface T6Candidate extends T6Questionnaire {
  id: number;
  userId?: string | null;
  /** Booking order (epoch ms or a sequence number) — earlier bookers match first. */
  seq: number;
}

/**
 * Server-side booking defaults. The questionnaire UI was removed (Zen
 * 2026-12-29), but t6_bookings columns are NOT NULL and matching reads these
 * fields, so every new booking carries the same neutral defaults. Matching
 * then seats earliest bookers first (blocked pairs still never share a table;
 * legacy all-women rows still only accept women).
 */
export const T6_BOOKING_DEFAULTS: T6Questionnaire = {
  ageRange: "25-34", gender: "other", language: "en",
  vibe: "chill", drink: "beer", groupPref: "mixed",
};

/**
 * No questionnaire and no 18+ gate (Zen 2026-12-29): booking/joining needs
 * nothing extra. Returns the server defaults; any legacy questionnaire or
 * ageConfirmed fields a client still sends are ignored.
 */
export function cleanQuestionnaire(_raw?: unknown): T6Questionnaire {
  return { ...T6_BOOKING_DEFAULTS };
}

// ── Host-set table preferences (create form only) ───────────────────────────
// Zen 2026-12-29: host sets gender / who can join, share bill or host pays,
// age group and drink preference. Shown on the table card + invite so joiners
// see them before joining; the host still approves joiners (open join = trust).
export const T6_JOIN_GENDERS = ["any", "female", "male"] as const;
export type T6JoinGender = (typeof T6_JOIN_GENDERS)[number];
export const T6_BILL_MODES = ["share", "host_pays"] as const;
export type T6BillMode = (typeof T6_BILL_MODES)[number];
export const T6_AGE_GROUPS = ["any", ...T6_AGE_RANGES] as const;
export type T6AgeGroup = (typeof T6_AGE_GROUPS)[number];
export const T6_DRINK_PREFS = ["any", ...T6_DRINKS] as const;
export type T6DrinkPref = (typeof T6_DRINK_PREFS)[number];
export interface T6HostPrefs {
  hostGender: T6Gender;
  joinGender: T6JoinGender;
  billMode: T6BillMode;
  ageGroup: T6AgeGroup;
  drinkPref: T6DrinkPref;
}
export const T6_HOST_PREF_DEFAULTS: T6HostPrefs = {
  hostGender: "other", joinGender: "any", billMode: "share", ageGroup: "any", drinkPref: "any",
};
const pick = <T extends string>(list: readonly T[], raw: unknown, fallback: T): T =>
  list.includes(raw as T) ? (raw as T) : fallback;
export function cleanHostPrefs(raw: unknown): T6HostPrefs {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  return {
    hostGender: pick(T6_GENDERS, input.hostGender, T6_HOST_PREF_DEFAULTS.hostGender),
    joinGender: pick(T6_JOIN_GENDERS, input.joinGender, "any"),
    billMode: pick(T6_BILL_MODES, input.billMode, "share"),
    ageGroup: pick(T6_AGE_GROUPS, input.ageGroup, "any"),
    drinkPref: pick(T6_DRINK_PREFS, input.drinkPref, "any"),
  };
}

export interface T6SessionInput {
  title: string;
  sessionDate: string; // YYYY-MM-DD (WIB)
  startTime: string; // HH:MM
  price: number; // per person, admin-set; 0 = not priced yet / free
  firstDrinkIncluded: boolean;
  capacityTables: number;
  tableSize: T6TableSize; // people per table: 2, 4 or 6
  status: "open" | "closed" | "cancelled";
  note: string;
}

/** Clean an admin session form. Returns null when the date is not a real YYYY-MM-DD.
 *  fallbackTableSize keeps an existing session's size when an edit omits it. */
export function cleanSessionInput(raw: unknown, fallbackTableSize: T6TableSize = T6_DEFAULT_TABLE_SIZE): T6SessionInput | null {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const sessionDate = String(input.sessionDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) || Number.isNaN(Date.parse(`${sessionDate}T00:00:00Z`))) return null;
  const startTime = /^\d{2}:\d{2}$/.test(String(input.startTime || "")) ? String(input.startTime) : "20:00";
  const price = Math.max(0, Math.min(100_000_000, Math.round(Number(input.price) || 0)));
  const capacityTables = Math.max(1, Math.min(50, Math.round(Number(input.capacityTables) || 1)));
  return {
    title: String(input.title || "Buddy Table").trim().slice(0, 80) || "Buddy Table",
    sessionDate,
    startTime,
    price,
    firstDrinkIncluded: input.firstDrinkIncluded === true,
    capacityTables,
    tableSize: cleanTableSize(input.tableSize, fallbackTableSize),
    status: input.status === "closed" || input.status === "cancelled" ? input.status : "open",
    note: String(input.note || "").trim().slice(0, 300),
  };
}

/** Sun–Thu is the quiet-night focus; Fri/Sat sessions are allowed but flagged. */
export function isWeekdayFocus(sessionDate: string): boolean {
  const day = new Date(`${sessionDate}T00:00:00Z`).getUTCDay();
  return day >= 0 && day <= 4; // Sun..Thu
}

/** Tablemates are revealed on the day itself (WIB date strings), not before. */
export const isRevealDay = (sessionDate: string, todayWib: string): boolean => todayWib >= sessionDate;

export const firstNameOf = (name: unknown): string => String(name || "").trim().split(/\s+/)[0]?.slice(0, 30) || "Guest";

// ── Member-hosted tables ────────────────────────────────────────────────────
// Zen 2026-12-28: "Make the buddy table can create by user also". A member
// hosts ONE table (2/4/6), takes the first seat, and shares an invite
// code/link. Joiners see the host preferences; the host approves or
// rejects them (or picks open join). Hosted tables are free / pay at the
// counter — the host never sets a price, so nobody can sell seats.
export const T6_HOST_MAX_ACTIVE = 3; // open hosted tables per member
export const T6_HOST_MAX_PER_DAY = 5; // hosted tables created per 24h (incl. cancelled)
export const T6_HOST_MAX_DAYS_AHEAD = 60;
export type T6JoinMode = "approve" | "open";
export const cleanJoinMode = (raw: unknown): T6JoinMode => (raw === "open" ? "open" : "approve");

/** Anti-spam: too many open tables, or too many created in the last 24h. */
export const hostCreateAllowed = (activeCount: number, createdLast24h: number): boolean =>
  activeCount < T6_HOST_MAX_ACTIVE && createdLast24h < T6_HOST_MAX_PER_DAY;

/** Invite codes are short shareable tokens, e.g. "BUDDY7K2". */
export function cleanInviteCode(raw: unknown): string {
  const code = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z0-9]{6,10}$/.test(code) ? code : "";
}

/**
 * Is a start time inside Level 1 doors? Sun–Thu 17:00–02:00, Fri–Sat
 * 17:00–03:00. An after-midnight start belongs to the previous evening
 * (Sat 01:30 is Friday night), so the previous day decides the close.
 * Starting exactly at close is too late.
 */
export function isWithinVenueHours(sessionDate: string, startTime: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) || !/^\d{2}:\d{2}$/.test(startTime)) return false;
  const [hh, mm] = startTime.split(":").map(Number);
  if (hh > 23 || mm > 59) return false;
  const minutes = hh * 60 + mm;
  if (minutes >= 17 * 60) return true; // doors open that evening
  const prev = new Date(`${sessionDate}T00:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  const prevDay = prev.getUTCDay(); // 5 = Fri, 6 = Sat
  const close = prevDay === 5 || prevDay === 6 ? 3 * 60 : 2 * 60;
  return minutes < close;
}

export interface T6HostSessionInput {
  title: string;
  sessionDate: string;
  startTime: string;
  tableSize: T6TableSize;
  joinMode: T6JoinMode;
  note: string;
  questionnaire: T6Questionnaire;
  prefs: T6HostPrefs;
}
export type T6HostError = "date" | "time" | "size" | "past" | "hours" | "too_far";

/**
 * Clean + validate a member's create-my-table form. `nowWib` is the current
 * WIB wall clock as { date: "YYYY-MM-DD", time: "HH:MM" } so this stays pure.
 * Price/capacity are NOT taken from the member: price 0, exactly one table.
 */
export function validateHostSession(
  raw: unknown,
  nowWib: { date: string; time: string },
): { ok: true; input: T6HostSessionInput } | { ok: false; error: T6HostError } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const questionnaire = cleanQuestionnaire(input);
  const sessionDate = String(input.sessionDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate) || Number.isNaN(Date.parse(`${sessionDate}T00:00:00Z`))) {
    return { ok: false, error: "date" };
  }
  const startTime = String(input.startTime || "").trim();
  if (!/^\d{2}:\d{2}$/.test(startTime) || Number(startTime.slice(0, 2)) > 23 || Number(startTime.slice(3)) > 59) {
    return { ok: false, error: "time" };
  }
  if (!(T6_TABLE_SIZES as readonly number[]).includes(Number(input.tableSize))) return { ok: false, error: "size" };
  if (`${sessionDate} ${startTime}` < `${nowWib.date} ${nowWib.time}`) return { ok: false, error: "past" };
  const daysAhead = (Date.parse(`${sessionDate}T00:00:00Z`) - Date.parse(`${nowWib.date}T00:00:00Z`)) / 86_400_000;
  if (daysAhead > T6_HOST_MAX_DAYS_AHEAD) return { ok: false, error: "too_far" };
  if (!isWithinVenueHours(sessionDate, startTime)) return { ok: false, error: "hours" };
  return {
    ok: true,
    input: {
      title: String(input.title || "Buddy Table").trim().slice(0, 80) || "Buddy Table",
      sessionDate,
      startTime,
      tableSize: Number(input.tableSize) as T6TableSize,
      joinMode: cleanJoinMode(input.joinMode),
      note: String(input.note || "").trim().slice(0, 300),
      questionnaire,
      prefs: cleanHostPrefs(input),
    },
  };
}

/** Host approve/reject decision for a pending joiner (pure; server applies it). */
export function approveJoinDecision(opts: {
  actorUserId: string; hostUserId: string | null; bookingStatus: string;
  seatsTaken: number; tableSize: unknown;
}): { ok: true } | { ok: false; error: "not_host" | "not_pending" | "full" } {
  if (!opts.hostUserId || opts.actorUserId !== opts.hostUserId) return { ok: false, error: "not_host" };
  if (opts.bookingStatus !== "pending") return { ok: false, error: "not_pending" };
  if (opts.seatsTaken >= cleanTableSize(opts.tableSize, T6_TABLE_SIZE)) return { ok: false, error: "full" };
  return { ok: true };
}

/** Who may cancel/remove a hosted table: its host, or staff/admin moderation. */
export const canCancelHostedTable = (actorUserId: string, hostUserId: string | null, isStaff: boolean): boolean =>
  isStaff || (!!hostUserId && actorUserId === hostUserId);

// Admin/staff see a Close button on every Buddy Table card on the guest page
// (Zen 2026-12-29: admin could not close the 2 tables from there). Guests
// never see it; the server route is staff-gated too.
export const canCloseBuddyTable = (role: string | null | undefined): boolean =>
  role === "admin" || role === "staff";

// Host or admin/staff can edit a table (Zen 2026-12-29: "Set admin or host
// can edit it"). Guests/joiners cannot.
export const canEditBuddyTable = canCancelHostedTable;

export type T6EditError = T6HostError | "capacity";
/**
 * Validate an edit of an existing table. Same rules as create, except:
 * keeping the existing date/time is allowed even if it has just passed
 * (editing the title of tonight's 20:00 table at 20:51 must work), and the
 * new size must still fit everyone already seated (capacity guard).
 */
export function validateBuddyEdit(
  raw: unknown,
  nowWib: { date: string; time: string },
  existing: { sessionDate: string; startTime: string; capacityTables: number; booked: number },
): { ok: true; input: T6HostSessionInput } | { ok: false; error: T6EditError } {
  let checked = validateHostSession(raw, nowWib);
  if (!checked.ok && checked.error === "past") {
    const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
    if (String(input.sessionDate || "") === existing.sessionDate && String(input.startTime || "") === existing.startTime) {
      checked = validateHostSession(raw, { date: existing.sessionDate, time: existing.startTime });
    }
  }
  if (!checked.ok) return checked;
  if (existing.booked > sessionCapacity(existing.capacityTables, checked.input.tableSize)) {
    return { ok: false, error: "capacity" };
  }
  return checked;
}

// ── Matching ────────────────────────────────────────────────────────────────
// Hard rules: a table holding anyone who asked for all-women is all women;
// blocked pairs (report/block) never share a table. Everything else is a
// score: shared language matters most, then vibe, then nearby age, then drink.
const ageIndex = (a: T6AgeRange) => T6_AGE_RANGES.indexOf(a);

export function pairScore(a: T6Candidate, b: T6Candidate): number {
  let score = 0;
  if (a.language === b.language) score += 40;
  if (a.vibe === b.vibe) score += 25;
  const ageGap = Math.abs(ageIndex(a.ageRange) - ageIndex(b.ageRange));
  score += ageGap === 0 ? 20 : ageGap === 1 ? 10 : ageGap === 2 ? 2 : -10;
  if (a.drink === b.drink) score += 5;
  if (a.groupPref === "mixed" && b.groupPref === "mixed" && a.gender !== b.gender) score += 4;
  return score;
}

export type BlockedPairs = ReadonlySet<string>;
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function canJoinTable(candidate: T6Candidate, table: readonly T6Candidate[], blocked: BlockedPairs = new Set(), tableSize: T6TableSize = T6_TABLE_SIZE): boolean {
  if (table.length >= tableSize) return false;
  const wantsAllWomen = candidate.groupPref === "all_women" || table.some((m) => m.groupPref === "all_women");
  if (wantsAllWomen && (candidate.gender !== "female" || table.some((m) => m.gender !== "female"))) return false;
  if (candidate.userId) {
    for (const m of table) if (m.userId && blocked.has(pairKey(candidate.userId, m.userId))) return false;
  }
  return true;
}

const tableScore = (candidate: T6Candidate, table: readonly T6Candidate[]): number =>
  table.reduce((sum, m) => sum + pairScore(candidate, m), 0);

export interface T6Table { tableNo: number | null; members: T6Candidate[] }

/**
 * Form tables of opts.tableSize (2/4/6, default legacy 6) from the waiting
 * pool. Existing part-filled tables (someone cancelled) are topped up first,
 * then new tables are seeded by the earliest booker and filled with the most
 * compatible guests. Only full tables are seated; the rest stay waiting.
 * Deterministic: ties break by booking order, then id.
 */
export function matchTables(
  pool: readonly T6Candidate[],
  opts: { capacityTables: number; tableSize?: T6TableSize; existingTables?: readonly T6Table[]; blocked?: BlockedPairs },
): { tables: T6Table[]; waiting: T6Candidate[] } {
  const size = cleanTableSize(opts.tableSize, T6_TABLE_SIZE);
  const blocked = opts.blocked || new Set<string>();
  const waiting = [...pool].sort((a, b) => a.seq - b.seq || a.id - b.id);
  const existing = (opts.existingTables || []).map((t) => ({ tableNo: t.tableNo, members: [...t.members] })).filter((t) => t.members.length > 0);
  const partTables = existing.filter((t) => t.members.length < size);
  const fullCount = existing.length - partTables.length;

  const takeBestFor = (table: T6Candidate[]): boolean => {
    let best: T6Candidate | null = null;
    let bestScore = -Infinity;
    for (const c of waiting) {
      if (!canJoinTable(c, table, blocked, size)) continue;
      const score = tableScore(c, table);
      if (score > bestScore) { best = c; bestScore = score; }
    }
    if (!best) return false;
    waiting.splice(waiting.indexOf(best), 1);
    table.push(best);
    return true;
  };

  // Top up part-filled tables first so a cancellation never strands the table.
  for (const table of partTables) while (table.members.length < size && takeBestFor(table.members)) { /* fill */ }
  const completed = partTables.filter((t) => t.members.length === size);
  const stillPart = partTables.filter((t) => t.members.length < size);

  while (fullCount + completed.length < opts.capacityTables && waiting.length >= size) {
    const seed = waiting[0];
    const members: T6Candidate[] = [seed];
    waiting.splice(0, 1);
    while (members.length < size && takeBestFor(members)) { /* fill */ }
    if (members.length === size) { completed.push({ tableNo: null, members }); continue; }
    // The seed cannot be seated compatibly (e.g. all-women with too few women):
    // put everyone back and stop, rather than forcing a bad table.
    waiting.push(...members);
    waiting.sort((a, b) => a.seq - b.seq || a.id - b.id);
    break;
  }
  return { tables: [...completed, ...stillPart], waiting };
}

// ── Doluruu topic cards ─────────────────────────────────────────────────────
export interface T6Card { en: string; zh: string; id: string }
export const T6_TOPIC_CARDS: T6Card[] = [
  { en: "Doluruu asks: what song would you sing first tonight?", zh: "Doluruu 问：今晚你第一首想唱什么歌？", id: "Doluruu bertanya: lagu apa yang pertama kamu nyanyikan malam ini?" },
  { en: "Two truths and a lie — the table guesses.", zh: "两真一假——大家来猜哪个是假的。", id: "Dua benar satu bohong — meja ini menebak." },
  { en: "Best trip you ever took, in 30 seconds.", zh: "用30秒讲你最棒的一次旅行。", id: "Perjalanan terbaikmu, dalam 30 detik." },
  { en: "What brought you to Batam?", zh: "是什么让你来到巴淡岛？", id: "Apa yang membawamu ke Batam?" },
  { en: "Pick a duet partner at this table. Which song?", zh: "在这桌选一位合唱伙伴，唱哪首歌？", id: "Pilih partner duet di meja ini. Lagu apa?" },
  { en: "Your go-to drink and the story behind it.", zh: "你最常喝的酒，背后有什么故事？", id: "Minuman andalanmu dan cerita di baliknya." },
  { en: "One skill you wish you had. Why?", zh: "你最想拥有的一个技能是什么？为什么？", id: "Satu keahlian yang kamu inginkan. Kenapa?" },
  { en: "Doluruu challenge: everyone teaches one word in their language.", zh: "Doluruu 挑战：每人教大家一个自己语言的词。", id: "Tantangan Doluruu: semua ajarkan satu kata dalam bahasanya." },
  { en: "The best meal in Batam — defend your pick.", zh: "巴淡岛最好吃的一餐——说说你的选择。", id: "Makanan terenak di Batam — bela pilihanmu." },
  { en: "If tonight had a movie title, what would it be?", zh: "如果今晚是一部电影，片名叫什么？", id: "Kalau malam ini jadi film, judulnya apa?" },
  { en: "Cheers round: toast the person on your left.", zh: "干杯环节：向你左边的人敬一杯。", id: "Ronde cheers: bersulang untuk orang di kirimu." },
  { en: "One thing you're looking forward to this month.", zh: "这个月你最期待的一件事是什么？", id: "Satu hal yang kamu nantikan bulan ini." },
];

/** Three cards per table, stable for a session+table so the whole table sees the same set. */
export function topicCardsFor(sessionId: number, tableNo: number): T6Card[] {
  const start = Math.abs(sessionId * 7 + tableNo * 3) % T6_TOPIC_CARDS.length;
  return [0, 4, 8].map((off) => T6_TOPIC_CARDS[(start + off) % T6_TOPIC_CARDS.length]);
}

// ── Labels (en / zh / id) ───────────────────────────────────────────────────
export const T6_LABELS = {
  title: { en: "Buddy Table 🍻", zh: "拼桌 🍻", id: "Meja Teman 🍻" },
  sub: { en: "Book one seat. We match you with new drinking buddies at one table of 2, 4 or 6 — Doluruu brings the topic cards.", zh: "预订一个座位，我们把你和新朋友拼成一桌（2人、4人或6人）——Doluruu 带来话题卡。", id: "Pesan satu kursi. Kami pasangkan kamu dengan teman minum baru di satu meja isi 2, 4 atau 6 — Doluruu membawa kartu topik." },
  perTable: { en: "people per table", zh: "人一桌", id: "orang per meja" },
  bookSeat: { en: "Book my seat", zh: "预订我的座位", id: "Pesan kursiku" },
  ageConfirm: { en: "I confirm I am 18 or older", zh: "我确认我已满18岁", id: "Saya konfirmasi berusia 18 tahun ke atas" },
  ageRange: { en: "Age range", zh: "年龄段", id: "Rentang usia" },
  gender: { en: "Gender", zh: "性别", id: "Jenis kelamin" },
  female: { en: "Female", zh: "女", id: "Perempuan" },
  male: { en: "Male", zh: "男", id: "Laki-laki" },
  other: { en: "Other", zh: "其他", id: "Lainnya" },
  language: { en: "I speak", zh: "我说的语言", id: "Bahasa saya" },
  vibe: { en: "Tonight's vibe", zh: "今晚的氛围", id: "Suasana malam ini" },
  chill: { en: "Chill chat", zh: "轻松聊天", id: "Ngobrol santai" },
  party: { en: "Party", zh: "派对嗨起来", id: "Pesta" },
  singing: { en: "Singing", zh: "唱歌", id: "Nyanyi" },
  drink: { en: "Drink preference", zh: "喜欢的酒", id: "Minuman favorit" },
  beer: { en: "Beer", zh: "啤酒", id: "Bir" },
  cocktail: { en: "Cocktail", zh: "鸡尾酒", id: "Koktail" },
  whisky: { en: "Whisky", zh: "威士忌", id: "Wiski" },
  wine: { en: "Wine", zh: "红酒", id: "Wine" },
  soju: { en: "Soju", zh: "烧酒", id: "Soju" },
  soft: { en: "Soft drink", zh: "无酒精饮料", id: "Minuman ringan" },
  groupPref: { en: "Table preference", zh: "拼桌偏好", id: "Preferensi meja" },
  mixed: { en: "Mixed table", zh: "混合桌", id: "Meja campuran" },
  allWomen: { en: "All-women table", zh: "全女生桌", id: "Meja khusus perempuan" },
  perPerson: { en: "per person", zh: "每人", id: "per orang" },
  priceAtCounter: { en: "Price to be confirmed — pay at the counter", zh: "价格待确认——到柜台付款", id: "Harga menyusul — bayar di kasir" },
  firstDrink: { en: "First drink included", zh: "含第一杯酒", id: "Minuman pertama termasuk" },
  seatsLeft: { en: "seats left", zh: "个座位剩余", id: "kursi tersisa" },
  full: { en: "Full", zh: "已满", id: "Penuh" },
  mySeat: { en: "My seat", zh: "我的座位", id: "Kursiku" },
  waiting: { en: "Waiting for your table — we match you when enough buddies book.", zh: "正在等拼桌——人数够了就为你配桌。", id: "Menunggu mejamu — kami pasangkan saat cukup teman yang pesan." },
  matched: { en: "You're matched! Your table is revealed on the day.", zh: "配桌成功！当天揭晓你的桌号和同桌朋友。", id: "Kamu sudah dipasangkan! Mejumu diumumkan di hari H." },
  yourTable: { en: "Your table", zh: "你的桌号", id: "Mejamu" },
  tablemates: { en: "Your tablemates", zh: "你的同桌朋友", id: "Teman semejamu" },
  topicCards: { en: "Doluruu topic cards", zh: "Doluruu 话题卡", id: "Kartu topik Doluruu" },
  cancelSeat: { en: "Cancel my seat", zh: "取消我的座位", id: "Batalkan kursiku" },
  report: { en: "Report / block", zh: "举报 / 拉黑", id: "Laporkan / blokir" },
  sos: { en: "🆘 SOS — ask staff for help", zh: "🆘 SOS — 请员工帮忙", id: "🆘 SOS — minta bantuan staf" },
  sosNote: { en: "Feeling unsafe? Tap SOS and staff will come to your table. You can also WhatsApp us.", zh: "感到不安全？点击 SOS，员工会来到你的桌边。也可以 WhatsApp 我们。", id: "Merasa tidak aman? Tekan SOS dan staf akan datang ke mejamu. Kamu juga bisa WhatsApp kami." },
  noSessions: { en: "No Buddy Table sessions open yet — check back soon, or WhatsApp us and we'll tell you the next night!", zh: "暂时没有开放的拼桌场次——敬请期待，或 WhatsApp 我们问下一场！", id: "Belum ada sesi Meja Teman yang dibuka — cek lagi nanti, atau WhatsApp kami untuk jadwal berikutnya!" },
  weekdayFocus: { en: "Weeknight special (Sun–Thu)", zh: "平日晚间专场（周日至周四）", id: "Spesial malam biasa (Min–Kam)" },
  checkedIn: { en: "Checked in — enjoy your night!", zh: "已签到——祝今晚愉快！", id: "Sudah check-in — selamat bersenang-senang!" },
  createMyTable: { en: "➕ Create my table", zh: "➕ 创建我的拼桌", id: "➕ Buat mejaku" },
  createTableSub: { en: "Host your own table: pick the date, time and size, take the first seat, then share your invite code. Free — everyone pays at the counter.", zh: "自己开一桌：选日期、时间和人数，你坐第一个座位，再分享邀请码。免费——大家到柜台付款。", id: "Jadi tuan rumah mejamu: pilih tanggal, jam dan ukuran, ambil kursi pertama, lalu bagikan kode undanganmu. Gratis — semua bayar di kasir." },
  myHosted: { en: "My hosted tables", zh: "我开的桌", id: "Meja yang kubuat" },
  hostBadge: { en: "Member-hosted", zh: "会员开桌", id: "Dibuat anggota" },
  hostedBy: { en: "Hosted by", zh: "桌主", id: "Tuan rumah" },
  freePayCounter: { en: "Free — pay at the counter", zh: "免费——到柜台付款", id: "Gratis — bayar di kasir" },
  tableTitle: { en: "Table title (optional)", zh: "桌名（可选）", id: "Judul meja (opsional)" },
  date: { en: "Date", zh: "日期", id: "Tanggal" },
  startTime: { en: "Start time", zh: "开始时间", id: "Jam mulai" },
  tableSize: { en: "Table size", zh: "每桌人数", id: "Ukuran meja" },
  joinMode: { en: "Who can join?", zh: "谁可以加入？", id: "Siapa yang bisa gabung?" },
  joinApprove: { en: "I approve each joiner", zh: "我逐个批准加入者", id: "Saya setujui tiap yang gabung" },
  joinOpen: { en: "Anyone can join", zh: "任何人可直接加入", id: "Siapa saja bisa gabung" },
  note: { en: "Note (optional)", zh: "备注（可选）", id: "Catatan (opsional)" },
  createTable: { en: "Create table + take my seat", zh: "创建并坐下我的座位", id: "Buat meja + ambil kursiku" },
  inviteCode: { en: "Invite code", zh: "邀请码", id: "Kode undangan" },
  copyLink: { en: "Copy invite link", zh: "复制邀请链接", id: "Salin tautan undangan" },
  copyCode: { en: "Copy code", zh: "复制邀请码", id: "Salin kode" },
  copied: { en: "Copied!", zh: "已复制！", id: "Tersalin!" },
  joinByCode: { en: "Join with an invite code", zh: "用邀请码加入", id: "Gabung dengan kode undangan" },
  joinTable: { en: "Join this table", zh: "加入这一桌", id: "Gabung meja ini" },
  requestJoin: { en: "Request to join", zh: "申请加入", id: "Minta gabung" },
  pendingJoiners: { en: "Waiting for your approval", zh: "等待你批准", id: "Menunggu persetujuanmu" },
  approve: { en: "Approve", zh: "批准", id: "Setujui" },
  reject: { en: "Reject", zh: "拒绝", id: "Tolak" },
  members: { en: "At your table", zh: "同桌成员", id: "Di mejamu" },
  youHost: { en: "You host this table", zh: "你是这桌的桌主", id: "Kamu tuan rumah meja ini" },
  cancelTable: { en: "Cancel my table", zh: "取消我的桌", id: "Batalkan mejaku" },
  editTable: { en: "Edit table", zh: "编辑这桌", id: "Edit meja" },
  saveChanges: { en: "Save changes", zh: "保存修改", id: "Simpan perubahan" },
  closeTableAdmin: { en: "Admin: close this table", zh: "管理员：关闭这桌", id: "Admin: tutup meja ini" },
  closeTableConfirm: { en: "Close this table? Everyone seated or waiting will be told, and paid seats go to refund-pending.", zh: "关闭这桌？已入座和等待的客人都会收到通知，已付款的座位会进入待退款。", id: "Tutup meja ini? Semua yang duduk atau menunggu akan diberi tahu, dan kursi berbayar masuk refund-pending." },
  pendingSeat: { en: "Request sent — waiting for the host to approve you.", zh: "申请已发送——等待桌主批准。", id: "Permintaan terkirim — menunggu tuan rumah menyetujui." },
  hostGender: { en: "Your gender", zh: "你的性别", id: "Jenis kelaminmu" },
  joinGender: { en: "Who can join (gender)", zh: "谁可以加入（性别）", id: "Siapa yang bisa gabung (jenis kelamin)" },
  anyone: { en: "Anyone", zh: "任何人", id: "Siapa saja" },
  femaleOnly: { en: "Female only", zh: "只限女生", id: "Khusus perempuan" },
  maleOnly: { en: "Male only", zh: "只限男生", id: "Khusus laki-laki" },
  billMode: { en: "The bill", zh: "账单", id: "Tagihan" },
  shareBill: { en: "Share the bill", zh: "AA 分账", id: "Patungan" },
  hostPays: { en: "Host pays", zh: "桌主请客", id: "Tuan rumah yang bayar" },
  ageGroup: { en: "Age group", zh: "年龄段", id: "Kelompok usia" },
  anyAge: { en: "Any age", zh: "不限年龄", id: "Usia bebas" },
  anyDrink: { en: "Any drink", zh: "不限酒类", id: "Minuman bebas" },
  venueHoursNote: { en: "Level 1 hours: Sun–Thu 5pm–2am, Fri–Sat 5pm–3am.", zh: "一楼营业时间：周日至周四 17:00–02:00，周五周六 17:00–03:00。", id: "Jam Lantai 1: Min–Kam 17.00–02.00, Jum–Sab 17.00–03.00." },
} as const;
export type T6LabelKey = keyof typeof T6_LABELS;
export const t6Label = (key: T6LabelKey, lang: string): string =>
  T6_LABELS[key][lang === "zh" || lang === "id" ? lang : "en"];
