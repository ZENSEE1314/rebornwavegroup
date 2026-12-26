// Hard liquor sold: spirits (whisky, vodka, gin, tequila, rum, cognac/brandy, baijiu, soju/shochu, arak and liqueurs),
// counted from paid bills. Products have no liquor flag, so an item counts when its category or its name says so.
// Beer, wine, sake, cocktails, mocktails and soft drinks are not hard liquor and never count, even by brand name.
// A bundle ("2 bottles") counts its base item's units; the server passes the base item's name/category and the
// multiplied quantity in, so this file only has to classify and add up.

export interface LiquorLine {
  name: string;
  category?: string | null;
  /** Units sold (a bundle line arrives already multiplied into base units). */
  qty: number;
  /** Line total charged, before any whole-bill discount share. */
  revenue: number;
  /** Venue day the bill was paid, YYYY-MM-DD. */
  day: string;
}

export interface LiquorItem { name: string; qty: number; revenue: number }
export interface LiquorPeriod { qty: number; revenue: number; items: LiquorItem[] }
export interface HardLiquorReport { allTime: LiquorPeriod; thisMonth: LiquorPeriod; today: LiquorPeriod }

// Category/name words that make an item hard liquor (en/zh/id).
const HARD_WORDS = /hard ?liquor|spirits?|liquor|whisky|whiskey|wiski|bourbon|scotch|single malt|vodka|gin\b|tequila|mezcal|rum\b|cognac|brandy|baijiu|soju|shochu|arak\b|liqueur|jagermeister|jägermeister|minuman keras|\bmiras\b|烈酒|威士忌|伏特加|金酒|龙舌兰|朗姆|干邑|白兰地|白酒|烧酒|燒酒/i;
// Well-known spirit brands, for items whose category is just "Drinks" and whose name carries no spirit word.
const HARD_BRANDS = /johnnie walker|chivas|jack daniel|macallan|glenfiddich|glenlivet|singleton|ballantine|jameson|jim beam|maker'?s mark|hennessy|martell|r[ée]my martin|courvoisier|grey goose|absolut|smirnoff|belvedere|ketel one|bombay sapphire|tanqueray|hendrick|beefeater|gordon'?s|jose cuervo|patr[óo]n|don julio|olmeca|bacardi|captain morgan|havana club|jinro|chamisul|moutai|maotai|wuliangye|yamazaki|hibiki|nikka|kavalan|baileys/i;
// Categories that are never hard liquor, whatever the name says (a "whisky cocktail" is a cocktail, not a bottle).
const NOT_HARD_CATEGORY = /beer|wine|sake|cocktail|mocktail|juice|coffee|tea|soda|soft ?drink|minuman ringan|\bbir\b|anggur|啤酒|葡萄酒|红酒|清酒|鸡尾酒|果汁|咖啡/i;

const cleanName = (name: string) => name.replace(/\s*\(free\)$/i, "").trim();

/** Is this item hard liquor? Its category decides first; with a neutral category ("Drinks", "Bar"), the name decides. */
export function isHardLiquor(item: { name: string; category?: string | null }): boolean {
  const category = item.category || "";
  if (HARD_WORDS.test(category)) return true;
  if (NOT_HARD_CATEGORY.test(category)) return false;
  const name = cleanName(item.name || "");
  if (/cocktail|mocktail/i.test(name)) return false;
  return HARD_WORDS.test(name) || HARD_BRANDS.test(name);
}

const round = (value: number) => Math.round(value * 100) / 100;

function periodOf(lines: LiquorLine[]): LiquorPeriod {
  const byItem = new Map<string, LiquorItem>();
  let qty = 0, revenue = 0;
  for (const line of lines) {
    const name = cleanName(line.name);
    const row = byItem.get(name.toLowerCase()) ?? { name, qty: 0, revenue: 0 };
    row.qty += line.qty; row.revenue += line.revenue;
    byItem.set(name.toLowerCase(), row);
    qty += line.qty; revenue += line.revenue;
  }
  return {
    qty, revenue: round(revenue),
    items: Array.from(byItem.values()).map((row) => ({ ...row, revenue: round(row.revenue) })).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue),
  };
}

/** Hard liquor units + revenue, by item: everything ever sold, this venue month, and today (venue day). */
export function hardLiquorReport(lines: LiquorLine[], today: string): HardLiquorReport {
  const hard = lines.filter((line) => line.qty > 0 && isHardLiquor(line));
  const month = today.slice(0, 7);
  return {
    allTime: periodOf(hard),
    thisMonth: periodOf(hard.filter((line) => line.day.slice(0, 7) === month)),
    today: periodOf(hard.filter((line) => line.day === today)),
  };
}
