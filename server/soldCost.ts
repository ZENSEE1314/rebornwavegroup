// What the units on the bills cost. The stock history also holds sales that were taken back (a line removed or cancelled) and bills not paid yet,
// so adding up every sale record and sharing it over the paid units made each bottle look dearer. The average of one sold unit is used instead.
export function costOfSoldUnits(consumed: { qty: number; cost: number }[], units: number): number {
  const taken = consumed.reduce((sum, part) => sum + part.qty, 0);
  if (taken <= 0 || units <= 0) return 0;
  return (consumed.reduce((sum, part) => sum + part.qty * part.cost, 0) / taken) * units;
}
