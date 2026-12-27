// Free drinks that come with a product (e.g. a hard-liquor bottle gives 4 free
// soft drinks). The admin sets, per product, how many free drinks one unit
// gives and which products may be chosen; the guest/staff may mix them
// (2 Coke + 2 Sprite), take fewer, or take none. The allowance scales with
// the quantity ordered: 2 bottles × 4 = 8 free drinks.

import { stationFor } from "./station";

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

/** Product ids picked for a bulk free-drinks apply: whole, positive, deduped. */
export function cleanBulkProductIds(raw: unknown): number[] {
  return Array.from(new Set((Array.isArray(raw) ? raw : []).map((x) => Math.floor(Number(x))).filter((x) => x > 0))).slice(0, 500);
}

export interface BulkFreeDrinkUpdate { productId: number; freeDrinkQty: number; freeDrinkItemIds: string | null }

/**
 * One free-drinks setting applied to many products at once, so the admin keys
 * it once for e.g. every hard-liquor bottle. Each product's own id is removed
 * from its choice list (a bottle cannot be its own free drink); a product left
 * with no choices while qty > 0 is reported invalid instead of silently off.
 */
export function bulkFreeDrinkPlan(productIds: unknown, qty: unknown, choiceIds: unknown): { updates: BulkFreeDrinkUpdate[]; invalidIds: number[] } {
  const updates: BulkFreeDrinkUpdate[] = [];
  const invalidIds: number[] = [];
  for (const productId of cleanBulkProductIds(productIds)) {
    const config = freeDrinkConfig(qty, choiceIds, productId);
    const wanted = Math.min(MAX_FREE_DRINK_QTY, Math.max(0, Math.floor(Number(qty) || 0)));
    if (wanted > 0 && !config.freeDrinkQty) { invalidIds.push(productId); continue; }
    updates.push({ productId, ...config });
  }
  return { updates, invalidIds };
}

export interface FreeChoiceProduct {
  id: number;
  category?: string | null;
  station?: string | null;
  packageKind?: string | null;
  isService?: boolean | null;
  bundleItemId?: number | null;
}

/**
 * A product guests may pick as a free drink: drinks only (bar station, by the
 * product's own station choice or its category), never food, services,
 * packages, bundles, or the product itself.
 */
export function isFreeDrinkChoice(p: FreeChoiceProduct, selfId?: number): boolean {
  if (!p || p.id === selfId || p.packageKind || p.isService || p.bundleItemId) return false;
  return stationFor(p.category, p.station) === "bar";
}

/** Drink categories present in the picker, in first-seen order, with their ids. */
export function freeDrinkCategories<T extends FreeChoiceProduct>(choices: T[]): { category: string; ids: number[] }[] {
  const byCategory = new Map<string, number[]>();
  for (const p of choices) {
    const category = (p.category || "").trim() || "General";
    byCategory.set(category, [...(byCategory.get(category) || []), p.id]);
  }
  return Array.from(byCategory, ([category, ids]) => ({ category, ids }));
}

/** Ids of one category only — "Select all in Soft Drink", never everything. */
export function freeIdsInCategory<T extends FreeChoiceProduct>(choices: T[], category: string): number[] {
  return choices.filter((p) => ((p.category || "").trim() || "General") === category).map((p) => p.id);
}
