import type { Mode, RoadDef, Settings, World } from "../types.ts";

export const roadKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function roadOf(roads: RoadDef[], a: string, b: string): RoadDef | undefined {
  const k = roadKey(a, b);
  return roads.find((r) => roadKey(r.a, r.b) === k);
}

// BPR congestion curve: time grows with (vehicles / capacity)^beta
export function congestion(vehicles: number, capacity: number, alpha: number, beta: number): number {
  return 1 + alpha * Math.pow(vehicles / capacity, beta);
}

// edge time multiplier for a mode, given the vehicles seen on the road
export function modeFactor(mode: Mode, vehicles: number, road: RoadDef, s: Settings): number {
  const f = congestion(vehicles, road.capacity, s.transport.bpr.alpha, s.transport.bpr.beta);
  if (mode === "car") return f;
  if (mode === "bus") return 1 + (f - 1) * 0.6;
  return 1; // walk and train are not slowed by road jams
}

// shortest path by distance (Dijkstra); returns the list of places and total km
export function shortestPath(roads: RoadDef[], from: string, to: string): { path: string[]; km: number } | null {
  if (from === to) return { path: [from], km: 0 };
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const todo = new Set<string>([from]);
  const done = new Set<string>();
  while (todo.size) {
    let cur = "";
    let best = Infinity;
    for (const n of todo) {
      const d = dist.get(n)!;
      if (d < best) { best = d; cur = n; }
    }
    todo.delete(cur);
    if (cur === to) break;
    done.add(cur);
    for (const r of roads) {
      const other = r.a === cur ? r.b : r.b === cur ? r.a : null;
      if (!other || done.has(other)) continue;
      const nd = best + r.km;
      if (nd < (dist.get(other) ?? Infinity)) {
        dist.set(other, nd);
        prev.set(other, cur);
        todo.add(other);
      }
    }
  }
  if (!dist.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]!)!);
  return { path, km: dist.get(to)! };
}

export interface Trip {
  path: string[];
  km: number;
  seconds: number;
  fare: number;
  fuel: number;
  energy: number;
}

// cost and time of one trip; `traffic` = vehicles per road (road key -> count)
export function trip(world: World, from: string, to: string, mode: Mode, traffic: Record<string, number>): Trip | null {
  const sp = shortestPath(world.roads, from, to);
  if (!sp) return null;
  const s = world.settings;
  let seconds = 0;
  for (let i = 0; i < sp.path.length - 1; i++) {
    const road = roadOf(world.roads, sp.path[i]!, sp.path[i + 1]!)!;
    const veh = traffic[roadKey(road.a, road.b)] ?? 0;
    seconds += road.km * s.transport.secPerKm[mode] * modeFactor(mode, veh, road, s);
  }
  if (sp.km > 0) seconds += s.transport.waitSec[mode];
  const fare = mode === "bus" || mode === "train" ? s.transport.fare[mode].base + s.transport.fare[mode].perKm * sp.km : 0;
  return {
    path: sp.path,
    km: sp.km,
    seconds: Math.round(seconds),
    fare: sp.km === 0 ? 0 : Math.round(fare * 100) / 100,
    fuel: mode === "car" ? Math.round(sp.km * s.transport.fuelPerKm * 100) / 100 : 0,
    energy: Math.round(sp.km * s.transport.energyPerKm[mode] * 10) / 10,
  };
}

// vehicles on each road when `carPaths` (one list of places per commuting car) all drive at once
export function loadFromPaths(world: World, carPaths: string[][]): Record<string, number> {
  const s = world.settings.transport;
  const load: Record<string, number> = {};
  for (const r of world.roads) load[roadKey(r.a, r.b)] = Math.round(r.capacity * 0.35); // everyday NPC traffic
  for (const path of carPaths) {
    for (let i = 0; i < path.length - 1; i++) {
      const k = roadKey(path[i]!, path[i + 1]!);
      load[k] = (load[k] ?? 0) + s.trafficScale;
    }
  }
  return load;
}

// all distances between places, used by customers choosing a shop
export function distanceTable(world: World): Record<string, Record<string, number>> {
  const t: Record<string, Record<string, number>> = {};
  for (const a of world.places) {
    t[a.id] = {};
    for (const b of world.places) t[a.id]![b.id] = shortestPath(world.roads, a.id, b.id)?.km ?? 99;
  }
  return t;
}
