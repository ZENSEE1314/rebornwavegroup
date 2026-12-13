import { BUSINESS_TYPES, GOODS, PLACES, ROADS, SERVICES, defaultSettings } from "./catalogue.ts";
import type { Business, Gov, Office, Player, Role, World } from "./types.ts";

export const HOUR_MS = 3_600_000;
export const dayOf = (now: number): number => Math.floor(now / HOUR_MS);
export const r2 = (x: number): number => Math.round(x * 100) / 100;

export function newId(world: World, prefix: string): string {
  return `${prefix}${(world.nextId++).toString(36)}`;
}

export function createWorld(now: number): World {
  const world: World = {
    version: 1,
    startedAt: now,
    tick: dayOf(now) - 1,
    settings: defaultSettings(),
    places: PLACES,
    roads: ROADS,
    businesses: [],
    players: [],
    treasury: { created: 0, removed: 0 },
    traffic: {},
    stats: { npcSales: 0, tickCount: 0 },
    nextId: 1,
    prices: {},
    gov: undefined as unknown as Gov,
    crimes: [],
    cases: [],
  };
  world.gov = newGov(world);
  // every business type starts admin-run: two shops of each type that people buy from,
  // one of each factory / mine so the supply chain exists from day one
  for (const type of Object.values(BUSINESS_TYPES)) {
    const copies = type.kind === "retail" || type.kind === "service" || type.kind === "producer" ? 2 : 1;
    for (let i = 1; i <= copies; i++) world.businesses.push(newAdminBusiness(world, type.id, i));
  }
  topUpAdminStock(world);
  return world;
}

// Admin-run businesses never run dry: the rest of their stock is the city's own supply.
export function topUpAdminStock(world: World): void {
  for (const b of world.businesses) {
    if (b.ownerId !== null) continue;
    const type = BUSINESS_TYPES[b.type]!;
    const level = type.kind === "producer" || type.kind === "processor" ? 3000 : 500;
    for (const g of type.sells ?? []) b.stock[g] = Math.max(b.stock[g] ?? 0, level);
  }
}

export function newGov(world: World): Gov {
  const g = world.settings.gov;
  const ns = world.tick + 1 + g.firstElectionAfter;
  const seat = () => ({ holder: null, since: 0, terms: 0 });
  const office: Record<Office, { holder: string | null; since: number; terms: number }> = { president: seat(), finance: seat(), justice: seat(), interior: seat() };
  return {
    treasury: 0, collected: 0, offices: office, termEnd: 0,
    election: { ns, vs: ns + g.nominationDays, ve: ns + g.nominationDays + g.votingDays, tallied: false, candidates: [], voted: {} },
    salary: { president: 100, finance: 70, justice: 70, interior: 70, police: 40, prosecutor: 45, judge: 50 } as Record<Office | Role, number>,
    patrol: 0, patrolPaid: 0, services: [], taxChangedDay: -99, news: [],
  };
}

// Tax and fines go to the government treasury (spent on the officials' pay and patrols).
export function toGov(world: World, amount: number): void {
  world.gov.treasury = r2(world.gov.treasury + amount);
  world.gov.collected = r2(world.gov.collected + amount);
}
export function news(world: World, day: number, key: string, ...args: (string | number)[]): void {
  world.gov.news.push({ day, key, args: args.map(String) });
  if (world.gov.news.length > 80) world.gov.news.splice(0, world.gov.news.length - 80);
}

// Fill in anything a snapshot saved by an older version does not have yet.
export function migrate(world: World): World {
  const fill = (target: any, def: any): void => {
    for (const [k, v] of Object.entries(def)) {
      if (target[k] === undefined) target[k] = structuredClone(v);
      else if (v && typeof v === "object" && !Array.isArray(v)) fill(target[k], v);
    }
  };
  fill(world.settings, defaultSettings());
  if (!world.gov) world.gov = newGov(world);
  world.gov.patrolPaid ??= 0;
  world.crimes ??= [];
  world.cases ??= [];
  for (const p of world.players) {
    p.crimeTick ??= -1;
    p.lastConvictionDay ??= -999;
    p.invPuzzle ??= null;
  }
  return world;
}

export function newAdminBusiness(world: World, typeId: string, n: number): Business {
  const type = BUSINESS_TYPES[typeId]!;
  const b: Business = {
    id: newId(world, "b"),
    type: typeId,
    name: `${type.names.en} ${n}`,
    ownerId: null,
    place: type.zone,
    cash: 0,
    stock: {},
    prices: {},
    staff: [],
    vacancyWage: null,
    rep: 50,
    unpaidDays: 0,
    activeTick: -1,
    periodRevenue: 0,
    periodCosts: 0,
    soldToday: {},
    boughtPrice: type.price,
  };
  return b;
}

export const isAdminRun = (b: Business): boolean => b.ownerId === null;

export function business(world: World, id: string): Business | undefined {
  return world.businesses.find((b) => b.id === id);
}
export function player(world: World, id: string): Player | undefined {
  return world.players.find((p) => p.id === id);
}

// ---- prices ----
export interface PriceInfo { wholesale: number; ref: number; min: number; max: number }
export function priceInfo(world: World, id: string): PriceInfo | undefined {
  const o = world.prices[id];
  const g = GOODS[id];
  if (g) return { wholesale: o?.wholesale ?? g.wholesale, ref: o?.ref ?? g.ref, min: o?.min ?? g.min, max: o?.max ?? g.max };
  const s = SERVICES[id];
  if (s) return { wholesale: s.ref, ref: o?.ref ?? s.ref, min: o?.min ?? s.min, max: o?.max ?? s.max };
  return undefined;
}

// the price a business charges for a good or service right now
export function unitPrice(world: World, b: Business, id: string): number {
  const info = priceInfo(world, id)!;
  if (b.ownerId === null) {
    const type = BUSINESS_TYPES[b.type]!;
    return type.kind === "producer" || type.kind === "processor" ? info.wholesale : info.ref;
  }
  return b.prices[id] ?? info.ref;
}

// goods and services a business offers
export function offers(b: Business): string[] {
  const t = BUSINESS_TYPES[b.type]!;
  return [...(t.sells ?? []), ...(t.services ?? [])];
}

// ---- staffing: who is working in a game day ----
// the owner counts as staff on a day they were active in the game
export function ownerWorking(world: World, b: Business, day: number): boolean {
  const o = b.ownerId ? player(world, b.ownerId) : undefined;
  return !!o && o.activeTick === day && o.jailUntilTick <= day;
}
export function presentStaff(world: World, b: Business, day: number): number {
  const type = BUSINESS_TYPES[b.type]!;
  if (b.ownerId === null) return type.slots; // admin-run: full NPC crew
  let n = 0;
  for (const s of b.staff) {
    if (s.kind === "npc") n++;
    else {
      const p = player(world, s.playerId!);
      if (p && p.jailUntilTick <= day && p.needs.energy > 10) n++;
    }
  }
  if (ownerWorking(world, b, day)) n++; // the owner is working today
  return Math.min(n, type.slots + 1);
}
export const isOpen = (world: World, b: Business, day: number): boolean => presentStaff(world, b, day) >= 1;

// ---- money ----
export function ledger(p: Player, tick: number, amount: number, reason: string, note?: string): void {
  p.cash = r2(p.cash + amount);
  p.ledger.push({ tick, amount: r2(amount), reason, note, balance: p.cash });
  if (p.ledger.length > 300) p.ledger.splice(0, p.ledger.length - 300);
}
export function logLine(p: Player, tick: number, text: string): void {
  p.log.push({ tick, text });
  if (p.log.length > 100) p.log.splice(0, p.log.length - 100);
}
export const mint = (w: World, amount: number): void => { w.treasury.created = r2(w.treasury.created + amount); };
export const burn = (w: World, amount: number): void => { w.treasury.removed = r2(w.treasury.removed + amount); };
