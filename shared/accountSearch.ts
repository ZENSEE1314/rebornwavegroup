// Search for the accounts lists (Money in, every cost group, Entries, Expenses, receipts):
// one box matches the name, invoice, amount, table ... and the ITEMS inside the bill/entry,
// so typing "Bintang" or "fried rice" finds every sale that contains it.
// Pure logic, shared by the server (report-lines search) and the screens (list filters).

/** Lowercase + strip accents, so "cafe" finds "Café" and capitals never matter. Chinese names pass through as-is. */
export const normalizeSearchText = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Every word typed must appear somewhere in the parts (name, invoice, amount, item names ...). */
export function matchesAccountQuery(parts: (string | number | null | undefined)[], query: string): boolean {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = normalizeSearchText(parts.filter((p) => p !== null && p !== undefined && p !== "").join(" "));
  return words.every((w) => hay.includes(w));
}

/** The item names of one bill/entry as one searchable string, each name once. */
export function itemNamesText(names: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const clean = String(name || "").trim();
    const key = normalizeSearchText(clean);
    if (clean && !seen.has(key)) { seen.add(key); out.push(clean); }
  }
  return out.join(" · ");
}
