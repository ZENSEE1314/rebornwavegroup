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
