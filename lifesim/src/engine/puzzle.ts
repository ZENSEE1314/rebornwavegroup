import { BUSINESS_TYPES, CAREERS } from "../catalogue.ts";
import { fail } from "../errors.ts";
import { hashString, mulberry32 } from "../rng.ts";
import { dayOf, logLine } from "../world.ts";
import type { AgeBand, Player, PuzzleKind, World } from "../types.ts";

export interface Puzzle {
  prompt: string; // machine form, the app translates it: "math:7*8+3", "sequence:3,6,9,12", "sort:5,2,9,1,7"
  answer: string;
}

// A small puzzle that fits the job; harder for older players.
export function makePuzzle(kind: PuzzleKind, band: AgeBand, seed: string): Puzzle {
  const rnd = mulberry32(hashString(seed));
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  if (kind === "math") {
    if (band === "child") {
      const a = int(2, 12), b = int(2, 9);
      return { prompt: `math:${a}+${b}`, answer: String(a + b) };
    }
    if (band === "teen") {
      const a = int(3, 12), b = int(3, 12);
      return { prompt: `math:${a}*${b}`, answer: String(a * b) };
    }
    const a = int(4, 15), b = int(3, 12), c = int(5, 60);
    return { prompt: `math:${a}*${b}+${c}`, answer: String(a * b + c) };
  }
  if (kind === "sequence") {
    const step = band === "child" ? int(2, 5) : int(3, 11);
    const start = int(1, 20);
    if (band === "adult" && rnd() < 0.5) {
      const ratio = int(2, 3), first = int(1, 5);
      const seq = [first, first * ratio, first * ratio ** 2, first * ratio ** 3];
      return { prompt: `sequence:${seq.join(",")}`, answer: String(first * ratio ** 4) };
    }
    const seq = [0, 1, 2, 3].map((i) => start + i * step);
    return { prompt: `sequence:${seq.join(",")}`, answer: String(start + 4 * step) };
  }
  const count = band === "child" ? 4 : 5;
  const nums = new Set<number>();
  while (nums.size < count) nums.add(int(1, band === "adult" ? 99 : 30));
  const list = [...nums];
  const sorted = [...list].sort((a, b) => a - b);
  return { prompt: `sort:${list.join(",")}`, answer: sorted.join(",") };
}

export const PUZZLE_SECONDS = 600;

// Give the player today's shift puzzle. One puzzle counts per game day.
export function issuePuzzle(world: World, p: Player, now: number): { id: string; prompt: string; kind: PuzzleKind; seconds: number } {
  const day = dayOf(now);
  if (!p.jobBusinessId) fail("err.noJob");
  if (p.shiftResult?.tick === day) fail("err.puzzleDone");
  const biz = world.businesses.find((b) => b.id === p.jobBusinessId)!;
  const kind = CAREERS[BUSINESS_TYPES[biz.type]?.career ?? "cashier"]!.puzzle;
  const seed = `${p.id}:${day}:${p.shiftResult?.tick ?? 0}:${now >> 12}`;
  const pz = makePuzzle(kind, p.ageBand, seed);
  p.puzzle = { id: `pz${hashString(seed).toString(36)}`, kind, prompt: pz.prompt, answer: pz.answer, expiresAt: now + PUZZLE_SECONDS * 1000, tick: day };
  p.activeTick = day;
  return { id: p.puzzle.id, prompt: p.puzzle.prompt, kind, seconds: PUZZLE_SECONDS };
}


export function answerPuzzle(world: World, p: Player, id: string, answer: string, now: number): "win" | "lose" {
  const day = dayOf(now);
  const pz = p.puzzle;
  if (!pz || pz.id !== id) fail("err.noPuzzle");
  p.puzzle = null;
  if (now > pz!.expiresAt) fail("err.puzzleExpired");
  const ok = answer.replace(/\s+/g, "") === pz!.answer;
  const result = ok ? "win" : "lose";
  p.shiftResult = { tick: day, result };
  p.activeTick = day;
  logLine(p, day, ok ? "log.puzzleWin" : "log.puzzleLose");
  return result;
}
