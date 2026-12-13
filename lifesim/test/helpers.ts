import { createWorld, HOUR_MS } from "../src/world.ts";
import { register } from "../src/engine/actions.ts";
import { catchUp } from "../src/engine/tick.ts";
import type { World, Player } from "../src/types.ts";

export const T0 = 500_000 * HOUR_MS; // an exact hour
export const hours = (n: number): number => n * HOUR_MS;

export function setup(band: "child" | "teen" | "adult" = "adult"): { world: World; p: Player; now: number } {
  const world = createWorld(T0);
  const p = register(world, "Tester", band, T0);
  return { world, p, now: T0 };
}

// move the clock forward n game days and settle them
export function advance(world: World, now: number, days: number): number {
  const next = now + hours(days);
  catchUp(world, next);
  return next;
}

export const adminBiz = (world: World, type: string) => world.businesses.find((b) => b.type === type && b.ownerId === null)!;
