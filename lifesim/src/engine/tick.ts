import { BUSINESS_TYPES, CAREERS, GOODS } from "../catalogue.ts";
import {
  burn, dayOf, isAdminRun, ledger, logLine, mint, offers, presentStaff, priceInfo, r2, unitPrice, topUpAdminStock, toGov,
} from "../world.ts";
import { allocate, integerize } from "./market.ts";
import { issueBill, processBills } from "./law.ts";
import { govDay } from "./gov.ts";
import { justiceDay } from "./justice.ts";
import { distanceTable, loadFromPaths, shortestPath, trip } from "./travel.ts";
import type { Business, Mode, Player, World } from "../types.ts";

export const BATCHES_PER_STAFF = 15;
export const STOCK_CAP = 5000;

// Apply every game day that has finished since the last one (capped, so a long outage is not punished).
export function catchUp(world: World, now: number): number {
  const current = dayOf(now);
  let from = world.tick + 1;
  const max = world.settings.maxCatchUp;
  if (current - 1 - from + 1 > max) from = current - max; // skip older days
  let n = 0;
  for (let day = from; day < current; day++) {
    settleDay(world, day);
    n++;
  }
  if (world.tick < current - 1) world.tick = current - 1;
  return n;
}

export function settleDay(world: World, day: number): void {
  if (day <= world.tick) return; // already applied: never pay twice
  const dist = distanceTable(world);
  adminRestock(world);
  topUpAdminStock(world);
  produce(world, day);
  npcSales(world, day, dist);
  businessCosts(world, day);
  commutesAndPay(world, day);
  playerDay(world, day);
  govDay(world, day);
  justiceDay(world, day);
  if (day > 0 && day % world.settings.ticksPerMonth === 0) issueMonthlyBills(world, day);
  world.tick = day;
  world.stats.tickCount++;
}

// ---------------------------------------------------------------- admin-run supply

// What an admin-run business needs to buy each day from players' businesses.
function adminNeeds(world: World, b: Business): Record<string, number> {
  const type = BUSINESS_TYPES[b.type]!;
  const need: Record<string, number> = {};
  if (type.makes) {
    for (const g of type.makes) {
      const recipe = GOODS[g]!.recipe!;
      for (const [input, q] of Object.entries(recipe.inputs)) need[input] = (need[input] ?? 0) + q * world.settings.market.adminBatches * type.slots;
    }
  } else if (type.kind === "retail") {
    for (const g of type.sells ?? []) need[g] = 40;
  }
  return need;
}

// Admin-run factories and shops buy from the cheapest player-owned seller first (up to 1.1 x wholesale).
function adminRestock(world: World): void {
  for (const b of world.businesses) {
    if (!isAdminRun(b)) continue;
    for (const [good, qty] of Object.entries(adminNeeds(world, b))) {
      const info = priceInfo(world, good)!;
      const ceiling = info.wholesale * 1.1;
      let left = qty;
      const sellers = world.businesses
        .filter((s) => !isAdminRun(s) && (s.stock[good] ?? 0) > 0 && offers(s).includes(good) && unitPrice(world, s, good) <= ceiling)
        .sort((a, c) => unitPrice(world, a, good) - unitPrice(world, c, good));
      for (const s of sellers) {
        if (left <= 0) break;
        const take = Math.min(left, s.stock[good]!);
        const price = unitPrice(world, s, good);
        s.stock[good]! -= take;
        s.cash = r2(s.cash + take * price);
        s.periodRevenue = r2(s.periodRevenue + take * price);
        mint(world, take * price);
        left -= take;
      }
    }
  }
}

// ---------------------------------------------------------------- production

function produce(world: World, day: number): void {
  for (const b of world.businesses) {
    if (isAdminRun(b)) continue;
    const type = BUSINESS_TYPES[b.type]!;
    const present = presentStaff(world, b, day);
    if (present < 1) continue;
    if (type.kind === "producer" && type.produces) {
      const add = (type.perStaff ?? 0) * present;
      b.stock[type.produces] = Math.min(STOCK_CAP, (b.stock[type.produces] ?? 0) + add);
    } else if (type.makes) {
      let capacity = BATCHES_PER_STAFF * present;
      const goods = type.makes;
      const share = Math.ceil(capacity / goods.length);
      for (const g of goods) {
        const recipe = GOODS[g]!.recipe!;
        let batches = Math.min(share, capacity);
        for (const [input, q] of Object.entries(recipe.inputs)) batches = Math.min(batches, Math.floor((b.stock[input] ?? 0) / q));
        if (batches <= 0) continue;
        for (const [input, q] of Object.entries(recipe.inputs)) b.stock[input]! -= q * batches;
        b.stock[g] = Math.min(STOCK_CAP, (b.stock[g] ?? 0) + batches * recipe.out);
        capacity -= batches;
      }
    }
  }
}

// ---------------------------------------------------------------- customers

function npcSales(world: World, day: number, dist: Record<string, Record<string, number>>): void {
  const s = world.settings;
  for (const b of world.businesses) b.soldToday = {};
  for (const [good, base] of Object.entries(s.npcDemand)) {
    const demand = base * s.npcScale;
    if (demand <= 0) continue;
    const info = priceInfo(world, good);
    if (!info) continue;
    const isGood = !!GOODS[good];
    const shops = world.businesses.filter((b) => {
      const t = BUSINESS_TYPES[b.type]!;
      if (t.kind !== "retail" && t.kind !== "service") return false;
      if (!offers(b).includes(good)) return false;
      return presentStaff(world, b, day) >= 1 && (!isGood || (b.stock[good] ?? 0) > 0);
    });
    if (!shops.length) continue;
    const total = new Map<string, number>();
    const caps = new Map<string, number>();
    for (const sh of shops) {
      const cap = Math.min(isGood ? sh.stock[good]! : Infinity, s.market.perStaffCustomers * presentStaff(world, sh, day));
      caps.set(sh.id, Math.floor(cap));
      total.set(sh.id, 0);
    }
    for (const place of world.places) {
      const sellers = shops.map((sh) => {
        const km = dist[place.id]![sh.place] ?? 99;
        const price = unitPrice(world, sh, good);
        const w = Math.exp(-s.market.priceSens * (price / info.ref - 1) - s.market.distSens * km * 10 + (s.market.repSens * (sh.rep - 50)) / 50);
        return { id: sh.id, weight: w, cap: caps.get(sh.id)! - total.get(sh.id)! };
      });
      const got = allocate(demand * place.weight, sellers);
      for (const [id, q] of got) total.set(id, total.get(id)! + q);
    }
    const whole = integerize(total, caps);
    for (const sh of shops) {
      const q = whole.get(sh.id) ?? 0;
      if (q <= 0) continue;
      const price = unitPrice(world, sh, good);
      const revenue = r2(q * price);
      if (isGood) sh.stock[good]! -= q;
      sh.soldToday[good] = q;
      if (!isAdminRun(sh)) {
        sh.cash = r2(sh.cash + revenue);
        sh.periodRevenue = r2(sh.periodRevenue + revenue);
        sh.rep = Math.min(100, sh.rep + Math.min(0.5, q / 100));
      }
      mint(world, revenue);
      world.stats.npcSales = r2(world.stats.npcSales + revenue);
    }
  }
}

// ---------------------------------------------------------------- business costs

export function resetToAdmin(world: World, b: Business): void {
  const type = BUSINESS_TYPES[b.type]!;
  b.name = type.names.en;
  b.ownerId = null;
  b.cash = 0;
  b.stock = {};
  b.prices = {};
  b.staff = [];
  b.vacancyWage = null;
  b.rep = 50;
  b.unpaidDays = 0;
  b.periodRevenue = 0;
  b.periodCosts = 0;
  b.boughtPrice = type.price;
  for (const p of world.players) if (p.jobBusinessId === b.id) p.jobBusinessId = null;
}

function businessCosts(world: World, day: number): void {
  for (const b of [...world.businesses]) {
    if (isAdminRun(b)) continue;
    const type = BUSINESS_TYPES[b.type]!;
    let short = false;
    const pay = (amount: number): boolean => {
      if (b.cash >= amount) { b.cash = r2(b.cash - amount); b.periodCosts = r2(b.periodCosts + amount); return true; }
      return false;
    };
    if (!pay(type.upkeep)) short = true;
    for (const st of [...b.staff]) {
      if (st.kind !== "npc") continue; // players are paid after their shift
      if (pay(st.wage)) st.unpaid = 0;
      else {
        st.unpaid++;
        short = true;
        if (st.unpaid >= world.settings.work.unpaidQuit) b.staff = b.staff.filter((x) => x.id !== st.id);
      }
    }
    b.unpaidDays = short ? b.unpaidDays + 1 : 0;
    if (b.unpaidDays >= 3) {
      const owner = world.players.find((p) => p.id === b.ownerId);
      if (owner) logLine(owner, day, `log.bankrupt:${b.name}`);
      resetToAdmin(world, b);
    }
  }
}

// ---------------------------------------------------------------- jobs, commute, traffic

interface Plan { p: Player; b: Business; mode: Mode }

function commutesAndPay(world: World, day: number): void {
  const s = world.settings;
  const plans: Plan[] = [];
  for (const p of world.players) {
    if (!p.jobBusinessId || p.jailUntilTick > day) continue;
    const b = world.businesses.find((x) => x.id === p.jobBusinessId);
    const st = b?.staff.find((x) => x.playerId === p.id);
    if (!b || (!st && !isAdminRun(b))) { p.jobBusinessId = null; continue; }
    let mode = p.commuteMode;
    if (mode === "car") {
      const free = trip(world, p.home, b.place, "car", {});
      if (!p.vehicle || !free || p.vehicle.fuel < free.fuel * 2) mode = "bus";
    }
    plans.push({ p, b, mode });
  }
  const carPaths = plans.filter((x) => x.mode === "car").map((x) => shortestPath(world.roads, x.p.home, x.b.place)!.path);
  const load = loadFromPaths(world, carPaths);
  world.traffic = load;

  for (const { p, b, mode } of plans) {
    const t = trip(world, p.home, b.place, mode, load);
    if (!t) continue;
    // the round trip is paid by the player
    if (t.fare > 0) { ledger(p, day, -t.fare * 2, "fare"); burn(world, t.fare * 2); }
    if (mode === "car" && p.vehicle) p.vehicle.fuel = r2(Math.max(0, p.vehicle.fuel - t.fuel * 2));
    p.needs.energy = Math.max(0, p.needs.energy - t.energy * 2);

    const wage = isAdminRun(b)
      ? Math.round(CAREERS[BUSINESS_TYPES[b.type]!.career]!.entryWage)
      : b.staff.find((x) => x.playerId === p.id)!.wage;
    const late = Math.min(0.5, Math.max(0, (t.seconds - s.transport.allowedLateSec) / s.transport.lateScaleSec));
    const shift = p.shiftResult?.tick === day ? p.shiftResult.result : null;
    let factor = 1 - late;
    if (shift === "win") factor *= 1 + s.work.puzzleBonusPct / 100;
    if (shift === "lose") factor *= 1 - s.work.puzzlePenaltyPct / 100;
    if (p.needs.energy < 20) factor *= 0.7;
    const gross = r2(wage * factor);
    if (late > 0) logLine(p, day, "log.late");

    if (!isAdminRun(b)) {
      if (b.cash < gross) {
        const st = b.staff.find((x) => x.playerId === p.id)!;
        st.unpaid++;
        logLine(p, day, "log.unpaidWage");
        if (st.unpaid >= s.work.unpaidQuit) { b.staff = b.staff.filter((x) => x !== st); p.jobBusinessId = null; }
        continue;
      }
      b.cash = r2(b.cash - gross);
      b.periodCosts = r2(b.periodCosts + gross);
      b.staff.find((x) => x.playerId === p.id)!.unpaid = 0;
    } else {
      mint(world, gross);
    }
    const tax = p.ageBand === "child" ? 0 : r2((gross * s.tax.incomePct) / 100);
    ledger(p, day, gross - tax, "wage", b.name);
    if (tax > 0) toGov(world, tax);
    if (shift === "win") p.reputation = Math.min(100, p.reputation + 1);
  }
}

// ---------------------------------------------------------------- the player's own day

function playerDay(world: World, day: number): void {
  const s = world.settings;
  for (const p of world.players) {
    if (p.lastTickApplied >= day) continue;
    const jailed = p.jailUntilTick > day;
    const n = p.needs;
    n.fullness = Math.max(0, n.fullness - s.needs.fullnessDecay);
    n.energy = Math.max(0, n.energy - s.needs.energyDecay - (n.weight > 85 ? 3 : 0));
    n.fitness = Math.max(0, n.fitness - s.needs.fitnessDecay);
    if (n.fitness >= 60) n.weight = Math.max(60, n.weight - 0.3);
    if (jailed) {
      n.fullness = Math.max(n.fullness, 50); // prison meals
      n.energy = Math.max(n.energy, 50);
    }
    if (n.fullness <= 0) n.health = Math.max(0, n.health - 15);
    if (n.energy <= 0) n.health = Math.max(0, n.health - 5);
    if (n.health <= 0) {
      ledger(p, day, -200, "hospital");
      burn(world, 200);
      n.health = 50;
      n.fullness = Math.max(n.fullness, 40);
      n.energy = Math.max(n.energy, 40);
      logLine(p, day, "log.hospital");
    }
    ledger(p, day, -s.needs.homeRent, "rent");
    burn(world, s.needs.homeRent);
    if (p.vehicle) { ledger(p, day, -s.transport.carUpkeep, "carUpkeep"); burn(world, s.transport.carUpkeep); }
    if (p.cash < 0) {
      const interest = r2((-p.cash * s.law.interestPct) / 100);
      if (interest > 0) { ledger(p, day, -interest, "interest"); burn(world, interest); }
    }
    processBills(world, p, day);
    p.lastTickApplied = day;
  }
}

function issueMonthlyBills(world: World, day: number): void {
  const s = world.settings;
  for (const p of world.players) {
    const owned = world.businesses.filter((b) => b.ownerId === p.id);
    if (!owned.length) continue;
    const sales = owned.reduce((a, b) => a + b.periodRevenue, 0);
    const property = owned.reduce((a, b) => a + b.boughtPrice, 0);
    issueBill(world, p, "sales", (sales * s.tax.salesPct) / 100, day, `sales ${day}`);
    issueBill(world, p, "property", (property * s.tax.propertyPct) / 100, day, `property ${day}`);
    for (const b of owned) b.periodRevenue = 0;
  }
}

// ---------------------------------------------------------------- readings

export function netWorth(world: World, p: Player): number {
  let total = p.cash;
  for (const [g, q] of Object.entries(p.inventory)) total += q * (priceInfo(world, g)?.wholesale ?? 0);
  for (const b of world.businesses) {
    if (b.ownerId !== p.id) continue;
    total += b.cash + b.boughtPrice * 0.7;
    for (const [g, q] of Object.entries(b.stock)) total += q * (priceInfo(world, g)?.wholesale ?? 0);
  }
  if (p.vehicle) total += 400;
  total -= p.bills.filter((x) => !x.paid).reduce((a, x) => a + x.amount + x.fees, 0);
  return r2(total);
}

export { dayOf };
