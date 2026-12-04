// Promo packages: saved in the admin, and a top-up paid on an empty bill by card + cash. Run against a local test server (see README.md); E2E_BASE / E2E_DB pick other ports.
import pg from "pg";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3999";
let failures = 0, cookie = "";
const call = async (method, path, body) => {
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const set = res.headers.getSetCookie?.() || []; if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json };
};
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  → " + extra)); if (!ok) failures++; };
const db = new pg.Client({ connectionString: process.env.E2E_DB || "postgres://postgres:pw@127.0.0.1:54329/reborn" }); await db.connect();

await call("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const saved = await call("PUT", "/api/reborn/admin/topup-packages", { packages: [{ paid: 10000000, bonus: 1000000 }, { paid: 50000000, bonus: 25000000 }] });
const read = await call("GET", "/api/reborn/pos/topup-packages");
check("the packages are saved and read back, biggest first", saved.status === 200 && read.json?.length === 2 && read.json[0].paid === 50000000, JSON.stringify([saved.status, read.json]));

const member = (await db.query("SELECT id, referral_code FROM users WHERE email='admin@test.local'")).rows[0];
const before = Number((await db.query("SELECT credits FROM users WHERE id=$1", [member.id])).rows[0].credits);
const bill = (await call("POST", "/api/reborn/pos/orders", { tableNumber: "TOP1" })).json.order;
await call("POST", `/api/reborn/pos/orders/${bill.id}/member`, { memberCode: member.referral_code });
const topUp = { cash: 50000000, credit: 25000000 };

const withCredits = await call("POST", `/api/reborn/pos/orders/${bill.id}/pay`, { paymentMethod: "credits", topUp });
check("a top-up cannot be paid with RP credits", withCredits.status === 400, JSON.stringify(withCredits.json));
const short = await call("POST", `/api/reborn/pos/orders/${bill.id}/pay`, { paymentMethod: "cash", cashReceived: 1000, topUp });
check("too little cash is refused", short.status === 400, JSON.stringify(short.json));

const paid = await call("POST", `/api/reborn/pos/orders/${bill.id}/pay`, { paymentMethod: "cash", payments: [{ method: "card", amount: 43000000, reference: "APP1" }, { method: "cash", amount: 7000000 }], topUp });
const row = (await db.query("SELECT status, payment_method, payment_split, total, topup_cash FROM pos_tickets WHERE id=$1", [bill.id])).rows[0];
check("an empty bill takes a top-up by card and cash", paid.status === 200 && row.status === "paid" && row.payment_method === "split" && Number(row.total) === 0 && Number(row.topup_cash) === 50000000, JSON.stringify([paid.status, paid.json?.message, row]));
const after = Number((await db.query("SELECT credits FROM users WHERE id=$1", [member.id])).rows[0].credits);
const spending = (await db.query("SELECT credit_left, full_price_only FROM member_packages WHERE ticket_id=$1", [bill.id])).rows[0];
check("the member gets the RP credits and the spending credit", after - before === 50000000 && Number(spending?.credit_left) === 25000000 && spending.full_price_only === true, JSON.stringify([after - before, spending]));
const income = (await db.query("SELECT count(*)::int n FROM ledger_entries WHERE ref_type='pos_order' AND ref_id=$1", [String(bill.id)])).rows[0].n;
check("no sales income is booked", income === 0, String(income));

const bill2 = (await call("POST", "/api/reborn/pos/orders", { tableNumber: "TOP2" })).json.order;
await call("POST", `/api/reborn/pos/orders/${bill2.id}/member`, { memberCode: member.referral_code });
const card = await call("POST", `/api/reborn/pos/orders/${bill2.id}/pay`, { paymentMethod: "card", topUp: { cash: 10000000, credit: 1000000 } });
const row2 = (await db.query("SELECT status, payment_method, topup_cash FROM pos_tickets WHERE id=$1", [bill2.id])).rows[0];
check("an empty bill takes a top-up by card alone", card.status === 200 && row2.payment_method === "card" && Number(row2.topup_cash) === 10000000, JSON.stringify([card.status, card.json?.message, row2]));

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASS");
process.exit(failures ? 1 : 0);
