// Song queue ordering (Zen, 2026-12-29). Two admin-selectable modes:
//  - "fifo" (default): strict first-pick-first-play across app/WhatsApp/box.
//    A new pick never jumps songs other people queued earlier.
//  - "roundrobin": each table (or member) sings `perTurn` songs (default 2),
//    then the next table sings theirs; when every table had a turn it cycles
//    back for the next songs. Table A picks 3, table B picks 3, 2 per turn
//    -> A A B B A B. Songs already sung tonight count toward a table's turn,
//    so a table mid-turn only gets the rest of its 2 before yielding.
// Staff "Play next" (bumpedAt) goes before everyone in both modes.
export type SongQueueOrder = "fifo" | "roundrobin";

export const cleanSongQueueOrder = (value: unknown): SongQueueOrder =>
  value === "roundrobin" ? "roundrobin" : "fifo";

export type QueuedSongRow = { group: string; bumpedAt?: Date | string | null };

export function orderSongQueue<T extends QueuedSongRow>(
  rows: T[], // waiting songs, oldest pick first
  opts: { order: SongQueueOrder; perTurn?: number; sung?: Map<string, number> },
): (T & { round: number })[] {
  const bumped = rows.filter((r) => r.bumpedAt)
    .sort((a, b) => new Date(b.bumpedAt!).getTime() - new Date(a.bumpedAt!).getTime())
    .map((r) => ({ ...r, round: 0 }));
  const rest = rows.filter((r) => !r.bumpedAt);
  if (opts.order !== "roundrobin") return [...bumped, ...rest.map((r) => ({ ...r, round: 0 }))];
  const perTurn = Math.min(3, Math.max(1, Math.floor(opts.perTurn || 2)));
  const sung = opts.sung || new Map<string, number>();
  const seen = new Map<string, number>();
  const ranked = rest.map((r, i) => {
    const k = seen.get(r.group) || 0;
    seen.set(r.group, k + 1);
    return { ...r, round: Math.floor(((sung.get(r.group) || 0) + k) / perTurn), pick: i };
  });
  // Within a round, the table that asked first sings first (its songs together).
  const firstAsk = new Map<string, number>();
  for (const r of ranked) {
    const key = `${r.round}|${r.group}`;
    if (!firstAsk.has(key)) firstAsk.set(key, r.pick);
  }
  ranked.sort((a, b) =>
    a.round - b.round ||
    firstAsk.get(`${a.round}|${a.group}`)! - firstAsk.get(`${b.round}|${b.group}`)! ||
    a.pick - b.pick);
  return [...bumped, ...ranked.map(({ pick, ...r }) => r)];
}
