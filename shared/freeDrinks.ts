// Free drinks that come with a product (e.g. a hard-liquor bottle gives 4 free
// soft drinks). The admin sets, per product, how many free drinks one unit
// gives and which products may be chosen; the guest/staff may mix them
// (2 Coke + 2 Sprite), take fewer, or take none. The allowance scales with
// the quantity ordered: 2 bottles × 4 = 8 free drinks.

export const MAX_FREE_DRINK_QTY = 50;

export interface FreeChoice { productId: number; qty: number }

/** Product ids the admin allowed as free choices, from the stored JSON text or an array. */
export function parseFreeDrinkIds(value: unknown): number[] {
  let list: unknown = value;
  if (typeof value === "string") {
    try { list = JSON.parse(value || "[]"); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.map((x) => Math.floor(Number(x))).filter((x) => x > 0))).slice(0, 500);
}

/** Admin picker "select all": add ids to the picked list, deduped, order kept. */
export function withFreeIdsPicked(picked: number[], ids: number[]): number[] {
  return Array.from(new Set([...picked, ...ids].map((x) => Math.floor(Number(x))).filter((x) => x > 0))).slice(0, 500);
}

/** How many free drinks an order line earns: per-unit allowance × units ordered. */
export function freeAllowance(perUnit: unknown, parentQty: unknown): number {
  const per = Math.min(MAX_FREE_DRINK_QTY, Math.max(0, Math.floor(Number(perUnit) || 0)));
  const qty = Math.max(0, Math.floor(Number(parentQty) || 0));
  return per * qty;
}

export interface CleanFreeChoices { choices: FreeChoice[]; total: number; error?: "not-allowed" | "over-allowance" }

/**
 * Validates the free drinks picked for one order line: every pick must be on
 * the admin's allowed list, quantities are whole and positive, duplicates are
 * merged (the mix), and the total may not pass the allowance. Fewer or none
 * is fine.
 */
export function cleanFreeChoices(raw: unknown, allowedIds: number[], allowance: number): CleanFreeChoices {
  const allowed = new Set(allowedIds);
  const byId = new Map<number, number>();
  for (const entry of Array.isArray(raw) ? raw : []) {
    const productId = Math.floor(Number((entry as any)?.productId));
    const qty = Math.floor(Number((entry as any)?.qty));
    if (!(productId > 0) || !(qty > 0)) continue;
    if (!allowed.has(productId)) return { choices: [], total: 0, error: "not-allowed" };
    byId.set(productId, (byId.get(productId) || 0) + qty);
  }
  const choices = Array.from(byId, ([productId, qty]) => ({ productId, qty }));
  const total = choices.reduce((sum, c) => sum + c.qty, 0);
  if (total > allowance) return { choices: [], total, error: "over-allowance" };
  return { choices, total };
}

/** The admin's setting as stored: qty 0 (or no allowed items) = no free drinks. */
export function freeDrinkConfig(qty: unknown, ids: unknown, selfId?: number): { freeDrinkQty: number; freeDrinkItemIds: string | null } {
  const per = Math.min(MAX_FREE_DRINK_QTY, Math.max(0, Math.floor(Number(qty) || 0)));
  const list = parseFreeDrinkIds(ids).filter((id) => id !== selfId);
  if (per <= 0 || !list.length) return { freeDrinkQty: 0, freeDrinkItemIds: null };
  return { freeDrinkQty: per, freeDrinkItemIds: JSON.stringify(list) };
}
