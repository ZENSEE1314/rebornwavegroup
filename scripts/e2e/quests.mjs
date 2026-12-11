// Quests: a member sends a screenshot, staff approve it once, the drink lands in the member's prizes. Run against the local test server (see README.md).
import pg from "pg";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3999";
let failures = 0;
const client = () => {
  let cookie = "";
  return async (method, path, body) => {
    const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const set = res.headers.getSetCookie?.() || []; if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json };
  };
};
const check = (name, ok, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  → " + JSON.stringify(extra).slice(0, 300))); if (!ok) failures++; };
const db = new pg.Client({ connectionString: process.env.E2E_PG || "postgres://postgres:pw@127.0.0.1:54329/reborn" }); await db.connect();
const admin = client(), member = client(), stranger = client();
await admin("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const tag = Date.now().toString(36);
await member("POST", "/api/auth/register", { email: `quest-${tag}@test.local`, password: "Passw0rd!", firstName: "Quest", lastName: "Member", phoneNumber: `0812${String(Date.now()).slice(-8)}`, dateOfBirth: "1995-01-01", gender: "female" });
await member("POST", "/api/auth/login", { email: `quest-${tag}@test.local`, password: "Passw0rd!" });
const shot = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

let r = await member("GET", "/api/reborn/quests");
check("the member sees the three quests", r.json?.quests?.map((q) => q.key).join() === "google,post,follow" && r.json.reward === "1 Ladies Drink", r);
r = await stranger("GET", "/api/reborn/quests");
check("a visitor who is not signed in is refused", r.status === 401, r);
r = await member("POST", "/api/reborn/quests/follow", {});
check("no screenshot, no claim", r.status === 400, r);
const twice = await Promise.all([member("POST", "/api/reborn/quests/follow", { proof: shot }), member("POST", "/api/reborn/quests/follow", { proof: shot })]);
check("two taps at once make one claim", twice.filter((x) => x.status === 200).length === 1 && twice.filter((x) => x.status === 409).length === 1, twice);
r = await member("GET", "/api/reborn/admin/quest-claims");
check("a member cannot see the staff list", r.status === 403, r);

r = await admin("GET", "/api/reborn/admin/quest-claims");
let claim = r.json?.find((c) => c.questKey === "follow");
check("staff see it with the screenshot and name", claim?.proof === shot && !!claim.memberName, r);
r = await admin("POST", `/api/reborn/admin/quest-claims/${claim.id}`, { approve: false, reason: "Tag 2 friends please" });
check("staff can reject", r.status === 200, r);
r = await member("GET", "/api/reborn/quests");
check("the member sees why", r.json.quests.find((q) => q.key === "follow").claim?.reason === "Tag 2 friends please", r);
r = await member("POST", "/api/reborn/quests/follow", { proof: shot });
check("a rejected quest can be sent again", r.status === 200, r);
claim = (await admin("GET", "/api/reborn/admin/quest-claims")).json.find((c) => c.questKey === "follow");
const both = await Promise.all([admin("POST", `/api/reborn/admin/quest-claims/${claim.id}`, { approve: true }), admin("POST", `/api/reborn/admin/quest-claims/${claim.id}`, { approve: true })]);
check("two approvals at once: only one counts", both.filter((x) => x.status === 200).length === 1, both);
const userId = (await db.query("SELECT id FROM users WHERE email=$1", [`quest-${tag}@test.local`])).rows[0].id;
const prizes = (await db.query("SELECT prize_label, status FROM spin_results WHERE user_id=$1", [userId])).rows;
check("exactly one drink is waiting in the member's prizes", prizes.length === 1 && prizes[0].prize_label === "1 Ladies Drink" && prizes[0].status === "unused", prizes);
r = await member("POST", "/api/reborn/quests/follow", { proof: shot });
check("an approved quest cannot be done again", r.status === 409, r);

r = await member("PUT", "/api/reborn/admin/quests", { reward: "100 drinks" });
check("a member cannot change the settings", r.status === 403, r);
r = await admin("PUT", "/api/reborn/admin/quests", { enabled: { google: false } });
check("the admin can switch the Google quest off", r.status === 200 && r.json.enabled.google === false, r);
r = await member("POST", "/api/reborn/quests/google", { proof: shot });
check("a quest that is off cannot be sent", r.status === 404, r);
await admin("PUT", "/api/reborn/admin/quests", { enabled: { google: true } });

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
