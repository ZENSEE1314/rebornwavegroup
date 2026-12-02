// Reports › Food & drinks: percentages of revenue, and what stock was bought in the same dates, split into food, drinks and other.
import { kindOf, type MenuKind } from "./itemProfit";

export interface StockDelivery { productId: number; category: string | null; station: string | null; units: number; unitCost: number | null }
export type StockBought = Record<MenuKind, number> & { total: number };

/** `part` as a percentage of `whole`, to one decimal; null when there is nothing to compare with. */
export const percentOf = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

/** What the deliveries cost. A delivery saved with no price counts as nothing. */
export function stockBoughtByKind(deliveries: StockDelivery[]): StockBought {
  const bought: StockBought = { food: 0, drink: 0, other: 0, total: 0 };
  for (const delivery of deliveries) {
    const cost = delivery.units * (delivery.unitCost ?? 0);
    bought[kindOf({ ...delivery, isService: false, isPackage: false })] += cost;
    bought.total += cost;
  }
  return { food: Math.round(bought.food), drink: Math.round(bought.drink), other: Math.round(bought.other), total: Math.round(bought.total) };
}
