// Buddy Table 拼桌 (AI drinking-buddy table): strangers matched into one table
// of 2, 4 or 6 (admin picks per session, default 4) at Reborn Wave House
// (Level 1 KTV lounge) from a short questionnaire. Route stays /table-six.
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

const oneOf = <T extends string>(list: readonly T[], raw: unknown, fallback: T): T =>
  list.includes(raw as T) ? (raw as T) : fallback;

/** Clean a questionnaire from the app / POS. Returns null when the 18+ confirm is missing. */
export function cleanQuestionnaire(raw: unknown): T6Questionnaire | null {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  if (input.ageConfirmed !== true) return null;
  return {
    ageRange: oneOf(T6_AGE_RANGES, input.ageRange, "25-34"),
    gender: oneOf(T6_GENDERS, input.gender, "other"),
    language: oneOf(T6_LANGUAGES, input.language, "en"),
    vibe: oneOf(T6_VIBES, input.vibe, "chill"),
    drink: oneOf(T6_DRINKS, input.drink, "beer"),
    // An all-women table only works for women; anyone else is matched mixed.
    groupPref: input.groupPref === "all_women" && input.gender === "female" ? "all_women" : "mixed",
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
} as const;
export type T6LabelKey = keyof typeof T6_LABELS;
export const t6Label = (key: T6LabelKey, lang: string): string =>
  T6_LABELS[key][lang === "zh" || lang === "id" ? lang : "en"];
