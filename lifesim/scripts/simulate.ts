// Economy check: run simple bot strategies for N game days and print what they end with.
//   node scripts/simulate.ts [days]
import { createWorld, HOUR_MS, dayOf } from "../src/world.ts";
import * as A from "../src/engine/actions.ts";
import { catchUp, netWorth } from "../src/engine/tick.ts";
import { GOODS } from "../src/catalogue.ts";
import { issuePuzzle, answerPuzzle } from "../src/engine/puzzle.ts";
import type { Player, World, Business } from "../src/types.ts";

const T0 = 500_000 * HOUR_MS;
const days = Number(process.argv[2] ?? 60);
const adm = (w: World, t: string): Business => w.businesses.find((b) => b.type === t && b.ownerId === null) ?? w.businesses.find((b) => b.type === t)!;

type Bot = (w: World, p: Player, now: number, day: number) => void;

function eat(w: World, p: Player, now: number) {
  if (p.needs.fullness > 45) return;
  const cafe = w.businesses.find((b) => b.type === "cafe" && b.ownerId === null)!;
  const grocery = w.businesses.find((b) => b.type === "grocery" && b.ownerId === null)!;
  p.place = cafe.place;
  const n = Math.ceil((100 - p.needs.fullness) / 35);
  try { A.buyFromShop(w, p, cafe.id, "meal", n, now); A.consume(w, p, "meal", n, now); } catch { void grocery; }
}
function homeRest(w: World, p: Player, now: number) {
  p.place = p.home;
  try { A.rest(w, p, now); } catch { /* once a day */ }
  if (p.needs.fitness < 50) try { A.run(w, p, now); } catch { /* once a day */ }
}
function shift(w: World, p: Player, now: number) {
  if (!p.jobBusinessId) return;
  try {
    const pz = issuePuzzle(w, p, now);
    answerPuzzle(w, p, pz.id, p.puzzle!.answer, now);
  } catch { /* done already */ }
}

const bots: Record<string, Bot> = {
  "idle (no job, no business)": (w, p, now) => { eat(w, p, now); homeRest(w, p, now); },
  "worker (grocery job, wins puzzles)": (w, p, now, d) => {
    if (d === 0) A.applyJob(w, p, adm(w, "grocery").id, now);
    shift(w, p, now); eat(w, p, now); homeRest(w, p, now);
  },
  "farmer (rice farm + 1 staff)": (w, p, now, d) => {
    const farm = w.businesses.find((b) => b.ownerId === p.id);
    if (d === 0) {
      const f = A.buyBusiness(w, p, adm(w, "rice_source").id, "Sim Farm", now);
      A.deposit(w, p, f.id, 1500, now);
      A.hireNpc(w, p, f.id, 30, now);
    } else if (farm && farm.cash < 200 && p.cash > 500) A.deposit(w, p, farm.id, 300, now);
    p.place = p.home; eat(w, p, now); homeRest(w, p, now);
  },
  "grocer (grocery + 1 staff, restocks, price -5%)": (w, p, now, d) => {
    let g = w.businesses.find((b) => b.ownerId === p.id);
    if (d === 0) {
      g = A.buyBusiness(w, p, adm(w, "grocery").id, "Sim Grocery", now);
      A.deposit(w, p, g.id, 2000, now);
      A.hireNpc(w, p, g.id, 30, now);
    }
    if (g) {
      for (const [good, src] of [["fruit", "fruit_source"], ["vegetables", "vegetables_source"], ["eggs", "eggs_source"], ["packed_rice", "packed_rice_works"], ["milk", "milk_source"]] as const) {
        if ((g.stock[good] ?? 0) < 60 && g.cash > 200) {
          try { A.buySupply(w, p, g.id, adm(w, src).id, good, 100, now); } catch { /* no cash */ }
        }
        try { A.setPrice(w, p, g.id, good, Math.round(GOODS[good]!.ref * 0.95 * 100) / 100, now); } catch { /* band */ }
      }
    }
    eat(w, p, now); homeRest(w, p, now);
  },
};

for (const [name, bot] of Object.entries(bots)) {
  const w = createWorld(T0);
  const p = A.register(w, "Bot", "adult", T0);
  let now = T0;
  const lines: string[] = [];
  for (let d = 0; d < days; d++) {
    try { bot(w, p, now, d); } catch (e) { lines.push(`day ${d}: ${(e as Error).message}`); }
    now += HOUR_MS;
    catchUp(w, now);
    if ([6, 29, 59, 99].includes(d)) lines.push(`  day ${d + 1}: cash ${p.cash.toFixed(0)}  net worth ${netWorth(w, p).toFixed(0)}  health ${p.needs.health}  jailed ${A.isJailed(p, dayOf(now))}`);
  }
  console.log(`\n${name}`);
  for (const l of [...new Set(lines)].slice(0, 12)) console.log(l);
}
