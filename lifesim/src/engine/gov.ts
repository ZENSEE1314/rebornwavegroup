import { fail } from "../errors.ts";
import { hashString, mulberry32 } from "../rng.ts";
import { ledger, logLine, news, r2 } from "../world.ts";
import type { Election, Gov, Office, Player, Role, World } from "../types.ts";

export const OFFICES: Office[] = ["president", "finance", "justice", "interior"];
export const ROLES: Role[] = ["police", "prosecutor", "judge"];

export type Phase = "idle" | "nomination" | "voting";
export function electionPhase(e: Election, day: number): Phase {
  if (e.tallied) return "idle";
  if (day >= e.ns && day < e.vs) return "nomination";
  if (day >= e.vs && day < e.ve) return "voting";
  return "idle";
}

const player = (world: World, id: string | null): Player | undefined => (id ? world.players.find((p) => p.id === id) : undefined);
const isJailed = (p: Player, day: number): boolean => p.jailUntilTick > day;

export function holderOf(world: World, office: Office): Player | undefined {
  return player(world, world.gov.offices[office].holder);
}
export function isOfficial(world: World, p: Player, office: Office, day: number): boolean {
  return world.gov.offices[office].holder === p.id && p.ageBand === "adult" && !isJailed(p, day);
}
export function officesOf(world: World, p: Player): Office[] {
  return OFFICES.filter((o) => world.gov.offices[o].holder === p.id);
}

// players who currently work in a public role and have been active recently
export function activeRoleHolders(world: World, role: Role, day: number): Player[] {
  const win = world.settings.gov.activeWindowDays;
  const out: Player[] = [];
  for (const s of world.gov.services) {
    if (s.role !== role || s.status !== "active") continue;
    const p = player(world, s.playerId);
    if (p && !isJailed(p, day) && p.activeTick >= day - win) out.push(p);
  }
  return out;
}
export const serviceOf = (world: World, p: Player): { role: Role; status: "pending" | "active" } | undefined => {
  const s = world.gov.services.find((x) => x.playerId === p.id);
  return s ? { role: s.role, status: s.status } : undefined;
};

// ---------------------------------------------------------------- elections

function canStand(world: World, p: Player, office: Office, day: number): string | null {
  const g = world.settings.gov;
  if (p.ageBand !== "adult") return "err.adultOnly";
  if (isJailed(p, day) || day - p.lastConvictionDay < g.termDays) return "err.notEligible";
  if (p.reputation < g.minRepCandidate) return "err.lowRep";
  const seat = world.gov.offices[office];
  if (seat.holder === p.id && seat.terms >= g.maxTerms) return "err.termLimit";
  return null;
}

export function standForOffice(world: World, p: Player, office: Office, day: number): void {
  if (!OFFICES.includes(office)) fail("err.badOffice");
  const e = world.gov.election;
  if (electionPhase(e, day) !== "nomination") fail("err.notNomination");
  const why = canStand(world, p, office, day);
  if (why) fail(why);
  if (e.candidates.some((c) => c.playerId === p.id)) fail("err.alreadyCandidate");
  e.candidates.push({ office, playerId: p.id, voters: [] });
  news(world, day, "news.stands", p.name, office);
}

export function castVote(world: World, p: Player, office: Office, candidateId: string, day: number): void {
  const e = world.gov.election;
  if (electionPhase(e, day) !== "voting") fail("err.notVoting");
  if (p.ageBand === "child" || (p.ageBand === "teen" && !world.settings.gov.voterTeens)) fail("err.cantVote");
  const cand = e.candidates.find((c) => c.office === office && c.playerId === candidateId);
  if (!cand) fail("err.noCandidate");
  const done = e.voted[p.id] ?? [];
  if (done.includes(office)) fail("err.alreadyVoted");
  cand!.voters.push(p.id);
  e.voted[p.id] = [...done, office];
}

function tally(world: World, day: number): void {
  const g = world.gov, e = g.election, s = world.settings.gov;
  for (const office of OFFICES) {
    const cands = e.candidates.filter((c) => c.office === office);
    const seat = g.offices[office];
    if (!cands.length) {
      news(world, day, "news.noCandidate", office);
      seat.holder = null; seat.terms = 0;
      continue;
    }
    const top = Math.max(...cands.map((c) => c.voters.length));
    const tied = cands.filter((c) => c.voters.length === top);
    const rnd = mulberry32(hashString(`${office}:${day}:${top}`))();
    const win = tied[Math.floor(rnd * tied.length)]!;
    const same = seat.holder === win.playerId;
    seat.terms = same ? seat.terms + 1 : 1;
    seat.holder = win.playerId;
    seat.since = e.ve;
    const winner = player(world, win.playerId)!;
    logLine(winner, day, `log.elected:${office}`);
    news(world, day, "news.elected", winner.name, office, win.voters.length);
  }
  e.tallied = true;
  g.termEnd = e.ve + s.termDays;
  // the next election is scheduled so that its results take effect when this term ends
  const ns = g.termEnd - s.nominationDays - s.votingDays;
  g.election = { ns, vs: ns + s.nominationDays, ve: ns + s.nominationDays + s.votingDays, tallied: false, candidates: [], voted: {} };
}

// an official who is convicted or jailed leaves office at once
export function removeFromPublicLife(world: World, p: Player, day: number): void {
  const g = world.gov;
  for (const o of OFFICES) {
    if (g.offices[o].holder === p.id) { g.offices[o].holder = null; g.offices[o].terms = 0; news(world, day, "news.removed", p.name, o); }
  }
  g.services = g.services.filter((s) => s.playerId !== p.id);
}

// ---------------------------------------------------------------- powers

export function setTax(world: World, p: Player, vals: { incomePct?: unknown; salesPct?: unknown; propertyPct?: unknown }, day: number): void {
  if (!isOfficial(world, p, "president", day)) fail("err.notPresident");
  const g = world.settings.gov, lim = g.limits;
  if (day - world.gov.taxChangedDay < g.taxCooldown) fail("err.cooldown", { days: g.taxCooldown - (day - world.gov.taxChangedDay) });
  const num = (v: unknown, max: number, cur: number): number => {
    if (v === undefined) return cur;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > max) return fail("err.taxLimit", { max });
    return r2(n);
  };
  const t = world.settings.tax;
  const next = { incomePct: num(vals.incomePct, lim.maxIncomePct, t.incomePct), salesPct: num(vals.salesPct, lim.maxSalesPct, t.salesPct), propertyPct: num(vals.propertyPct, lim.maxPropertyPct, t.propertyPct) };
  Object.assign(t, next);
  world.gov.taxChangedDay = day;
  news(world, day, "news.tax", p.name, next.incomePct, next.salesPct, next.propertyPct);
}

export function setBudget(world: World, p: Player, vals: { salary?: Record<string, unknown>; patrol?: unknown }, day: number): void {
  if (!isOfficial(world, p, "finance", day)) fail("err.notFinance");
  const lim = world.settings.gov.limits;
  const g = world.gov;
  if (vals.salary) {
    for (const [role, v] of Object.entries(vals.salary)) {
      if (!(role in g.salary)) fail("err.badSetting", { key: role });
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > (lim.maxSalary[role] ?? 0)) fail("err.salaryLimit", { max: lim.maxSalary[role] ?? 0 });
      g.salary[role as Office | Role] = r2(n);
    }
  }
  if (vals.patrol !== undefined) {
    const n = Number(vals.patrol);
    if (!Number.isFinite(n) || n < 0 || n > lim.maxPatrol) fail("err.patrolLimit", { max: lim.maxPatrol });
    g.patrol = r2(n);
  }
  news(world, day, "news.budget", p.name);
}

// ---------------------------------------------------------------- public roles

const authority = (role: Role): Office => (role === "police" ? "interior" : "justice");

export function applyService(world: World, p: Player, role: Role, day: number): void {
  if (!ROLES.includes(role)) fail("err.badRole");
  if (p.ageBand !== "adult") fail("err.adultOnly");
  if (isJailed(p, day) || day - p.lastConvictionDay < world.settings.gov.termDays) fail("err.notEligible");
  if (p.reputation < 45) fail("err.lowRep");
  if (world.gov.services.some((s) => s.playerId === p.id)) fail("err.hasService");
  const cap = world.settings.gov.caps[role] ?? 0;
  if (world.gov.services.filter((s) => s.role === role).length >= cap) fail("err.noSlot");
  // with nobody elected to approve, the caretaker government accepts
  const boss = holderOf(world, authority(role));
  world.gov.services.push({ playerId: p.id, role, status: boss ? "pending" : "active", since: day });
  if (boss) logLine(boss, day, `log.application:${p.name}|${role}`);
  news(world, day, boss ? "news.applies" : "news.joins", p.name, role);
}

export function decideService(world: World, boss: Player, playerId: string, approve: boolean, day: number): void {
  const s = world.gov.services.find((x) => x.playerId === playerId && x.status === "pending");
  if (!s) fail("err.noApplication");
  if (!isOfficial(world, boss, authority(s!.role), day)) fail("err.notAuthority");
  const p = player(world, playerId);
  if (approve) { s!.status = "active"; s!.since = day; if (p) logLine(p, day, `log.hired:${s!.role}`); news(world, day, "news.joins", p?.name ?? "?", s!.role); }
  else { world.gov.services = world.gov.services.filter((x) => x !== s); if (p) logLine(p, day, `log.rejected:${s!.role}`); }
}

export function resignService(world: World, p: Player): void {
  world.gov.services = world.gov.services.filter((s) => s.playerId !== p.id);
}

// ---------------------------------------------------------------- each game day

export function govDay(world: World, day: number): void {
  const g: Gov = world.gov;
  const e = g.election;
  if (!e.tallied && day >= e.ve - 1) tally(world, day); // results apply when the voting days end
  // anyone in office or in a public role who got jailed loses it
  for (const p of world.players) if (isJailed(p, day)) removeFromPublicLife(world, p, day);
  // officials' pay, from the treasury, for those who were active lately
  const win = world.settings.gov.activeWindowDays;
  const pay = (p: Player | undefined, role: Office | Role): void => {
    if (!p || p.activeTick < day - win) return;
    const amount = g.salary[role] ?? 0;
    if (amount <= 0 || g.treasury < amount) return;
    g.treasury = r2(g.treasury - amount);
    ledger(p, day, amount, "salary", role);
  };
  for (const s of g.services) if (s.status === "active") pay(player(world, s.playerId), s.role);
  for (const o of OFFICES) pay(holderOf(world, o), o);
  // NPC patrols cost money too
  const spend = Math.min(g.patrol, g.treasury);
  g.treasury = r2(g.treasury - spend);
  g.patrolPaid = r2(spend);
}
