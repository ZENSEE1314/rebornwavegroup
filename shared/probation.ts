// Probation or confirmed: the clause the contract and the letter of appointment carry about whether the staff member is still on probation.
import type { ContractLang } from "./staffContract";

export const PROBATION_CHOICES = [0, 1, 2, 3, 6] as const;
export const MAX_PROBATION_MONTHS = 12;

export const cleanProbationMonths = (value: unknown): number => {
  const months = Math.floor(Number(value));
  return Number.isFinite(months) ? Math.min(MAX_PROBATION_MONTHS, Math.max(0, months)) : 0;
};

// The day the probation ends: the start date plus the months, less one day (yyyy-mm-dd), or "" without a start date.
export function probationEndDate(startDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match || months <= 0) return "";
  const end = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + months, Number(match[3]) - 1));
  return end.toISOString().slice(0, 10);
}

const T = {
  en: {
    probation: "Probation", probationBody: "The first {months} month(s) from {start} to {end} are a probation period. The Company reviews the Employee's work and confirms the Employee as a full-time staff member in writing if the review is satisfactory. During probation the notice to end the employment is the shortest the law of the country allows.",
    confirmed: "Status", confirmedBody: "The Employee is a confirmed full-time staff member and is not on probation.",
  },
  zh: {
    probation: "试用期", probationBody: "自 {start} 至 {end} 的前 {months} 个月为试用期。公司将评估员工的工作，评估满意后以书面形式确认员工为正式全职员工。试用期内终止雇佣的通知期，按所在国家法律允许的最短期限。",
    confirmed: "身份", confirmedBody: "员工为已转正的全职员工，不在试用期。",
  },
  id: {
    probation: "Masa percobaan", probationBody: "{months} bulan pertama, dari {start} sampai {end}, adalah masa percobaan. Perusahaan menilai pekerjaan Karyawan dan mengangkat Karyawan secara tertulis sebagai karyawan tetap penuh waktu jika penilaian memuaskan. Selama masa percobaan, pemberitahuan untuk mengakhiri hubungan kerja adalah yang paling singkat yang diizinkan hukum negara.",
    confirmed: "Status", confirmedBody: "Karyawan adalah karyawan tetap penuh waktu dan tidak dalam masa percobaan.",
  },
} as const;

const fill = (text: string, values: Record<string, string | number>) => Object.keys(values).reduce((out, key) => out.split(`{${key}}`).join(String(values[key])), text);

// null when there is nothing to say: no probation and the person is not a full-time employee (or `withConfirmed` is off: the plain contract only mentions a probation).
export function probationClause(lang: ContractLang, f: { probationMonths?: number; startDate: string; employmentType: string }, withConfirmed = true): { heading: string; body: string } | null {
  const t = T[lang];
  const months = cleanProbationMonths(f.probationMonths);
  if (months > 0) return { heading: t.probation, body: fill(t.probationBody, { months, start: f.startDate || "—", end: probationEndDate(f.startDate, months) || "—" }) };
  return withConfirmed && f.employmentType === "full_time" ? { heading: t.confirmed, body: t.confirmedBody } : null;
}
