// Totals for bottles customers left with the venue ("keep a bottle").
//
// A kept bottle is already sold and paid for, and its stock was already taken
// off at the sale. Keeping it only records that the customer owns it and the
// venue is holding it, so these totals are a locker count for staff — they
// are never company stock and must not be added to (or taken off) POS stock.

export interface KeptBottleLike {
  name?: string | null;
  type?: string | null;
  quantity?: number | null;
  status?: string | null;
}

export interface KeptDrinkTotal {
  /** Display name, as first keyed in (trimmed, single spaces). */
  name: string;
  type: string;
  /** Bottles of this drink being held, across every customer. */
  quantity: number;
  /** How many separate keeps (customers) make up that quantity. */
  keeps: number;
}

export interface KeptBottleTotals {
  /** Every bottle being held, across all drinks and customers. */
  total: number;
  /** How many separate keeps (customers) are open. */
  keeps: number;
  /** One line per drink, most bottles first. */
  byDrink: KeptDrinkTotal[];
}

const cleanName = (name: unknown) => String(name ?? "").replace(/\s+/g, " ").trim();

/**
 * Group open keeps by drink and add up the bottles. The same drink keyed in
 * with different capitalisation or spacing ("carlsberg", " Carlsberg ") is
 * one drink; different types of the same name stay apart. Rows that are not
 * still kept, and quantities that are not positive, count for nothing.
 */
export function keptBottleTotals(rows: KeptBottleLike[] | null | undefined): KeptBottleTotals {
  const byKey = new Map<string, KeptDrinkTotal>();
  let total = 0;
  let keeps = 0;
  for (const row of rows || []) {
    if (row?.status && row.status !== "kept") continue;
    const quantity = Math.floor(Number(row?.quantity) || 0);
    if (quantity <= 0) continue;
    const name = cleanName(row?.name) || "Bottle";
    const type = cleanName(row?.type).toLowerCase() || "beer";
    const key = `${type}\n${name.toLowerCase()}`;
    const line = byKey.get(key) || { name, type, quantity: 0, keeps: 0 };
    line.quantity += quantity;
    line.keeps += 1;
    byKey.set(key, line);
    total += quantity;
    keeps += 1;
  }
  const byDrink = Array.from(byKey.values()).sort(
    (a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name) || a.type.localeCompare(b.type),
  );
  return { total, keeps, byDrink };
}
