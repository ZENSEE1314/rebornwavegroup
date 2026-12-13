import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { timingSafeEqual } from "node:crypto";
import { GameError, fail } from "./errors.ts";
import * as A from "./engine/actions.ts";
import { catchUp, settleDay } from "./engine/tick.ts";
import { issuePuzzle, answerPuzzle } from "./engine/puzzle.ts";
import { Store } from "./store.ts";
import { businessView, catalogueView, govView, justiceView, leaderboard, playerView, worldView } from "./views.ts";
import { createWorld, dayOf, migrate } from "./world.ts";
import type { Player, World } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const WEB = join(here, "..", "web");

export interface Options {
  port?: number;
  dbPath?: string;
  adminKey?: string;
  clock?: () => number;
  tickCheckMs?: number;
  dev?: boolean;
}
export interface Running {
  server: Server;
  world: World;
  store: Store;
  port: number;
  close: () => Promise<void>;
}

type Body = Record<string, unknown>;
type Handler = (world: World, p: Player, body: Body, now: number) => unknown;

// every player action, by name
const ACTIONS: Record<string, Handler> = {
  consume: (w, p, b, n) => A.consume(w, p, String(b.good), Number(b.qty) || 1, n),
  rest: (w, p, _b, n) => A.rest(w, p, n),
  run: (w, p, _b, n) => A.run(w, p, n),
  "shop-buy": (w, p, b, n) => {
    A.buyFromShop(w, p, b.businessId, b.good, b.qty ?? 1, n);
    if (b.eat) A.consume(w, p, String(b.good), Number(b.qty) || 1, n);
  },
  service: (w, p, b, n) => A.useService(w, p, b.businessId, b.service, n),
  travel: (w, p, b, n) => A.travel(w, p, b.to, b.mode, n),
  commute: (w, p, b, n) => A.setCommute(w, p, b.mode, n),
  refuel: (w, p, b, n) => A.refuel(w, p, b.qty, n),
  "buy-business": (w, p, b, n) => A.buyBusiness(w, p, b.businessId, b.name, n).id,
  "sell-business": (w, p, b, n) => A.sellBusiness(w, p, b.businessId, n),
  "set-price": (w, p, b, n) => A.setPrice(w, p, b.businessId, b.good, b.price, n),
  deposit: (w, p, b, n) => A.deposit(w, p, b.businessId, b.amount, n),
  withdraw: (w, p, b, n) => A.withdraw(w, p, b.businessId, b.amount, n),
  "buy-supply": (w, p, b, n) => A.buySupply(w, p, b.businessId, b.from, b.good, b.qty, n),
  "hire-npc": (w, p, b, n) => A.hireNpc(w, p, b.businessId, b.wage, n),
  fire: (w, p, b, n) => A.fireStaff(w, p, b.businessId, b.staffId, n),
  vacancy: (w, p, b, n) => A.postVacancy(w, p, b.businessId, b.wage, n),
  "apply-job": (w, p, b, n) => A.applyJob(w, p, b.businessId, n),
  "quit-job": (w, p, _b, n) => A.quitJob(w, p, n),
  "puzzle-get": (w, p, _b, n) => issuePuzzle(w, p, n),
  "puzzle-answer": (w, p, b, n) => answerPuzzle(w, p, String(b.id), String(b.answer ?? ""), n),
  "pay-tax": (w, p, b, n) => A.payTax(w, p, b.billId, n),
  bail: (w, p, _b, n) => A.bailOut(w, p, n),
  autopay: (w, p, b, n) => A.setAutoPay(w, p, b.on, n),
  // government
  stand: (w, p, b, n) => A.standFor(w, p, b.office, n),
  vote: (w, p, b, n) => A.castVote(w, p, b.office, b.candidate, n),
  "set-tax": (w, p, b, n) => A.setTax(w, p, b, n),
  "set-budget": (w, p, b, n) => A.setBudget(w, p, b, n),
  "apply-service": (w, p, b, n) => A.applyService(w, p, b.role, n),
  "decide-service": (w, p, b, n) => A.decideService(w, p, b.playerId, b.approve, n),
  "resign-service": (w, p, _b, n) => A.resignService(w, p, n),
  // crime and justice
  crime: (w, p, b, n) => A.commit(w, p, b.kind, b.target, n),
  "report-crime": (w, p, b, n) => A.reportCrime(w, p, b.crimeId, n),
  "investigate-start": (w, p, b, n) => A.investigateStart(w, p, b.crimeId, n),
  "investigate-answer": (w, p, b, n) => A.investigateAnswer(w, p, b.id, b.answer, n),
  "refer-case": (w, p, b, n) => A.referCase(w, p, b.crimeId, n),
  "vote-charge": (w, p, b, n) => A.voteCharge(w, p, b.caseId, b.vote, n),
  "vote-verdict": (w, p, b, n) => A.voteVerdict(w, p, b.caseId, b.verdict, b.days, n),
};

function json(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(text);
}

async function readBody(req: IncomingMessage): Promise<Body> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 16_384) fail("err.tooBig");
    chunks.push(c as Buffer);
  }
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Body) : fail("err.badJson");
  } catch (e) {
    if (e instanceof GameError) throw e;
    return fail("err.badJson");
  }
}

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const FILES: Record<string, [string, string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/i18n.js": ["i18n.js", "text/javascript; charset=utf-8"],
  "/i18n-gov.js": ["i18n-gov.js", "text/javascript; charset=utf-8"],
};

export async function startServer(opts: Options = {}): Promise<Running> {
  const clock = opts.clock ?? (() => Date.now());
  const store = new Store(opts.dbPath ?? ":memory:");
  const world: World = store.load() ?? createWorld(clock());
  migrate(world);
  catchUp(world, clock());
  store.save(world);
  const adminKey = opts.adminKey ?? process.env.ADMIN_KEY ?? "";

  // per-address request limit
  const hits = new Map<string, { n: number; reset: number }>();
  const limited = (ip: string, now: number): boolean => {
    const h = hits.get(ip);
    if (!h || now > h.reset) { hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
    h.n++;
    return h.n > 240;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const now = clock();
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;
    const method = req.method ?? "GET";
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("content-security-policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    try {
      if (method === "GET" && FILES[path]) {
        const [file, type] = FILES[path]!;
        const full = join(WEB, file);
        if (!existsSync(full)) return json(res, 404, { error: "err.notFound" });
        res.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
        return void res.end(readFileSync(full));
      }
      if (!path.startsWith("/api/")) return json(res, 404, { error: "err.notFound" });
      if (limited(req.socket.remoteAddress ?? "?", now)) return json(res, 429, { error: "err.rate" });

      catchUp(world, now);
      let mutated = false;
      const token = String(req.headers["x-token"] ?? "");
      const me = (): Player => {
        const p = token ? world.players.find((x) => safeEqual(x.token, token)) : undefined;
        return p ?? fail("err.login");
      };

      if (method === "GET" && path === "/api/world") return json(res, 200, worldView(world, now));
      if (method === "GET" && path === "/api/catalogue") return json(res, 200, catalogueView(world));
      if (method === "GET" && path === "/api/gov") return json(res, 200, govView(world, token ? me() : null, now));
      if (method === "GET" && path === "/api/justice") return json(res, 200, justiceView(world, me(), now));
      if (method === "GET" && path === "/api/here") {
        const p = me();
        const here = p.ageBand === "adult" ? world.players.filter((x) => x.id !== p.id && x.ageBand === "adult" && x.place === p.place && !x.travel).map((x) => ({ id: x.id, name: x.name })) : [];
        return json(res, 200, here);
      }
      if (method === "GET" && path === "/api/leaderboard") return json(res, 200, leaderboard(world));
      if (method === "GET" && path === "/api/businesses") {
        const type = url.searchParams.get("type");
        const owned = url.searchParams.get("owned");
        const list = world.businesses
          .filter((b) => (!type || b.type === type) && (owned === "player" ? b.ownerId !== null : owned === "admin" ? b.ownerId === null : true))
          .map((b) => businessView(world, b, now));
        return json(res, 200, list);
      }
      if (method === "GET" && path === "/api/me") {
        const p = me();
        const out = playerView(world, p, now);
        return json(res, 200, out);
      }
      if (method === "POST" && path === "/api/register") {
        const body = await readBody(req);
        const p = A.register(world, body.name, body.ageBand, now);
        store.save(world);
        return json(res, 200, { token: p.token, id: p.id });
      }
      if (method === "POST" && path.startsWith("/api/do/")) {
        const name = path.slice("/api/do/".length);
        const handler = ACTIONS[name];
        if (!handler) return json(res, 404, { error: "err.notFound" });
        const p = me();
        const body = await readBody(req);
        const result = handler(world, p, body, now);
        mutated = true;
        store.save(world);
        return json(res, 200, { ok: true, result: result ?? null, me: playerView(world, p, now) });
      }

      // ---- admin ----
      if (path.startsWith("/api/admin/")) {
        if (!adminKey || !safeEqual(String(req.headers["x-admin-key"] ?? ""), adminKey)) return json(res, 403, { error: "err.admin" });
        if (method === "GET" && path === "/api/admin/overview") {
          const owned = world.businesses.filter((b) => b.ownerId);
          return json(res, 200, {
            day: dayOf(now), settings: world.settings, prices: world.prices,
            players: world.players.length, businessesOwned: owned.length, businessesTotal: world.businesses.length,
            jailed: world.players.filter((p) => A.isJailed(p, dayOf(now))).length,
            cash: world.players.reduce((a, p) => a + p.cash, 0),
            treasury: world.treasury, npcSales: world.stats.npcSales, ticks: world.stats.tickCount,
          });
        }
        if (method === "PUT" && path === "/api/admin/settings") { A.adminSettings(world, await readBody(req)); mutated = true; }
        else if (method === "PUT" && path.startsWith("/api/admin/price/")) { A.adminPrice(world, decodeURIComponent(path.slice("/api/admin/price/".length)), await readBody(req)); mutated = true; }
        else if (method === "POST" && path === "/api/admin/tick" && opts.dev) {
          settleDay(world, world.tick + 1);
          mutated = true;
        } else return json(res, 404, { error: "err.notFound" });
        store.save(world);
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: "err.notFound" });
    } catch (e) {
      if (e instanceof GameError) return json(res, 400, { error: e.code, vars: e.vars });
      console.error(e);
      return json(res, 500, { error: "err.server" });
    }
  };

  const server = createServer((req, res) => void handle(req, res));
  // settle finished game days even when nobody is calling
  const timer = setInterval(() => {
    if (catchUp(world, clock()) > 0) store.save(world);
  }, opts.tickCheckMs ?? 30_000);
  timer.unref();
  await new Promise<void>((resolve) => server.listen(opts.port ?? 3100, resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port ?? 3100;
  return {
    server, world, store, port,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer);
        server.close(() => { store.close(); resolve(); });
        server.closeAllConnections?.();
      }),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 3100);
  const run = await startServer({ port, dbPath: process.env.DB_PATH ?? "lifesim.db", dev: process.env.LIFESIM_DEV === "1" });
  console.log(`lifesim running on http://localhost:${run.port}  (day ${dayOf(Date.now())}, ${run.world.players.length} players)`);
  if (!process.env.ADMIN_KEY) console.log("ADMIN_KEY is not set: the admin API is switched off.");
}
