// Buddy Table 拼桌 routes (route kept /table-six): members book one seat, the
// matcher (shared/tableForSix.ts) seats 2/4/6 strangers at a table (admin picks
// per session, default 4; old sessions stay 6); staff run sessions / check-in /
// safety from inside Admin only, and a counter (POS) seat sale joins the pool.
// A member can also HOST their own table (Zen 2026-12-28): one table of 2/4/6,
// host takes the first seat, sets gender/who-can-join/bill/age-group/drink
// preferences, shares an invite code/link; joiners see the preferences and
// the host approves/rejects them (or open join). No questionnaire, no 18+ gate. Hosted
// tables are free / pay at the counter — hosts never set a price.
// Base tables are created in ensureBridgeXSchema (server/bridgeX.ts); the
// hosted-table columns are added lazily below so this file is self-contained.
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import {
  approveJoinDecision, canCancelHostedTable, cleanInviteCode, cleanQuestionnaire, cleanSessionInput,
  cleanTableSize, firstNameOf, hostCreateAllowed, isRevealDay, isWeekdayFocus,
  matchTables, pairKey, sessionCapacity, topicCardsFor, validateBuddyEdit, validateHostSession,
  T6_HOST_MAX_ACTIVE, T6_TABLE_SIZE, T6_WHATSAPP,
  type T6Candidate,
} from "@shared/tableForSix";
import { db } from "./db";
import { getUserId, requireAuth } from "./multiAuth";
import { pick, tr, type Lang } from "./i18n";

type Handler = (req: Request, res: Response) => Promise<any>;
type LangText = (lang: Lang) => { title: string; body: string };

export interface TableSixDeps {
  requireStaff: (handler: Handler) => Handler;
  requireAdmin: (handler: Handler) => Handler;
  companyId: (req: Request) => Promise<number>;
  nameOf: (user: any) => string;
  notifyMember: (userId: string, text: LangText, path: string) => Promise<unknown>;
  notifyStaff: (text: LangText, path: string) => Promise<unknown>;
  log: (req: Request, entry: { targetUserId?: string; targetId: string; action: string; description: string }) => Promise<unknown>;
}

const rows = async (query: any): Promise<any[]> => ((await db.execute(query)) as any).rows || [];
const one = async (query: any): Promise<any | null> => (await rows(query))[0] || null;
const todayWib = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
const nowWib = () => { const iso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString(); return { date: iso.slice(0, 10), time: iso.slice(11, 16) }; };

// Hosted-table columns (idempotent; runs once per process before any route).
let schemaReady: Promise<void> | null = null;
function ensureHostedSchema(): Promise<void> {
  schemaReady ??= (async () => {
    // Base tables too: create must not depend on another module's schema pass
    // having run first (Zen 2026-12-29 live create failure).
    await db.execute(sql`CREATE TABLE IF NOT EXISTS t6_sessions (id serial PRIMARY KEY, company_id integer NOT NULL, title varchar NOT NULL DEFAULT 'Buddy Table', session_date varchar NOT NULL, start_time varchar NOT NULL DEFAULT '20:00', price numeric(14,2) NOT NULL DEFAULT 0, first_drink_included boolean NOT NULL DEFAULT false, capacity_tables integer NOT NULL DEFAULT 1, table_size integer NOT NULL DEFAULT 6, status varchar NOT NULL DEFAULT 'open', note text, created_by varchar, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS t6_bookings (id serial PRIMARY KEY, company_id integer NOT NULL, session_id integer NOT NULL, user_id varchar, member_name varchar NOT NULL, phone varchar, source varchar NOT NULL DEFAULT 'app', age_range varchar NOT NULL, gender varchar NOT NULL, language varchar NOT NULL, vibe varchar NOT NULL, drink varchar NOT NULL, group_pref varchar NOT NULL DEFAULT 'mixed', age_confirmed boolean NOT NULL DEFAULT false, status varchar NOT NULL DEFAULT 'booked', table_no integer, price_paid numeric(14,2) NOT NULL DEFAULT 0, payment_state varchar NOT NULL DEFAULT 'unpaid', checked_in_at timestamp, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS t6_blocks (id serial PRIMARY KEY, company_id integer NOT NULL, blocked_user_id varchar, blocked_phone varchar, reason text, created_by varchar, created_at timestamp NOT NULL DEFAULT now())`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS table_size integer NOT NULL DEFAULT 6`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS host_user_id varchar`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS invite_code varchar`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS join_mode varchar NOT NULL DEFAULT 'approve'`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS t6_sessions_invite ON t6_sessions (invite_code) WHERE invite_code IS NOT NULL`);
    await db.execute(sql`ALTER TABLE t6_bookings ADD COLUMN IF NOT EXISTS is_host boolean NOT NULL DEFAULT false`);
    // Host-set table preferences (Zen 2026-12-29 create form).
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS host_gender varchar NOT NULL DEFAULT 'other'`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS join_gender varchar NOT NULL DEFAULT 'any'`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS bill_mode varchar NOT NULL DEFAULT 'share'`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS age_group varchar NOT NULL DEFAULT 'any'`);
    await db.execute(sql`ALTER TABLE t6_sessions ADD COLUMN IF NOT EXISTS drink_pref varchar NOT NULL DEFAULT 'any'`);
  })().catch((e) => { schemaReady = null; throw e; });
  return schemaReady;
}
const newInviteCode = () => randomBytes(6).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "").padEnd(8, "7").slice(0, 8);
const ACTIVE = sql`status IN ('booked','matched','checked_in')`;

const sessionView = (s: any, booked: number, opts: { includeCode?: boolean } = {}) => ({
  id: s.id, title: s.title, sessionDate: s.session_date, startTime: s.start_time,
  price: Number(s.price) || 0, firstDrinkIncluded: !!s.first_drink_included,
  capacityTables: s.capacity_tables, tableSize: cleanTableSize(s.table_size, T6_TABLE_SIZE),
  status: s.status, note: s.note || "",
  weekdayFocus: isWeekdayFocus(s.session_date),
  seatsLeft: Math.max(0, sessionCapacity(s.capacity_tables, s.table_size) - booked),
  hosted: !!s.host_user_id,
  hostFirstName: s.host_user_id ? firstNameOf(s.host_name) : null,
  joinMode: s.host_user_id ? (s.join_mode === "open" ? "open" : "approve") : null,
  hostGender: s.host_gender || "other", joinGender: s.join_gender || "any",
  billMode: s.bill_mode || "share", ageGroup: s.age_group || "any", drinkPref: s.drink_pref || "any",
  ...(opts.includeCode && s.invite_code ? { inviteCode: s.invite_code } : {}),
});
const bookingView = (b: any) => ({
  id: b.id, sessionId: b.session_id, status: b.status, tableNo: b.table_no,
  source: b.source, pricePaid: Number(b.price_paid) || 0, paymentState: b.payment_state,
  ageRange: b.age_range, gender: b.gender, language: b.language, vibe: b.vibe,
  drink: b.drink, groupPref: b.group_pref, checkedInAt: b.checked_in_at, createdAt: b.created_at,
  isHost: !!b.is_host,
});
const candidateOf = (b: any): T6Candidate => ({
  id: b.id, userId: b.user_id, seq: new Date(b.created_at).getTime() || b.id,
  ageRange: b.age_range, gender: b.gender, language: b.language, vibe: b.vibe,
  drink: b.drink, groupPref: b.group_pref,
});

async function blockedPairs(companyId: number): Promise<Set<string>> {
  const list = await rows(sql`SELECT user_id, blocked_user_id FROM t6_pair_blocks WHERE company_id = ${companyId}`);
  return new Set(list.map((r) => pairKey(r.user_id, r.blocked_user_id)));
}
async function isBlockedMember(companyId: number, userId: string | null, phone: string): Promise<boolean> {
  const hit = await one(sql`SELECT id FROM t6_blocks WHERE company_id = ${companyId}
    AND ((${userId}::varchar IS NOT NULL AND blocked_user_id = ${userId}) OR (${phone} <> '' AND blocked_phone = ${phone})) LIMIT 1`);
  return !!hit;
}

/** Seat waiting guests into full tables; returns how many guests were newly seated. */
async function runMatching(deps: TableSixDeps, companyId: number, session: any): Promise<number> {
  if (session.host_user_id) return 0; // hosted table: the host picks who sits, no auto-matching
  const seated = await rows(sql`SELECT * FROM t6_bookings WHERE session_id = ${session.id} AND company_id = ${companyId}
    AND status IN ('matched','checked_in') AND table_no IS NOT NULL ORDER BY table_no, id`);
  const waitingRows = await rows(sql`SELECT * FROM t6_bookings WHERE session_id = ${session.id} AND company_id = ${companyId}
    AND status = 'booked' ORDER BY created_at, id`);
  if (!waitingRows.length) return 0;
  const byTable = new Map<number, T6Candidate[]>();
  for (const b of seated) byTable.set(b.table_no, [...(byTable.get(b.table_no) || []), candidateOf(b)]);
  const tableSize = cleanTableSize(session.table_size, T6_TABLE_SIZE);
  const { tables } = matchTables(waitingRows.map(candidateOf), {
    capacityTables: session.capacity_tables, tableSize,
    existingTables: Array.from(byTable.entries()).map(([tableNo, members]) => ({ tableNo, members })),
    blocked: await blockedPairs(companyId),
  });
  const waitingIds = new Set(waitingRows.map((b) => b.id));
  let nextTableNo = Math.max(0, ...Array.from(byTable.keys())) + 1;
  let newlySeated = 0;
  for (const table of tables) {
    if (table.members.length < tableSize) continue; // part-filled: nobody new is confirmed yet
    const tableNo = table.tableNo ?? nextTableNo++;
    for (const member of table.members) {
      if (!waitingIds.has(member.id)) continue;
      await db.execute(sql`UPDATE t6_bookings SET status = 'matched', table_no = ${tableNo}, updated_at = now()
        WHERE id = ${member.id} AND status = 'booked'`);
      newlySeated++;
      if (member.userId) {
        deps.notifyMember(member.userId, (lang) => ({
          title: pick(lang, { en: "🍻 Buddy Table: you're matched!", zh: "🍻 拼桌：配桌成功！", id: "🍻 Meja Teman: kamu sudah dipasangkan!" }),
          body: pick(lang, { en: "Your table and tablemates are revealed on the day. See you at Level 1!", zh: "当天揭晓你的桌号和同桌朋友。一楼见！", id: "Meja dan teman semejamu diumumkan di hari H. Sampai jumpa di Lantai 1!" }),
        }), "/table-six").catch((e) => console.error("[table-six] notify", e));
      }
    }
  }
  return newlySeated;
}

export function registerTableSixRoutes(app: Express, deps: TableSixDeps) {
  const bad = (res: Response, req: Request, status: number, en: string, zh: string, id: string) =>
    res.status(status).json({ message: tr(req, { en, zh, id }) });
  const withSchema = (handler: Handler): Handler => async (req, res) => { await ensureHostedSchema(); return handler(req, res); };
  app.use(["/api/reborn/table-six", "/api/reborn/admin/table-six"], async (_req, _res, next) => {
    try { await ensureHostedSchema(); next(); } catch (e) { next(e); }
  });
  const memberOf = async (userId: string) => {
    const me = await one(sql`SELECT first_name, last_name, username, phone_number FROM users WHERE id = ${userId}`);
    return {
      name: [me?.first_name, me?.last_name].filter(Boolean).join(" ") || me?.username || "Guest",
      phone: String(me?.phone_number || ""),
    };
  };
  // Cancel a whole session + its seats (host cancel / admin removal).
  async function cancelSessionSeats(session: any) {
    await db.execute(sql`UPDATE t6_sessions SET status = 'cancelled', updated_at = now() WHERE id = ${session.id}`);
    const seats = await rows(sql`SELECT * FROM t6_bookings WHERE session_id = ${session.id}
      AND status IN ('booked','matched','checked_in','pending')`);
    for (const b of seats) {
      const refund = b.payment_state === "paid_at_counter" && Number(b.price_paid) > 0;
      await db.execute(sql`UPDATE t6_bookings SET status = ${refund ? "refund_pending" : "cancelled"}, table_no = NULL,
        payment_state = ${refund ? "refund_pending" : b.payment_state}, updated_at = now() WHERE id = ${b.id}`);
    }
    return seats;
  }

  // ── Guest ────────────────────────────────────────────────────────────────
  app.get("/api/reborn/table-six", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const sessions = await rows(sql`SELECT s.*, (SELECT count(*)::int FROM t6_bookings b WHERE b.session_id = s.id AND b.status IN ('booked','matched','checked_in')) AS booked,
        (SELECT member_name FROM t6_bookings hb WHERE hb.session_id = s.id AND hb.is_host LIMIT 1) AS host_name
      FROM t6_sessions s WHERE s.company_id = ${companyId} AND s.status = 'open' AND s.session_date >= ${todayWib()}
      ORDER BY s.session_date, s.start_time LIMIT 30`);
    const mine = await rows(sql`SELECT b.*, s.session_date, s.start_time, s.title AS session_title, s.first_drink_included, s.table_size, s.host_user_id, s.invite_code
      FROM t6_bookings b JOIN t6_sessions s ON s.id = b.session_id
      WHERE b.company_id = ${companyId} AND b.user_id = ${userId} AND b.status NOT IN ('cancelled','refunded','rejected')
      ORDER BY s.session_date DESC LIMIT 10`);
    const myBookings = [];
    for (const b of mine) {
      // Hosted tables: approved members see each other straight away (the host
      // approved them). Admin sessions still reveal on the day.
      const reveal = !!b.table_no && (!!b.host_user_id || isRevealDay(b.session_date, todayWib()));
      let tablemates: { bookingId: number; firstName: string }[] = [];
      if (reveal) {
        const mates = await rows(sql`SELECT id, member_name FROM t6_bookings WHERE session_id = ${b.session_id}
          AND table_no = ${b.table_no} AND id <> ${b.id} AND status IN ('matched','checked_in') ORDER BY id`);
        tablemates = mates.map((m) => ({ bookingId: m.id, firstName: firstNameOf(m.member_name) }));
      }
      myBookings.push({
        ...bookingView(b), sessionDate: b.session_date, startTime: b.start_time, sessionTitle: b.session_title,
        tableSize: cleanTableSize(b.table_size, T6_TABLE_SIZE),
        firstDrinkIncluded: !!b.first_drink_included, reveal, hosted: !!b.host_user_id,
        inviteCode: b.is_host ? b.invite_code : undefined,
        tableNo: reveal ? b.table_no : null, tablemates,
        topicCards: reveal ? topicCardsFor(b.session_id, b.table_no) : [],
      });
    }
    // Tables I host: invite code to share + who is waiting / seated.
    const hostedRows = await rows(sql`SELECT s.*, (SELECT count(*)::int FROM t6_bookings b WHERE b.session_id = s.id AND b.status IN ('booked','matched','checked_in')) AS booked
      FROM t6_sessions s WHERE s.company_id = ${companyId} AND s.host_user_id = ${userId}
        AND s.status = 'open' AND s.session_date >= ${todayWib()} ORDER BY s.session_date, s.start_time LIMIT ${T6_HOST_MAX_ACTIVE + 2}`);
    const myHosted = [];
    for (const s of hostedRows) {
      const people = await rows(sql`SELECT * FROM t6_bookings WHERE session_id = ${s.id}
        AND status IN ('pending','booked','matched','checked_in') ORDER BY is_host DESC, id`);
      const person = (b: any) => ({
        bookingId: b.id, firstName: firstNameOf(b.member_name), status: b.status, isHost: !!b.is_host,
        ageRange: b.age_range, gender: b.gender, language: b.language, vibe: b.vibe, drink: b.drink,
      });
      myHosted.push({
        ...sessionView(s, s.booked, { includeCode: true }),
        pending: people.filter((b) => b.status === "pending").map(person),
        members: people.filter((b) => b.status !== "pending").map(person),
      });
    }
    res.json({ sessions: sessions.map((s) => ({ ...sessionView(s, s.booked), isMineHost: !!s.host_user_id && s.host_user_id === userId })), myBookings, myHosted, whatsapp: T6_WHATSAPP });
  }));

  async function bookSeat(req: Request, res: Response, opts: { source: "app" | "pos"; userId: string | null; name: string; phone: string; paidAtCounter: boolean }) {
    const companyId = await deps.companyId(req);
    const sessionId = Number(req.body?.sessionId);
    const questionnaire = cleanQuestionnaire(req.body); // server defaults; no questionnaire / 18+ gate
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${sessionId} AND company_id = ${companyId}`);
    if (!session || session.status !== "open") return bad(res, req, 404, "This session is not open.", "该场次未开放。", "Sesi ini tidak dibuka.");
    if (session.host_user_id) {
      // Member-hosted table: joiners are approved by the host (or join openly).
      if (opts.source === "pos" || !opts.userId) return bad(res, req, 400, "This is a member-hosted table — guests join in the app with the invite code.", "这是会员开的桌——客人需在应用内用邀请码加入。", "Ini meja buatan anggota — tamu gabung di aplikasi dengan kode undangan.");
      if (session.host_user_id === opts.userId) return bad(res, req, 409, "You already host this table — your seat is taken.", "你已经是这桌的桌主——你的座位已保留。", "Kamu sudah jadi tuan rumah meja ini — kursimu sudah ada.");
      if (await isBlockedMember(companyId, opts.userId, opts.phone)) {
        return bad(res, req, 403, `Please contact us on WhatsApp ${T6_WHATSAPP} to book.`, `请通过 WhatsApp ${T6_WHATSAPP} 联系我们预订。`, `Hubungi kami di WhatsApp ${T6_WHATSAPP} untuk memesan.`);
      }
      const dupe = await one(sql`SELECT id, status FROM t6_bookings WHERE session_id = ${sessionId} AND user_id = ${opts.userId}
        AND status IN ('pending','booked','matched','checked_in') LIMIT 1`);
      if (dupe) return bad(res, req, 409, dupe.status === "pending" ? "Your request is already waiting for the host." : "You already have a seat at this table.", dupe.status === "pending" ? "你的申请已在等待桌主批准。" : "你已经在这桌有座位了。", dupe.status === "pending" ? "Permintaanmu sudah menunggu tuan rumah." : "Kamu sudah punya kursi di meja ini.");
      const [{ n: taken }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${sessionId} AND ${ACTIVE}`);
      const size = cleanTableSize(session.table_size, T6_TABLE_SIZE);
      const openJoin = session.join_mode === "open" && taken < size;
      if (!openJoin) {
        const [{ n: pending }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${sessionId} AND status = 'pending'`);
        if (pending >= size * 3) return bad(res, req, 409, "This table has too many requests waiting.", "这桌等待批准的申请太多了。", "Meja ini punya terlalu banyak permintaan menunggu.");
      }
      const [joinBooking] = await rows(sql`INSERT INTO t6_bookings
        (company_id, session_id, user_id, member_name, phone, source, age_range, gender, language, vibe, drink, group_pref, age_confirmed, status, table_no, price_paid, payment_state)
        VALUES (${companyId}, ${sessionId}, ${opts.userId}, ${opts.name}, ${opts.phone || null}, 'app',
          ${questionnaire.ageRange}, ${questionnaire.gender}, ${questionnaire.language}, ${questionnaire.vibe},
          ${questionnaire.drink}, ${questionnaire.groupPref}, true, ${openJoin ? "matched" : "pending"}, ${openJoin ? 1 : null}, 0, 'free')
        RETURNING *`);
      deps.notifyMember(session.host_user_id, (lang) => ({
        title: pick(lang, openJoin
          ? { en: "🍻 Someone joined your Buddy Table!", zh: "🍻 有人加入了你的拼桌！", id: "🍻 Ada yang gabung mejamu!" }
          : { en: "🍻 New join request for your table", zh: "🍻 你的桌有新的加入申请", id: "🍻 Permintaan gabung baru untuk mejamu" }),
        body: pick(lang, openJoin
          ? { en: "{name} joined your table on {date} {time}.", zh: "{name} 加入了你 {date} {time} 的桌。", id: "{name} gabung mejamu pada {date} {time}." }
          : { en: "{name} wants to join your table on {date} {time}. Approve or reject in Buddy Table.", zh: "{name} 想加入你 {date} {time} 的桌。在拼桌页面批准或拒绝。", id: "{name} ingin gabung mejamu pada {date} {time}. Setujui atau tolak di Meja Teman." },
          { name: firstNameOf(opts.name), date: session.session_date, time: session.start_time }),
      }), "/table-six").catch((e) => console.error("[table-six] host notify", e));
      return res.json({ booking: bookingView(joinBooking), seated: openJoin ? 1 : 0, pending: !openJoin,
        message: tr(req, openJoin
          ? { en: "You're in! See you at the table.", zh: "加入成功！桌边见。", id: "Kamu masuk! Sampai jumpa di meja." }
          : { en: "Request sent — the host will approve you.", zh: "申请已发送——桌主会批准你。", id: "Permintaan terkirim — tuan rumah akan menyetujuimu." }) });
    }
    if (await isBlockedMember(companyId, opts.userId, opts.phone)) {
      return bad(res, req, 403, `Please contact us on WhatsApp ${T6_WHATSAPP} to book.`, `请通过 WhatsApp ${T6_WHATSAPP} 联系我们预订。`, `Hubungi kami di WhatsApp ${T6_WHATSAPP} untuk memesan.`);
    }
    if (opts.userId) {
      const dupe = await one(sql`SELECT id FROM t6_bookings WHERE session_id = ${sessionId} AND user_id = ${opts.userId} AND ${ACTIVE} LIMIT 1`);
      if (dupe) return bad(res, req, 409, "You already have a seat in this session.", "你已经订了这个场次的座位。", "Kamu sudah punya kursi di sesi ini.");
    }
    const [{ n }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${sessionId} AND ${ACTIVE}`);
    if (n >= sessionCapacity(session.capacity_tables, session.table_size)) return bad(res, req, 409, "This session is full.", "该场次已满。", "Sesi ini sudah penuh.");
    const price = Number(session.price) || 0;
    const paymentState = price <= 0 ? "free" : opts.paidAtCounter ? "paid_at_counter" : "unpaid";
    const [booking] = await rows(sql`INSERT INTO t6_bookings
      (company_id, session_id, user_id, member_name, phone, source, age_range, gender, language, vibe, drink, group_pref, age_confirmed, price_paid, payment_state)
      VALUES (${companyId}, ${sessionId}, ${opts.userId}, ${opts.name}, ${opts.phone || null}, ${opts.source},
        ${questionnaire.ageRange}, ${questionnaire.gender}, ${questionnaire.language}, ${questionnaire.vibe},
        ${questionnaire.drink}, ${questionnaire.groupPref}, true, ${opts.paidAtCounter ? price : 0}, ${paymentState})
      RETURNING *`);
    const seated = await runMatching(deps, companyId, session).catch((e) => { console.error("[table-six] match", e); return 0; });
    deps.notifyStaff((lang) => ({
      title: pick(lang, { en: "🍻 New Buddy Table seat", zh: "🍻 新的拼桌预订", id: "🍻 Kursi Meja Teman baru" }),
      body: pick(lang, { en: "{name} booked {date} {time} ({source}).", zh: "{name} 预订了 {date} {time}（{source}）。", id: "{name} memesan {date} {time} ({source})." },
        { name: opts.name, date: session.session_date, time: session.start_time, source: opts.source === "pos" ? "POS" : "app" }),
    }), "/table-six").catch((e) => console.error("[table-six] staff notify", e));
    return res.json({ booking: bookingView(booking), seated, message: tr(req, { en: "Seat booked! We match your table when enough buddies join.", zh: "预订成功！人数够了就为你配桌。", id: "Kursi terpesan! Kami pasangkan mejamu saat cukup teman bergabung." }) });
  }

  app.post("/api/reborn/table-six/bookings", requireAuth, withSchema(async (req, res) => {
    const userId = getUserId(req)!;
    const me = await memberOf(userId);
    return bookSeat(req, res, { source: "app", userId, name: me.name, phone: me.phone, paidAtCounter: false });
  }));

  // ── Member-hosted tables ─────────────────────────────────────────────────
  app.post("/api/reborn/table-six/host-sessions", requireAuth, withSchema(async (req, res) => { try {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const checked = validateHostSession(req.body, nowWib());
    if (!checked.ok) {
      const msg = {
        date: ["Pick a valid date.", "请选择有效日期。", "Pilih tanggal yang valid."],
        time: ["Pick a valid start time.", "请选择有效的开始时间。", "Pilih jam mulai yang valid."],
        size: ["Table size must be 2, 4 or 6.", "每桌人数必须是2、4或6。", "Ukuran meja harus 2, 4 atau 6."],
        past: ["That date and time has already passed.", "这个日期和时间已经过去了。", "Tanggal dan jam itu sudah lewat."],
        too_far: ["Pick a date within the next 60 days.", "请选择未来60天内的日期。", "Pilih tanggal dalam 60 hari ke depan."],
        hours: ["Start time must be within Level 1 hours: Sun–Thu 5pm–2am, Fri–Sat 5pm–3am.", "开始时间必须在一楼营业时间内：周日至周四 17:00–02:00，周五周六 17:00–03:00。", "Jam mulai harus dalam jam Lantai 1: Min–Kam 17.00–02.00, Jum–Sab 17.00–03.00."],
      }[checked.error];
      return bad(res, req, 400, msg[0], msg[1], msg[2]);
    }
    const input = checked.input;
    const me = await memberOf(userId);
    if (await isBlockedMember(companyId, userId, me.phone)) {
      return bad(res, req, 403, `Please contact us on WhatsApp ${T6_WHATSAPP}.`, `请通过 WhatsApp ${T6_WHATSAPP} 联系我们。`, `Hubungi kami di WhatsApp ${T6_WHATSAPP}.`);
    }
    // Retry-safe: a double-tap / unseen success returns the same table
    // instead of eating the host limit or erroring.
    const existing = await one(sql`SELECT s.* FROM t6_sessions s
      JOIN t6_bookings hb ON hb.session_id = s.id AND hb.is_host AND hb.user_id = ${userId}
      WHERE s.company_id = ${companyId} AND s.host_user_id = ${userId} AND s.status = 'open'
        AND s.title = ${input.title} AND s.session_date = ${input.sessionDate} AND s.start_time = ${input.startTime}
        AND s.table_size = ${input.tableSize} AND s.join_mode = ${input.joinMode}
      ORDER BY s.id DESC LIMIT 1`);
    if (existing) {
      const hostBooking = await one(sql`SELECT * FROM t6_bookings WHERE session_id = ${existing.id} AND is_host LIMIT 1`);
      return res.json({ session: sessionView(existing, 1, { includeCode: true }), booking: hostBooking ? bookingView(hostBooking) : null,
        message: tr(req, { en: "Your table is already created — share your invite code!", zh: "你的桌已经创建好了——分享邀请码吧！", id: "Mejamu sudah dibuat — bagikan kode undanganmu!" }) });
    }
    const [{ active }] = await rows(sql`SELECT count(*)::int AS active FROM t6_sessions
      WHERE company_id = ${companyId} AND host_user_id = ${userId} AND status = 'open' AND session_date >= ${todayWib()}`);
    const [{ recent }] = await rows(sql`SELECT count(*)::int AS recent FROM t6_sessions
      WHERE company_id = ${companyId} AND host_user_id = ${userId} AND created_at > now() - interval '24 hours'`);
    if (!hostCreateAllowed(active, recent)) {
      return bad(res, req, 429, `You can host up to ${T6_HOST_MAX_ACTIVE} open tables at a time. Cancel one first, or try again tomorrow.`,
        `你最多同时开 ${T6_HOST_MAX_ACTIVE} 桌。请先取消一桌，或明天再试。`,
        `Kamu bisa membuat maks ${T6_HOST_MAX_ACTIVE} meja terbuka sekaligus. Batalkan satu dulu, atau coba lagi besok.`);
    }
    // One atomic statement: session + host seat together, so a failed
    // booking insert can never leave an orphan session eating the limit.
    const q = input.questionnaire;
    let created: any = null;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      try {
        [created] = await rows(sql`WITH s AS (
            INSERT INTO t6_sessions
              (company_id, title, session_date, start_time, price, first_drink_included, capacity_tables, table_size, status, note, created_by, host_user_id, invite_code, join_mode, host_gender, join_gender, bill_mode, age_group, drink_pref)
            VALUES (${companyId}, ${input.title}, ${input.sessionDate}, ${input.startTime}, 0, false, 1, ${input.tableSize},
              'open', ${input.note || null}, ${userId}, ${userId}, ${newInviteCode()}, ${input.joinMode},
              ${input.prefs.hostGender}, ${input.prefs.joinGender}, ${input.prefs.billMode}, ${input.prefs.ageGroup}, ${input.prefs.drinkPref})
            RETURNING *
          ), b AS (
            INSERT INTO t6_bookings
              (company_id, session_id, user_id, member_name, phone, source, age_range, gender, language, vibe, drink, group_pref, age_confirmed, status, table_no, price_paid, payment_state, is_host)
            SELECT ${companyId}, s.id, ${userId}, ${me.name}, ${me.phone || null}, 'app',
              ${q.ageRange}, ${input.prefs.hostGender}, ${q.language}, ${q.vibe}, ${input.prefs.drinkPref === 'any' ? q.drink : input.prefs.drinkPref}, ${q.groupPref}, true, 'matched', 1, 0, 'free', true
            FROM s RETURNING *
          )
          SELECT (SELECT row_to_json(s) FROM s) AS session, (SELECT row_to_json(b) FROM b) AS booking`);
      } catch (e: any) { if (!String(e?.message || e).includes("t6_sessions_invite")) throw e; }
    }
    if (!created?.session) return bad(res, req, 500, "Could not create your table — please try again.", "无法创建你的桌——请重试。", "Tidak bisa membuat mejamu — coba lagi.");
    const session = created.session;
    const hostBooking = created.booking;
    deps.notifyStaff((lang) => ({
      title: pick(lang, { en: "🍻 Member hosted a Buddy Table", zh: "🍻 会员开了一桌拼桌", id: "🍻 Anggota membuat Meja Teman" }),
      body: pick(lang, { en: "{name} hosts a table of {size} on {date} {time} (code {code}).", zh: "{name} 在 {date} {time} 开了一桌{size}人桌（邀请码 {code}）。", id: "{name} membuat meja isi {size} pada {date} {time} (kode {code})." },
        { name: me.name, size: input.tableSize, date: input.sessionDate, time: input.startTime, code: session.invite_code }),
    }), "/table-six").catch((e) => console.error("[table-six] staff notify", e));
    res.json({ session: sessionView(session, 1, { includeCode: true }), booking: bookingView(hostBooking),
      message: tr(req, { en: "Your table is created — share your invite code!", zh: "你的桌已创建——分享邀请码吧！", id: "Mejamu sudah dibuat — bagikan kode undanganmu!" }) });
  } catch (e: any) {
    console.error("[table-six] host create failed", e?.message || e);
    return bad(res, req, 500, `Could not create your table: ${String(e?.message || e).slice(0, 160)}`, "无法创建你的桌，请重试。", "Tidak bisa membuat mejamu — coba lagi.");
  } }));

  // Look up a hosted table by invite code (share link / typed code).
  app.get("/api/reborn/table-six/invite/:code", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const code = cleanInviteCode(req.params.code);
    const session = code ? await one(sql`SELECT s.*, (SELECT count(*)::int FROM t6_bookings b WHERE b.session_id = s.id AND b.status IN ('booked','matched','checked_in')) AS booked,
        (SELECT member_name FROM t6_bookings hb WHERE hb.session_id = s.id AND hb.is_host LIMIT 1) AS host_name
      FROM t6_sessions s WHERE s.company_id = ${companyId} AND s.invite_code = ${code} AND s.status = 'open'`) : null;
    if (!session) return bad(res, req, 404, "Invite code not found — check the code and try again.", "找不到这个邀请码——请核对后重试。", "Kode undangan tidak ditemukan — periksa kodenya dan coba lagi.");
    res.json({ session: { ...sessionView(session, session.booked), isMineHost: session.host_user_id === getUserId(req) } });
  }));

  // Join a hosted table by invite code (no questionnaire / 18+ gate).
  app.post("/api/reborn/table-six/join", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const code = cleanInviteCode(req.body?.code);
    const session = code ? await one(sql`SELECT id FROM t6_sessions WHERE company_id = ${companyId} AND invite_code = ${code} AND status = 'open'`) : null;
    if (!session) return bad(res, req, 404, "Invite code not found — check the code and try again.", "找不到这个邀请码——请核对后重试。", "Kode undangan tidak ditemukan — periksa kodenya dan coba lagi.");
    req.body = { ...req.body, sessionId: session.id };
    const me = await memberOf(userId);
    return bookSeat(req, res, { source: "app", userId, name: me.name, phone: me.phone, paidAtCounter: false });
  }));

  // Host approves / rejects a pending joiner.
  const decideJoiner = (approve: boolean): Handler => async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    const booking = await one(sql`SELECT * FROM t6_bookings WHERE id = ${Number(req.params.bookingId)} AND session_id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    if (!session || !booking) return bad(res, req, 404, "Table or request not found.", "找不到这桌或这个申请。", "Meja atau permintaan tidak ditemukan.");
    const [{ n: taken }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${session.id} AND ${ACTIVE}`);
    const decision = approveJoinDecision({ actorUserId: userId, hostUserId: session.host_user_id, bookingStatus: booking.status, seatsTaken: taken, tableSize: session.table_size });
    if (!decision.ok && decision.error === "not_host") return bad(res, req, 403, "Only the host can decide who joins this table.", "只有桌主可以决定谁加入这桌。", "Hanya tuan rumah yang bisa memutuskan siapa yang gabung.");
    if (!decision.ok && decision.error === "not_pending") return bad(res, req, 409, "This request is no longer waiting.", "这个申请已不在等待中。", "Permintaan ini sudah tidak menunggu.");
    if (approve && !decision.ok) return bad(res, req, 409, "Your table is already full.", "你的桌已经满了。", "Mejamu sudah penuh.");
    await db.execute(sql`UPDATE t6_bookings SET status = ${approve ? "matched" : "rejected"}, table_no = ${approve ? 1 : null}, updated_at = now()
      WHERE id = ${booking.id} AND status = 'pending'`);
    if (booking.user_id) {
      deps.notifyMember(booking.user_id, (lang) => ({
        title: pick(lang, approve
          ? { en: "🍻 You're in! Host approved you", zh: "🍻 加入成功！桌主已批准你", id: "🍻 Kamu masuk! Tuan rumah menyetujuimu" }
          : { en: "Buddy Table request not approved", zh: "拼桌申请未获批准", id: "Permintaan Meja Teman tidak disetujui" }),
        body: pick(lang, approve
          ? { en: "See you at the table on {date} {time}, Level 1.", zh: "{date} {time} 一楼桌边见。", id: "Sampai jumpa di meja pada {date} {time}, Lantai 1." }
          : { en: "The host could not take you this time — try another Buddy Table night.", zh: "桌主这次无法接纳你——试试其他拼桌场次吧。", id: "Tuan rumah belum bisa menerimamu kali ini — coba malam Meja Teman lain." },
          { date: session.session_date, time: session.start_time }),
      }), "/table-six").catch((e) => console.error("[table-six] joiner notify", e));
    }
    res.json({ ok: true, approved: approve });
  };
  app.post("/api/reborn/table-six/host-sessions/:id/bookings/:bookingId/approve", requireAuth, withSchema(decideJoiner(true)));
  app.post("/api/reborn/table-six/host-sessions/:id/bookings/:bookingId/reject", requireAuth, withSchema(decideJoiner(false)));

  // Tell seated + pending joiners their hosted table was cancelled by the host.
  const notifyHostCancelled = (session: any, seats: any[], hostUserId: string) => {
    for (const b of seats) {
      if (!b.user_id || b.user_id === hostUserId) continue;
      deps.notifyMember(b.user_id, (lang) => ({
        title: pick(lang, { en: "Buddy Table cancelled by host", zh: "桌主取消了拼桌", id: "Meja Teman dibatalkan tuan rumah" }),
        body: pick(lang, { en: "The table on {date} {time} was cancelled. Sorry — pick another night!", zh: "{date} {time} 的桌已取消。抱歉——换一晚吧！", id: "Meja pada {date} {time} dibatalkan. Maaf — pilih malam lain!" },
          { date: session.session_date, time: session.start_time }),
      }), "/table-six").catch(() => {});
    }
  };

  // Host cancels their whole table; seated + pending guests are told.
  app.post("/api/reborn/table-six/host-sessions/:id/cancel", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    if (!session || session.status !== "open") return bad(res, req, 404, "This table is not open.", "这桌未开放。", "Meja ini tidak dibuka.");
    if (!canCancelHostedTable(userId, session.host_user_id, false)) return bad(res, req, 403, "Only the host can cancel this table.", "只有桌主可以取消这桌。", "Hanya tuan rumah yang bisa membatalkan meja ini.");
    const seats = await cancelSessionSeats(session);
    notifyHostCancelled(session, seats, userId);
    res.json({ ok: true, cancelled: true, message: tr(req, { en: "Your table is cancelled — joiners were told.", zh: "你的桌已取消——已通知加入者。", id: "Mejamu dibatalkan — yang gabung sudah diberi tahu." }) });
  }));


  // Host or admin/staff edits a table (Zen 2026-12-29): title, date, time,
  // size, who can join, gender, age group, drink, share/host-pay, note.
  // Capacity guard: size cannot shrink below people already seated.
  // Everyone seated/waiting (except the editor) is notified of the change.
  const editSession = (staff: boolean): Handler => async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    if (!session || session.status !== "open") return bad(res, req, 404, "This table is not open.", "这桌未开放。", "Meja ini tidak dibuka.");
    if (!staff && session.host_user_id !== userId) return bad(res, req, 403, "Only the host or admin can edit this table.", "只有桌主或管理员可以编辑这桌。", "Hanya tuan rumah atau admin yang bisa mengedit meja ini.");
    const [{ n: booked }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${session.id} AND ${ACTIVE}`);
    const checked = validateBuddyEdit(req.body, nowWib(), {
      sessionDate: session.session_date, startTime: session.start_time,
      capacityTables: session.host_user_id ? 1 : session.capacity_tables, booked,
    });
    if (!checked.ok) {
      if (checked.error === "capacity") return bad(res, req, 409,
        `${booked} people are already seated — the table cannot be smaller than that.`,
        `已有 ${booked} 人入座——桌子不能比这更小。`,
        `${booked} orang sudah duduk — meja tidak bisa lebih kecil dari itu.`);
      const msg = {
        date: ["Pick a valid date.", "请选择有效日期。", "Pilih tanggal yang valid."],
        time: ["Pick a valid start time.", "请选择有效的开始时间。", "Pilih jam mulai yang valid."],
        size: ["Table size must be 2, 4 or 6.", "每桌人数必须是2、4或6。", "Ukuran meja harus 2, 4 atau 6."],
        past: ["That date and time has already passed.", "这个日期和时间已经过去了。", "Tanggal dan jam itu sudah lewat."],
        too_far: ["Pick a date within the next 60 days.", "请选择未来60天内的日期。", "Pilih tanggal dalam 60 hari ke depan."],
        hours: ["Start time must be within Level 1 hours: Sun–Thu 5pm–2am, Fri–Sat 5pm–3am.", "开始时间必须在一楼营业时间内：周日至周四 17:00–02:00，周五周六 17:00–03:00。", "Jam mulai harus dalam jam Lantai 1: Min–Kam 17.00–02.00, Jum–Sab 17.00–03.00."],
      }[checked.error];
      return bad(res, req, 400, msg[0], msg[1], msg[2]);
    }
    const input = checked.input;
    const [updated] = await rows(sql`UPDATE t6_sessions SET title = ${input.title}, session_date = ${input.sessionDate},
      start_time = ${input.startTime}, table_size = ${input.tableSize}, join_mode = ${input.joinMode},
      host_gender = ${input.prefs.hostGender}, join_gender = ${input.prefs.joinGender}, bill_mode = ${input.prefs.billMode},
      age_group = ${input.prefs.ageGroup}, drink_pref = ${input.prefs.drinkPref}, note = ${input.note || null}, updated_at = now()
      WHERE id = ${session.id} AND company_id = ${companyId} AND status = 'open' RETURNING *`);
    if (!updated) return bad(res, req, 409, "This table just changed — refresh and try again.", "这桌刚刚有变化——请刷新后重试。", "Meja ini baru berubah — muat ulang dan coba lagi.");
    const seats = await rows(sql`SELECT user_id FROM t6_bookings WHERE session_id = ${session.id}
      AND status IN ('booked','matched','checked_in','pending') AND user_id IS NOT NULL`);
    for (const b of seats) {
      if (b.user_id === userId) continue;
      deps.notifyMember(b.user_id, (lang) => ({
        title: pick(lang, { en: "🍻 Buddy Table updated", zh: "🍻 拼桌有更新", id: "🍻 Meja Teman diperbarui" }),
        body: pick(lang, { en: "Your table is now {title} on {date} {time}, {size} people. Check Buddy Table for details.", zh: "你的桌现在是 {date} {time} 的「{title}」，{size}人桌。详情请看拼桌页面。", id: "Mejamu sekarang {title} pada {date} {time}, {size} orang. Cek Meja Teman untuk detailnya." },
          { title: input.title, date: input.sessionDate, time: input.startTime, size: input.tableSize }),
      }), "/table-six").catch(() => {});
    }
    if (staff) await deps.log(req, { targetUserId: session.host_user_id || undefined, targetId: String(session.id), action: "edit", description: `Buddy Table edited by admin (${input.sessionDate} ${input.startTime}, size ${input.tableSize})` }).catch(() => {});
    res.json({ session: sessionView(updated, booked, { includeCode: true }),
      message: tr(req, { en: "Table updated — joiners were told.", zh: "已更新——已通知加入者。", id: "Meja diperbarui — yang gabung sudah diberi tahu." }) });
  };
  app.put("/api/reborn/table-six/host-sessions/:id", requireAuth, withSchema(editSession(false)));
  app.put("/api/reborn/admin/table-six/sessions/:id/edit", deps.requireStaff(editSession(true)));

  app.post("/api/reborn/table-six/bookings/:id/cancel", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const booking = await one(sql`SELECT * FROM t6_bookings WHERE id = ${Number(req.params.id)} AND company_id = ${companyId} AND user_id = ${userId}`);
    if (!booking || !["booked", "matched", "pending"].includes(booking.status)) return bad(res, req, 409, "This seat cannot be cancelled.", "这个座位无法取消。", "Kursi ini tidak bisa dibatalkan.");
    if (booking.is_host) { // host giving up their seat cancels the whole table
      const hosted = await one(sql`SELECT * FROM t6_sessions WHERE id = ${booking.session_id} AND company_id = ${companyId}`);
      if (hosted) notifyHostCancelled(hosted, await cancelSessionSeats(hosted), userId);
      return res.json({ ok: true, cancelledTable: true });
    }
    const refund = booking.payment_state === "paid_at_counter" && Number(booking.price_paid) > 0;
    await db.execute(sql`UPDATE t6_bookings SET status = ${refund ? "refund_pending" : "cancelled"}, table_no = NULL,
      payment_state = ${refund ? "refund_pending" : booking.payment_state}, updated_at = now() WHERE id = ${booking.id}`);
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${booking.session_id}`);
    if (session) await runMatching(deps, companyId, session).catch(() => 0); // refill the freed seat (no-op for hosted)
    res.json({ ok: true, refundPending: refund });
  }));

  // Report (and optionally block) a tablemate; SOS asks staff to come over.
  app.post("/api/reborn/table-six/report", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const reportedBookingId = Number(req.body?.bookingId) || null;
    const reason = String(req.body?.reason || "").trim().slice(0, 500);
    const reported = reportedBookingId
      ? await one(sql`SELECT * FROM t6_bookings WHERE id = ${reportedBookingId} AND company_id = ${companyId}`)
      : null;
    await db.execute(sql`INSERT INTO t6_reports (company_id, session_id, reporter_user_id, reported_user_id, reported_booking_id, kind, reason)
      VALUES (${companyId}, ${reported?.session_id || Number(req.body?.sessionId) || null}, ${userId}, ${reported?.user_id || null}, ${reportedBookingId}, 'report', ${reason || null})`);
    if (req.body?.block !== false && reported?.user_id && reported.user_id !== userId) {
      await db.execute(sql`INSERT INTO t6_pair_blocks (company_id, user_id, blocked_user_id) VALUES (${companyId}, ${userId}, ${reported.user_id})
        ON CONFLICT DO NOTHING`);
    }
    deps.notifyStaff((lang) => ({
      title: pick(lang, { en: "⚠️ Buddy Table report", zh: "⚠️ 拼桌举报", id: "⚠️ Laporan Meja Teman" }),
      body: pick(lang, { en: "A guest reported a tablemate. Check Buddy Table admin.", zh: "有客人举报同桌朋友，请查看拼桌管理。", id: "Tamu melaporkan teman semeja. Cek admin Meja Teman." }),
    }), "/table-six").catch(() => {});
    res.json({ ok: true, message: tr(req, { en: "Thanks — our team will check. You won't be matched together again.", zh: "谢谢——我们会核查。你们不会再被拼到同一桌。", id: "Terima kasih — tim kami akan mengecek. Kalian tidak akan dipasangkan lagi." }) });
  }));

  app.post("/api/reborn/table-six/sos", requireAuth, withSchema(async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const note = String(req.body?.note || "").trim().slice(0, 300);
    const mine = await one(sql`SELECT * FROM t6_bookings WHERE company_id = ${companyId} AND user_id = ${userId} AND ${ACTIVE} ORDER BY id DESC LIMIT 1`);
    await db.execute(sql`INSERT INTO t6_reports (company_id, session_id, reporter_user_id, reported_booking_id, kind, reason)
      VALUES (${companyId}, ${mine?.session_id || null}, ${userId}, ${mine?.id || null}, 'sos', ${note || null})`);
    deps.notifyStaff((lang) => ({
      title: pick(lang, { en: "🆘 Buddy Table SOS", zh: "🆘 拼桌 SOS", id: "🆘 SOS Meja Teman" }),
      body: pick(lang, { en: "{name} at table {table} asks staff for help now.", zh: "{name}（{table} 号桌）现在需要员工帮忙。", id: "{name} di meja {table} minta bantuan staf sekarang." },
        { name: mine?.member_name || "Guest", table: mine?.table_no || "-" }),
    }), "/table-six").catch(() => {});
    res.json({ ok: true, message: tr(req, { en: "Staff are on the way to your table.", zh: "员工正在赶往你的桌边。", id: "Staf sedang menuju mejamu." }) });
  }));

  // ── Admin / POS (staff) ──────────────────────────────────────────────────
  app.get("/api/reborn/admin/table-six", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const sessions = await rows(sql`SELECT s.*, (SELECT count(*)::int FROM t6_bookings b WHERE b.session_id = s.id AND b.status IN ('booked','matched','checked_in')) AS booked,
        (SELECT member_name FROM t6_bookings hb WHERE hb.session_id = s.id AND hb.is_host LIMIT 1) AS host_name
      FROM t6_sessions s WHERE s.company_id = ${companyId} AND s.session_date >= ${todayWib()} - interval '7 days'
      ORDER BY s.session_date DESC, s.start_time LIMIT 60`);
    const bookings = sessions.length ? await rows(sql`SELECT * FROM t6_bookings WHERE company_id = ${companyId}
      AND session_id IN (${sql.join(sessions.map((s) => sql`${s.id}`), sql`, `)}) ORDER BY session_id, table_no NULLS LAST, id`) : [];
    const reports = await rows(sql`SELECT * FROM t6_reports WHERE company_id = ${companyId} AND status = 'open' ORDER BY id DESC LIMIT 50`);
    const blocks = await rows(sql`SELECT * FROM t6_blocks WHERE company_id = ${companyId} ORDER BY id DESC LIMIT 100`);
    res.json({
      sessions: sessions.map((s) => ({ ...sessionView(s, s.booked, { includeCode: true }), hostUserId: s.host_user_id || null, hostName: s.host_name || null })),
      bookings: bookings.map((b) => ({ ...bookingView(b), memberName: b.member_name, phone: b.phone || "", userId: b.user_id })),
      reports: reports.map((r) => ({ id: r.id, kind: r.kind, reason: r.reason || "", sessionId: r.session_id, reportedBookingId: r.reported_booking_id, createdAt: r.created_at })),
      blocks: blocks.map((b) => ({ id: b.id, blockedUserId: b.blocked_user_id, blockedPhone: b.blocked_phone || "", reason: b.reason || "" })),
    });
  }));

  app.post("/api/reborn/admin/table-six/sessions", deps.requireAdmin(async (req, res) => {
    const companyId = await deps.companyId(req);
    const input = cleanSessionInput(req.body);
    if (!input) return bad(res, req, 400, "Pick a valid date.", "请选择有效日期。", "Pilih tanggal yang valid.");
    const [session] = await rows(sql`INSERT INTO t6_sessions
      (company_id, title, session_date, start_time, price, first_drink_included, capacity_tables, table_size, status, note, created_by)
      VALUES (${companyId}, ${input.title}, ${input.sessionDate}, ${input.startTime}, ${input.price},
        ${input.firstDrinkIncluded}, ${input.capacityTables}, ${input.tableSize}, ${input.status}, ${input.note || null}, ${getUserId(req)})
      RETURNING *`);
    await deps.log(req, { targetId: String(session.id), action: "create", description: `Buddy Table session ${input.sessionDate} ${input.startTime}, price ${input.price}/person, ${input.capacityTables} table(s) of ${input.tableSize}` });
    res.json({ session: sessionView(session, 0) });
  }));

  app.put("/api/reborn/admin/table-six/sessions/:id", deps.requireAdmin(async (req, res) => {
    const companyId = await deps.companyId(req);
    const existing = await one(sql`SELECT table_size FROM t6_sessions WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    const input = cleanSessionInput(req.body, cleanTableSize(existing?.table_size, T6_TABLE_SIZE));
    if (!input) return bad(res, req, 400, "Pick a valid date.", "请选择有效日期。", "Pilih tanggal yang valid.");
    const [session] = await rows(sql`UPDATE t6_sessions SET title = ${input.title}, session_date = ${input.sessionDate},
      start_time = ${input.startTime}, price = ${input.price}, first_drink_included = ${input.firstDrinkIncluded},
      capacity_tables = ${input.capacityTables}, table_size = ${input.tableSize}, status = ${input.status}, note = ${input.note || null}, updated_at = now()
      WHERE id = ${Number(req.params.id)} AND company_id = ${companyId} RETURNING *`);
    if (!session) return bad(res, req, 404, "Session not found.", "找不到该场次。", "Sesi tidak ditemukan.");
    await runMatching(deps, companyId, session).catch(() => 0); // a bigger capacity may seat more guests
    res.json({ session: sessionView(session, 0) });
  }));

  // Admin moderation: remove a session (incl. member-hosted tables). With
  // guests seated it cancels the session AND their seats (paid seats go to
  // refund-pending) and tells them; empty sessions are deleted outright.
  app.delete("/api/reborn/admin/table-six/sessions/:id", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const id = Number(req.params.id);
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${id} AND company_id = ${companyId}`);
    if (!session) return bad(res, req, 404, "Session not found.", "找不到该场次。", "Sesi tidak ditemukan.");
    const [{ n }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${id}
      AND status IN ('booked','matched','checked_in','pending')`);
    if (n > 0) {
      const seats = await cancelSessionSeats(session);
      for (const b of seats) {
        if (!b.user_id) continue;
        deps.notifyMember(b.user_id, (lang) => ({
          title: pick(lang, { en: "Buddy Table cancelled", zh: "拼桌已取消", id: "Meja Teman dibatalkan" }),
          body: pick(lang, { en: "The table on {date} {time} was cancelled by our team. WhatsApp us if you need help.", zh: "{date} {time} 的桌已被我们取消。如需帮助请 WhatsApp 我们。", id: "Meja pada {date} {time} dibatalkan tim kami. WhatsApp kami jika butuh bantuan." },
            { date: session.session_date, time: session.start_time }),
        }), "/table-six").catch(() => {});
      }
      await deps.log(req, { targetUserId: session.host_user_id || undefined, targetId: String(id), action: "cancel", description: `Buddy Table ${session.host_user_id ? "member-hosted table" : "session"} removed by admin (${session.session_date} ${session.start_time}, ${n} seat(s) cancelled)` });
      return res.json({ ok: true, cancelled: true, message: tr(req, { en: "Table closed — everyone was told.", zh: "这桌已关闭——已通知所有人。", id: "Meja ditutup — semua sudah diberi tahu." }) });
    }
    await db.execute(sql`DELETE FROM t6_sessions WHERE id = ${id} AND company_id = ${companyId}`);
    res.json({ ok: true, deleted: true, message: tr(req, { en: "Table closed.", zh: "这桌已关闭。", id: "Meja ditutup." }) });
  }));

  app.post("/api/reborn/admin/table-six/sessions/:id/match", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    if (!session) return bad(res, req, 404, "Session not found.", "找不到该场次。", "Sesi tidak ditemukan.");
    const seated = await runMatching(deps, companyId, session);
    const [{ n: waiting }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${session.id} AND status = 'booked'`);
    res.json({ ok: true, seated, waiting });
  }));

  // Counter sale: staff sell a seat at the POS; the guest joins the same pool.
  app.post("/api/reborn/admin/table-six/bookings", deps.requireStaff(async (req, res) => {
    const name = String(req.body?.name || "").trim().slice(0, 80);
    const phone = String(req.body?.phone || "").trim().slice(0, 30);
    if (!name) return bad(res, req, 400, "Add the guest's name.", "请填写客人姓名。", "Isi nama tamu.");
    let userId: string | null = null;
    if (phone) {
      const member = await one(sql`SELECT id FROM users WHERE phone_number = ${phone} LIMIT 1`);
      userId = member?.id || null;
    }
    return bookSeat(req, res, { source: "pos", userId, name, phone, paidAtCounter: req.body?.paidAtCounter !== false });
  }));

  app.post("/api/reborn/admin/table-six/bookings/:id/check-in", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const [booking] = await rows(sql`UPDATE t6_bookings SET status = 'checked_in', checked_in_at = now(),
      payment_state = CASE WHEN payment_state = 'unpaid' THEN 'paid_at_counter' ELSE payment_state END, updated_at = now()
      WHERE id = ${Number(req.params.id)} AND company_id = ${companyId} AND status IN ('booked','matched') RETURNING *`);
    if (!booking) return bad(res, req, 409, "This seat cannot be checked in.", "这个座位无法签到。", "Kursi ini tidak bisa check-in.");
    res.json({ booking: bookingView(booking) });
  }));

  app.post("/api/reborn/admin/table-six/bookings/:id/cancel", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const booking = await one(sql`SELECT * FROM t6_bookings WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    if (!booking || !["booked", "matched", "checked_in"].includes(booking.status)) return bad(res, req, 409, "This seat cannot be cancelled.", "这个座位无法取消。", "Kursi ini tidak bisa dibatalkan.");
    const refund = req.body?.refund === true && Number(booking.price_paid) > 0;
    await db.execute(sql`UPDATE t6_bookings SET status = ${refund ? "refund_pending" : "cancelled"}, table_no = NULL,
      payment_state = ${refund ? "refund_pending" : booking.payment_state}, updated_at = now() WHERE id = ${booking.id}`);
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${booking.session_id}`);
    if (session) await runMatching(deps, companyId, session).catch(() => 0);
    await deps.log(req, { targetUserId: booking.user_id || undefined, targetId: String(booking.id), action: "cancel", description: `Buddy Table seat cancelled for ${booking.member_name}${refund ? " (refund pending)" : ""}` });
    res.json({ ok: true, refundPending: refund });
  }));

  app.post("/api/reborn/admin/table-six/bookings/:id/refund-done", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const [booking] = await rows(sql`UPDATE t6_bookings SET status = 'refunded', payment_state = 'refunded', updated_at = now()
      WHERE id = ${Number(req.params.id)} AND company_id = ${companyId} AND status = 'refund_pending' RETURNING *`);
    if (!booking) return bad(res, req, 409, "No refund is pending for this seat.", "这个座位没有待退款。", "Tidak ada refund menunggu untuk kursi ini.");
    res.json({ booking: bookingView(booking) });
  }));

  app.post("/api/reborn/admin/table-six/block", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const blockedUserId = String(req.body?.userId || "").trim() || null;
    const blockedPhone = String(req.body?.phone || "").trim().slice(0, 30) || null;
    if (!blockedUserId && !blockedPhone) return bad(res, req, 400, "Pick a member or phone to block.", "请选择要拉黑的会员或电话。", "Pilih anggota atau nomor untuk diblokir.");
    await db.execute(sql`INSERT INTO t6_blocks (company_id, blocked_user_id, blocked_phone, reason, created_by)
      VALUES (${companyId}, ${blockedUserId}, ${blockedPhone}, ${String(req.body?.reason || "").slice(0, 300) || null}, ${getUserId(req)})`);
    await deps.log(req, { targetUserId: blockedUserId || undefined, targetId: blockedUserId || blockedPhone || "", action: "block", description: "Blocked from Buddy Table" });
    res.json({ ok: true });
  }));

  app.delete("/api/reborn/admin/table-six/block/:id", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    await db.execute(sql`DELETE FROM t6_blocks WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    res.json({ ok: true });
  }));

  app.post("/api/reborn/admin/table-six/reports/:id", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const status = req.body?.status === "dismissed" ? "dismissed" : "actioned";
    await db.execute(sql`UPDATE t6_reports SET status = ${status}, reviewed_by = ${getUserId(req)}, reviewed_at = now()
      WHERE id = ${Number(req.params.id)} AND company_id = ${companyId}`);
    res.json({ ok: true });
  }));
}
