// Claim-later QR: an item with the tick prints one QR per unit sold; a scan hands the item over once; a refund cancels what is unused. Run against the local test server (see README.md).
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
await call("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const tag = Date.now().toString(36);
const voucher = (await call("POST", "/api/reborn/admin/pos/products", { name: `Claim Drink ${tag}`, category: "Beer", price: 50000, cost: 10000, stock: 100, claimQr: true })).json;
const plain = (await call("POST", "/api/reborn/admin/pos/products", { name: `Plain Snack ${tag}`, category: "Food", price: 20000, cost: 5000, stock: 100 })).json;
check("the tick is saved on the item", voucher.claimQr === true && plain.claimQr === false, JSON.stringify([voucher.claimQr, plain.claimQr]));

const sale = await call("POST", "/api/reborn/pos/sale", { items: [{ productId: voucher.id, qty: 2 }, { productId: plain.id, qty: 3 }], paymentMethod: "cash", cashReceived: 500000 });
const orderId = sale.json?.order?.id;
let r = await call("GET", `/api/reborn/pos/orders/${orderId}/claims`);
check("two units sold = two QRs, none for the plain item", r.status === 200 && r.json.claims.length === 2 && r.json.claims.every((c) => c.productName === voucher.name && c.status === "open"), JSON.stringify(r));
const [first, second] = r.json.claims;
check("each QR is a link with its own code", /\/claim\?c=[\w-]{12}/.test(first.qr) && first.qr !== second.qr, JSON.stringify(r.json.claims));
r = await call("GET", `/api/reborn/pos/orders/${orderId}/claims`);
check("asking again does not make more QRs", r.json.claims.length === 2, JSON.stringify(r.json));

r = await call("POST", "/api/reborn/pos/claims/lookup", { code: first.qr });
check("a scanned link is looked up", r.status === 200 && r.json.claim.status === "open" && r.json.claim.productName === voucher.name, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/claims/lookup", { code: "not-a-real-code" });
check("an unknown code is refused", r.status === 404, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/claims/claim", { code: first.qr });
check("the first scan hands the item over", r.status === 200 && r.json.claim.status === "claimed" && !!r.json.claim.claimedByName, JSON.stringify(r));
r = await call("POST", "/api/reborn/pos/claims/claim", { code: first.qr });
check("the same QR cannot be used twice", r.status === 400 && r.json.claim.status === "claimed", JSON.stringify(r));
const both = await Promise.all([call("POST", "/api/reborn/pos/claims/claim", { code: second.qr }), call("POST", "/api/reborn/pos/claims/claim", { code: second.qr })]);
check("two scans at the same moment: only one wins", both.filter((x) => x.status === 200).length === 1 && both.filter((x) => x.status === 400).length === 1, JSON.stringify(both));

const sale2 = await call("POST", "/api/reborn/pos/sale", { items: [{ productId: voucher.id, qty: 1 }], paymentMethod: "cash", cashReceived: 100000 });
const order2 = sale2.json.order.id;
r = await call("POST", `/api/reborn/pos/orders/${order2}/refund`, { reason: "test" });
const after = await call("GET", `/api/reborn/pos/orders/${order2}/claims`);
check("a refund cancels the unused QR", r.status === 200 && after.json.claims.length === 0, JSON.stringify([r.status, after.json]));
const code2 = (await db.query("SELECT code FROM item_claims WHERE ticket_id=$1", [order2])).rows[0].code;
r = await call("POST", "/api/reborn/pos/claims/claim", { code: code2 });
check("a cancelled QR cannot be claimed", r.status === 400 && r.json.claim.status === "void", JSON.stringify(r));

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
