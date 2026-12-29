import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canJoinTable, cleanQuestionnaire, cleanSessionInput, firstNameOf, isRevealDay,
  isWeekdayFocus, matchTables, pairKey, pairScore, sessionCapacity, topicCardsFor, type T6Candidate,
} from "./tableForSix";

let seq = 0;
const guest = (over: Partial<T6Candidate> = {}): T6Candidate => ({
  id: ++seq, userId: `u${seq}`, seq,
  ageRange: "25-34", gender: "male", language: "zh", vibe: "chill",
  drink: "beer", groupPref: "mixed", ...over,
});
const guests = (n: number, over: Partial<T6Candidate> = {}) => Array.from({ length: n }, () => guest(over));

test("should book with no questionnaire and no 18+ gate", () => {
  assert.deepEqual(cleanQuestionnaire({}), cleanQuestionnaire({ ageConfirmed: false }));
  assert.deepEqual(cleanQuestionnaire(), cleanQuestionnaire({ ageConfirmed: true }));
});

test("should use server defaults and ignore any legacy questionnaire fields", () => {
  // Zen 2026-12-29 removed the questionnaire: age/gender/language/vibe/drink
  // are no longer collected, even if an old client still sends them.
  assert.deepEqual(
    cleanQuestionnaire({ ageRange: "45+", gender: "female", language: "zh", vibe: "party", drink: "soju", groupPref: "all_women" }),
    { ageRange: "25-34", gender: "other", language: "en", vibe: "chill", drink: "beer", groupPref: "mixed" },
  );
});

test("should still match a table from server-default bookings, earliest first", () => {
  const pool = Array.from({ length: 5 }, (_, i) => ({
    ...cleanQuestionnaire(), id: 1000 + i, userId: `d${i}`, seq: i,
  }));
  const { tables, waiting } = matchTables(pool, { capacityTables: 1, tableSize: 4 });
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].members.map((m) => m.id), [1000, 1001, 1002, 1003]);
  assert.deepEqual(waiting.map((m) => m.id), [1004]);
});

test("should default a new session price to 0 (no invented price)", () => {
  const s = cleanSessionInput({ sessionDate: "2026-12-28" });
  assert.equal(s?.price, 0);
  assert.equal(s?.capacityTables, 1);
  assert.equal(cleanSessionInput({ sessionDate: "28/12/2026" }), null);
});

test("should flag Sun-Thu as the weekday focus", () => {
  assert.equal(isWeekdayFocus("2026-12-27"), true); // Sunday
  assert.equal(isWeekdayFocus("2026-12-31"), true); // Thursday
  assert.equal(isWeekdayFocus("2027-01-01"), false); // Friday
});

test("should reveal tablemates only on the day", () => {
  assert.equal(isRevealDay("2026-12-28", "2026-12-27"), false);
  assert.equal(isRevealDay("2026-12-28", "2026-12-28"), true);
});

test("should score shared language and vibe above a mismatch", () => {
  const a = guest();
  assert.ok(pairScore(a, guest()) > pairScore(a, guest({ language: "id", vibe: "party", ageRange: "45+" })));
});

test("should form one full table of six and leave the rest waiting", () => {
  const pool = guests(8);
  const { tables, waiting } = matchTables(pool, { capacityTables: 2 });
  assert.equal(tables.length, 1);
  assert.equal(tables[0].members.length, 6);
  assert.equal(waiting.length, 2);
});

test("should match same-language guests together first", () => {
  const zh = guests(6, { language: "zh" });
  const id = guests(6, { language: "id" });
  const { tables } = matchTables([...zh.slice(0, 3), ...id, ...zh.slice(3)], { capacityTables: 2 });
  assert.equal(tables.length, 2);
  for (const t of tables) assert.equal(new Set(t.members.map((g) => g.language)).size, 1);
});

test("should keep an all-women table all women", () => {
  const women = guests(6, { gender: "female", groupPref: "all_women" });
  const men = guests(6, { gender: "male" });
  const { tables, waiting } = matchTables([...men.slice(0, 2), ...women, ...men.slice(2)], { capacityTables: 2 });
  const allWomen = tables.find((t) => t.members.some((g) => g.groupPref === "all_women"))?.members;
  assert.ok(allWomen);
  assert.ok(allWomen.every((g) => g.gender === "female"));
  assert.equal(waiting.length, 0);
});

test("should not force an all-women table when too few women booked", () => {
  const pool = [guest({ gender: "female", groupPref: "all_women" }), ...guests(5, { gender: "male" })];
  const { tables, waiting } = matchTables(pool, { capacityTables: 1 });
  assert.equal(tables.length, 0);
  assert.equal(waiting.length, 6);
});

test("should never seat a blocked pair together", () => {
  const a = guest(); const b = guest();
  const blocked = new Set([pairKey(a.userId!, b.userId!)]);
  assert.equal(canJoinTable(b, [a], blocked), false);
  const pool = [a, b, ...guests(10)];
  const { tables } = matchTables(pool, { capacityTables: 2, blocked });
  for (const t of tables) assert.ok(!(t.members.includes(a) && t.members.includes(b)));
});

test("should respect the table capacity", () => {
  const { tables, waiting } = matchTables(guests(18), { capacityTables: 2 });
  assert.equal(tables.length, 2);
  assert.equal(waiting.length, 6);
});

test("should top up a part-filled table after a cancellation", () => {
  const existing = guests(5);
  const pool = guests(3);
  const { tables, waiting } = matchTables(pool, { capacityTables: 1, existingTables: [{ tableNo: 1, members: existing }] });
  assert.equal(tables.length, 1);
  assert.equal(tables[0].members.length, 6);
  assert.equal(waiting.length, 2);
});

test("should be deterministic for the same pool", () => {
  const pool = [...guests(4, { language: "en", vibe: "party" }), ...guests(8)];
  const run = () => matchTables(pool, { capacityTables: 2 }).tables.map((t) => t.members.map((g) => g.id).join(","));
  assert.deepEqual(run(), run());
});

test("should give a table three stable Doluruu cards in all languages", () => {
  const cards = topicCardsFor(3, 1);
  assert.equal(cards.length, 3);
  assert.deepEqual(cards, topicCardsFor(3, 1));
  for (const c of cards) assert.ok(c.en && c.zh && c.id);
});

test("should reveal first names only", () => {
  assert.equal(firstNameOf("Mei Ling Tan"), "Mei");
  assert.equal(firstNameOf(""), "Guest");
});

test("should default a new session to a table of 4, and only accept 2/4/6", () => {
  assert.equal(cleanSessionInput({ sessionDate: "2026-12-28" })?.tableSize, 4);
  assert.equal(cleanSessionInput({ sessionDate: "2026-12-28", tableSize: 2 })?.tableSize, 2);
  assert.equal(cleanSessionInput({ sessionDate: "2026-12-28", tableSize: 6 })?.tableSize, 6);
  assert.equal(cleanSessionInput({ sessionDate: "2026-12-28", tableSize: 5 })?.tableSize, 4);
  assert.equal(cleanSessionInput({ sessionDate: "2026-12-28", tableSize: "x" })?.tableSize, 4);
  // Editing an old session without a size keeps its legacy 6.
  assert.equal(cleanSessionInput({ sessionDate: "2026-12-28" }, 6)?.tableSize, 6);
});

test("should count capacity as tables x table size", () => {
  assert.equal(sessionCapacity(1, 2), 2);
  assert.equal(sessionCapacity(3, 4), 12);
  assert.equal(sessionCapacity(2, 6), 12);
  assert.equal(sessionCapacity(2, undefined), 12); // old rows: legacy 6
});

test("should match tables of 2 and leave the odd guest waiting", () => {
  const { tables, waiting } = matchTables(guests(5), { capacityTables: 3, tableSize: 2 });
  assert.equal(tables.length, 2);
  assert.ok(tables.every((t) => t.members.length === 2));
  assert.equal(waiting.length, 1);
});

test("should match tables of 4 within the table capacity", () => {
  const { tables, waiting } = matchTables(guests(12), { capacityTables: 2, tableSize: 4 });
  assert.equal(tables.length, 2);
  assert.ok(tables.every((t) => t.members.length === 4));
  assert.equal(waiting.length, 4);
});

test("should still match tables of 6 when the session asks for 6", () => {
  const { tables, waiting } = matchTables(guests(13), { capacityTables: 3, tableSize: 6 });
  assert.equal(tables.length, 2);
  assert.ok(tables.every((t) => t.members.length === 6));
  assert.equal(waiting.length, 1);
});

test("should top up a part-filled table of 4 after a cancellation", () => {
  const existing = guests(3);
  const { tables, waiting } = matchTables(guests(2), { capacityTables: 1, tableSize: 4, existingTables: [{ tableNo: 1, members: existing }] });
  assert.equal(tables.length, 1);
  assert.equal(tables[0].members.length, 4);
  assert.equal(waiting.length, 1);
});

test("should keep an all-women table of 2 all women, and never seat a blocked pair of 2", () => {
  const women = guests(2, { gender: "female", groupPref: "all_women" });
  const men = guests(2, { gender: "male" });
  const { tables } = matchTables([...women, ...men], { capacityTables: 2, tableSize: 2 });
  const allWomen = tables.find((t) => t.members.some((g) => g.groupPref === "all_women"))?.members;
  assert.ok(allWomen?.every((g) => g.gender === "female"));
  const a = guest(); const b = guest();
  const blocked = new Set([pairKey(a.userId!, b.userId!)]);
  assert.equal(canJoinTable(b, [a], blocked, 2), false);
  assert.equal(canJoinTable(b, [a, guest()], blocked, 2), false); // table of 2 is full
});

// ── Member-hosted tables (Zen 2026-12-28: user can create also) ─────────────
import {
  approveJoinDecision, canCancelHostedTable, canCloseBuddyTable, canEditBuddyTable, cleanInviteCode, hostCreateAllowed, validateBuddyEdit,
  isWithinVenueHours, validateHostSession, T6_HOST_MAX_ACTIVE, T6_HOST_MAX_PER_DAY,
} from "./tableForSix";

const NOW = { date: "2026-12-28", time: "21:27" }; // Monday night, WIB
const hostForm = (over: Record<string, unknown> = {}) => ({
  sessionDate: "2026-12-29", startTime: "20:00", tableSize: 4, ...over,
});

test("should accept a member-hosted table and ignore any member-set price", () => {
  const r = validateHostSession(hostForm({ price: 500000, capacityTables: 9, joinMode: "open" }), NOW);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.input.tableSize, 4);
    assert.equal(r.input.joinMode, "open");
    assert.equal("price" in r.input, false); // hosted tables are free / pay at counter
    assert.equal("capacityTables" in r.input, false); // exactly one table
  }
  const dflt = validateHostSession(hostForm({ tableSize: 2 }), NOW);
  assert.ok(dflt.ok && dflt.input.joinMode === "approve"); // host approves by default
});

test("should create a hosted table with no 18+ confirm", () => {
  assert.ok(validateHostSession(hostForm(), NOW).ok);
  assert.ok(validateHostSession(hostForm({ ageConfirmed: false }), NOW).ok);
});

test("should keep host preferences and default the rest", () => {
  const r = validateHostSession(hostForm({
    hostGender: "female", joinGender: "female", billMode: "host_pays", ageGroup: "25-34", drinkPref: "soju",
  }), NOW);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.input.prefs, {
    hostGender: "female", joinGender: "female", billMode: "host_pays", ageGroup: "25-34", drinkPref: "soju",
  });
  const d = validateHostSession(hostForm({ hostGender: "x", joinGender: "x", billMode: "x", ageGroup: "x", drinkPref: "x" }), NOW);
  assert.ok(d.ok);
  if (d.ok) assert.deepEqual(d.input.prefs, {
    hostGender: "other", joinGender: "any", billMode: "share", ageGroup: "any", drinkPref: "any",
  });
});

test("should only allow hosted table sizes 2, 4 or 6", () => {
  for (const size of [2, 4, 6]) assert.ok(validateHostSession(hostForm({ tableSize: size }), NOW).ok);
  for (const size of [1, 3, 5, 8, "x", undefined]) {
    assert.deepEqual(validateHostSession(hostForm({ tableSize: size }), NOW), { ok: false, error: "size" });
  }
});

test("should enforce Level 1 venue hours for hosted tables", () => {
  // Mon 2026-12-28: Sun-Thu doors 17:00-02:00.
  assert.equal(isWithinVenueHours("2026-12-28", "16:59"), false);
  assert.equal(isWithinVenueHours("2026-12-28", "17:00"), true);
  assert.equal(isWithinVenueHours("2026-12-28", "23:59"), true);
  assert.equal(isWithinVenueHours("2026-12-29", "01:30"), true); // Mon night, before 02:00 close
  assert.equal(isWithinVenueHours("2026-12-29", "02:00"), false); // closing time is too late to start
  assert.equal(isWithinVenueHours("2026-12-29", "12:00"), false); // daytime
  // Fri 2027-01-01 / Sat 2027-01-02 nights close 03:00.
  assert.equal(isWithinVenueHours("2027-01-02", "02:30"), true); // Fri night
  assert.equal(isWithinVenueHours("2027-01-03", "02:30"), true); // Sat night
  assert.equal(isWithinVenueHours("2027-01-04", "02:30"), false); // Sun night closes 02:00
  assert.deepEqual(validateHostSession(hostForm({ startTime: "16:00" }), NOW), { ok: false, error: "hours" });
  assert.deepEqual(validateHostSession(hostForm({ startTime: "9pm" }), NOW), { ok: false, error: "time" });
});

test("should refuse hosted tables in the past or too far ahead", () => {
  assert.deepEqual(validateHostSession(hostForm({ sessionDate: "2026-12-28", startTime: "21:00" }), NOW), { ok: false, error: "past" });
  assert.deepEqual(validateHostSession(hostForm({ sessionDate: "2026-12-27" }), NOW), { ok: false, error: "past" });
  assert.ok(validateHostSession(hostForm({ sessionDate: "2026-12-28", startTime: "22:00" }), NOW).ok); // tonight, later
  assert.deepEqual(validateHostSession(hostForm({ sessionDate: "2027-06-01" }), NOW), { ok: false, error: "too_far" });
  assert.deepEqual(validateHostSession(hostForm({ sessionDate: "29/12/2026" }), NOW), { ok: false, error: "date" });
});

test("should rate-limit hosted table creation (anti-spam)", () => {
  assert.equal(hostCreateAllowed(0, 0), true);
  assert.equal(hostCreateAllowed(T6_HOST_MAX_ACTIVE - 1, T6_HOST_MAX_PER_DAY - 1), true);
  assert.equal(hostCreateAllowed(T6_HOST_MAX_ACTIVE, 0), false); // too many open tables
  assert.equal(hostCreateAllowed(0, T6_HOST_MAX_PER_DAY), false); // too many created in 24h
});

test("should clean invite codes for share links", () => {
  assert.equal(cleanInviteCode(" buddy7k2 "), "BUDDY7K2");
  assert.equal(cleanInviteCode("ab-cd-12"), "ABCD12");
  assert.equal(cleanInviteCode("short"), "");
  assert.equal(cleanInviteCode(""), "");
  assert.equal(cleanInviteCode(null), "");
});

test("should let only the host approve a pending joiner, and only into a free seat", () => {
  const base = { actorUserId: "host1", hostUserId: "host1", bookingStatus: "pending", seatsTaken: 1, tableSize: 4 };
  assert.deepEqual(approveJoinDecision(base), { ok: true }); // host seat taken, 3 left
  assert.deepEqual(approveJoinDecision({ ...base, actorUserId: "guest9" }), { ok: false, error: "not_host" });
  assert.deepEqual(approveJoinDecision({ ...base, hostUserId: null }), { ok: false, error: "not_host" });
  assert.deepEqual(approveJoinDecision({ ...base, bookingStatus: "matched" }), { ok: false, error: "not_pending" });
  assert.deepEqual(approveJoinDecision({ ...base, seatsTaken: 4 }), { ok: false, error: "full" });
});

test("should let the host or staff cancel a hosted table, nobody else", () => {
  assert.equal(canCancelHostedTable("host1", "host1", false), true);
  assert.equal(canCancelHostedTable("guest9", "host1", false), false);
  assert.equal(canCancelHostedTable("staff1", "host1", true), true); // admin moderation
  assert.equal(canCancelHostedTable("guest9", null, false), false);
});

test("should accept Zen's live form: Tuesday kaki, tonight 20:00, size 4, anyone can join", () => {
  // Zen 2026-12-29 19:23 WIB screenshot: title Tuesday kaki, 12/29/2026,
  // 08:00 PM, table size 4, Anyone can join.
  const r = validateHostSession({
    title: "Tuesday kaki", sessionDate: "2026-12-29", startTime: "20:00",
    tableSize: 4, joinMode: "open", note: "",
  }, { date: "2026-12-29", time: "19:23" });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.input.title, "Tuesday kaki"); assert.equal(r.input.joinMode, "open"); }
});

test("should show the admin close button only to admin/staff, never guests", () => {
  assert.equal(canCloseBuddyTable("admin"), true);
  assert.equal(canCloseBuddyTable("staff"), true);
  assert.equal(canCloseBuddyTable("member"), false);
  assert.equal(canCloseBuddyTable(""), false);
  assert.equal(canCloseBuddyTable(null), false);
  assert.equal(canCloseBuddyTable(undefined), false);
});

test("should let host or admin edit, and guard capacity + just-passed time", () => {
  assert.equal(canEditBuddyTable("host1", "host1", false), true);
  assert.equal(canEditBuddyTable("admin1", "host1", true), true);
  assert.equal(canEditBuddyTable("guest9", "host1", false), false);
  const existing = { sessionDate: "2026-12-29", startTime: "20:00", capacityTables: 1, booked: 3 };
  const now = { date: "2026-12-29", time: "20:51" };
  // Keeping tonight 20:00 (just passed) while editing title/prefs: allowed.
  const keep = validateBuddyEdit({ title: "Tuesday kaki 2", sessionDate: "2026-12-29", startTime: "20:00", tableSize: 4, billMode: "host_pays" }, now, existing);
  assert.ok(keep.ok);
  if (keep.ok) assert.equal(keep.input.prefs.billMode, "host_pays");
  // Shrinking to 2 with 3 seated: capacity guard.
  assert.deepEqual(
    validateBuddyEdit({ sessionDate: "2026-12-29", startTime: "20:00", tableSize: 2 }, now, existing),
    { ok: false, error: "capacity" });
  // Moving to a different past time: still rejected.
  assert.deepEqual(
    validateBuddyEdit({ sessionDate: "2026-12-29", startTime: "19:00", tableSize: 4 }, now, existing),
    { ok: false, error: "past" });
  // Admin session: capacity is tables x size (4 tables of 4, 16 booked).
  assert.deepEqual(
    validateBuddyEdit({ sessionDate: "2026-12-30", startTime: "20:00", tableSize: 2 }, now,
      { sessionDate: "2026-12-29", startTime: "20:00", capacityTables: 4, booked: 16 }),
    { ok: false, error: "capacity" });
});
