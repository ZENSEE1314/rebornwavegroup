import { fail } from "../errors.ts";
import { hashString, mulberry32 } from "../rng.ts";
import { burn, ledger, logLine, mint, newId, news, presentStaff, r2, toGov } from "../world.ts";
import { activeRoleHolders, officesOf, removeFromPublicLife, serviceOf } from "./gov.ts";
import { makePuzzle } from "./puzzle.ts";
import type { Case, Crime, CrimeKind, Player, Role, World } from "../types.ts";

const player = (world: World, id: string | null): Player | undefined => (id ? world.players.find((p) => p.id === id) : undefined);
const isJailed = (p: Player, day: number): boolean => p.jailUntilTick > day;
export const CRIMES: CrimeKind[] = ["pickpocket", "rob_shop", "embezzle"];

// ---------------------------------------------------------------- committing a crime

export interface CrimeResult { success: boolean; caught: boolean; amount: number; crimeId: string }

// `target`: a player id (pickpocket) or a business id (rob_shop); ignored for embezzle.
export function commitCrime(world: World, p: Player, kind: CrimeKind, target: string | undefined, day: number): CrimeResult {
  const c = world.settings.crime;
  if (!CRIMES.includes(kind)) fail("err.badCrime");
  if (p.ageBand !== "adult") fail("err.adultOnly"); // children and teens never take part in crime
  if (p.crimeTick === day) fail("err.alreadyToday");
  let amount = 0, victimKind: Crime["victimKind"] = "gov", victimId: string | null = null, staffPenalty = 0;
  let take: () => void = () => {};

  if (kind === "pickpocket") {
    const v = player(world, target ?? null);
    if (!v || v.id === p.id) return fail("err.noTarget");
    if (v.ageBand !== "adult" || isJailed(v, day)) fail("err.noTarget");
    if (v.travel || v.place !== p.place) fail("err.wrongPlace");
    amount = Math.floor(Math.min(c.pickpocketCap, (Math.max(0, v.cash) * c.pickpocketPct) / 100));
    victimKind = "player"; victimId = v.id;
    take = () => { ledger(v, day, -amount, "stolen"); logLine(v, day, `log.stolen:${amount}`); };
  } else if (kind === "rob_shop") {
    const b = world.businesses.find((x) => x.id === target);
    if (!b) return fail("err.noBusiness");
    if (b.place !== p.place) fail("err.wrongPlace");
    const owner = player(world, b.ownerId);
    if (owner && owner.ageBand !== "adult") fail("err.noTarget");
    if (owner?.id === p.id) fail("err.noTarget");
    victimKind = "business"; victimId = b.id;
    amount = owner ? Math.floor(Math.min(c.robShopCap, (b.cash * c.robShopPct) / 100)) : c.adminShopLoot;
    if (owner && presentStaff(world, b, day) > 0) staffPenalty = c.staffPenalty;
    take = () => {
      if (owner) { b.cash = r2(b.cash - amount); logLine(owner, day, `log.robbed:${b.name}|${amount}`); }
      else mint(world, amount);
    };
  } else {
    const holds = officesOf(world, p).length > 0 || !!serviceOf(world, p);
    if (!holds) fail("err.notOfficial");
    amount = Math.floor(Math.min(c.embezzleCap, world.gov.treasury));
    take = () => { world.gov.treasury = r2(world.gov.treasury - amount); };
  }
  if (amount < 10) fail("err.nothingToSteal");

  p.crimeTick = day;
  const rnd = mulberry32(hashString(`${p.id}:${day}:${world.nextId}:${kind}`))();
  const chance = (c.success[kind] ?? 0.5) - staffPenalty;
  const success = rnd < chance;
  const crime: Crime = {
    id: newId(world, "c"), kind, perpId: p.id, victimKind, victimId, amount: success ? amount : 0, day, place: p.place,
    evidence: success ? c.evidence[kind] ?? 20 : 100, reported: !success || kind === "rob_shop", caught: !success,
    status: "open", outcome: "none", caseId: null, investigators: {},
  };
  world.crimes.push(crime);
  if (world.crimes.length > 500) world.crimes = world.crimes.filter((x) => x.status !== "closed").concat(world.crimes.filter((x) => x.status === "closed").slice(-200));
  if (success) {
    take();
    ledger(p, day, amount, "loot", kind);
    logLine(p, day, `log.gotAway:${amount}`);
  } else {
    logLine(p, day, "log.caught");
    openCase(world, crime, day); // caught in the act: straight to the prosecutors
  }
  return { success, caught: !success, amount: success ? amount : 0, crimeId: crime.id };
}

export function reportCrime(world: World, p: Player, crimeId: string, day: number): void {
  const cr = world.crimes.find((x) => x.id === crimeId);
  if (!cr || cr.victimId !== p.id) fail("err.noCrime");
  if (cr!.reported) fail("err.alreadyReported");
  if (day - cr!.day > world.settings.crime.statuteDays) fail("err.tooLate");
  cr!.reported = true;
}

// ---------------------------------------------------------------- police work

export function startInvestigation(world: World, p: Player, crimeId: string, now: number, day: number): { id: string; prompt: string } {
  if (serviceOf(world, p)?.role !== "police" || serviceOf(world, p)?.status !== "active") fail("err.notPolice");
  const cr = world.crimes.find((x) => x.id === crimeId);
  if (!cr || !cr.reported || cr.status !== "open") return fail("err.noCrime");
  if (cr.perpId === p.id) fail("err.conflict");
  if (cr.investigators[p.id] === day) fail("err.alreadyToday");
  if (cr.evidence >= 100) fail("err.enoughEvidence");
  const pz = makePuzzle("sequence", "adult", `${p.id}:${crimeId}:${now >> 12}`);
  p.invPuzzle = { id: `iv${hashString(pz.prompt + p.id).toString(36)}`, crimeId, answer: pz.answer, expiresAt: now + 600_000 };
  p.activeTick = day;
  return { id: p.invPuzzle.id, prompt: pz.prompt };
}

export function finishInvestigation(world: World, p: Player, id: string, answer: string, now: number, day: number): "found" | "little" {
  const iv = p.invPuzzle;
  if (!iv || iv.id !== id) fail("err.noPuzzle");
  p.invPuzzle = null;
  if (now > iv!.expiresAt) fail("err.puzzleExpired");
  const cr = world.crimes.find((x) => x.id === iv!.crimeId);
  if (!cr || cr.status !== "open") return fail("err.noCrime");
  const ok = answer.replace(/\s+/g, "") === iv!.answer;
  const c = world.settings.crime;
  cr.evidence = Math.min(100, cr.evidence + (ok ? c.investigateGain : c.investigateFail));
  cr.investigators[p.id] = day;
  p.activeTick = day;
  logLine(p, day, ok ? "log.evidenceFound" : "log.evidenceLittle");
  return ok ? "found" : "little";
}

export function referCase(world: World, p: Player, crimeId: string, day: number): void {
  if (serviceOf(world, p)?.role !== "police" || serviceOf(world, p)?.status !== "active") fail("err.notPolice");
  const cr = world.crimes.find((x) => x.id === crimeId);
  if (!cr || !cr.reported || cr.status !== "open") return fail("err.noCrime");
  if (cr.evidence < world.settings.crime.referMin) fail("err.needEvidence", { need: world.settings.crime.referMin });
  p.activeTick = day;
  openCase(world, cr, day);
}

// ---------------------------------------------------------------- cases: prosecutors then judges

function pickPanel(world: World, role: Role, size: number, exclude: (string | null)[], seed: string, day: number): string[] {
  const pool = activeRoleHolders(world, role, day).filter((p) => !exclude.includes(p.id));
  const rnd = mulberry32(hashString(seed));
  const bag = [...pool];
  const out: string[] = [];
  while (out.length < size && bag.length) out.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]!.id);
  return out;
}

function openCase(world: World, crime: Crime, day: number): Case {
  const panel = pickPanel(world, "prosecutor", 3, [crime.perpId, crime.victimId], `${crime.id}:pros`, day);
  const cs: Case = {
    id: newId(world, "k"), crimeId: crime.id, accusedId: crime.perpId, stage: "charging", panel, npcSeats: 3 - panel.length,
    votes: {}, days: {}, deadline: day + world.settings.crime.voteDays, opened: day, result: null, sentence: 0,
  };
  world.cases.push(cs);
  crime.status = "referred";
  crime.caseId = cs.id;
  for (const id of panel) { const j = player(world, id); if (j) logLine(j, day, "log.caseToVote"); }
  const accused = player(world, crime.perpId);
  if (accused) logLine(accused, day, "log.investigated");
  return cs;
}

const midVotes = (cs: Case, a: string, b: string): { a: number; b: number } => {
  let x = 0, y = 0;
  for (const v of Object.values(cs.votes)) { if (v === a) x++; else if (v === b) y++; }
  return { a: x, b: y };
};

export function voteCharge(world: World, p: Player, caseId: string, vote: string, day: number): void {
  const cs = world.cases.find((x) => x.id === caseId);
  if (!cs || cs.stage !== "charging") return fail("err.noCase");
  if (!cs.panel.includes(p.id)) fail("err.notOnPanel");
  if (cs.votes[p.id]) fail("err.alreadyVoted");
  if (vote !== "charge" && vote !== "drop") fail("err.badVote");
  cs.votes[p.id] = vote;
  p.activeTick = day;
  resolve(world, cs, day);
}

export function voteVerdict(world: World, p: Player, caseId: string, verdict: string, daysRaw: unknown, day: number): void {
  const cs = world.cases.find((x) => x.id === caseId);
  if (!cs || cs.stage !== "trial") return fail("err.noCase");
  if (!cs.panel.includes(p.id)) fail("err.notOnPanel");
  if (cs.votes[p.id]) fail("err.alreadyVoted");
  if (verdict !== "guilty" && verdict !== "not_guilty") fail("err.badVote");
  if (verdict === "guilty") {
    const crime = world.crimes.find((x) => x.id === cs.crimeId)!;
    const pen = world.settings.crime.penal[crime.kind]!;
    const days = Number(daysRaw);
    if (!Number.isInteger(days) || days < pen.min || days > pen.max) fail("err.sentenceRange", { min: pen.min, max: pen.max });
    cs.days[p.id] = days;
  }
  cs.votes[p.id] = verdict;
  p.activeTick = day;
  resolve(world, cs, day);
}

// A stage ends when every player on the panel has voted or the deadline has passed.
// Seats nobody fills are voted by the city's NPC officials, who follow the evidence.
function resolve(world: World, cs: Case, day: number): void {
  if (cs.stage === "closed") return;
  const crime = world.crimes.find((x) => x.id === cs.crimeId)!;
  const c = world.settings.crime;
  const seats = cs.panel.length + cs.npcSeats;
  const late = day >= cs.deadline;
  const missing = cs.panel.filter((id) => !cs.votes[id]).length;
  const npc = cs.npcSeats + (late ? missing : 0);
  if (cs.stage === "charging") {
    const v = midVotes(cs, "charge", "drop");
    const npcCharge = crime.evidence >= c.chargeMin;
    const charge = v.a + (npcCharge ? npc : 0);
    const drop = v.b + (npcCharge ? 0 : npc);
    // decided as soon as a majority is reached, or when everybody has voted or time is up
    if (!(charge * 2 > seats || drop * 2 >= seats || missing === 0 || late)) return;
    if (charge > drop) {
      cs.stage = "trial";
      cs.panel = pickPanel(world, "judge", 3, [crime.perpId, crime.victimId], `${cs.id}:judge`, day);
      cs.npcSeats = 3 - cs.panel.length;
      cs.votes = {}; cs.days = {};
      cs.deadline = day + c.voteDays;
      for (const id of cs.panel) { const j = player(world, id); if (j) logLine(j, day, "log.caseToJudge"); }
      news(world, day, "news.trial", player(world, cs.accusedId)?.name ?? "?", crime.kind);
    } else {
      cs.stage = "closed"; cs.result = "dropped";
      crime.status = "closed"; crime.outcome = "dropped";
      const a = player(world, cs.accusedId); if (a) logLine(a, day, "log.dropped");
    }
    return;
  }
  // trial
  const pen = c.penal[crime.kind]!;
  const v = midVotes(cs, "guilty", "not_guilty");
  const npcGuilty = crime.evidence >= c.convictMin;
  const guilty = v.a + (npcGuilty ? npc : 0);
  const notGuilty = v.b + (npcGuilty ? 0 : npc);
  if (!(guilty * 2 > seats || notGuilty * 2 >= seats || missing === 0 || late)) return;
  if (guilty > notGuilty) {
    const sentences = Object.values(cs.days);
    if (npcGuilty) for (let i = 0; i < npc; i++) sentences.push(Math.round(pen.min + ((crime.evidence - c.convictMin) / (100 - c.convictMin)) * (pen.max - pen.min)));
    sentences.sort((a, b) => a - b);
    const days = sentences.length ? sentences[Math.floor((sentences.length - 1) / 2)]! : pen.min;
    cs.stage = "closed"; cs.result = "guilty"; cs.sentence = days;
    convict(world, cs, crime, days, day);
  } else {
    cs.stage = "closed"; cs.result = "not_guilty";
    crime.status = "closed"; crime.outcome = "acquitted";
    const a = player(world, cs.accusedId); if (a) logLine(a, day, "log.acquitted");
    news(world, day, "news.acquitted", a?.name ?? "?", crime.kind);
  }
}

function convict(world: World, cs: Case, crime: Crime, days: number, day: number): void {
  const accused = player(world, cs.accusedId);
  crime.status = "closed"; crime.outcome = "convicted";
  if (!accused) return;
  const c = world.settings.crime;
  const pen = c.penal[crime.kind]!;
  const jail = Math.min(days, world.settings.law.ageCap[accused.ageBand]);
  accused.jailUntilTick = Math.max(accused.jailUntilTick, day + 1 + jail);
  accused.travel = null;
  accused.offences++;
  accused.lastConvictionDay = day;
  accused.reputation = Math.max(0, accused.reputation - 20);
  const fine = r2(Math.max(50, pen.fine * crime.amount));
  ledger(accused, day, -fine, "fine", crime.kind);
  toGov(world, fine);
  if (crime.amount > 0) {
    ledger(accused, day, -crime.amount, "restitution", crime.kind);
    if (crime.victimKind === "player") { const v = player(world, crime.victimId); if (v) ledger(v, day, crime.amount, "restitution", crime.kind); }
    else if (crime.victimKind === "business") { const b = world.businesses.find((x) => x.id === crime.victimId); if (b && b.ownerId) b.cash = r2(b.cash + crime.amount); else burn(world, crime.amount); }
    else toGov(world, crime.amount);
  }
  logLine(accused, day, `log.convicted:${jail}`);
  news(world, day, "news.convicted", accused.name, crime.kind, jail);
  removeFromPublicLife(world, accused, day);
}

// ---------------------------------------------------------------- each game day

export function justiceDay(world: World, day: number): void {
  const c = world.settings.crime;
  const police = activeRoleHolders(world, "police", day).length;
  const autoCap = police > 0 ? c.autoCapPolice : c.autoCapNpc;
  const patrolBoost = (world.gov.patrolPaid / 100) * 3;
  for (const cr of world.crimes) {
    if (cr.status !== "open") continue;
    if (day - cr.day > c.statuteDays) { cr.status = "closed"; cr.outcome = "unsolved"; continue; }
    if (!cr.reported) {
      const roll = mulberry32(hashString(`${cr.id}:${day}:find`))();
      if (roll < c.discoverPct / 100) cr.reported = true;
      continue;
    }
    // the city's own police slowly gather evidence, but never enough alone to charge when real officers work the case
    if (cr.evidence < autoCap) cr.evidence = Math.min(autoCap, r2(cr.evidence + 1 + patrolBoost));
  }
  for (const cs of world.cases) if (cs.stage !== "closed") resolve(world, cs, day);
  if (world.cases.length > 400) world.cases = world.cases.filter((x) => x.stage !== "closed").concat(world.cases.filter((x) => x.stage === "closed").slice(-150));
}
