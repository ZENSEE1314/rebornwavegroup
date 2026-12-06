// The cash drawer count of the POS: the cashier writes down the cash in the drawer when starting and again when closing.
// Expected = start + cash taken on bills − cash given back on older bills + cash put in − cash taken out.
import { readSplit } from "./payments";

const CENTS = 100;
const round = (value: number) => Math.round(value * CENTS) / CENTS;
const num = (value: unknown) => Number(value) || 0;

export interface DrawerTicket { paymentMethod?: string | null; paymentSplit?: string | null; total?: unknown; packageCreditUsed?: unknown; topupCash?: unknown; extraMoney?: unknown }

/** The cash one paid bill put into the drawer (negative when cash was handed out against a card). Counted the same way as the day's closing report. */
export function cashEffectOf(ticket: DrawerTicket): number {
  if (ticket.paymentMethod === "cash") return round(num(ticket.total) - num(ticket.packageCreditUsed) + num(ticket.topupCash));
  if (ticket.paymentMethod === "card") return round(-num(ticket.extraMoney));
  if (ticket.paymentMethod === "split") return round(readSplit(ticket.paymentSplit).filter((part) => part.method === "cash").reduce((sum, part) => sum + part.amount, 0));
  return 0;
}

export interface DrawerFlow { opening: number; cashSales: number; cashRefunds: number; cashAdded: number; cashTakenOut: number }

export const expectedCash = (flow: DrawerFlow) => round(flow.opening + flow.cashSales - flow.cashRefunds + flow.cashAdded - flow.cashTakenOut);

/** Counted minus expected: 0 = tallies, below 0 = money missing, above 0 = money extra. */
export const drawerDifference = (counted: number, expected: number) => round(counted - expected);

/** A typed amount: a number of 0 or more, else null (an empty box is not 0). */
export function drawerAmount(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount < 1e12 ? round(amount) : null;
}
