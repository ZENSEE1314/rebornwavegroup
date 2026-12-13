import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../src/server.ts";
import { HOUR_MS } from "../src/world.ts";
import { T0 } from "./helpers.ts";

async function call(port: number, path: string, o: { method?: string; body?: unknown; token?: string; admin?: string } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: o.method ?? (o.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(o.token ? { "x-token": o.token } : {}), ...(o.admin ? { "x-admin-key": o.admin } : {}) },
    body: o.body ? JSON.stringify(o.body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

test("http: register, play, error codes, admin key, and the page is served", async () => {
  let now = T0 + 5_000;
  const run = await startServer({ port: 0, adminKey: "secret-key", clock: () => now, dev: true, tickCheckMs: 3_600_000 });
  try {
    const page = await fetch(`http://127.0.0.1:${run.port}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Life Sim Tycoon/);
    assert.equal((await fetch(`http://127.0.0.1:${run.port}/i18n.js`)).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${run.port}/../package.json`)).status, 404);

    assert.equal((await call(run.port, "/api/me")).json.error, "err.login");
    const reg = await call(run.port, "/api/register", { body: { name: "Mina", ageBand: "teen" } });
    assert.equal(reg.status, 200);
    const token = reg.json.token as string;
    assert.equal((await call(run.port, "/api/register", { body: { name: "mina" } })).json.error, "err.nameTaken");
    assert.equal((await call(run.port, "/api/register", { body: { name: "<b>" } })).json.error, "err.badName");

    const me = (await call(run.port, "/api/me", { token })).json;
    assert.equal(me.cash, 10000);
    assert.equal(me.ageBand, "teen");

    const list = (await call(run.port, "/api/businesses?type=grocery")).json as any[];
    assert.ok(list.length >= 2 && list[0].adminRun);
    const buy = await call(run.port, "/api/do/buy-business", { body: { businessId: list[0].id, name: "Mina Mart" }, token });
    assert.equal(buy.status, 200);
    assert.equal(buy.json.me.businesses[0].name, "Mina Mart");
    assert.ok(buy.json.me.cash < 10000);
    // somebody else's business, wrong price, unknown action
    const bad = await call(run.port, "/api/do/set-price", { body: { businessId: list[1].id, good: "fruit", price: 3 }, token });
    assert.equal(bad.json.error, "err.notOwner");
    assert.equal((await call(run.port, "/api/do/set-price", { body: { businessId: list[0].id, good: "fruit", price: 99 }, token })).json.error, "err.priceBand");
    assert.equal((await call(run.port, "/api/do/nope", { body: {}, token })).status, 404);

    // admin
    assert.equal((await call(run.port, "/api/admin/overview")).status, 403);
    assert.equal((await call(run.port, "/api/admin/overview", { admin: "wrong" })).status, 403);
    const ov = await call(run.port, "/api/admin/overview", { admin: "secret-key" });
    assert.equal(ov.json.players, 1);
    assert.equal((await call(run.port, "/api/admin/settings", { method: "PUT", body: { tax: { incomePct: 8 } }, admin: "secret-key" })).status, 200);
    assert.equal(run.world.settings.tax.incomePct, 8);
    assert.equal((await call(run.port, "/api/admin/settings", { method: "PUT", body: { tax: { bad: 1 } }, admin: "secret-key" })).json.error, "err.badSetting");

    // time passes: the next request settles the finished days
    now += 3 * HOUR_MS;
    const w = (await call(run.port, "/api/world")).json;
    assert.equal(w.day, T0 / HOUR_MS + 3);
    assert.ok(run.world.stats.tickCount >= 3);
    const lb = (await call(run.port, "/api/leaderboard")).json;
    assert.equal(lb.richest[0].name, "Mina");
    // persisted snapshot loads back
    const again = run.store.load()!;
    assert.equal(again.players[0]!.name, "Mina");
  } finally {
    await run.close();
  }
});

test("http: government and justice endpoints, public roles and crime refused for teens", async () => {
  const now = T0 + 5_000;
  const run = await startServer({ port: 0, adminKey: "k", clock: () => now, tickCheckMs: 3_600_000 });
  try {
    const gov = (await call(run.port, "/api/gov")).json;
    assert.equal(gov.offices.length, 4);
    assert.equal(gov.election.phase, "idle");
    const adult = (await call(run.port, "/api/register", { body: { name: "Ada", ageBand: "adult" } })).json.token;
    const teen = (await call(run.port, "/api/register", { body: { name: "Teo", ageBand: "teen" } })).json.token;
    assert.equal((await call(run.port, "/api/justice")).json.error, "err.login");
    assert.equal((await call(run.port, "/api/do/stand", { body: { office: "president" }, token: adult })).json.error, "err.notNomination");
    assert.equal((await call(run.port, "/api/do/crime", { body: { kind: "pickpocket", target: "x" }, token: teen })).json.error, "err.adultOnly");
    assert.equal((await call(run.port, "/api/do/apply-service", { body: { role: "police" }, token: teen })).json.error, "err.adultOnly");
    const ok = await call(run.port, "/api/do/apply-service", { body: { role: "police" }, token: adult });
    assert.equal(ok.status, 200); // no minister yet: the caretaker government accepts
    const j = (await call(run.port, "/api/justice", { token: adult })).json;
    assert.equal(j.role.role, "police");
    assert.deepEqual((await call(run.port, "/api/here", { token: teen })).json, []);
  } finally {
    await run.close();
  }
});

test("http: admin API is off when no key is set", async () => {
  const run = await startServer({ port: 0, adminKey: "", clock: () => T0, tickCheckMs: 3_600_000 });
  try {
    assert.equal((await call(run.port, "/api/admin/overview", { admin: "" })).status, 403);
  } finally {
    await run.close();
  }
});
