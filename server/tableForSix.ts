// Buddy Table 拼桌 routes (route kept /table-six): members book one seat, the
// matcher (shared/tableForSix.ts) seats 2/4/6 strangers at a table (admin picks
// per session, default 4; old sessions stay 6), staff run sessions / check-in / safety from
// the same page, and a counter (POS) seat sale joins the same pool.
// Tables are created in ensureBridgeXSchema (server/bridgeX.ts), like quest_claims.
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import {
  cleanQuestionnaire, cleanSessionInput, cleanTableSize, firstNameOf, isRevealDay, isWeekdayFocus,
  matchTables, pairKey, sessionCapacity, topicCardsFor, T6_TABLE_SIZE, T6_WHATSAPP,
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
const ACTIVE = sql`status IN ('booked','matched','checked_in')`;

const sessionView = (s: any, booked: number) => ({
  id: s.id, title: s.title, sessionDate: s.session_date, startTime: s.start_time,
  price: Number(s.price) || 0, firstDrinkIncluded: !!s.first_drink_included,
  capacityTables: s.capacity_tables, tableSize: cleanTableSize(s.table_size, T6_TABLE_SIZE),
  status: s.status, note: s.note || "",
  weekdayFocus: isWeekdayFocus(s.session_date),
  seatsLeft: Math.max(0, sessionCapacity(s.capacity_tables, s.table_size) - booked),
});
const bookingView = (b: any) => ({
  id: b.id, sessionId: b.session_id, status: b.status, tableNo: b.table_no,
  source: b.source, pricePaid: Number(b.price_paid) || 0, paymentState: b.payment_state,
  ageRange: b.age_range, gender: b.gender, language: b.language, vibe: b.vibe,
  drink: b.drink, groupPref: b.group_pref, checkedInAt: b.checked_in_at, createdAt: b.created_at,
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

  // ── Guest ────────────────────────────────────────────────────────────────
  app.get("/api/reborn/table-six", requireAuth, async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const sessions = await rows(sql`SELECT s.*, (SELECT count(*)::int FROM t6_bookings b WHERE b.session_id = s.id AND b.status IN ('booked','matched','checked_in')) AS booked
      FROM t6_sessions s WHERE s.company_id = ${companyId} AND s.status = 'open' AND s.session_date >= ${todayWib()}
      ORDER BY s.session_date, s.start_time LIMIT 30`);
    const mine = await rows(sql`SELECT b.*, s.session_date, s.start_time, s.title AS session_title, s.first_drink_included, s.table_size
      FROM t6_bookings b JOIN t6_sessions s ON s.id = b.session_id
      WHERE b.company_id = ${companyId} AND b.user_id = ${userId} AND b.status NOT IN ('cancelled','refunded')
      ORDER BY s.session_date DESC LIMIT 10`);
    const myBookings = [];
    for (const b of mine) {
      const reveal = !!b.table_no && isRevealDay(b.session_date, todayWib());
      let tablemates: { bookingId: number; firstName: string }[] = [];
      if (reveal) {
        const mates = await rows(sql`SELECT id, member_name FROM t6_bookings WHERE session_id = ${b.session_id}
          AND table_no = ${b.table_no} AND id <> ${b.id} AND status IN ('matched','checked_in') ORDER BY id`);
        tablemates = mates.map((m) => ({ bookingId: m.id, firstName: firstNameOf(m.member_name) }));
      }
      myBookings.push({
        ...bookingView(b), sessionDate: b.session_date, startTime: b.start_time, sessionTitle: b.session_title,
        tableSize: cleanTableSize(b.table_size, T6_TABLE_SIZE),
        firstDrinkIncluded: !!b.first_drink_included, reveal,
        tableNo: reveal ? b.table_no : null, tablemates,
        topicCards: reveal ? topicCardsFor(b.session_id, b.table_no) : [],
      });
    }
    res.json({ sessions: sessions.map((s) => sessionView(s, s.booked)), myBookings, whatsapp: T6_WHATSAPP });
  });

  async function bookSeat(req: Request, res: Response, opts: { source: "app" | "pos"; userId: string | null; name: string; phone: string; paidAtCounter: boolean }) {
    const companyId = await deps.companyId(req);
    const sessionId = Number(req.body?.sessionId);
    const questionnaire = cleanQuestionnaire(req.body);
    if (!questionnaire) return bad(res, req, 400, "Please confirm you are 18 or older.", "请确认你已满18岁。", "Konfirmasi kamu berusia 18 tahun ke atas.");
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${sessionId} AND company_id = ${companyId}`);
    if (!session || session.status !== "open") return bad(res, req, 404, "This session is not open.", "该场次未开放。", "Sesi ini tidak dibuka.");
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

  app.post("/api/reborn/table-six/bookings", requireAuth, async (req, res) => {
    const userId = getUserId(req)!;
    const me = await one(sql`SELECT first_name, last_name, username, phone_number FROM users WHERE id = ${userId}`);
    const name = [me?.first_name, me?.last_name].filter(Boolean).join(" ") || me?.username || "Guest";
    return bookSeat(req, res, { source: "app", userId, name, phone: String(me?.phone_number || ""), paidAtCounter: false });
  });

  app.post("/api/reborn/table-six/bookings/:id/cancel", requireAuth, async (req, res) => {
    const companyId = await deps.companyId(req);
    const userId = getUserId(req)!;
    const booking = await one(sql`SELECT * FROM t6_bookings WHERE id = ${Number(req.params.id)} AND company_id = ${companyId} AND user_id = ${userId}`);
    if (!booking || !["booked", "matched"].includes(booking.status)) return bad(res, req, 409, "This seat cannot be cancelled.", "这个座位无法取消。", "Kursi ini tidak bisa dibatalkan.");
    const refund = booking.payment_state === "paid_at_counter" && Number(booking.price_paid) > 0;
    await db.execute(sql`UPDATE t6_bookings SET status = ${refund ? "refund_pending" : "cancelled"}, table_no = NULL,
      payment_state = ${refund ? "refund_pending" : booking.payment_state}, updated_at = now() WHERE id = ${booking.id}`);
    const session = await one(sql`SELECT * FROM t6_sessions WHERE id = ${booking.session_id}`);
    if (session) await runMatching(deps, companyId, session).catch(() => 0); // refill the freed seat
    res.json({ ok: true, refundPending: refund });
  });

  // Report (and optionally block) a tablemate; SOS asks staff to come over.
  app.post("/api/reborn/table-six/report", requireAuth, async (req, res) => {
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
  });

  app.post("/api/reborn/table-six/sos", requireAuth, async (req, res) => {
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
  });

  // ── Admin / POS (staff) ──────────────────────────────────────────────────
  app.get("/api/reborn/admin/table-six", deps.requireStaff(async (req, res) => {
    const companyId = await deps.companyId(req);
    const sessions = await rows(sql`SELECT s.*, (SELECT count(*)::int FROM t6_bookings b WHERE b.session_id = s.id AND b.status IN ('booked','matched','checked_in')) AS booked
      FROM t6_sessions s WHERE s.company_id = ${companyId} AND s.session_date >= ${todayWib()} - interval '7 days'
      ORDER BY s.session_date DESC, s.start_time LIMIT 60`);
    const bookings = sessions.length ? await rows(sql`SELECT * FROM t6_bookings WHERE company_id = ${companyId}
      AND session_id IN (${sql.join(sessions.map((s) => sql`${s.id}`), sql`, `)}) ORDER BY session_id, table_no NULLS LAST, id`) : [];
    const reports = await rows(sql`SELECT * FROM t6_reports WHERE company_id = ${companyId} AND status = 'open' ORDER BY id DESC LIMIT 50`);
    const blocks = await rows(sql`SELECT * FROM t6_blocks WHERE company_id = ${companyId} ORDER BY id DESC LIMIT 100`);
    res.json({
      sessions: sessions.map((s) => sessionView(s, s.booked)),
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

  app.delete("/api/reborn/admin/table-six/sessions/:id", deps.requireAdmin(async (req, res) => {
    const companyId = await deps.companyId(req);
    const id = Number(req.params.id);
    const [{ n }] = await rows(sql`SELECT count(*)::int AS n FROM t6_bookings WHERE session_id = ${id} AND ${ACTIVE}`);
    if (n > 0) { // guests booked: cancel the session instead of deleting their seats
      await db.execute(sql`UPDATE t6_sessions SET status = 'cancelled', updated_at = now() WHERE id = ${id} AND company_id = ${companyId}`);
      return res.json({ ok: true, cancelled: true });
    }
    await db.execute(sql`DELETE FROM t6_sessions WHERE id = ${id} AND company_id = ${companyId}`);
    res.json({ ok: true, deleted: true });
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
