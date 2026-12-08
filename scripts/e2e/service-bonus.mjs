// The service fee bonus in Payroll: late and MC days come off a person's share, an approved one does not, and the bonus is booked on the payslip. Run against the local test server (see README.md).
import pg from "pg";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3999";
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
const db = new pg.Client({ connectionString: process.env.E2E_PG || "postgres://postgres:pw@127.0.0.1:54329/reborn" }); await db.connect();
const tag = Date.now().toString(36);

const admin = makeClient();
await admin("POST", "/api/auth/login", { email: "admin@test.local", password: "Passw0rd!" });
const company = (await db.query("SELECT id FROM bridge_companies WHERE slug=$1", ["reborn-wave-group"])).rows[0];
const email = `bonus${tag}@test.local`;
await makeClient()("POST", "/api/auth/register", { email, password: "Passw0rd!", firstName: "Bonus", lastName: "Staff", phoneNumber: `0819${Date.now()}`.slice(0, 12), dateOfBirth: "1995-01-01", gender: "male" });
await db.query("UPDATE users SET role='staff' WHERE email=$1", [email]);
const worker = (await db.query("SELECT id FROM users WHERE email=$1", [email])).rows[0].id;
await db.query("INSERT INTO bridge_company_members (company_id, user_id, role) VALUES ($1,$2,'staff') ON CONFLICT (company_id, user_id) DO UPDATE SET role='staff'", [company.id, worker]);
await admin("POST", "/api/reborn/admin/payroll/profile", { userId: worker, payType: "salary", baseSalary: 2600000, statutoryOn: false });

const month = "2026-10";
const rowOf = async () => { const { json } = await admin("GET", `/api/reborn/admin/payroll?month=${month}`); return { ...json, row: json.staff.find((x) => x.user_id === worker) }; };
await db.query("INSERT INTO pos_tickets (company_id, order_no, status, subtotal, total, paid_at) VALUES ($1,$2,'paid',50000000,50000000,'2026-10-10 12:00:00'), ($1,$3,'paid',50000000,50000000,'2026-10-11 12:00:00')", [company.id, `B${tag}`, `C${tag}`]);
// 10:00 shift in Batam (UTC+7); the check-in at 04:05 UTC is 11:05 there: 65 minutes late = 2 hours.
await db.query("INSERT INTO worker_shifts (company_id, user_id, shift_date, start_time, end_time) VALUES ($1,$2,'2026-10-03','10:00','18:00')", [company.id, worker]);
await db.query("INSERT INTO staff_attendance (company_id, user_id, work_date, check_in_at, check_out_at) VALUES ($1,$2,'2026-10-03','2026-10-03 04:05:00','2026-10-03 11:00:00')", [company.id, worker]);
await db.query("INSERT INTO leave_requests (company_id, user_id, type, start_date, end_date, reason, status, paid) VALUES ($1,$2,'mc','2026-10-12','2026-10-12','test','approved',true)", [company.id, worker]);

let data = await rowOf();
let bonus = data.row.bonus;
check("the pool is 5% of the revenue", data.bonusPool.pool === 5000000, JSON.stringify(data.bonusPool));
check("65 minutes late counts as 2 hours of pay", bonus.items.find((x) => x.kind === "late")?.amount === 25000, JSON.stringify(bonus));
check("one MC day takes one day of pay", bonus.items.find((x) => x.kind === "day")?.amount === 100000, JSON.stringify(bonus));
check("the share less the deductions is added to the gross", bonus.amount === bonus.share - 125000 && data.row.total === 2600000 + bonus.amount, JSON.stringify([bonus, data.row.total]));

const late = bonus.items.find((x) => x.kind === "late");
await admin("PUT", "/api/reborn/admin/payroll/bonus", { change: "excuse", key: late.key, on: true });
bonus = (await rowOf()).row.bonus;
check("an approved late takes nothing off", bonus.deduction === 100000, JSON.stringify(bonus));

await admin("PUT", "/api/reborn/admin/payroll/bonus", { change: "forfeit", userId: worker, month, on: true });
check("a removed bonus is zero", (await rowOf()).row.bonus.amount === 0);
await admin("PUT", "/api/reborn/admin/payroll/bonus", { change: "forfeit", userId: worker, month, on: false });

const row = (await rowOf()).row;
const paid = await admin("POST", "/api/reborn/admin/payroll/pay", { userId: worker, name: "Bonus Staff", month, amount: row.total, basic: row.basic, commission: 0, overtime: 0, bonus: row.bonus.amount });
const slip = (await db.query("SELECT data FROM payslips WHERE user_id=$1 AND month=$2", [worker, month])).rows[0];
const slipData = typeof slip?.data === "string" ? JSON.parse(slip.data) : slip?.data;
check("the payslip shows the bonus on its own line", paid.status === 200 && slipData?.serviceBonus === row.bonus.amount, JSON.stringify([paid.status, slipData]));

await db.end();
console.log(failures ? `${failures} FAILED` : "ALL PASS");
process.exit(failures ? 1 : 0);
