import { fail } from "../errors.ts";
import { ledger, logLine, newId, r2, toGov } from "../world.ts";
import type { Player, Settings, TaxBill, World } from "../types.ts";

export const billTotal = (b: TaxBill): number => r2(b.amount + b.fees);
export const unpaidBills = (p: Player): TaxBill[] => p.bills.filter((b) => !b.paid);
export const unpaidTotal = (p: Player): number => r2(unpaidBills(p).reduce((a, b) => a + billTotal(b), 0));

// jail days = min(cap, base + repeat extra + ceil(unpaid / step)), also limited by the player's age band
export function jailDays(s: Settings, p: Player, unpaid: number): number {
  const l = s.law;
  const days = Math.min(l.jailCap, l.jailBase + l.repeatExtra * p.offences + Math.ceil(unpaid / l.jailStep));
  return Math.max(0, Math.min(days, l.ageCap[p.ageBand]));
}

// assets are frozen (no selling a business) once a bill is past its grace days
export function isFrozen(world: World, p: Player, day: number): boolean {
  const g = world.settings.law.graceDays;
  return unpaidBills(p).some((b) => day - b.issuedTick > g);
}

export function issueBill(world: World, p: Player, kind: TaxBill["kind"], amount: number, day: number, note: string): void {
  if (p.ageBand === "child") return; // children pay no tax
  amount = r2(amount);
  if (amount <= 0) return;
  const bill: TaxBill = { id: newId(world, "t"), kind, amount, issuedTick: day, dueTick: day, paid: false, fees: 0, note };
  p.bills.push(bill);
  if (p.bills.length > 60) p.bills = p.bills.filter((b) => !b.paid).concat(p.bills.filter((b) => b.paid).slice(-20));
  logLine(p, day, "log.billIssued");
  if (p.autoPay && p.cash >= amount) payBill(world, p, bill.id, day);
}

export function payBill(world: World, p: Player, billId: string, day: number): void {
  const bill = p.bills.find((b) => b.id === billId);
  if (!bill || bill.paid) return fail("err.noBill");
  const total = billTotal(bill);
  if (p.cash < total) return fail("err.noCash", { need: total });
  ledger(p, day, -total, `tax.${bill.kind}`, bill.note);
  toGov(world, total);
  bill.paid = true;
  logLine(p, day, "log.billPaid");
}

// Run every game day for one player: late fees, interest, and arrest.
export function processBills(world: World, p: Player, day: number): void {
  const l = world.settings.law;
  for (const bill of unpaidBills(p)) {
    if (p.autoPay && p.cash >= billTotal(bill)) {
      payBill(world, p, bill.id, day);
      continue;
    }
    const age = day - bill.issuedTick;
    if (age >= 1 && age <= l.graceDays) bill.fees = r2(bill.fees + (bill.amount * l.lateFeePct) / 100);
    else if (age > l.graceDays && age < l.arrestDay) bill.fees = r2(bill.fees + (bill.amount * l.interestPct) / 100);
  }
  const overdue = unpaidBills(p).filter((b) => day - b.issuedTick >= l.arrestDay);
  if (overdue.length && p.jailUntilTick <= day) arrest(world, p, day);
}

function arrest(world: World, p: Player, day: number): void {
  const owed = unpaidTotal(p);
  const days = jailDays(world.settings, p, owed);
  p.offences += 1;
  for (const b of unpaidBills(p)) {
    b.paid = true; // serving the time settles the bills
    b.note += " (settled by jail)";
  }
  p.reputation = Math.max(0, p.reputation - 15);
  if (days > 0) {
    p.jailUntilTick = day + 1 + days;
    p.travel = null;
    logLine(p, day, `log.arrested:${days}`);
  } else {
    logLine(p, day, "log.warnedNoJail");
  }
}

export function bailCost(world: World, p: Player, day: number): number {
  const left = Math.max(0, p.jailUntilTick - day);
  return r2(world.settings.law.jailStep * left * (world.settings.law.bailFeePct / 100));
}

// pay a bail fee and walk free now
export function bail(world: World, p: Player, day: number): void {
  if (p.jailUntilTick <= day) return fail("err.notJailed");
  const cost = bailCost(world, p, day);
  if (p.cash < cost) return fail("err.noCash", { need: cost });
  ledger(p, day, -cost, "bail");
  toGov(world, cost);
  p.jailUntilTick = 0;
  logLine(p, day, "log.bailed");
}
