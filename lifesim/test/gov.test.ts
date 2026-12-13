import { test } from "node:test";
import assert from "node:assert/strict";
import { adminBiz, hours, T0 } from "./helpers.ts";
import * as A from "../src/engine/actions.ts";
import * as J from "../src/engine/justice.ts";
import { catchUp } from "../src/engine/tick.ts";
import { GameError } from "../src/errors.ts";
import { createWorld, dayOf } from "../src/world.ts";
import type { Player, World } from "../src/types.ts";

const code = (fn: () => unknown): string => {
  try { fn(); } catch (e) { if (e instanceof GameError) return e.code; throw e; }
  return "no-error";
};
const D0 = dayOf(T0);
const at = (day: number): number => T0 + (day - D0) * 3_600_000;
const adult = (w: World, name: string, band: "child" | "teen" | "adult" = "adult"): Player => A.register(w, name, band, T0);
const stay = (w: World, ...ps: Player[]) => { for (const p of ps) p.activeTick = dayOf(at(w.tick + 1)); };
const sureCrime = (w: World, kind: string, chance: number) => { w.settings.crime.success[kind] = chance >= 1 ? 5 : chance; }; // 5 beats any staff penalty
const join = (w: World, p: Player, role: "police" | "prosecutor" | "judge") => w.gov.services.push({ playerId: p.id, role, status: "active", since: 0 });

// run a whole election: everybody votes for the first candidate of each office
function holdElection(w: World, voters: Player[], runners: Record<string, Player>) {
  catchUp(w, at(D0 + 5));
  for (const [office, p] of Object.entries(runners)) A.standFor(w, p, office, at(D0 + 5));
  for (const v of voters) for (const office of Object.keys(runners)) A.castVote(w, v, office, runners[office]!.id, at(D0 + 8));
  catchUp(w, at(D0 + 11));
}

test("tax and fines go to the government treasury, not into thin air", () => {
  const w = createWorld(T0);
  const p = adult(w, "Worker");
  A.applyJob(w, p, adminBiz(w, "grocery").id, T0);
  catchUp(w, at(D0 + 1));
  assert.ok(w.gov.treasury > 0, "income tax reached the treasury");
  assert.equal(w.gov.collected, w.gov.treasury);
});

test("election: nomination, one vote per office, tally, term and next election", () => {
  const w = createWorld(T0);
  const a = adult(w, "Ann"), b = adult(w, "Bob"), c = adult(w, "Cat"), teen = adult(w, "Tee", "teen"), kid = adult(w, "Kid", "child");
  catchUp(w, at(D0 + 1));
  assert.equal(code(() => A.standFor(w, a, "president", at(D0 + 1))), "err.notNomination"); // too early
  catchUp(w, at(D0 + 5));
  A.standFor(w, a, "president", at(D0 + 5));
  A.standFor(w, b, "finance", at(D0 + 5));
  assert.equal(code(() => A.standFor(w, a, "justice", at(D0 + 5))), "err.alreadyCandidate");
  assert.equal(code(() => A.standFor(w, teen, "interior", at(D0 + 5))), "err.adultOnly");
  assert.equal(code(() => A.castVote(w, a, "president", a.id, at(D0 + 5))), "err.notVoting");
  catchUp(w, at(D0 + 8));
  assert.equal(code(() => A.castVote(w, kid, "president", a.id, at(D0 + 8))), "err.cantVote");
  assert.equal(code(() => A.castVote(w, c, "president", c.id, at(D0 + 8))), "err.noCandidate");
  A.castVote(w, c, "president", a.id, at(D0 + 8));
  A.castVote(w, teen, "president", a.id, at(D0 + 8)); // teens may vote
  A.castVote(w, b, "president", a.id, at(D0 + 8));
  assert.equal(code(() => A.castVote(w, c, "president", a.id, at(D0 + 9))), "err.alreadyVoted");
  A.castVote(w, c, "finance", b.id, at(D0 + 9));
  catchUp(w, at(D0 + 11));
  assert.equal(w.gov.offices.president.holder, a.id); // 3 votes to none
  assert.equal(w.gov.offices.finance.holder, b.id);
  assert.equal(w.gov.offices.justice.holder, null); // nobody stood
  assert.ok(w.gov.news.some((n) => n.key === "news.elected"));
  assert.equal(w.gov.termEnd, D0 + 11 + 30);
  // the next election is planned so its winners start when this term ends
  assert.equal(w.gov.election.ve, w.gov.termEnd);
  assert.equal(w.gov.election.tallied, false);
});

test("term limit: a president who has served the maximum cannot stand again", () => {
  const w = createWorld(T0);
  const a = adult(w, "Ann");
  holdElection(w, [a], { president: a });
  w.gov.offices.president.terms = w.settings.gov.maxTerms;
  const e = w.gov.election;
  catchUp(w, at(e.ns));
  assert.equal(code(() => A.standFor(w, a, "president", at(e.ns))), "err.termLimit");
});

test("only the president sets tax, inside the constitution and with a cooldown", () => {
  const w = createWorld(T0);
  const pres = adult(w, "Pres"), other = adult(w, "Other");
  holdElection(w, [pres, other], { president: pres });
  const now = at(D0 + 11);
  assert.equal(code(() => A.setTax(w, other, { incomePct: 3 }, now)), "err.notPresident");
  assert.equal(code(() => A.setTax(w, pres, { incomePct: 90 }, now)), "err.taxLimit");
  A.setTax(w, pres, { incomePct: 8, salesPct: 4 }, now);
  assert.equal(w.settings.tax.incomePct, 8);
  assert.equal(w.settings.tax.salesPct, 4);
  assert.equal(code(() => A.setTax(w, pres, { incomePct: 9 }, now)), "err.cooldown");
  A.setTax(w, pres, { incomePct: 9 }, at(D0 + 15));
  assert.equal(w.settings.tax.incomePct, 9);
});

test("finance minister sets pay; officials are paid from the treasury, and only while active", () => {
  const w = createWorld(T0);
  const fin = adult(w, "Fin"), cop = adult(w, "Cop");
  holdElection(w, [fin, cop], { finance: fin });
  join(w, cop, "police");
  w.gov.treasury = 1000;
  A.setBudget(w, fin, { salary: { police: 55 } }, at(D0 + 11));
  assert.equal(w.gov.salary.police, 55);
  assert.equal(code(() => A.setBudget(w, fin, { salary: { police: 9999 } }, at(D0 + 11))), "err.salaryLimit");
  assert.equal(code(() => A.setBudget(w, cop, { patrol: 10 }, at(D0 + 11))), "err.notFinance");
  const before = cop.cash;
  cop.activeTick = D0 + 11;
  catchUp(w, at(D0 + 12));
  assert.ok(cop.cash >= before + 55 - 20, "paid the police salary (less rent)");
  assert.ok(w.gov.treasury < 1000);
  // nobody pays an official who has not shown up for days
  const idle = cop.cash;
  catchUp(w, at(D0 + 30));
  assert.ok(cop.cash < idle, "no salary while inactive (only rent comes out)");
});

test("public roles: with a minister in office applications wait for approval; with none they are accepted", () => {
  const w = createWorld(T0);
  const inter = adult(w, "Inter"), rookie = adult(w, "Rookie"), kid = adult(w, "Kid", "child");
  A.applyService(w, rookie, "judge", at(D0));
  assert.equal(w.gov.services[0]!.status, "active"); // caretaker government accepts
  A.resignService(w, rookie, at(D0));
  holdElection(w, [inter, rookie], { interior: inter });
  const now = at(D0 + 11);
  A.applyService(w, rookie, "police", now);
  assert.equal(w.gov.services[0]!.status, "pending");
  assert.equal(code(() => A.decideService(w, rookie, rookie.id, true, now)), "err.notAuthority");
  A.decideService(w, inter, rookie.id, true, now);
  assert.equal(w.gov.services[0]!.status, "active");
  assert.equal(code(() => A.applyService(w, kid, "police", now)), "err.adultOnly");
  assert.equal(code(() => A.applyService(w, rookie, "judge", now)), "err.hasService");
});

test("crime is for adults only", () => {
  const w = createWorld(T0);
  const teen = adult(w, "Teen", "teen"), kid = adult(w, "Kid", "child"), vic = adult(w, "Vic");
  assert.equal(code(() => A.commit(w, teen, "pickpocket", vic.id, T0)), "err.adultOnly");
  assert.equal(code(() => A.commit(w, kid, "rob_shop", "x", T0)), "err.adultOnly");
  const thief = adult(w, "Thief");
  // a teen is never a victim either
  assert.equal(code(() => A.commit(w, thief, "pickpocket", teen.id, T0)), "err.noTarget");
});

test("pickpocket: loot moves, the victim can report, one crime a day", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), vic = adult(w, "Vic");
  sureCrime(w, "pickpocket", 1);
  const r = A.commit(w, thief, "pickpocket", vic.id, T0);
  assert.equal(r.success, true);
  assert.equal(r.amount, 200); // 5% of 10,000 = 500, capped at 200
  assert.equal(thief.cash, 10200);
  assert.equal(vic.cash, 9800);
  const cr = w.crimes[0]!;
  assert.equal(cr.reported, false);
  assert.equal(code(() => A.commit(w, thief, "pickpocket", vic.id, T0)), "err.alreadyToday");
  A.reportCrime(w, vic, cr.id, T0);
  assert.equal(cr.reported, true);
  assert.equal(code(() => A.reportCrime(w, thief, cr.id, T0)), "err.noCrime");
  assert.equal(code(() => A.reportCrime(w, vic, cr.id, T0)), "err.alreadyReported");
});

test("failing a crime means being caught: evidence is full and a case opens at once", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), vic = adult(w, "Vic");
  sureCrime(w, "pickpocket", 0);
  const r = A.commit(w, thief, "pickpocket", vic.id, T0);
  assert.equal(r.caught, true);
  assert.equal(thief.cash, 10000);
  const cr = w.crimes[0]!;
  assert.equal(cr.evidence, 100);
  assert.equal(cr.status, "referred");
  assert.equal(w.cases.length, 1);
  assert.equal(w.cases[0]!.stage, "charging");
});

test("evidence: the city alone cannot reach the charge level when real police are on the force; officers can", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), cop = adult(w, "Cop"), vic = adult(w, "Vic");
  join(w, cop, "police");
  sureCrime(w, "pickpocket", 1);
  A.commit(w, thief, "pickpocket", vic.id, T0);
  const cr = w.crimes[0]!;
  A.reportCrime(w, vic, cr.id, T0);
  for (let d = 1; d <= 6; d++) { stay(w, cop); catchUp(w, at(D0 + d)); }
  assert.ok(cr.evidence <= w.settings.crime.autoCapPolice, `city evidence stays at or under ${cr.evidence}`);
  assert.equal(code(() => A.referCase(w, cop, cr.id, at(D0 + 6))), "no-error"); // 25 + growth >= 30 refers a case
  assert.equal(cr.status, "referred");
});

test("a police officer investigates with a puzzle; a right answer adds evidence", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), cop = adult(w, "Cop"), vic = adult(w, "Vic");
  join(w, cop, "police");
  sureCrime(w, "rob_shop", 1);
  const shop = A.buyBusiness(w, vic, adminBiz(w, "grocery").id, "Vic Shop", T0);
  A.deposit(w, vic, shop.id, 1000, T0);
  thief.place = shop.place;
  const r = A.commit(w, thief, "rob_shop", shop.id, T0);
  assert.equal(r.success, true);
  const cr = w.crimes[0]!;
  assert.equal(cr.reported, true); // shop robberies are reported at once
  const before = cr.evidence;
  const iv = A.investigateStart(w, cop, cr.id, T0);
  A.investigateAnswer(w, cop, iv.id, cop.invPuzzle!.answer, T0);
  assert.equal(cr.evidence, before + w.settings.crime.investigateGain);
  assert.equal(code(() => A.investigateStart(w, cop, cr.id, T0)), "err.alreadyToday");
  assert.equal(code(() => A.investigateStart(w, thief, cr.id, T0)), "err.notPolice");
});

function courtroom() {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), owner = adult(w, "Owner"), cop = adult(w, "Cop");
  const pros = [adult(w, "P1"), adult(w, "P2"), adult(w, "P3")];
  const judges = [adult(w, "J1"), adult(w, "J2"), adult(w, "J3")];
  join(w, cop, "police");
  for (const p of pros) join(w, p, "prosecutor");
  for (const j of judges) join(w, j, "judge");
  sureCrime(w, "rob_shop", 1);
  const shop = A.buyBusiness(w, owner, adminBiz(w, "grocery").id, "Owner Shop", T0);
  A.deposit(w, owner, shop.id, 1000, T0);
  thief.place = shop.place;
  A.commit(w, thief, "rob_shop", shop.id, T0);
  const crime = w.crimes[0]!;
  return { w, thief, owner, cop, pros, judges, shop, crime };
}

test("full trial: police build the case, prosecutors vote to charge, judges vote the verdict and sentence", () => {
  const { w, thief, owner, cop, pros, judges, shop, crime } = courtroom();
  assert.equal(crime.evidence, 40);
  assert.equal(code(() => A.referCase(w, cop, crime.id, T0)), "no-error");
  const cs = w.cases[0]!;
  assert.deepEqual([...cs.panel].sort(), pros.map((p) => p.id).sort());
  assert.equal(code(() => A.voteCharge(w, thief, cs.id, "drop", T0)), "err.notOnPanel");
  A.voteCharge(w, pros[0]!, cs.id, "charge", T0);
  assert.equal(code(() => A.voteCharge(w, pros[0]!, cs.id, "charge", T0)), "err.alreadyVoted");
  assert.equal(cs.stage, "charging"); // still waiting for the others
  A.voteCharge(w, pros[1]!, cs.id, "drop", T0);
  A.voteCharge(w, pros[2]!, cs.id, "charge", T0);
  assert.equal(cs.stage, "trial");
  assert.deepEqual([...cs.panel].sort(), judges.map((p) => p.id).sort());
  const pen = w.settings.crime.penal.rob_shop!;
  assert.equal(code(() => A.voteVerdict(w, judges[0]!, cs.id, "guilty", 99, T0)), "err.sentenceRange");
  const thiefBefore = thief.cash, ownerCash = shop.cash, treasury = w.gov.treasury;
  A.voteVerdict(w, judges[0]!, cs.id, "guilty", 2, T0);
  assert.equal(cs.stage, "trial");
  A.voteVerdict(w, judges[2]!, cs.id, "not_guilty", 0, T0);
  assert.equal(cs.stage, "trial"); // one guilty, one not guilty: the third judge decides
  A.voteVerdict(w, judges[1]!, cs.id, "guilty", 5, T0);
  assert.equal(cs.stage, "closed");
  assert.equal(cs.result, "guilty");
  assert.equal(cs.sentence, 2); // the middle of the guilty votes (2 and 5) rounds down
  assert.ok(cs.sentence >= pen.min && cs.sentence <= pen.max);
  assert.ok(thief.jailUntilTick > D0, "convicted thief is in jail");
  assert.equal(thief.jailUntilTick, D0 + 1 + 2);
  assert.equal(thief.offences, 1);
  assert.ok(thief.reputation < 50);
  const fine = pen.fine * crime.amount;
  assert.equal(w.gov.treasury, treasury + fine + 0, "the fine went to the government");
  assert.equal(shop.cash, ownerCash + crime.amount, "restitution to the shop");
  assert.equal(thiefBefore - thief.cash, fine + crime.amount);
  assert.equal(crime.outcome, "convicted");
  void owner;
});

test("judges can acquit: no jail, no fine, case closed", () => {
  const { w, thief, cop, pros, judges, crime } = courtroom();
  A.referCase(w, cop, crime.id, T0);
  const cs = w.cases[0]!;
  A.voteCharge(w, pros[0]!, cs.id, "charge", T0);
  A.voteCharge(w, pros[1]!, cs.id, "charge", T0); // two of three send it to trial
  A.voteVerdict(w, judges[0]!, cs.id, "not_guilty", 0, T0);
  A.voteVerdict(w, judges[1]!, cs.id, "not_guilty", 0, T0);
  assert.equal(cs.result, "not_guilty"); // two of three is enough
  assert.equal(code(() => A.voteVerdict(w, judges[2]!, cs.id, "guilty", 3, T0)), "err.noCase");
  assert.equal(crime.outcome, "acquitted");
  assert.ok(thief.jailUntilTick <= D0);
  assert.equal(thief.offences, 0);
});

test("prosecutors can drop a weak case", () => {
  const { w, cop, pros, crime } = courtroom();
  A.referCase(w, cop, crime.id, T0);
  const cs = w.cases[0]!;
  A.voteCharge(w, pros[0]!, cs.id, "drop", T0);
  A.voteCharge(w, pros[1]!, cs.id, "drop", T0);
  assert.equal(cs.result, "dropped");
  assert.equal(crime.outcome, "dropped");
});

test("with no player officials, the city's NPC prosecutors and judges follow the evidence", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), vic = adult(w, "Vic");
  sureCrime(w, "pickpocket", 0); // caught in the act: evidence 100
  A.commit(w, thief, "pickpocket", vic.id, T0);
  const cs = w.cases[0]!;
  assert.equal(cs.npcSeats, 3);
  catchUp(w, at(D0 + 1)); // the NPC prosecutors vote when the stage is processed
  assert.ok(["trial", "closed"].includes(cs.stage));
  catchUp(w, at(D0 + 12));
  assert.equal(cs.result, "guilty");
  assert.equal(cs.sentence, w.settings.crime.penal.pickpocket!.max); // 100 evidence = the top of the range
  assert.ok(thief.jailUntilTick > D0);
});

test("weak evidence: police cannot send a case up, NPC officials will not charge, and an old crime lapses", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), cop = adult(w, "Cop"), vic = adult(w, "Vic");
  join(w, cop, "police");
  sureCrime(w, "pickpocket", 1);
  A.commit(w, thief, "pickpocket", vic.id, T0);
  const cr = w.crimes[0]!;
  A.reportCrime(w, vic, cr.id, T0);
  assert.equal(cr.evidence, 25);
  assert.equal(code(() => A.referCase(w, cop, cr.id, T0)), "err.needEvidence");
  // nobody works the case: after the statute of limitations it lapses
  catchUp(w, at(D0 + w.settings.crime.statuteDays + 2));
  assert.equal(cr.status, "closed");
  assert.equal(cr.outcome, "unsolved");
  assert.equal(thief.jailUntilTick, 0);
});

test("a case sent up with thin evidence is dropped by the NPC prosecutors", () => {
  const w = createWorld(T0);
  const thief = adult(w, "Thief"), cop = adult(w, "Cop"), vic = adult(w, "Vic");
  join(w, cop, "police");
  sureCrime(w, "pickpocket", 1);
  A.commit(w, thief, "pickpocket", vic.id, T0);
  const cr = w.crimes[0]!;
  A.reportCrime(w, vic, cr.id, T0);
  cr.evidence = 35; // above the referral level, below the charge level
  A.referCase(w, cop, cr.id, T0);
  const cs = w.cases[0]!;
  catchUp(w, at(D0 + 6));
  assert.equal(cs.result, "dropped");
  assert.equal(cr.outcome, "dropped");
});

test("an official who is convicted loses office and role at once", () => {
  const w = createWorld(T0);
  const pres = adult(w, "Pres");
  holdElection(w, [pres], { president: pres });
  assert.equal(w.gov.offices.president.holder, pres.id);
  sureCrime(w, "embezzle", 0); // caught
  w.gov.treasury = 2000;
  const day = D0 + 11;
  A.commit(w, pres, "embezzle", undefined, at(day));
  catchUp(w, at(day + 8));
  assert.equal(w.gov.offices.president.holder, null);
  assert.ok(w.gov.news.some((n) => n.key === "news.removed" || n.key === "news.convicted"));
});

test("embezzling takes real money from the treasury, only for officials", () => {
  const w = createWorld(T0);
  const pres = adult(w, "Pres"), cit = adult(w, "Citizen");
  holdElection(w, [pres], { president: pres });
  sureCrime(w, "embezzle", 1);
  w.gov.treasury = 1000;
  assert.equal(code(() => A.commit(w, cit, "embezzle", undefined, at(D0 + 11))), "err.notOfficial");
  const r = A.commit(w, pres, "embezzle", undefined, at(D0 + 11));
  assert.equal(r.amount, 500);
  assert.equal(w.gov.treasury, 500);
});

test("old snapshots are upgraded: missing government and player fields are filled in", async () => {
  const { migrate } = await import("../src/world.ts");
  const w = createWorld(T0);
  const raw = JSON.parse(JSON.stringify(w));
  delete raw.gov; delete raw.crimes; delete raw.cases; delete raw.settings.gov; delete raw.settings.crime;
  adult(w, "Old");
  raw.players = JSON.parse(JSON.stringify(w.players));
  for (const p of raw.players) { delete p.crimeTick; delete p.invPuzzle; }
  const up = migrate(raw);
  assert.ok(up.gov && up.settings.gov.termDays === 30 && up.settings.crime.chargeMin === 50);
  assert.equal(up.players[0]!.crimeTick, -1);
});
