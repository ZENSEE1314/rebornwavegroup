// The box lists one title by many singers in its own order. The version members ask for most goes first; the rest keep the box's order.
interface Sung { title: string; artist: string }
interface Counted { title: string | null; artist: string | null; requestCount: number | null }

const keyOf = (title: string | null, artist: string | null) => `${String(title || "").trim().toLowerCase()}|${String(artist || "").trim().toLowerCase()}`;

export function popularFirst<T extends Sung>(results: T[], counted: Counted[]): T[] {
  const asked = new Map<string, number>();
  for (const row of counted) {
    const key = keyOf(row.title, row.artist);
    asked.set(key, Math.max(asked.get(key) || 0, row.requestCount || 0));
  }
  const countOf = (song: T) => asked.get(keyOf(song.title, song.artist)) || 0;
  return [...results].sort((a, b) => countOf(b) - countOf(a));
}
