// Spending eggs, pet EXP and puzzle prizes: a paid bill → egg QR → claim (once) → hatch → pieces → prize → redeem, plus refunds.
// Run against the local test server (see README.md). Set E2E_BASE / E2E_PG to use other ports than 3999 / 54329.
import pg from "pg";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3999";
const PG = process.env.E2E_PG || "postgres://postgres:pw@127.0.0.1:54329/reborn";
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
const db = new pg.Client({ connectionString: PG }); await db.connect();
const tag = Date.now().toString(36);
const digits = tag.replace(/\D/g, "").padEnd(7, "7").slice(0, 7);

const admin = makeClient();
await admin("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const register = async (label, n) => {
  const email = `${label}${tag}@test.local`.toLowerCase();
  const client = makeClient();
  await client("POST", "/api/auth/register", { email, password: "Passw0rd!", firstName: label, lastName: "Test", phoneNumber: `0818${n}${digits}`.slice(0, 12), dateOfBirth: "1995-01-01", gender: "female" });
  await client("POST", "/api/auth/login", { email, password: "Passw0rd!" });
  const user = (await db.query("SELECT id, referral_code FROM users WHERE email=$1", [email])).rows[0];
  await db.query("INSERT INTO pets (user_id, toy_id, name, type, is_active, is_egg, life_status, activated_at) VALUES ($1, 0, 'Dolu', 'virtual', true, false, 'active', now())", [user.id]);
  const pet = (await db.query("SELECT id FROM pets WHERE user_id=$1", [user.id])).rows[0];
  return { client, id: user.id, code: user.referral_code, petId: pet.id };
};
const petExp = async (m) => Number((await db.query("SELECT exp FROM pets WHERE id=$1", [m.petId])).rows[0].exp);

const alice = await register("Alice", "1");
const bob = await register("Bob", "2");
const item = (await admin("POST", "/api/reborn/admin/pos/products", { name: "Egg Item " + tag, category: "Beer", price: 50000, cost: 10000, stock: 1000 })).json;

// A bill of `qty` items for a member (or nobody), paid in cash; returns the ticket id.
const payBill = async (qty, member, table) => {
  const order = (await admin("POST", "/api/reborn/pos/orders", { tableNumber: `E${table}${tag.slice(-2)}` })).json.order;
  if (member) await admin("POST", `/api/reborn/pos/orders/${order.id}/member`, { memberCode: member.code });
  await admin("POST", `/api/reborn/pos/orders/${order.id}/items`, { items: [{ productId: item.id, qty }] });
  const paid = await admin("POST", `/api/reborn/pos/orders/${order.id}/pay`, { paymentMethod: "cash", cashReceived: 90_000_000 });
  return { id: order.id, paid };
};
const eggQr = async (id) => (await admin("POST", `/api/reborn/pos/orders/${id}/egg-qr`)).json;
const tokenOf = (qr) => new URL(qr).searchParams.get("c");

// ── settings and prizes ──
await db.query("DELETE FROM puzzle_prizes"); // earlier runs leave prizes behind
const cfgRes = await admin("GET", "/api/reborn/admin/puzzle/config");
check("the egg settings load with the agreed defaults", cfgRes.json?.config?.minSpend === 100000 && cfgRes.json.config.bronzeMax === 500000 && cfgRes.json.config.rainbowFrom === 5000000 && cfgRes.json.config.staffBills === false, JSON.stringify(cfgRes.json?.config));
const list = (await admin("GET", "/api/reborn/admin/puzzle/prizes")).json;
const furniture = list.homeItems.find((i) => i.kind === "furniture");
const deco = (await admin("POST", "/api/reborn/admin/puzzle/prizes", { tier: "bronze", name: "Free deco " + tag, emoji: "🪴", weight: 10, homeItemId: furniture.id })).json.prize;
check("a prize that is a pet-home item can be made", !!deco?.id && deco.homeItemId === furniture.id, JSON.stringify(deco));
const bad = await admin("POST", "/api/reborn/admin/puzzle/prizes", { tier: "bronze", name: "Bad", homeItemId: "nope" });
check("an unknown pet-home item is refused", bad.status === 400, String(bad.status));
const beerPrize = (await admin("POST", "/api/reborn/admin/puzzle/prizes", { tier: "silver", name: "Free beer " + tag, weight: 10, stockLimit: 1 })).json.prize;
check("a prize can have a most-wins limit", beerPrize?.stockLimit === 1, JSON.stringify(beerPrize));

// ── bills and eggs ──
const tiny = await payBill(1, alice, 1); // 50,000 < 100,000
let qr = await eggQr(tiny.id);
check("a bill under the minimum makes no egg", qr.eligible === true && qr.tier === null && qr.exp === 50, JSON.stringify(qr));
check("EXP is 1 per 1000 spent and is paid at once to the tagged member's pet", (await petExp(alice)) === 50, String(await petExp(alice)));

const small = await payBill(4, alice, 2); // 200,000 → bronze, 200 EXP
qr = await eggQr(small.id);
check("a 200k bill earns a bronze egg QR", qr.eligible && qr.tier === "bronze" && qr.exp === 200 && /\/egg\?c=/.test(qr.qr), JSON.stringify(qr));
check("asking for the QR again gives the same one", (await eggQr(small.id)).qr === qr.qr);
check("EXP is not paid twice for one bill", (await petExp(alice)) === 250, String(await petExp(alice)));

const token = tokenOf(qr.qr);
const wrong = await bob.client("POST", "/api/reborn/egg/claim", { token });
check("a member cannot claim a receipt tagged to another member", wrong.status === 403 && wrong.json?.code === "other", JSON.stringify(wrong));
const forged = await alice.client("POST", "/api/reborn/egg/claim", { token: token.replace(/.$/, token.endsWith("a") ? "b" : "a") });
check("a changed QR code is refused", forged.status === 400 && forged.json?.code === "invalid", JSON.stringify(forged));
const claim = await alice.client("POST", "/api/reborn/egg/claim", { token });
check("the tagged member claims the egg", claim.status === 200 && claim.json?.egg?.tier === "bronze", JSON.stringify(claim));
const twice = await alice.client("POST", "/api/reborn/egg/claim", { token });
check("the QR works only once", twice.status === 400 && twice.json?.code === "used", JSON.stringify(twice));
check("claiming does not pay the EXP a second time", (await petExp(alice)) === 250);
const eggRow = (await db.query("SELECT hatch_at, started_at FROM pet_eggs WHERE user_id=$1", [alice.id])).rows[0];
check("a bronze egg hatches 2 hours after it is claimed", Math.round((eggRow.hatch_at - eggRow.started_at) / 60000) === 120, JSON.stringify(eggRow));

const early = await alice.client("POST", `/api/reborn/eggs/${claim.json.egg.id}/open`);
check("an egg cannot be opened before it hatches", early.status === 400 && early.json?.code === "notReady", JSON.stringify(early));

// ── hatching (the clock is moved back in the database) ──
const hatchNow = (id) => db.query("UPDATE pet_eggs SET hatch_at = (now() at time zone 'utc') - interval '1 minute' WHERE id=$1", [id]);
await hatchNow(claim.json.egg.id);
const opened = await alice.client("POST", `/api/reborn/eggs/${claim.json.egg.id}/open`);
check("a hatched egg gives one piece of a bronze prize", opened.status === 200 && opened.json?.prize?.id === deco.id && opened.json.pieces.reduce((a, b) => a + b, 0) === 1, JSON.stringify(opened));
const again = await alice.client("POST", `/api/reborn/eggs/${claim.json.egg.id}/open`);
check("an egg opens only once", again.status === 400 && again.json?.code === "opened", JSON.stringify(again));

// Four different pieces win the prize: top the rest up straight through new eggs.
let won = opened.json.wins;
let rounds = 0;
while (!won && rounds < 80) {
  rounds++;
  const bill = await payBill(4, alice, 100 + rounds);
  const q = await eggQr(bill.id);
  const c = await alice.client("POST", "/api/reborn/egg/claim", { token: tokenOf(q.qr) });
  await hatchNow(c.json.egg.id);
  const o = await alice.client("POST", `/api/reborn/eggs/${c.json.egg.id}/open`);
  won = o.json?.wins || 0;
}
check("collecting all 4 pieces wins the prize", won === 1, `after ${rounds} more eggs`);
const win = (await db.query("SELECT status, admin_id FROM puzzle_wins WHERE user_id=$1", [alice.id])).rows[0];
check("a pet-home prize is given straight away", win?.status === "redeemed" && win.admin_id === "auto", JSON.stringify(win));
const owned = (await db.query("SELECT owned FROM pet_homes WHERE user_id=$1", [alice.id])).rows[0];
check("the item is now in the member's pet home", (owned?.owned || []).includes(furniture.id), JSON.stringify(owned));
const me = (await alice.client("GET", "/api/reborn/puzzle/me")).json;
check("the puzzle page lists the prize with its pieces", me?.prizes?.some((p) => p.id === deco.id && p.setsWon === 1), JSON.stringify(me?.prizes?.slice(0, 2)));

// ── other bill sizes ──
const silver = await payBill(15, bob, 3); // 750,000
check("a 750k bill earns a silver egg", (await eggQr(silver.id)).tier === "silver");
const gold = await payBill(30, bob, 4); // 1,500,000
check("a 1.5 million bill earns a gold egg", (await eggQr(gold.id)).tier === "gold");
const rainbow = await payBill(100, bob, 5); // 5,000,000
check("a 5 million bill earns a rainbow egg", (await eggQr(rainbow.id)).tier === "rainbow");

// ── a bill with nobody tagged goes to whoever scans first ──
const open = await payBill(4, null, 6);
const openQr = await eggQr(open.id);
const bobExp = await petExp(bob);
const first = await bob.client("POST", "/api/reborn/egg/claim", { token: tokenOf(openQr.qr) });
check("a bill with nobody tagged is claimed by whoever scans first", first.status === 200 && first.json?.egg?.tier === "bronze", JSON.stringify(first));
check("its EXP goes to the one who scanned", (await petExp(bob)) === bobExp + 200, `${bobExp} → ${await petExp(bob)}`);
const late = await alice.client("POST", "/api/reborn/egg/claim", { token: tokenOf(openQr.qr) });
check("nobody else can use it afterwards", late.status === 400 && late.json?.code === "used", JSON.stringify(late));

// ── refund ──
const refundBill = await payBill(4, bob, 7);
const refundQr = await eggQr(refundBill.id);
const expBefore = await petExp(bob);
const refund = await admin("POST", `/api/reborn/admin/accounting/orders/${refundBill.id}/refund`, { reason: "test" });
check("a bill can be refunded", refund.status === 200, JSON.stringify(refund.json));
check("a refund takes the EXP back off the pet", (await petExp(bob)) === expBefore - 200 - 0 || (await petExp(bob)) === expBefore - 200, `${expBefore} → ${await petExp(bob)}`);
const afterRefund = await bob.client("POST", "/api/reborn/egg/claim", { token: tokenOf(refundQr.qr) });
check("a refunded bill's egg can no longer be claimed", afterRefund.status === 400, JSON.stringify(afterRefund));

// ── staff-price bills ──
const staffBill = await (async () => {
  const order = (await admin("POST", "/api/reborn/pos/orders", { tableNumber: `S${tag.slice(-3)}` })).json.order;
  await admin("POST", `/api/reborn/pos/orders/${order.id}/member`, { memberCode: bob.code });
  await admin("POST", `/api/reborn/pos/orders/${order.id}/items`, { items: [{ productId: item.id, qty: 4 }] });
  const paid = await admin("POST", `/api/reborn/pos/orders/${order.id}/pay`, { paymentMethod: "cash", cashReceived: 90_000_000, staffPrice: { mode: "half", who: "staff", name: "Wati" } });
  return { id: order.id, paid };
})();
check("the staff-price bill was paid", staffBill.paid.status === 200, JSON.stringify(staffBill.paid.json).slice(0, 160));
check("a staff-price bill earns no egg by default", (await eggQr(staffBill.id)).eligible === false);

// ── admin pet management ──
const petList = (await admin("GET", "/api/reborn/admin/puzzle/pets?search=Alice")).json;
check("admin sees the pets with level and EXP", petList.pets?.some((p) => p.id === alice.petId && p.level >= 1), JSON.stringify(petList.pets?.[0]));
const setLevel = await admin("POST", `/api/reborn/admin/puzzle/pets/${alice.petId}/exp`, { level: 40 });
check("admin can set a pet to a level", setLevel.status === 200 && setLevel.json.level === 40, JSON.stringify(setLevel.json));
const ranking = (await alice.client("GET", "/api/reborn/pet-ranking")).json;
check("the ranking puts the level-40 pet first", ranking.rows?.[0]?.petId === alice.petId && ranking.rows[0].level === 40 && ranking.rows[0].isMe === true, JSON.stringify(ranking.rows?.[0]));

// ── stock-limited prize and staff redeem ──
await admin("POST", "/api/reborn/admin/puzzle/pets/" + alice.petId + "/exp", { exp: 0 });
await db.query("INSERT INTO puzzle_pieces (user_id, prize_id, p1, p2, p3, p4) VALUES ($1, $2, 1, 1, 1, 0) ON CONFLICT (user_id, prize_id) DO UPDATE SET p1=1, p2=1, p3=1, p4=0", [bob.id, beerPrize.id]);
const sBill = await payBill(15, bob, 8);
const sc = await bob.client("POST", "/api/reborn/egg/claim", { token: tokenOf((await eggQr(sBill.id)).qr) });
await hatchNow(sc.json.egg.id);
let sOpen = { json: {} };
for (let i = 0; i < 20 && !sOpen.json?.wins; i++) {
  sOpen = await bob.client("POST", `/api/reborn/eggs/${sc.json.egg.id}/open`);
  if (sOpen.json?.wins) break;
  if (sOpen.status !== 200) break;
  const b = await payBill(15, bob, 200 + i);
  const c2 = await bob.client("POST", "/api/reborn/egg/claim", { token: tokenOf((await eggQr(b.id)).qr) });
  sc.json.egg.id = c2.json.egg.id; await hatchNow(c2.json.egg.id);
}
check("a limited prize can be won", sOpen.json?.wins === 1, JSON.stringify(sOpen));
const pending = (await admin("GET", "/api/reborn/admin/puzzle/wins?status=pending")).json;
const bobWin = pending.wins?.find((w) => w.name === beerPrize.name);
check("a won physical prize waits for staff", !!bobWin, JSON.stringify(pending).slice(0, 200));
const redeem = await admin("POST", `/api/reborn/admin/puzzle/wins/${bobWin?.id}/redeem`);
check("staff can hand it over", redeem.status === 200, JSON.stringify(redeem.json));
const redeemAgain = await admin("POST", `/api/reborn/admin/puzzle/wins/${bobWin?.id}/redeem`);
check("a prize cannot be handed over twice", redeemAgain.status === 400, String(redeemAgain.status));
const afterLimit = (await db.query("SELECT won_count FROM puzzle_prizes WHERE id=$1", [beerPrize.id])).rows[0];
check("the prize counts its wins towards the limit", afterLimit.won_count === 1, JSON.stringify(afterLimit));

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASSED"); process.exit(failures ? 1 : 0);
