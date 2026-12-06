// Two clauses the admin asked every contract and letter of appointment to carry: the Company may end the employment without notice when its rules
// are not followed, and during probation MC and other leave are unpaid. Both are "in line with the law of the company's country".
import type { ContractLang } from "./staffContract";

const T = {
  en: {
    breach: "Breach of company rules", breachBody: "If the Employee does not follow the Company's rules, the Company may end the employment at any time without notice, in line with {law}.",
    leave: "Leave during probation", leaveBody: "During probation, medical leave (MC) and any other leave taken by the Employee are unpaid, in line with {law}.",
  },
  zh: {
    breach: "违反公司规定", breachBody: "如员工不遵守公司规定，公司可随时终止雇佣而无需提前通知，并依照{law}办理。",
    leave: "试用期内的假期", leaveBody: "试用期内，员工的病假（MC）和其他任何假期均为无薪假，并依照{law}办理。",
  },
  id: {
    breach: "Pelanggaran aturan Perusahaan", breachBody: "Jika Karyawan tidak mematuhi aturan Perusahaan, Perusahaan dapat mengakhiri hubungan kerja kapan saja tanpa pemberitahuan, sesuai {law}.",
    leave: "Cuti selama masa percobaan", leaveBody: "Selama masa percobaan, cuti sakit (MC) dan cuti lainnya yang diambil Karyawan tidak dibayar, sesuai {law}.",
  },
} as const;

export const breachClause = (lang: ContractLang, law: string) => ({ heading: T[lang].breach, body: T[lang].breachBody.split("{law}").join(law) });

// Only while the staff member is on probation.
export const probationLeaveClause = (lang: ContractLang, law: string, probationMonths: number | undefined) =>
  probationMonths && probationMonths > 0 ? { heading: T[lang].leave, body: T[lang].leaveBody.split("{law}").join(law) } : null;
