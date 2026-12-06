// What the contract / letter of appointment says about pay and about the person: Sales and PR have no basic salary (their pay is target-based),
// and the admin can write the person's real name, ID number and address into the letter.
import type { ContractLang } from "./staffContract";

export type PayBasis = "" | "basic" | "target";

// Jobs whose pay is target-based by default ("" = decided by the job; the admin can force either way in the form).
const TARGET_PAY_JOB = /sales|\bPR\b|公关|销售|penjualan/i;

export const cleanPayBasis = (value: unknown): PayBasis => (value === "basic" || value === "target" ? value : "");
export const usesTargetPay = (payBasis: string | undefined, jobTitle: string | undefined): boolean =>
  payBasis === "target" || (payBasis !== "basic" && TARGET_PAY_JOB.test(jobTitle || ""));

/** The name written in the letter: the real name the admin typed, else the staff member's name. */
export const staffDisplayName = (f: { legalName?: string; staffName: string }): string => f.legalName?.trim() || f.staffName;

const T = {
  en: {
    pay: "Remuneration",
    target: "The Employee has no basic salary. The Employee's pay is target-based: it depends on the monthly sales target set by the Company{target}.",
    targetNow: " (currently {amount})",
    targetSalary: " A target salary of {amount} per month is paid when the monthly target is reached.",
    details: "Employee details", name: "Name", id: "ID number", address: "Address",
  },
  zh: {
    pay: "薪酬",
    target: "员工没有基本工资。员工的薪酬以目标为基础：取决于公司设定的每月销售目标{target}。",
    targetNow: "（目前为 {amount}）",
    targetSalary: " 达到每月目标时，每月支付目标薪资 {amount}。",
    details: "员工资料", name: "姓名", id: "证件号码", address: "地址",
  },
  id: {
    pay: "Remunerasi",
    target: "Karyawan tidak memiliki gaji pokok. Penghasilan Karyawan berbasis target: bergantung pada target penjualan bulanan yang ditetapkan Perusahaan{target}.",
    targetNow: " (saat ini {amount})",
    targetSalary: " Gaji target sebesar {amount} per bulan dibayarkan bila target bulanan tercapai.",
    details: "Data karyawan", name: "Nama", id: "Nomor identitas", address: "Alamat",
  },
} as const;

const fill = (text: string, values: Record<string, string>) => Object.keys(values).reduce((out, key) => out.split(`{${key}}`).join(values[key]), text);

// The pay clause of a target-based job. `salesTarget` / `targetSalary` are already formatted money, or "" when there is none.
export function targetPayClause(lang: ContractLang, f: { salesTarget?: string; targetSalary?: string }): { heading: string; body: string } {
  const t = T[lang];
  const target = f.salesTarget ? fill(t.targetNow, { amount: f.salesTarget }) : "";
  const body = fill(t.target, { target }) + (f.targetSalary ? fill(t.targetSalary, { amount: f.targetSalary }) : "");
  return { heading: t.pay, body };
}

// The real name, ID number and address the admin filled in; null when none of them is given.
export function employeeDetailsClause(lang: ContractLang, f: { legalName?: string; staffName: string; idNumber?: string; address?: string }): { heading: string; body: string } | null {
  const t = T[lang];
  const idNumber = f.idNumber?.trim();
  const address = f.address?.trim();
  if (!f.legalName?.trim() && !idNumber && !address) return null;
  const lines = [`${t.name}: ${staffDisplayName(f)}`];
  if (idNumber) lines.push(`${t.id}: ${idNumber}`);
  if (address) lines.push(`${t.address}: ${address}`);
  return { heading: t.details, body: lines.join("\n") };
}
