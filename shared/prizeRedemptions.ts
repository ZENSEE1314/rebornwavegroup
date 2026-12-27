// One staff queue for every prize waiting to be handed over, whatever game it came from.
// Lucky Spin rows only land here once the member taps "Use" (status "redeeming"); a Puzzle &
// Telur win is pending from the moment it is won, so every unredeemed event win — including
// ones won before this queue existed — shows up for Approve/Reject without any backfill job.

export type RedemptionSource = "spin" | "puzzle";

export interface RedemptionRow {
  /** Unique across sources, for list keys: "spin-12" / "puzzle-7". */
  key: string;
  source: RedemptionSource;
  /** The row id inside its own table; approve/reject must send the source with it. */
  id: number;
  prizeLabel: string;
  memberName: string;
  userId: string;
  createdAt: string | Date | null;
}

interface SpinRow { id: number; userId: string; prizeLabel?: string | null; createdAt?: string | Date | null }
interface PuzzleRow { id: number; userId: string; prizeName?: string | null; createdAt?: string | Date | null }

const timeOf = (v: string | Date | null | undefined) => {
  const t = v ? new Date(v).getTime() : 0;
  return Number.isFinite(t) ? t : 0;
};

export function mergeRedemptionQueue(
  spin: SpinRow[],
  puzzle: PuzzleRow[],
  memberNameOf: (userId: string) => string,
): RedemptionRow[] {
  const rows: RedemptionRow[] = [
    ...spin.map((r) => ({
      key: `spin-${r.id}`, source: "spin" as const, id: r.id,
      prizeLabel: r.prizeLabel || "", memberName: memberNameOf(r.userId),
      userId: r.userId, createdAt: r.createdAt ?? null,
    })),
    ...puzzle.map((r) => ({
      key: `puzzle-${r.id}`, source: "puzzle" as const, id: r.id,
      prizeLabel: r.prizeName || "", memberName: memberNameOf(r.userId),
      userId: r.userId, createdAt: r.createdAt ?? null,
    })),
  ];
  return rows.sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt) || b.id - a.id);
}

/** Which table an approve/reject tap belongs to. Anything unrecognised stays the old spin flow. */
export function redemptionSourceOf(value: unknown): RedemptionSource {
  return value === "puzzle" || value === "event" ? "puzzle" : "spin";
}
