export interface Seller {
  id: string;
  weight: number;
  cap: number;
}

// Split `demand` among sellers in proportion to weight, never above a seller's cap.
// When a seller fills up, the rest goes to the others (water-filling).
export function allocate(demand: number, sellers: Seller[]): Map<string, number> {
  const out = new Map<string, number>();
  let left = Math.max(0, demand);
  let active = sellers.filter((s) => s.cap > 0 && s.weight > 0);
  for (const s of active) out.set(s.id, 0);
  for (let round = 0; round < 12 && left > 1e-9 && active.length; round++) {
    const total = active.reduce((a, s) => a + s.weight, 0);
    let used = 0;
    const next: Seller[] = [];
    for (const s of active) {
      const room = s.cap - out.get(s.id)!;
      const take = Math.min(room, (left * s.weight) / total);
      out.set(s.id, out.get(s.id)! + take);
      used += take;
      if (room - take > 1e-9) next.push(s);
    }
    left -= used;
    active = next;
  }
  return out;
}

// Turn fractional quantities into whole units; the total is kept (rounded) and caps are respected.
export function integerize(parts: Map<string, number>, caps: Map<string, number>): Map<string, number> {
  const out = new Map<string, number>();
  let total = 0;
  for (const v of parts.values()) total += v;
  let want = Math.round(total);
  const frac: [string, number][] = [];
  let given = 0;
  for (const [id, v] of parts) {
    const f = Math.floor(v + 1e-9);
    out.set(id, f);
    given += f;
    frac.push([id, v - f]);
  }
  frac.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [id] of frac) {
    if (given >= want) break;
    if (out.get(id)! + 1 <= (caps.get(id) ?? Infinity)) {
      out.set(id, out.get(id)! + 1);
      given++;
    }
  }
  return out;
}
