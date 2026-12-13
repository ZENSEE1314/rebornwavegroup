import { BUSINESS_TYPES, CAREERS, GOODS, PLANNED_TYPES, SERVICES } from "./catalogue.ts";
import { billTotal, unpaidBills, unpaidTotal, bailCost } from "./engine/law.ts";
import { isJailed } from "./engine/actions.ts";
import { netWorth } from "./engine/tick.ts";
import { congestion } from "./engine/travel.ts";
import { HOUR_MS, dayOf, isAdminRun, isOpen, offers, ownerWorking, presentStaff, unitPrice } from "./world.ts";
import type { Business, Player, World } from "./types.ts";

export function catalogueView(world: World) {
  const goods = Object.values(GOODS).map((g) => {
    const o = world.prices[g.id];
    return { id: g.id, names: g.names, tier: g.tier, wholesale: o?.wholesale ?? g.wholesale, ref: o?.ref ?? g.ref, min: o?.min ?? g.min, max: o?.max ?? g.max, consumer: g.consumer, fullness: g.fullness ?? 0, recipe: g.recipe ?? null };
  });
  const services = Object.values(SERVICES).map((s) => ({ ...s, ...(world.prices[s.id] ? { ref: world.prices[s.id]!.ref, min: world.prices[s.id]!.min, max: world.prices[s.id]!.max } : {}) }));
  return {
    goods,
    services,
    types: Object.values(BUSINESS_TYPES),
    careers: Object.values(CAREERS),
    planned: PLANNED_TYPES,
    places: world.places,
  };
}

export function businessView(world: World, b: Business, now: number, forOwner = false) {
  const type = BUSINESS_TYPES[b.type]!;
  const day = dayOf(now);
  const owner = b.ownerId ? world.players.find((p) => p.id === b.ownerId) : null;
  const base = {
    id: b.id, type: b.type, name: b.name, place: b.place, kind: type.kind, price: type.price,
    owner: owner ? { id: owner.id, name: owner.name } : null,
    adminRun: isAdminRun(b), open: isOpen(world, b, day), rep: Math.round(b.rep),
    offers: offers(b).map((g) => ({ id: g, price: unitPrice(world, b, g), stock: GOODS[g] ? Math.floor(b.stock[g] ?? 0) : null })),
    vacancyWage: isAdminRun(b) ? CAREERS[type.career]!.entryWage : b.vacancyWage,
    slots: type.slots, staffCount: b.staff.length, present: presentStaff(world, b, day), career: type.career,
    ownerWorking: ownerWorking(world, b, day),
  };
  if (!forOwner) return base;
  return {
    ...base,
    cash: b.cash,
    stock: Object.fromEntries(Object.entries(b.stock).filter(([, q]) => q > 0).map(([g, q]) => [g, Math.floor(q)])),
    prices: b.prices,
    staff: b.staff.map((s) => ({ ...s, playerName: s.playerId ? world.players.find((p) => p.id === s.playerId)?.name ?? "?" : null })),
    periodRevenue: b.periodRevenue,
    periodCosts: b.periodCosts,
    upkeep: type.upkeep,
    unpaidDays: b.unpaidDays,
    boughtPrice: b.boughtPrice,
    soldToday: b.soldToday,
    makes: type.makes ?? [],
  };
}

export function worldView(world: World, now: number) {
  const day = dayOf(now);
  const s = world.settings;
  return {
    day,
    msToNext: HOUR_MS - (now % HOUR_MS),
    players: world.players.length,
    traffic: world.roads.map((r) => {
      const v = world.traffic[r.a < r.b ? `${r.a}|${r.b}` : `${r.b}|${r.a}`] ?? Math.round(r.capacity * 0.35);
      return { a: r.a, b: r.b, km: r.km, vehicles: v, capacity: r.capacity, factor: Math.round(congestion(v, r.capacity, s.transport.bpr.alpha, s.transport.bpr.beta) * 100) / 100 };
    }),
    rules: {
      tax: s.tax, fares: s.transport.fare, secPerKm: s.transport.secPerKm, homeRent: s.needs.homeRent,
      law: { graceDays: s.law.graceDays, warnDays: s.law.warnDays, arrestDay: s.law.arrestDay, jailBase: s.law.jailBase, jailStep: s.law.jailStep, jailCap: s.law.jailCap, bailFeePct: s.law.bailFeePct },
      puzzle: { bonus: s.work.puzzleBonusPct, penalty: s.work.puzzlePenaltyPct },
    },
    economy: { created: world.treasury.created, removed: world.treasury.removed, npcSales: world.stats.npcSales },
  };
}

export function playerView(world: World, p: Player, now: number) {
  const day = dayOf(now);
  const job = world.businesses.find((b) => b.id === p.jobBusinessId);
  const place = p.travel && now < p.travel.arriveAt ? null : p.travel ? p.travel.to : p.place;
  return {
    id: p.id, name: p.name, ageBand: p.ageBand, cash: p.cash, needs: p.needs, inventory: p.inventory,
    place, from: p.place, travel: p.travel && now < p.travel.arriveAt ? { to: p.travel.to, mode: p.travel.mode, msLeft: p.travel.arriveAt - now } : null,
    home: p.home, commuteMode: p.commuteMode, reputation: Math.round(p.reputation), offences: p.offences, autoPay: p.autoPay,
    vehicle: p.vehicle,
    job: job ? { businessId: job.id, name: job.name, type: job.type, wage: isAdminRun(job) ? CAREERS[BUSINESS_TYPES[job.type]!.career]!.entryWage : job.staff.find((x) => x.playerId === p.id)?.wage ?? 0 } : null,
    shiftToday: p.shiftResult?.tick === day ? p.shiftResult.result : null,
    jail: isJailed(p, day) ? { daysLeft: p.jailUntilTick - day, bail: bailCost(world, p, day) } : null,
    bills: p.bills.filter((b) => !b.paid).map((b) => ({ ...b, total: billTotal(b), age: day - b.issuedTick })),
    owed: unpaidTotal(p),
    hasBills: unpaidBills(p).length > 0,
    ledger: p.ledger.slice(-40).reverse(),
    log: p.log.slice(-25).reverse(),
    netWorth: netWorth(world, p),
    businesses: world.businesses.filter((b) => b.ownerId === p.id).map((b) => businessView(world, b, now, true)),
  };
}

export function leaderboard(world: World) {
  const rows = world.players.map((p) => ({ id: p.id, name: p.name, netWorth: netWorth(world, p), reputation: Math.round(p.reputation), businesses: world.businesses.filter((b) => b.ownerId === p.id).length, status: (p.vehicle ? 40 : 0) + world.businesses.filter((b) => b.ownerId === p.id).length * 10 }));
  return {
    richest: [...rows].sort((a, b) => b.netWorth - a.netWorth).slice(0, 20),
    reputation: [...rows].sort((a, b) => b.reputation - a.reputation).slice(0, 20),
  };
}
