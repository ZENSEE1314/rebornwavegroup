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

test("should refuse a questionnaire without the 18+ confirm", () => {
  assert.equal(cleanQuestionnaire({ ageRange: "25-34" }), null);
  assert.ok(cleanQuestionnaire({ ageConfirmed: true }));
});

test("should only keep all-women preference for women", () => {
  assert.equal(cleanQuestionnaire({ ageConfirmed: true, gender: "male", groupPref: "all_women" })?.groupPref, "mixed");
  assert.equal(cleanQuestionnaire({ ageConfirmed: true, gender: "female", groupPref: "all_women" })?.groupPref, "all_women");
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
