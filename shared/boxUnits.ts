// Stock is always counted in single units. A receipt priced by the box, or a line put on a pack item ("24 x Beer"), is turned into units.
export interface BoxedLine { qty: number; unitCost: number | undefined }

const toCents = (amount: number) => Math.round(amount * 100) / 100;

/** `qty` boxes of `unitsInOne` at `price` a box → units and the price of one unit. */
export const toUnits = (qty: number, unitsInOne: number, price: number | undefined): BoxedLine => {
  const units = unitsInOne > 1 ? Math.floor(unitsInOne) : 1;
  return { qty: qty * units, unitCost: price && price > 0 ? toCents(price / units) : undefined };
};

export interface PackItem { bundleItemId?: number | null; bundleQty?: number | null }

/** A pack item holds no stock of its own: how many single units one of it is, or 0 for an ordinary item. */
export const unitsOfPack = (item: PackItem | undefined | null): number => (item?.bundleItemId && Number(item.bundleQty) > 1 ? Number(item.bundleQty) : 0);

/** A line as it was keyed in: `qty` boxes of `unitsInOne` at `unitCost` a box (unitsInOne 1 = counted by the piece). */
export interface EnteredLine { qty: number; unitsInOne: number; unitCost: number | null }

/** The box split a stock-in note ends with ("… · 14 × 24"), or null when the line was counted by the piece. */
export function parseBoxSuffix(note: string | null | undefined): { boxes: number; unitsInOne: number } | null {
  const m = /·\s*(\d+)\s*×\s*(\d+)\s*$/.exec(note || "");
  if (!m) return null;
  const boxes = Number(m[1]), unitsInOne = Number(m[2]);
  return boxes >= 1 && unitsInOne > 1 ? { boxes, unitsInOne } : null;
}

/** The note ending that keeps the box split, so the edit box can show the line as it was keyed in. */
export const boxSuffix = (boxes: number, unitsInOne: number): string => (boxes >= 1 && unitsInOne > 1 ? ` · ${boxes} × ${unitsInOne}` : "");

/**
 * A saved line (single units, price of one) back as it was keyed in. The note's box split wins; a line saved before
 * that split was kept is only rebuilt from the item's pack size when it divides exactly (and the pack price, when
 * known, matches), so a line really bought by the piece is never dressed up as boxes.
 */
export function enteredFromUnits(saved: { units: number; unitCost: number | null; note?: string | null; unitsPerPack?: number | null; packPrice?: number | null }): EnteredLine {
  const { units, unitCost } = saved;
  const asBoxes = (boxes: number, unitsInOne: number): EnteredLine => ({ qty: boxes, unitsInOne, unitCost: unitCost === null ? null : toCents(unitCost * unitsInOne) });
  const split = parseBoxSuffix(saved.note);
  if (split && split.boxes * split.unitsInOne === units) return asBoxes(split.boxes, split.unitsInOne);
  const packPrice = saved.packPrice && saved.packPrice > 0 ? saved.packPrice : null;
  let pack = saved.unitsPerPack && saved.unitsPerPack > 1 ? Math.floor(saved.unitsPerPack) : 0;
  if (!pack && packPrice && unitCost && unitCost > 0) {
    const ratio = Math.round(packPrice / unitCost);
    if (ratio > 1 && Math.abs(packPrice - unitCost * ratio) <= ratio * 0.01) pack = ratio;
  }
  if (pack > 1 && units >= pack && units % pack === 0 && (!packPrice || !unitCost || Math.abs(packPrice - unitCost * pack) <= pack * 0.01)) return asBoxes(units / pack, pack);
  return { qty: units, unitsInOne: 1, unitCost };
}
