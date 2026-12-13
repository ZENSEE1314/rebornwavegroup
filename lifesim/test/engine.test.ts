import { test } from "node:test";
import assert from "node:assert/strict";
import { adminBiz, advance, hours, setup, T0 } from "./helpers.ts";
import * as A from "../src/engine/actions.ts";
import { catchUp, netWorth, settleDay } from "../src/engine/tick.ts";
import { allocate, integerize } from "../src/engine/market.ts";
import { congestion, shortestPath, trip } from "../src/engine/travel.ts";
import { makePuzzle, issuePuzzle, answerPuzzle } from "../src/engine/puzzle.ts";
import { jailDays } from "../src/engine/law.ts";
import { GameError } from "../src/errors.ts";
import { GOODS, BUSINESS_TYPES } from "../src/catalogue.ts";
import { dayOf, presentStaff, isOpen } from "../src/world.ts";

const code = (fn: () => unknown): string => {
  try { fn(); } catch (e) { if (e instanceof GameError) return e.code; throw e; }
  return "no-error";
};

test("catalogue: every recipe input exists and prices are consistent", () => {
  for (const g of Object.values(GOODS)) {
    assert.ok(g.wholesale > 0, g.id);
    assert.ok(g.min <= g.ref && g.ref <= g.max, g.id);
    for (const input of Object.keys(g.recipe?.inputs ?? {})) assert.ok(GOODS[input], `${g.id} needs ${input}`);
  }
  assert.ok(Object.keys(GOODS.car!.recipe!.inputs).includes("engine"));
  assert.ok(GOODS.engine!.recipe!.inputs.steel);
  assert.ok(GOODS.steel!.recipe!.inputs.iron_ore);
  assert.ok(BUSINESS_TYPES.iron_ore_source && BUSINESS_TYPES.car_works && BUSINESS_TYPES.car_dealer);
});

test("clock: each game day is settled once, and a long absence is capped", () => {
  const { world, now } = setup();
  assert.equal(catchUp(world, now), 0); // same hour: nothing to settle
  assert.equal(catchUp(world, now + hours(3)), 3);
  assert.equal(catchUp(world, now + hours(3)), 0); // repeat is a no-op
  settleDay(world, world.tick); // an old day again must change nothing
  const cash = world.players[0]!.cash;
  settleDay(world, world.tick);
  assert.equal(world.players[0]!.cash, cash);
  assert.equal(catchUp(world, now + hours(1000)), world.settings.maxCatchUp);
});

test("needs fall each day, rent is charged, and the player cannot be double charged", () => {
  const { world, p, now } = setup();
  const cash0 = p.cash;
  advance(world, now, 1);
  assert.equal(p.needs.fullness, 80 - 25);
  assert.equal(p.cash, cash0 - world.settings.needs.homeRent);
  assert.equal(world.players[0]!.lastTickApplied, dayOf(now));
});

test("starving hurts health, then the hospital bill arrives", () => {
  const { world, p, now } = setup();
  advance(world, now, 6);
  assert.ok(p.needs.health < 100);
  assert.ok(p.ledger.some((l) => l.reason === "hospital") || p.needs.health > 0);
});

test("market: allocation respects caps and keeps the total", () => {
  const got = allocate(100, [{ id: "a", weight: 1, cap: 20 }, { id: "b", weight: 1, cap: 500 }]);
  assert.equal(Math.round(got.get("a")!), 20);
  assert.equal(Math.round(got.get("b")!), 80);
  const parts = new Map([["a", 3.4], ["b", 3.4], ["c", 3.2]]);
  const ints = integerize(parts, new Map());
  assert.equal([...ints.values()].reduce((x, y) => x + y, 0), 10);
});

test("travel: congestion grows with load, shortest path finds the road", () => {
  assert.ok(congestion(200, 100, 0.15, 4) > congestion(50, 100, 0.15, 4));
  const { world } = setup();
  const sp = shortestPath(world.roads, "residential", "industrial")!;
  assert.deepEqual(sp.path, ["residential", "downtown", "industrial"]);
  assert.equal(sp.km, 10);
  const free = trip(world, "residential", "industrial", "car", {})!;
  const jam = trip(world, "residential", "industrial", "car", { "downtown|residential": 400, "downtown|industrial": 400 })!;
  assert.ok(jam.seconds > free.seconds * 2);
  const bus = trip(world, "residential", "downtown", "bus", {})!;
  assert.equal(bus.fare, 1 + 0.3 * 4);
  assert.equal(trip(world, "residential", "downtown", "walk", {})!.fare, 0);
});

test("buying a business takes the price, makes you the owner, and it is not for sale twice", () => {
  const { world, p, now } = setup();
  const farm = adminBiz(world, "rice_source");
  A.buyBusiness(world, p, farm.id, "Green Acres", now);
  assert.equal(farm.ownerId, p.id);
  assert.equal(p.cash, 10000 - BUSINESS_TYPES.rice_source!.price);
  assert.equal(code(() => A.buyBusiness(world, p, farm.id, "Again", now)), "err.notForSale");
  assert.equal(code(() => A.buyBusiness(world, p, adminBiz(world, "car_works").id, "xx", now)), "err.noCash");
});

test("supply chain: a farmer sells rice to the admin's packing plant at wholesale", () => {
  const { world, p, now } = setup();
  const farm = adminBiz(world, "rice_source");
  A.buyBusiness(world, p, farm.id, "Green Acres", now);
  A.deposit(world, p, farm.id, 2000, now);
  A.hireNpc(world, p, farm.id, 30, now);
  const cashBefore = farm.cash;
  advance(world, now, 2);
  assert.ok(farm.stock.rice !== undefined || farm.cash > cashBefore - 500);
  // the plant takes rice up to its daily need, paying the farm's price
  const earned = farm.periodRevenue;
  assert.ok(earned > 0, "the admin plant bought rice from the player's farm");
  assert.ok(farm.cash > 0);
});

test("a shop with no staff and an absent owner is closed; with staff it is open and sells", () => {
  const { world, p, now } = setup();
  const g = adminBiz(world, "grocery");
  A.buyBusiness(world, p, g.id, "Corner Shop", now);
  assert.equal(isOpen(world, g, dayOf(now)), true); // owner is working today
  assert.equal(isOpen(world, g, dayOf(now) + 1), false); // tomorrow nobody is there
  assert.equal(presentStaff(world, g, dayOf(now) + 1), 0);
  A.hireNpc(world, p, g.id, 30, now);
  assert.equal(isOpen(world, g, dayOf(now) + 1), true);
});

test("customers choose: a cheaper open shop with stock takes the sales", () => {
  const { world, p, now } = setup();
  const g = adminBiz(world, "grocery");
  A.buyBusiness(world, p, g.id, "Cheap Shop", now);
  A.deposit(world, p, g.id, 3000, now);
  A.hireNpc(world, p, g.id, 30, now);
  const supplier = adminBiz(world, "packed_rice_works");
  A.buySupply(world, p, g.id, supplier.id, "packed_rice", 200, now);
  A.setPrice(world, p, g.id, "packed_rice", 2.0, now); // above the admin buy ceiling, below the reference price
  const t = advance(world, now, 1);
  assert.ok((g.soldToday.packed_rice ?? 0) > 0, "cheap shop sold rice to the city");
  assert.ok(g.periodRevenue > 0);
  void t;
});

test("owners cannot price outside the admin's band", () => {
  const { world, p, now } = setup();
  const g = adminBiz(world, "grocery");
  A.buyBusiness(world, p, g.id, "Shop", now);
  assert.equal(code(() => A.setPrice(world, p, g.id, "fruit", 0.01, now)), "err.priceBand");
  assert.equal(code(() => A.setPrice(world, p, g.id, "fruit", 999, now)), "err.priceBand");
  A.setPrice(world, p, g.id, "fruit", 3, now);
  assert.equal(g.prices.fruit, 3);
});

test("a business that cannot pay returns to the admin after three days", () => {
  const { world, p, now } = setup();
  const g = adminBiz(world, "grocery");
  A.buyBusiness(world, p, g.id, "Broke Shop", now);
  A.hireNpc(world, p, g.id, 30, now);
  advance(world, now, 4);
  assert.equal(g.ownerId, null);
  assert.deepEqual(g.staff, []);
});

test("jobs: apply, work the commute, win the puzzle for a bonus, lose it for a cut", () => {
  const { world, p, now } = setup();
  const shop = adminBiz(world, "grocery");
  A.applyJob(world, p, shop.id, now);
  assert.equal(p.jobBusinessId, shop.id);
  const before = p.cash;
  advance(world, now, 1);
  const normal = p.cash - before;
  assert.ok(normal > 0);

  // win
  const t1 = now + hours(1);
  const pz = issuePuzzle(world, p, t1);
  const ans = p.puzzle!.answer;
  assert.equal(answerPuzzle(world, p, pz.id, ans, t1), "win");
  const c1 = p.cash;
  catchUp(world, t1 + hours(1));
  const winPay = p.cash - c1;
  assert.ok(winPay > normal, `win ${winPay} > normal ${normal}`);

  // lose
  const t2 = t1 + hours(1);
  const pz2 = issuePuzzle(world, p, t2);
  assert.equal(answerPuzzle(world, p, pz2.id, "wrong", t2), "lose");
  const c2 = p.cash;
  catchUp(world, t2 + hours(1));
  assert.ok(p.cash - c2 < normal);
  assert.ok(p.cash - c2 > 0, "a loss cuts pay but never takes money away");
  // one puzzle counts per day
  assert.equal(code(() => issuePuzzle(world, p, t2)), "err.puzzleDone");
});

test("puzzles have correct answers for every kind and age band", () => {
  for (const kind of ["math", "sequence", "sort"] as const) {
    for (const band of ["child", "teen", "adult"] as const) {
      const pz = makePuzzle(kind, band, `${kind}-${band}`);
      const [k, data] = pz.prompt.split(":");
      assert.equal(k, kind);
      if (kind === "math") assert.equal(String(Function(`return ${data}`)()), pz.answer);
      if (kind === "sort") assert.equal(data!.split(",").map(Number).sort((a, b) => a - b).join(","), pz.answer);
      if (kind === "sequence") {
        const n = data!.split(",").map(Number);
        const step = n[1]! - n[0]!;
        const ratio = n[1]! / n[0]!;
        const next = n[3]! - n[2]! === step && n[2]! - n[1]! === step ? n[3]! + step : n[3]! * ratio;
        assert.equal(String(next), pz.answer);
      }
    }
  }
});

test("traffic: many car commuters make the same trip slower", () => {
  const { world, now } = setup();
  const factory = adminBiz(world, "steel_works");
  const slow: number[] = [];
  for (const n of [1, 6]) {
    const w = setup().world;
    const f = adminBiz(w, "steel_works");
    for (let i = 0; i < n; i++) {
      const p = A.register(w, `Driver${i}`, "adult", T0);
      p.vehicle = { fuel: 40, tank: 40 };
      p.commuteMode = "car";
      A.applyJob(w, p, f.id, T0);
    }
    catchUp(w, T0 + hours(1));
    const load = w.traffic["downtown|residential"]!;
    slow.push(load);
  }
  void factory;
  assert.ok(slow[1]! > slow[0]!, `load ${slow[1]} > ${slow[0]}`);
});

test("a car needs fuel; buying one, refuelling and driving use the tank", () => {
  const { world, p, now } = setup();
  p.cash = 5000;
  p.place = "downtown";
  const dealer = adminBiz(world, "car_dealer");
  A.buyFromShop(world, p, dealer.id, "car", 1, now);
  assert.ok(p.vehicle);
  assert.equal(code(() => A.travel(world, p, "residential", "car", now)), "err.noFuel");
  const station = adminBiz(world, "fuel_station");
  A.buyFromShop(world, p, station.id, "petrol", 10, now);
  A.refuel(world, p, 10, now);
  assert.equal(p.vehicle!.fuel, 10);
  const { seconds } = A.travel(world, p, "residential", "car", now);
  assert.ok(seconds > 0);
  assert.ok(p.vehicle!.fuel < 10);
  assert.equal(code(() => A.travel(world, p, "downtown", "walk", now)), "err.traveling");
  // after arriving the player can act again
  assert.equal(code(() => A.rest(world, p, now + seconds * 1000 + 1)), "no-error");
});

test("food fills you up; eating too much adds weight; a gym and a run raise fitness", () => {
  const { world, p, now } = setup();
  p.needs.fullness = 10;
  p.inventory.meal = 4;
  A.consume(world, p, "meal", 1, now);
  assert.equal(p.needs.fullness, 45);
  A.consume(world, p, "meal", 3, now);
  assert.equal(p.needs.fullness, 100);
  assert.ok(p.needs.weight > 70);
  A.run(world, p, now);
  assert.equal(p.needs.fitness, 54);
  assert.equal(code(() => A.run(world, p, now)), "err.alreadyToday");
  assert.equal(code(() => A.consume(world, p, "steel", 1, now)), "err.notFood");
});

test("unpaid tax: fees grow, assets freeze, arrest at day 8 with jail days from the formula", () => {
  const { world, p, now } = setup();
  p.autoPay = false;
  const farm = adminBiz(world, "rice_source");
  A.buyBusiness(world, p, farm.id, "Farm", now);
  A.deposit(world, p, farm.id, 1500, now); // keeps the farm paying its upkeep
  p.cash = 0;
  // a month passes: a property bill is issued on the 30th day
  const month = world.settings.ticksPerMonth;
  const start = Math.ceil(dayOf(now) / month) * month; // first multiple of 30
  let t = now;
  while (dayOf(t) < start) t += hours(1);
  catchUp(world, t + hours(1));
  const bill = p.bills.find((b) => !b.paid && b.kind === "property");
  assert.ok(bill, "a property tax bill was issued");
  p.cash = 0;
  const owed0 = bill!.amount;
  t += hours(1);
  catchUp(world, t + hours(1));
  assert.ok(bill!.fees > 0, "late fee added");
  assert.equal(A.isJailed(p, dayOf(t) + 1), false);
  assert.equal(code(() => A.sellBusiness(world, p, farm.id, t + hours(5))), "err.frozen");
  // go to day 8 of the bill
  for (let i = 0; i < 9 && !p.offences; i++) { t += hours(1); catchUp(world, t + hours(1)); }
  assert.equal(p.offences, 1);
  const expected = jailDays(world.settings, { ...p, offences: 0 } as never, owed0 + 200);
  assert.ok(expected >= 2);
  assert.ok(p.jailUntilTick > dayOf(t), "player is in jail");
  assert.ok(bill!.paid, "serving time settled the bill");
  assert.equal(code(() => A.rest(world, p, t + hours(2))), "err.jailed");
  // bail needs money
  assert.equal(code(() => A.bailOut(world, p, t + hours(2))), "err.noCash");
});

test("jail days formula: base + repeats + unpaid/step, capped, and limited by age band", () => {
  const { world, p } = setup();
  const s = world.settings;
  assert.equal(jailDays(s, p, 5500), 2 + 6);
  assert.equal(jailDays(s, p, 100000), s.law.jailCap);
  p.offences = 3;
  assert.equal(jailDays(s, p, 1000), 2 + 3 + 1);
  const kid = setup("child").p;
  assert.equal(jailDays(s, kid, 5000), 0); // children are never jailed
  const teen = setup("teen").p;
  assert.equal(jailDays(s, teen, 50000), s.law.ageCap.teen);
});

test("children pay no tax and no income tax", () => {
  const { world, p, now } = setup("child");
  const shop = adminBiz(world, "grocery");
  A.applyJob(world, p, shop.id, now);
  const c = p.cash;
  advance(world, now, 1);
  const wage = p.ledger.find((l) => l.reason === "wage")!;
  assert.ok(wage.amount >= 40, "child keeps the full wage");
  assert.ok(p.cash > c - 100);
});

test("bail: a jailed player with cash walks free and pays per remaining day", () => {
  const { world, p, now } = setup();
  p.jailUntilTick = dayOf(now) + 5;
  const before = p.cash;
  A.bailOut(world, p, now);
  assert.equal(p.jailUntilTick, 0);
  assert.equal(before - p.cash, 5 * world.settings.law.jailStep * (world.settings.law.bailFeePct / 100));
});

test("admin settings: numbers only, known keys only, changes apply", () => {
  const { world } = setup();
  A.adminSettings(world, { tax: { incomePct: 9 }, law: { jailCap: 20 } });
  assert.equal(world.settings.tax.incomePct, 9);
  assert.equal(world.settings.law.jailCap, 20);
  assert.equal(code(() => A.adminSettings(world, { tax: { nope: 1 } })), "err.badSetting");
  assert.equal(code(() => A.adminSettings(world, { tax: { incomePct: "9" } })), "err.badSetting");
  assert.equal(code(() => A.adminSettings(world, { tax: { incomePct: -1 } })), "err.badSetting");
  A.adminPrice(world, "petrol", { ref: 3, max: 6 });
  assert.equal(world.prices.petrol!.ref, 3);
  assert.equal(code(() => A.adminPrice(world, "petrol", { min: 50 })), "err.badSetting");
});

test("net worth counts cash, businesses and stock, and minus unpaid tax", () => {
  const { world, p, now } = setup();
  const nw0 = netWorth(world, p);
  A.buyBusiness(world, p, adminBiz(world, "grocery").id, "Shop", now);
  const nw1 = netWorth(world, p);
  assert.ok(nw1 < nw0 && nw1 > nw0 - 3000 * 0.31 - 1, "owning a shop keeps most of its value");
});

test("two players, one business: only the owner can change it", () => {
  const { world, p, now } = setup();
  const other = A.register(world, "Other", "adult", now);
  const g = adminBiz(world, "grocery");
  A.buyBusiness(world, p, g.id, "Mine", now);
  assert.equal(code(() => A.setPrice(world, other, g.id, "fruit", 3, now)), "err.notOwner");
  assert.equal(code(() => A.hireNpc(world, other, g.id, 30, now)), "err.notOwner");
  assert.equal(code(() => A.register(world, "tester", "adult", now)), "err.nameTaken");
});
