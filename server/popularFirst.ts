// The box lists one title by many singers in its own order. The version members ask for most goes first; the rest keep the box's order.
interface Sung { title: string; artist: string; karaokeCode: string }
export interface Counted { title: string | null; artist: string | null; karaokeCode: string | null; requestCount: number | null }

// The same song is written in more than one way: "想你的夜(T.I)" / "想你的夜".
export const titleKey = (title: string | null) => String(title || "").replace(/[(（].*$/, "").trim().toLowerCase();
const artistKey = (artist: string | null) => String(artist || "").trim().toLowerCase();
// A version the box's search left out is listed only when members asked for it this often: one old record can carry a wrong singer for its number.
const LIST_ANYWAY_FROM = 3;
const keyOf = (title: string | null, artist: string | null) => `${titleKey(title)}|${artistKey(artist)}`;

export function popularFirst<T extends Sung>(results: T[], counted: Counted[], toResult: (row: Counted) => T): T[] {
  const asked = new Map<string, number>();
  for (const row of counted) {
    const key = keyOf(row.title, row.artist);
    asked.set(key, Math.max(asked.get(key) || 0, row.requestCount || 0));
  }
  // A version members ask for, with a box number, is listed even when this search of the box left it out.
  const listed = new Set(results.map((song) => keyOf(song.title, song.artist)));
  const titles = new Set(results.map((song) => titleKey(song.title)));
  const all = [...results];
  for (const row of counted) {
    const key = keyOf(row.title, row.artist);
    if (!row.karaokeCode || (row.requestCount || 0) < LIST_ANYWAY_FROM || listed.has(key) || !titles.has(titleKey(row.title))) continue;
    listed.add(key);
    all.push(toResult(row));
  }
  const countOf = (song: T) => asked.get(keyOf(song.title, song.artist)) || 0;
  return all.sort((a, b) => countOf(b) - countOf(a));
}
