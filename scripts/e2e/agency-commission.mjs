import pg from "pg";
const BASE = "http://127.0.0.1:3999";
let failures = 0;
const makeClient = () => {
  let cookie = "";
  return async (method, path, body) => {
    const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const set = res.headers.getSetCookie?.() || []; if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json };
  };
};
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  → " + extra)); if (!ok) failures++; };
const db = new pg.Client({ connectionString: "postgres://postgres:pw@127.0.0.1:54329/reborn" }); await db.connect();
const tag = Date.now().toString(36);

const admin = makeClient();
await admin("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const staffEmail = `cash${tag}@test.local`;
const staff = makeClient();
await staff("POST", "/api/auth/register", { email: staffEmail, password: "Passw0rd!", firstName: "Cash", lastName: "Ier", phoneNumber: "0815" + tag.replace(/\D/g, "").padEnd(7, "4").slice(0, 7), dateOfBirth: "1995-01-01", gender: "female" });
await db.query("UPDATE users SET role='staff' WHERE email=$1", [staffEmail]);
await staff("POST", "/api/auth/login", { email: staffEmail, password: "Passw0rd!" });

const beer = (await admin("POST", "/api/reborn/admin/pos/products", { name: "Com Beer " + tag, category: "Beer", price: 100000, cost: 40000, stock: 50 })).json;
const promo = (await admin("POST", "/api/reborn/admin/pos/products", { name: "No Com " + tag, category: "Beer", price: 50000, cost: 10000, stock: 50, salesCommissionOk: false })).json;
const staffId = (await db.query("SELECT id FROM users WHERE email=$1", [staffEmail])).rows[0].id;

let r = await staff("PUT", "/api/reborn/admin/agency-rates", { agencyPercent: 50, bringerPercent: 50 });
check("a cashier cannot change the agency rates", r.status === 403 || r.status === 401, r.status);
r = await admin("PUT", "/api/reborn/admin/agency-rates", { agencyPercent: 15, bringerPercent: 5 });
check("the admin saves 15% and 5%", r.status === 200 && r.json.bringerPercent === 5, JSON.stringify(r.json));

const order = (await admin("POST", "/api/reborn/pos/orders", { tableNumber: "A" + tag.slice(-3) })).json.order;
await admin("POST", `/api/reborn/pos/orders/${order.id}/items`, { items: [{ productId: beer.id, qty: 2 }, { productId: promo.id, qty: 1 }] });
r = await staff("POST", `/api/reborn/pos/orders/${order.id}/pay`, { paymentMethod: "cash", cashReceived: 900000, commission: { payee: "Travel", kind: "percent", value: 15, bringerId: staffId } });
check("the bill is paid", r.status === 200, JSON.stringify(r.json));
const bill = (await db.query("SELECT commission_base, commission_amount, bringer_id, bringer_amount FROM pos_tickets WHERE id=$1", [order.id])).rows[0];
check("the base leaves out the no-commission item", Number(bill.commission_base) === 200000, JSON.stringify(bill));
check("the agency gets 15% and the bringer 5%", Number(bill.commission_amount) === 30000 && Number(bill.bringer_amount) === 10000 && bill.bringer_id === staffId, JSON.stringify(bill));
r = await staff("GET", "/api/reborn/staff/my-target");
check("the staff member sees the 5% in My target", r.status === 200 && r.json.commission.bringerCommission === 10000, JSON.stringify(r.json?.commission || r.json));
check("My target answers with the service bonus field", "bonus" in r.json, Object.keys(r.json).join());

r = await admin("POST", `/api/reborn/admin/accounting/orders/${order.id}/commission`, { payee: "Travel", kind: "percent", value: 15, bringerId: "" });
const after = (await db.query("SELECT bringer_amount FROM pos_tickets WHERE id=$1", [order.id])).rows[0];
const open = (await db.query("SELECT count(*)::int n FROM staff_item_commissions WHERE ticket_id=$1 AND voided_at IS NULL", [order.id])).rows[0];
check("the admin can take the bringer off a paid sale", r.status === 200 && Number(after.bringer_amount) === 0 && open.n === 0, JSON.stringify({ after, open }));

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
