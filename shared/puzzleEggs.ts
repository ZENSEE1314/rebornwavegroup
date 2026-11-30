// Spending eggs, pet levels and puzzle pieces — the rules, with no database.
//
// A paid bill earns EXP (1 per `rpPerExp` spent) and, from `minSpend` up, one egg whose kind depends on
// the amount. An egg hatches into one of the 4 pieces of a prize; the 4 pieces together win the prize.

export const EGG_TIERS = ["bronze", "silver", "gold", "rainbow"] as const;
export type EggTier = (typeof EGG_TIERS)[number];
export const PUZZLE_SLOTS = 4;
export const MAX_PET_LEVEL = 99;

export interface EggConfig {
  on: boolean;
  minSpend: number;       // below this a bill earns no egg
  bronzeMax: number;      // up to and including → bronze
  silverMax: number;      // up to and including → silver
  rainbowFrom: number;    // from this amount → rainbow; in between silverMax and this → gold
  hatchHours: Record<EggTier, number>;
  staffBills: boolean;    // staff-price / at-cost bills earn eggs and EXP
  autoPrint: boolean;     // the POS prints the egg QR with the customer receipt
  claimDays: number;      // days a QR can be scanned
  rpPerExp: number;
  levelBase: number;      // EXP needed for level 2
  levelStep: number;      // each next level needs this much more than the one before
  levelList: number[];    // optional exact total-EXP list for levels 2..99 (overrides base/step where given)
}

export const DEFAULT_EGG_CONFIG: EggConfig = {
  on: true,
  minSpend: 100_000,
  bronzeMax: 500_000,
  silverMax: 1_000_000,
  rainbowFrom: 5_000_000,
  hatchHours: { bronze: 2, silver: 4, gold: 6, rainbow: 24 },
  staffBills: false,
  autoPrint: false,
  claimDays: 7,
  rpPerExp: 1000,
  levelBase: 500,
  levelStep: 50,
  levelList: [],
};

const num = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

// Anything saved (or sent by the admin screen) is cleaned here so the rest of the code can trust it.
export function cleanEggConfig(raw: any): EggConfig {
  const d = DEFAULT_EGG_CONFIG;
  const src = raw && typeof raw === "object" ? raw : {};
  const minSpend = Math.round(num(src.minSpend, d.minSpend, 0, 1e12));
  const bronzeMax = Math.round(num(src.bronzeMax, d.bronzeMax, minSpend, 1e12));
  const silverMax = Math.round(num(src.silverMax, d.silverMax, bronzeMax, 1e12));
  const rainbowFrom = Math.round(num(src.rainbowFrom, d.rainbowFrom, silverMax + 1, 1e13));
  const hours = src.hatchHours && typeof src.hatchHours === "object" ? src.hatchHours : {};
  const hatchHours = Object.fromEntries(EGG_TIERS.map((tier) => [tier, num(hours[tier], d.hatchHours[tier], 0, 24 * 30)])) as Record<EggTier, number>;
  const list = Array.isArray(src.levelList) ? src.levelList.map(Number).filter((n: number) => Number.isFinite(n) && n > 0).slice(0, MAX_PET_LEVEL - 1) : [];
  return {
    on: src.on === undefined ? d.on : src.on === true,
    minSpend, bronzeMax, silverMax, rainbowFrom, hatchHours,
    staffBills: src.staffBills === true,
    autoPrint: src.autoPrint === true,
    claimDays: Math.round(num(src.claimDays, d.claimDays, 1, 365)),
    rpPerExp: Math.round(num(src.rpPerExp, d.rpPerExp, 1, 1e9)),
    levelBase: Math.round(num(src.levelBase, d.levelBase, 1, 1e9)),
    levelStep: Math.round(num(src.levelStep, d.levelStep, 0, 1e9)),
    levelList: list,
  };
}

// The amount a bill counts for: what the customer ordered after discounts, before service fee and tax.
export function spendOf(bill: { subtotal: number; discount: number }): number {
  return Math.max(0, Math.round((Number(bill.subtotal) || 0) - (Number(bill.discount) || 0)));
}

export function eggTierFor(amount: number, cfg: EggConfig): EggTier | null {
  if (!cfg.on || amount < cfg.minSpend || amount <= 0) return null;
  if (amount <= cfg.bronzeMax) return "bronze";
  if (amount <= cfg.silverMax) return "silver";
  if (amount < cfg.rainbowFrom) return "gold";
  return "rainbow";
}

export function expFor(amount: number, cfg: EggConfig): number {
  return cfg.on ? Math.floor(Math.max(0, amount) / cfg.rpPerExp) : 0;
}

// Total EXP needed to be at each level: curve[1] = 0, curve[2] = levelBase, then each level adds `levelStep` more than the last.
export function levelCurve(cfg: Pick<EggConfig, "levelBase" | "levelStep" | "levelList">): number[] {
  const at = [0, 0];
  for (let level = 2; level <= MAX_PET_LEVEL; level++) {
    const listed = cfg.levelList[level - 2];
    const formula = at[level - 1] + cfg.levelBase + cfg.levelStep * (level - 2);
    at[level] = Math.max(at[level - 1] + 1, listed ?? formula);
  }
  return at;
}

export interface PetLevel { level: number; exp: number; levelStart: number; nextAt: number | null; progress: number }

export function levelOf(exp: number, curve: number[]): PetLevel {
  const safe = Math.max(0, Math.floor(exp) || 0);
  let level = 1;
  for (let lv = MAX_PET_LEVEL; lv >= 1; lv--) if (safe >= curve[lv]) { level = lv; break; }
  const levelStart = curve[level];
  const nextAt = level < MAX_PET_LEVEL ? curve[level + 1] : null;
  const progress = nextAt === null ? 1 : Math.min(1, Math.max(0, (safe - levelStart) / (nextAt - levelStart)));
  return { level, exp: safe, levelStart, nextAt, progress };
}

// The EXP an admin sets a pet to when they type a level.
export function expForLevel(level: number, curve: number[]): number {
  return curve[Math.min(MAX_PET_LEVEL, Math.max(1, Math.floor(level) || 1))];
}

// Hatch moment of an egg that starts at `from`.
export function hatchAtFor(tier: EggTier, from: Date, cfg: EggConfig): Date {
  return new Date(from.getTime() + cfg.hatchHours[tier] * 3_600_000);
}

export interface WeightedPrize { id: number; weight: number; left: number | null }

// Picks one prize by weight; a prize with nothing left (`left` = 0) is never picked. `roll` is a number in [0, 1).
export function pickPrize<T extends WeightedPrize>(prizes: T[], roll: number): T | null {
  const open = prizes.filter((p) => p.weight > 0 && (p.left === null || p.left > 0));
  const total = open.reduce((sum, p) => sum + p.weight, 0);
  if (!open.length || total <= 0) return null;
  let rest = Math.min(Math.max(roll, 0), 0.999999999) * total;
  for (const prize of open) { rest -= prize.weight; if (rest < 0) return prize; }
  return open[open.length - 1];
}

export type Pieces = number[];

// How a puzzle of N pieces is cut (columns x rows, portrait). The admin picks N per prize.
export const PIECE_LAYOUTS: Record<number, [number, number]> = { 4: [2, 2], 6: [2, 3], 9: [3, 3], 12: [3, 4], 16: [4, 4], 20: [4, 5], 24: [4, 6] };
export const PIECE_COUNTS = Object.keys(PIECE_LAYOUTS).map(Number);

export function cleanPieceCount(value: unknown): number {
  const count = Math.floor(Number(value));
  return PIECE_LAYOUTS[count] ? count : PUZZLE_SLOTS;
}

export const emptyPieces = (count = PUZZLE_SLOTS): Pieces => new Array(count).fill(0);

// What a member holds: the saved list (JSON) when there is one, else the four old columns; always `count` long.
export function readPieces(json: string | null | undefined, legacy: number[], count: number): Pieces {
  let source: unknown[] = legacy;
  if (json) { try { const parsed = JSON.parse(json); if (Array.isArray(parsed)) source = parsed; } catch { /* keep the old columns */ } }
  return Array.from({ length: count }, (_, i) => Math.max(0, Math.floor(Number(source[i])) || 0));
}

// Adds the piece in `slot`. Whenever every slot holds a piece, one of each is used up and a prize is won; a
// repeat piece stays and counts towards the next copy of the same prize.
export function addPiece(have: Pieces, slot: number, count = have.length || PUZZLE_SLOTS): { pieces: Pieces; wins: number; isNew: boolean } {
  const next = Array.from({ length: count }, (_, i) => Math.max(0, Math.floor(have[i]) || 0));
  const at = Math.min(count - 1, Math.max(0, Math.floor(slot) || 0));
  const isNew = next[at] === 0;
  next[at] += 1;
  let wins = 0;
  while (next.every((n) => n > 0)) { for (let i = 0; i < count; i++) next[i] -= 1; wins += 1; }
  return { pieces: next, wins, isNew };
}

export function slotFromRoll(roll: number, count = PUZZLE_SLOTS): number {
  return Math.min(count - 1, Math.max(0, Math.floor(roll * count)));
}
