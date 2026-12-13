import { randomBytes } from "node:crypto";
import { BUSINESS_TYPES, CAREERS, GOODS, SERVICES } from "../catalogue.ts";
import { fail } from "../errors.ts";
import {
  burn, dayOf, isAdminRun, isOpen, ledger, logLine, mint, newId, offers, priceInfo, r2, unitPrice,
} from "../world.ts";
import { bail, isFrozen, payBill } from "./law.ts";
import { STOCK_CAP, resetToAdmin } from "./tick.ts";
import { trip } from "./travel.ts";
import * as G from "./gov.ts";
import * as J from "./justice.ts";
import type { AgeBand, Business, CrimeKind, Mode, Office, Player, Role, World } from "../types.ts";

const clean = (s: unknown, lo: number, hi: number): string => {
  const v = typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "";
  if (v.length < lo || v.length > hi || /[<>]/.test(v)) return fail("err.badName");
  return v;
};
const whole = (n: unknown, lo = 1, hi = 1000): number => {
  const v = Number(n);
  if (!Number.isInteger(v) || v < lo || v > hi) return fail("err.badNumber");
  return v;
};
const money = (n: unknown): number => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0 || v > 1e9) return fail("err.badNumber");
  return r2(v);
};

export function register(world: World, nameRaw: unknown, band: unknown, now: number): Player {
  const name = clean(nameRaw, 2, 20);
  if (world.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail("err.nameTaken");
  const ageBand: AgeBand = band === "child" || band === "teen" || band === "adult" ? band : "adult";
  const p: Player = {
    id: newId(world, "p"),
    name,
    token: randomBytes(24).toString("hex"),
    ageBand,
    cash: world.settings.startCash,
    needs: { fullness: 80, energy: 80, fitness: 50, health: 100, weight: 70 },
    inventory: {},
    place: "residential",
    home: "residential",
    travel: null,
    commuteMode: "bus",
    jobBusinessId: null,
    vehicle: null,
    reputation: 50,
    bills: [],
    offences: 0,
    jailUntilTick: 0,
    autoPay: true,
    activeTick: dayOf(now),
    restedTick: -1,
    workoutTick: -1,
    puzzle: null,
    shiftResult: null,
    ledger: [],
    createdAt: now,
    lastTickApplied: dayOf(now) - 1,
    log: [],
    crimeTick: -1,
    lastConvictionDay: -999,
    invPuzzle: null,
  };
  p.ledger.push({ tick: dayOf(now), amount: world.settings.startCash, reason: "start", balance: p.cash });
  world.players.push(p);
  return p;
}

// ---------------------------------------------------------------- shared checks

function arrive(p: Player, now: number): void {
  if (p.travel && now >= p.travel.arriveAt) {
    p.place = p.travel.to;
    p.travel = null;
  }
}
export const isJailed = (p: Player, day: number): boolean => p.jailUntilTick > day;

function ready(p: Player, now: number): number {
  arrive(p, now);
  const day = dayOf(now);
  if (isJailed(p, day)) fail("err.jailed", { until: p.jailUntilTick - day });
  if (p.travel) fail("err.traveling");
  p.activeTick = day;
  return day;
}
const owned = (world: World, p: Player, id: unknown): Business => {
  const b = world.businesses.find((x) => x.id === id);
  if (!b || b.ownerId !== p.id) return fail("err.notOwner");
  return b;
};
const find = (world: World, id: unknown): Business => {
  const b = world.businesses.find((x) => x.id === id);
  return b ?? fail("err.noBusiness");
};
const band = (b: Business): { min: number; max: number } => {
  const e = CAREERS[BUSINESS_TYPES[b.type]!.career]!.entryWage;
  return { min: r2(e * 0.5), max: r2(e * 2.5) };
};

// ---------------------------------------------------------------- body

export function consume(world: World, p: Player, good: string, qty: number, now: number): void {
  const day = ready(p, now);
  const g = GOODS[good];
  if (!g?.fullness) fail("err.notFood");
  if ((p.inventory[good] ?? 0) < qty) fail("err.noItems");
  p.inventory[good]! -= qty;
  const total = p.needs.fullness + g!.fullness! * qty;
  const excess = Math.max(0, total - 100);
  p.needs.fullness = Math.min(100, total);
  p.needs.weight = Math.min(130, p.needs.weight + excess * 0.05);
  logLine(p, day, "log.ate");
}

export function rest(world: World, p: Player, now: number): void {
  const day = ready(p, now);
  if (p.place !== p.home) fail("err.notHome");
  if (p.restedTick === day) fail("err.alreadyToday");
  p.restedTick = day;
  p.needs.energy = Math.min(100, p.needs.energy + (p.needs.weight > 85 ? 40 : 50));
}

export function run(world: World, p: Player, now: number): void {
  const day = ready(p, now);
  if (p.workoutTick === day) fail("err.alreadyToday");
  if (p.needs.energy < 8) fail("err.tooTired");
  p.workoutTick = day;
  p.needs.energy -= 8;
  p.needs.fitness = Math.min(100, p.needs.fitness + 4);
}

// ---------------------------------------------------------------- shopping

export function buyFromShop(world: World, p: Player, bizId: unknown, good: unknown, qtyRaw: unknown, now: number): void {
  const day = ready(p, now);
  const b = find(world, bizId);
  const id = String(good);
  const qty = whole(qtyRaw);
  if (!GOODS[id] || !offers(b).includes(id)) fail("err.notSold");
  if (BUSINESS_TYPES[b.type]!.kind === "producer" || BUSINESS_TYPES[b.type]!.kind === "processor") fail("err.wholesaleOnly");
  if (p.place !== b.place) fail("err.wrongPlace");
  if (!isOpen(world, b, day)) fail("err.closed");
  if ((b.stock[id] ?? 0) < qty) fail("err.noStock");
  if (id === "car" && (qty !== 1 || p.vehicle)) fail("err.oneCar");
  const price = unitPrice(world, b, id);
  const cost = r2(price * qty);
  if (p.cash < cost) fail("err.noCash", { need: cost });
  ledger(p, day, -cost, "shop", b.name);
  b.stock[id]! -= qty;
  if (isAdminRun(b)) burn(world, cost);
  else {
    b.cash = r2(b.cash + cost);
    b.periodRevenue = r2(b.periodRevenue + cost);
    b.rep = Math.min(100, b.rep + 0.05);
  }
  if (id === "car") p.vehicle = { fuel: 0, tank: world.settings.transport.tank };
  else p.inventory[id] = (p.inventory[id] ?? 0) + qty;
}

export function useService(world: World, p: Player, bizId: unknown, serviceId: unknown, now: number): void {
  const day = ready(p, now);
  const b = find(world, bizId);
  const id = String(serviceId);
  const svc = SERVICES[id];
  if (!svc || !BUSINESS_TYPES[b.type]!.services?.includes(id)) fail("err.notSold");
  if (p.place !== b.place) fail("err.wrongPlace");
  if (!isOpen(world, b, day)) fail("err.closed");
  if (id === "workout" && p.workoutTick === day) fail("err.alreadyToday");
  const price = unitPrice(world, b, id);
  if (p.cash < price) fail("err.noCash", { need: price });
  ledger(p, day, -price, "service", b.name);
  if (isAdminRun(b)) burn(world, price);
  else { b.cash = r2(b.cash + price); b.periodRevenue = r2(b.periodRevenue + price); }
  const n = p.needs;
  if (svc.effect.fitness) { n.fitness = Math.min(100, n.fitness + svc.effect.fitness); p.workoutTick = day; }
  if (svc.effect.energy) n.energy = Math.max(0, Math.min(100, n.energy + svc.effect.energy));
  if (svc.effect.health) n.health = Math.min(100, n.health + svc.effect.health);
}

// ---------------------------------------------------------------- travel

export function setCommute(world: World, p: Player, mode: unknown, now: number): void {
  const m = String(mode);
  if (!["walk", "bus", "train", "car"].includes(m)) fail("err.badMode");
  if (m === "car" && !p.vehicle) fail("err.noCar");
  p.commuteMode = m as Mode;
  p.activeTick = dayOf(now);
}

export function travel(world: World, p: Player, to: unknown, modeRaw: unknown, now: number): { seconds: number } {
  ready(p, now);
  const dest = String(to);
  const mode = String(modeRaw) as Mode;
  if (!world.places.some((x) => x.id === dest)) fail("err.badPlace");
  if (!["walk", "bus", "train", "car"].includes(mode)) fail("err.badMode");
  if (dest === p.place) fail("err.alreadyThere");
  const t = trip(world, p.place, dest, mode, world.traffic);
  if (!t) return fail("err.noRoute");
  if (mode === "car") {
    if (!p.vehicle) fail("err.noCar");
    if (p.vehicle!.fuel < t.fuel) fail("err.noFuel", { need: t.fuel });
  }
  if (p.needs.energy < t.energy) fail("err.tooTired");
  if (p.cash < t.fare) fail("err.noCash", { need: t.fare });
  if (t.fare > 0) { ledger(p, dayOf(now), -t.fare, "fare"); burn(world, t.fare); }
  if (mode === "car") p.vehicle!.fuel = r2(p.vehicle!.fuel - t.fuel);
  p.needs.energy = r2(p.needs.energy - t.energy);
  p.travel = { to: dest, mode, arriveAt: now + t.seconds * 1000 };
  return { seconds: t.seconds };
}

export function refuel(world: World, p: Player, qtyRaw: unknown, now: number): void {
  ready(p, now);
  const qty = whole(qtyRaw, 1, 200);
  if (!p.vehicle) fail("err.noCar");
  if ((p.inventory.petrol ?? 0) < qty) fail("err.noItems");
  if (p.vehicle!.fuel + qty > p.vehicle!.tank) fail("err.tankFull");
  p.inventory.petrol! -= qty;
  p.vehicle!.fuel += qty;
}

// ---------------------------------------------------------------- businesses

export function buyBusiness(world: World, p: Player, bizId: unknown, nameRaw: unknown, now: number): Business {
  const day = ready(p, now);
  const b = find(world, bizId);
  const type = BUSINESS_TYPES[b.type]!;
  if (!isAdminRun(b)) fail("err.notForSale");
  if (isFrozen(world, p, day)) fail("err.frozen");
  if (world.businesses.filter((x) => x.ownerId === p.id).length >= 5) fail("err.tooMany");
  const name = clean(nameRaw, 2, 30);
  if (p.cash < type.price) fail("err.noCash", { need: type.price });
  ledger(p, day, -type.price, "buyBusiness", name);
  burn(world, type.price);
  b.ownerId = p.id;
  b.name = name;
  b.cash = 0;
  b.stock = {};
  b.staff = [];
  b.vacancyWage = null;
  b.rep = 50;
  b.unpaidDays = 0;
  b.periodRevenue = 0;
  b.boughtPrice = type.price;
  b.activeTick = day;
  b.prices = {};
  const wholesaleKind = type.kind === "producer" || type.kind === "processor";
  for (const g of offers(b)) {
    const info = priceInfo(world, g)!;
    b.prices[g] = wholesaleKind ? info.wholesale : info.ref;
  }
  for (const other of world.players) if (other.jobBusinessId === b.id) other.jobBusinessId = null;
  return b;
}

export function sellBusiness(world: World, p: Player, bizId: unknown, now: number): number {
  const day = ready(p, now);
  const b = owned(world, p, bizId);
  if (isFrozen(world, p, day)) fail("err.frozen");
  const payout = r2(b.boughtPrice * 0.7 + b.cash);
  mint(world, b.boughtPrice * 0.7);
  ledger(p, day, payout, "sellBusiness", b.name);
  resetToAdmin(world, b);
  return payout;
}

export function setPrice(world: World, p: Player, bizId: unknown, good: unknown, priceRaw: unknown, now: number): void {
  ready(p, now);
  const b = owned(world, p, bizId);
  const id = String(good);
  if (!offers(b).includes(id)) fail("err.notSold");
  const info = priceInfo(world, id)!;
  const price = money(priceRaw);
  if (price < info.min || price > info.max) fail("err.priceBand", { min: info.min, max: info.max });
  b.prices[id] = price;
}

export function deposit(world: World, p: Player, bizId: unknown, amountRaw: unknown, now: number): void {
  const day = ready(p, now);
  const b = owned(world, p, bizId);
  const amount = money(amountRaw);
  if (p.cash < amount) fail("err.noCash", { need: amount });
  ledger(p, day, -amount, "deposit", b.name);
  b.cash = r2(b.cash + amount);
}
export function withdraw(world: World, p: Player, bizId: unknown, amountRaw: unknown, now: number): void {
  const day = ready(p, now);
  const b = owned(world, p, bizId);
  const amount = money(amountRaw);
  if (b.cash < amount) fail("err.noCash", { need: amount });
  b.cash = r2(b.cash - amount);
  ledger(p, day, amount, "withdraw", b.name);
}

// Buy supplies for your business from a wholesaler or another owner (delivery is instant for now).
export function buySupply(world: World, p: Player, bizId: unknown, fromId: unknown, good: unknown, qtyRaw: unknown, now: number): void {
  ready(p, now);
  const b = owned(world, p, bizId);
  const from = find(world, fromId);
  const id = String(good);
  const qty = whole(qtyRaw);
  if (from.id === b.id) fail("err.badSupplier");
  if (!GOODS[id] || !offers(from).includes(id)) fail("err.notSold");
  if ((from.stock[id] ?? 0) < qty) fail("err.noStock");
  if ((b.stock[id] ?? 0) + qty > STOCK_CAP) fail("err.stockFull");
  const cost = r2(unitPrice(world, from, id) * qty);
  if (b.cash < cost) fail("err.noCash", { need: cost });
  b.cash = r2(b.cash - cost);
  b.periodCosts = r2(b.periodCosts + cost);
  from.stock[id]! -= qty;
  if (isAdminRun(from)) burn(world, cost);
  else { from.cash = r2(from.cash + cost); from.periodRevenue = r2(from.periodRevenue + cost); }
  b.stock[id] = (b.stock[id] ?? 0) + qty;
}

// ---------------------------------------------------------------- staff and jobs

export function hireNpc(world: World, p: Player, bizId: unknown, wageRaw: unknown, now: number): void {
  ready(p, now);
  const b = owned(world, p, bizId);
  const wage = money(wageRaw);
  const bd = band(b);
  if (wage < bd.min || wage > bd.max) fail("err.wageBand", bd);
  if (b.staff.length >= BUSINESS_TYPES[b.type]!.slots) fail("err.noSlot");
  b.staff.push({ id: newId(world, "s"), kind: "npc", wage, unpaid: 0 });
}

export function fireStaff(world: World, p: Player, bizId: unknown, staffId: unknown, now: number): void {
  ready(p, now);
  const b = owned(world, p, bizId);
  const st = b.staff.find((s) => s.id === staffId);
  if (!st) fail("err.noStaff");
  b.staff = b.staff.filter((s) => s !== st);
  if (st!.playerId) {
    const w = world.players.find((x) => x.id === st!.playerId);
    if (w) w.jobBusinessId = null;
  }
}

export function postVacancy(world: World, p: Player, bizId: unknown, wageRaw: unknown, now: number): void {
  ready(p, now);
  const b = owned(world, p, bizId);
  if (wageRaw === null || wageRaw === undefined || wageRaw === "") { b.vacancyWage = null; return; }
  const wage = money(wageRaw);
  const bd = band(b);
  if (wage < bd.min || wage > bd.max) fail("err.wageBand", bd);
  b.vacancyWage = wage;
}

export function applyJob(world: World, p: Player, bizId: unknown, now: number): void {
  ready(p, now);
  const b = find(world, bizId);
  if (p.jobBusinessId) fail("err.hasJob");
  if (b.ownerId === p.id) fail("err.ownBusiness");
  const type = BUSINESS_TYPES[b.type]!;
  const players = b.staff.filter((s) => s.kind === "player").length;
  let wage: number;
  if (isAdminRun(b)) {
    if (players >= 20) fail("err.noSlot"); // admin-run places hire many players
    wage = CAREERS[type.career]!.entryWage;
  } else {
    if (b.vacancyWage === null) fail("err.noVacancy");
    if (b.staff.length >= type.slots) fail("err.noSlot");
    wage = b.vacancyWage!;
  }
  b.staff.push({ id: newId(world, "s"), kind: "player", playerId: p.id, wage, unpaid: 0 });
  p.jobBusinessId = b.id;
}

export function quitJob(world: World, p: Player, now: number): void {
  ready(p, now);
  const b = world.businesses.find((x) => x.id === p.jobBusinessId);
  if (b) b.staff = b.staff.filter((s) => s.playerId !== p.id);
  p.jobBusinessId = null;
}

// ---------------------------------------------------------------- law

export function payTax(world: World, p: Player, billId: unknown, now: number): void {
  arrive(p, now);
  p.activeTick = dayOf(now);
  payBill(world, p, String(billId), dayOf(now));
}
export function bailOut(world: World, p: Player, now: number): void {
  bail(world, p, dayOf(now));
}
export function setAutoPay(world: World, p: Player, on: unknown, now: number): void {
  p.autoPay = !!on;
  p.activeTick = dayOf(now);
}

// ---------------------------------------------------------------- admin

function merge(target: Record<string, unknown>, patch: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in target)) fail("err.badSetting", { key: k });
    const cur = target[k];
    if (cur && typeof cur === "object" && !Array.isArray(cur)) {
      if (!v || typeof v !== "object") fail("err.badSetting", { key: k });
      merge(cur as Record<string, unknown>, v as Record<string, unknown>);
    } else if (typeof cur === "number") {
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1e9) fail("err.badSetting", { key: k });
      target[k] = v;
    } else fail("err.badSetting", { key: k });
  }
}

export function adminSettings(world: World, patch: unknown): void {
  if (!patch || typeof patch !== "object") fail("err.badSetting");
  const copy = structuredClone(world.settings);
  merge(copy as unknown as Record<string, unknown>, patch as Record<string, unknown>);
  world.settings = copy;
}

export function adminPrice(world: World, id: unknown, patch: unknown): void {
  const key = String(id);
  const base = priceInfo(world, key);
  if (!base || !patch || typeof patch !== "object") fail("err.badSetting");
  const next = { ...base };
  for (const f of ["wholesale", "ref", "min", "max"] as const) {
    const v = (patch as Record<string, unknown>)[f];
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1e9) fail("err.badSetting", { key: f });
    next[f] = r2(v as number);
  }
  if (next.min > next.max) fail("err.badSetting", { key: "min" });
  world.prices[key] = next;
}

// ---------------------------------------------------------------- government and justice

const office = (o: unknown): Office => (G.OFFICES.includes(o as Office) ? (o as Office) : fail("err.badOffice"));
const role = (r: unknown): Role => (G.ROLES.includes(r as Role) ? (r as Role) : fail("err.badRole"));

export const standFor = (world: World, p: Player, o: unknown, now: number): void => G.standForOffice(world, p, office(o), ready(p, now));
export const castVote = (world: World, p: Player, o: unknown, cand: unknown, now: number): void => G.castVote(world, p, office(o), String(cand), ready(p, now));
export const setTax = (world: World, p: Player, vals: Record<string, unknown>, now: number): void => G.setTax(world, p, vals, ready(p, now));
export const setBudget = (world: World, p: Player, vals: Record<string, unknown>, now: number): void => G.setBudget(world, p, vals as { salary?: Record<string, unknown>; patrol?: unknown }, ready(p, now));
export const applyService = (world: World, p: Player, r: unknown, now: number): void => G.applyService(world, p, role(r), ready(p, now));
export const decideService = (world: World, p: Player, who: unknown, approve: unknown, now: number): void => G.decideService(world, p, String(who), !!approve, ready(p, now));
export const resignService = (world: World, p: Player, now: number): void => { ready(p, now); G.resignService(world, p); };
export const commit = (world: World, p: Player, kind: unknown, target: unknown, now: number) =>
  J.commitCrime(world, p, String(kind) as CrimeKind, target ? String(target) : undefined, ready(p, now));
export const reportCrime = (world: World, p: Player, id: unknown, now: number): void => J.reportCrime(world, p, String(id), ready(p, now));
export const investigateStart = (world: World, p: Player, id: unknown, now: number) => J.startInvestigation(world, p, String(id), now, ready(p, now));
export const investigateAnswer = (world: World, p: Player, id: unknown, ans: unknown, now: number) => J.finishInvestigation(world, p, String(id), String(ans ?? ""), now, ready(p, now));
export const referCase = (world: World, p: Player, id: unknown, now: number): void => J.referCase(world, p, String(id), ready(p, now));
export const voteCharge = (world: World, p: Player, id: unknown, vote: unknown, now: number): void => J.voteCharge(world, p, String(id), String(vote), ready(p, now));
export const voteVerdict = (world: World, p: Player, id: unknown, verdict: unknown, days: unknown, now: number): void => J.voteVerdict(world, p, String(id), String(verdict), days, ready(p, now));
