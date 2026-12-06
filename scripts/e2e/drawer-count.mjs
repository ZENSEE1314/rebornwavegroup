// The POS cash drawer count: starting cash, a closing that must tally (or say why not), refunds, one open drawer at a time, and the next day's view. Run against the local test server (see README.md).
import pg from "pg";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3999";
let failures = 0;
let cookie = "";
async function call(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const set = res.headers.getSetCookie?.() || []; if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json };
}
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  → " + extra)); if (!ok) failures++; };
const db = new pg.Client({ connectionString: process.env.E2E_PG || "postgres://postgres:pw@127.0.0.1:54329/reborn" }); await db.connect();
await db.query("DELETE FROM cash_drawer_sessions");
await call("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const beer = (await call("POST", "/api/reborn/admin/pos/products", { name: `Drawer Beer ${Date.now().toString(36)}`, category: "Beer", price: 50000, cost: 10000, stock: 100 })).json;
const sell = (body) => call("POST", "/api/reborn/pos/sale", { items: [{ productId: beer.id, qty: 2 }], ...body });

const older = await sell({ paymentMethod: "cash", cashReceived: 200000 }); // paid before the drawer is started: already inside the starting count
let r = await call("GET", "/api/reborn/pos/drawer");
check("nothing is open before the cashier starts", r.status === 200 && r.json.open === null && r.json.last === null, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/open", { amount: "" });
check("an empty starting amount is refused", r.status === 400, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/open", { amount: 500000 });
const id = r.json?.session?.id;
check("the drawer is started", r.status === 200 && Number(r.json.session.openingAmount) === 500000, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/open", { amount: 1 });
check("a second drawer cannot be started", r.status === 409, JSON.stringify(r));

const cashSale = await sell({ paymentMethod: "cash", cashReceived: 200000 });
await sell({ paymentMethod: "card", paymentReference: "APP1" });
r = await call("GET", "/api/reborn/pos/drawer");
const paidCash = Number((await db.query("SELECT total FROM pos_tickets WHERE payment_method='cash' ORDER BY id DESC LIMIT 1")).rows[0].total);
check("only cash bills paid since the start are counted", cashSale.status === 200 && older.status === 200 && Number(r.json.open.cashSales) === paidCash, JSON.stringify([cashSale.status, r.json.open, paidCash]));
check("what should be there is start plus cash", Number(r.json.open.expected) === 500000 + paidCash, JSON.stringify(r.json.open));

const olderId = (await db.query("SELECT id FROM pos_tickets WHERE payment_method='cash' ORDER BY id DESC OFFSET 1 LIMIT 1")).rows[0].id;
await call("POST", `/api/reborn/pos/orders/${olderId}/refund`, { reason: "test" });
r = await call("GET", "/api/reborn/pos/drawer");
check("a refund of an older cash bill comes out of the drawer", Number(r.json.open.cashRefunds) === paidCash && Number(r.json.open.expected) === 500000, JSON.stringify(r.json.open));

const salesSeen = Number(r.json.open.cashSales) - Number(r.json.open.cashRefunds);
r = await call("POST", "/api/reborn/pos/drawer/close", { id, counted: 590000, added: 100000, takenOut: 0, salesSeen });
check("money that does not tally needs a reason", r.status === 400, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/close", { id, counted: 600000, added: 100000, salesSeen: salesSeen + 1 });
check("a changed cash total is shown again before saving", r.status === 409, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/close", { id, counted: 590000, added: 100000, takenOut: 0, note: "gave wrong change", salesSeen });
check("a short drawer is saved with its reason", r.status === 200 && Number(r.json.session.expected) === 600000 && Number(r.json.session.difference) === -10000, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/close", { id, counted: 1 });
check("a drawer is closed only once", r.status === 409, JSON.stringify(r));
r = await call("GET", "/api/reborn/pos/drawer");
check("the next start shows what the last closing counted", r.json.open === null && Number(r.json.last.counted) === 590000 && r.json.history.length === 1, JSON.stringify(r.json));
r = await call("POST", "/api/reborn/pos/drawer/open", { amount: 300000, note: "boss took 290,000" });
check("the new start keeps the last counted amount", Number(r.json.session.previousCounted) === 590000, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/drawer/close", { id: r.json.session.id, counted: 300000, salesSeen: 0 });
check("a tallying drawer needs no reason", r.status === 200 && Number(r.json.session.difference) === 0, JSON.stringify(r));
r = await call("POST", "/api/reborn/admin/venue/close");
check("the day report carries the drawer counts", r.status === 200 && r.json.report.drawer.length === 2, JSON.stringify(r.json?.report?.drawer));

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
