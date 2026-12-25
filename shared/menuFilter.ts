// Search + filter for the ordering menus (guest order page and POS product picker).
// Pure logic, runs client-side on the already-loaded menu: no server round-trip per keystroke.

export interface MenuItemLike {
  name: string;
  category?: string | null;
  department?: string | null;
  stock?: number | null;
  soldOut?: boolean;
  packageKind?: string | null;
  isService?: boolean;
  recommended?: boolean;
  happyNow?: boolean;
}

export interface MenuFilter {
  query?: string;
  /** "" = all, a category name, or one of the special groups below. */
  category?: string;
  inStockOnly?: boolean;
}

export const MENU_RECOMMENDED = "__recommended__";
export const MENU_PACKAGES = "__packages__";
export const MENU_HAPPY = "__happy__";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Every word typed must appear in the item's name, category or department (case/diacritic-insensitive). */
export function matchesMenuQuery(item: MenuItemLike, query: string): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(`${item.name} ${item.category || ""} ${item.department || ""}`);
  return words.every((w) => hay.includes(w));
}

/** Packages and services have no shelf stock; everything else needs stock left and not sold out. */
export function menuItemInStock(item: MenuItemLike): boolean {
  if (item.soldOut) return false;
  if (item.packageKind || item.isService) return true;
  return item.stock == null || item.stock > 0;
}

export function matchesMenuCategory(item: MenuItemLike, category: string): boolean {
  if (!category) return true;
  if (category === MENU_RECOMMENDED) return !!item.recommended;
  if (category === MENU_PACKAGES) return !!item.packageKind;
  if (category === MENU_HAPPY) return !!item.happyNow && !item.packageKind;
  // Normal categories hold sellable items only; packages live in their own group (as before).
  return !item.packageKind && (item.category || "") === category;
}

/** Search AND category AND in-stock, combined. Order is preserved. */
export function filterMenuItems<T extends MenuItemLike>(items: T[], filter: MenuFilter): T[] {
  const query = filter.query || "";
  const category = filter.category || "";
  return items.filter((item) =>
    matchesMenuQuery(item, query) &&
    matchesMenuCategory(item, category) &&
    (!filter.inStockOnly || menuItemInStock(item)));
}

/** Category names in menu order (first appearance), packages excluded. */
export function menuCategories(items: MenuItemLike[]): string[] {
  const seen: string[] = [];
  for (const item of items) {
    const cat = item.category || "";
    if (!item.packageKind && cat && !seen.includes(cat)) seen.push(cat);
  }
  return seen;
}

export function menuFilterActive(filter: MenuFilter): boolean {
  return !!(filter.query?.trim() || filter.category || filter.inStockOnly);
}
