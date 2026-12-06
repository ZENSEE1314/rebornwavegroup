// The letter of appointment (Admin › Payroll › Contract › "Letter of appointment"): the same payroll profile and signing flow as the employment
// contract, but written as an appointment letter and with the statutory points of the company's country (Singapore, Indonesia, Malaysia, else a
// general wording), in the language chosen (the staff member's own language by default). A general template: have a lawyer check it for the country.
import { countryOf } from "./countries";
import { probationClause } from "./probation";
import { employeeDetailsClause, staffDisplayName, targetPayClause, usesTargetPay } from "./payBasis";
import { breachClause, confidentialityClause, probationLeaveClause, serviceBonusClause, responsibilityClause, rulesClause } from "./companyRules";
import type { ContractFields, ContractLang, ContractText } from "./staffContract";

// The letter's own language for a country: Indonesia writes in Bahasa Indonesia, the Chinese-speaking places in 中文, everywhere else in English.
const COUNTRY_LANG: Record<string, ContractLang> = { ID: "id", CN: "zh", TW: "zh", HK: "zh" };
export const languageOfCountry = (countryCode: string): ContractLang => COUNTRY_LANG[countryOf(countryCode).code] || "en";

export type ContractKind = "contract" | "appointment";
export const asContractKind = (value: unknown): ContractKind => (value === "appointment" ? "appointment" : "contract");

type Words = { en: string; zh: string; id: string };

interface CountryRules {
  law: Words;           // "the law that governs the letter", as a phrase
  statutory: Words;     // the contributions the pay is cut for
  extra?: Words;        // one more country clause (holiday allowance, key terms)
  extraHeading?: Words;
}

const RULES: Record<string, CountryRules> = {
  SG: {
    law: { en: "the laws of Singapore, including the Employment Act", zh: "新加坡法律（包括《雇佣法》）", id: "hukum Singapura, termasuk Employment Act" },
    statutory: { en: "Central Provident Fund (CPF) contributions are made for the Employee as required by law, for Singapore Citizens and Permanent Residents, at the rates that apply to the Employee's age and residency. The Employee's share is withheld from the pay.", zh: "按法律规定，新加坡公民和永久居民的中央公积金（CPF）按员工年龄和居民身份适用的比率缴纳，员工应缴部分从薪资中代扣。", id: "Iuran Central Provident Fund (CPF) dibayarkan sesuai hukum untuk Warga Negara dan Penduduk Tetap Singapura, dengan tarif sesuai usia dan status Karyawan. Bagian Karyawan dipotong dari gaji." },
    extraHeading: { en: "Key employment terms", zh: "主要雇佣条款", id: "Ketentuan kerja utama" },
    extra: { en: "This letter, with the Company's staff rules, sets out the key terms of the Employee's employment, including pay, working hours, leave and notice.", zh: "本信函连同公司员工规章，列明员工雇佣的主要条款，包括薪资、工作时间、假期和通知期。", id: "Surat ini, bersama peraturan staf Perusahaan, memuat ketentuan kerja utama Karyawan, termasuk gaji, jam kerja, cuti, dan masa pemberitahuan." },
  },
  ID: {
    law: { en: "the laws of the Republic of Indonesia on manpower (labour)", zh: "印度尼西亚共和国劳动法律", id: "hukum Republik Indonesia tentang ketenagakerjaan" },
    statutory: { en: "The Company registers the Employee for BPJS Ketenagakerjaan and BPJS Kesehatan as required by law. The Employee's share of the contributions is withheld from the pay.", zh: "公司按法律规定为员工登记 BPJS Ketenagakerjaan 和 BPJS Kesehatan，员工应缴部分从薪资中代扣。", id: "Perusahaan mendaftarkan Karyawan pada BPJS Ketenagakerjaan dan BPJS Kesehatan sesuai hukum. Bagian iuran Karyawan dipotong dari gaji." },
    extraHeading: { en: "Religious holiday allowance (THR)", zh: "节日津贴（THR）", id: "Tunjangan Hari Raya (THR)" },
    extra: { en: "A religious holiday allowance (THR) is paid as required by Indonesian regulation.", zh: "节日津贴（THR）按印度尼西亚法规的要求发放。", id: "Tunjangan Hari Raya (THR) dibayarkan sesuai peraturan di Indonesia." },
  },
  MY: {
    law: { en: "the laws of Malaysia, including the Employment Act 1955", zh: "马来西亚法律（包括1955年《雇佣法令》）", id: "hukum Malaysia, termasuk Employment Act 1955" },
    statutory: { en: "Contributions to the Employees Provident Fund (EPF), SOCSO and the Employment Insurance System (EIS) are made as required by law. The Employee's share is withheld from the pay.", zh: "按法律规定缴纳雇员公积金（EPF）、社会保险（SOCSO）和就业保险（EIS），员工应缴部分从薪资中代扣。", id: "Iuran Employees Provident Fund (EPF), SOCSO, dan Employment Insurance System (EIS) dibayarkan sesuai hukum. Bagian Karyawan dipotong dari gaji." },
  },
};

const GENERAL_STATUTORY: Words = {
  en: "Contributions and taxes required by the law of {country} are calculated and withheld according to the Company's payroll rules.",
  zh: "{country} 法律规定的缴费和税款，按公司的薪资规则计算并代扣。",
  id: "Iuran dan pajak yang diwajibkan hukum {country} dihitung dan dipotong sesuai aturan penggajian Perusahaan.",
};

const T = {
  en: {
    title: "Letter of Appointment",
    intro: "Dear {staff},\n\n{company} (the \"Company\") is pleased to appoint you on the following terms. The place of employment is in {country}.",
    appoint: "Appointment", appointBody: "You are appointed as {job} ({type}), starting on {start}.",
    scope: "Duties",
    paySalary: "Remuneration", paySalaryBody: "Your basic salary is {amount} per month.",
    payHourly: "Remuneration", payHourlyBody: "You are paid {amount} per hour worked, based on the recorded attendance.",
    commission: "Commission", commissionBody: "A sales commission of {pct}% of your paid sales is added to your pay.",
    statutory: "Statutory contributions",
    hours: "Working hours and leave", hoursBody: "Your working hours, rest days, public holidays and leave follow {law} and the Company's rules, which you must follow.",
    deposit: "Deposit", depositBody: "You give the Company a deposit of {amount}{note}. It covers the first month; the rest is returned when the employment ends, after any amount you owe the Company.",
    deductions: "Deductions", deductionsBody: "From the second month on, a penalty (for example for lateness or damage) may be deducted from your salary, each with its reason on the payroll.",
    conduct: "Conduct and confidentiality", conductBody: "You keep the Company's and its customers' information private and treat customers and colleagues with respect.",
    extra: "Additional terms",
    notice: "Notice and ending the employment", noticeBody: "Either side may end the employment by giving the notice required by {law}.",
    law: "Governing law", lawBody: "This letter is governed by {law}.",
    closing: "Please sign below to accept this appointment. It starts when the Company approves it.",
    types: { full_time: "full-time", part_time: "part-time", contract: "fixed-term" },
    idTypes: { full_time: "permanent", part_time: "part-time", contract: "fixed-term" },
  },
  zh: {
    title: "任命书",
    intro: "{staff} 您好：\n\n{company}（以下简称“公司”）高兴地按以下条款聘用您。工作地点在 {country}。",
    appoint: "任命", appointBody: "您被任命为 {job}（{type}），自 {start} 起生效。",
    scope: "职责",
    paySalary: "薪酬", paySalaryBody: "您的基本月薪为 {amount}。",
    payHourly: "薪酬", payHourlyBody: "您按实际出勤记录，每工作一小时获得 {amount}。",
    commission: "提成", commissionBody: "您已结账销售额的 {pct}% 将作为销售提成计入薪资。",
    statutory: "法定缴费",
    hours: "工作时间与假期", hoursBody: "您的工作时间、休息日、公共假期和请假，依照{law}及公司规定，您须遵守。",
    deposit: "押金", depositBody: "您向公司缴纳押金 {amount}{note}。押金用于覆盖第一个月；雇佣结束并结清您应付公司的款项后，余额退还。",
    deductions: "扣款", deductionsBody: "从第二个月起，罚款（如迟到或损坏物品）可从薪资中扣除，每笔均在薪资记录中注明原因。",
    conduct: "行为与保密", conductBody: "您须对公司及客户的信息保密，并礼貌对待客户和同事。",
    extra: "补充条款",
    notice: "通知期与终止雇佣", noticeBody: "任何一方均可按{law}规定的通知期限终止雇佣关系。",
    law: "适用法律", lawBody: "本信函适用{law}。",
    closing: "请在下方签名以接受此任命。本任命自公司批准之日起生效。",
    types: { full_time: "全职", part_time: "兼职", contract: "定期" },
    idTypes: { full_time: "长期", part_time: "兼职", contract: "定期" },
  },
  id: {
    title: "Surat Pengangkatan",
    intro: "Yth. {staff},\n\n{company} (\"Perusahaan\") dengan senang hati mengangkat Anda dengan ketentuan berikut. Tempat kerja berada di {country}.",
    appoint: "Pengangkatan", appointBody: "Anda diangkat sebagai {job} ({type}), mulai {start}.",
    scope: "Tugas",
    paySalary: "Remunerasi", paySalaryBody: "Gaji pokok Anda sebesar {amount} per bulan.",
    payHourly: "Remunerasi", payHourlyBody: "Anda menerima {amount} per jam kerja, berdasarkan absensi yang tercatat.",
    commission: "Komisi", commissionBody: "Komisi penjualan sebesar {pct}% dari penjualan Anda yang telah dibayar ditambahkan ke gaji.",
    statutory: "Iuran wajib",
    hours: "Jam kerja dan cuti", hoursBody: "Jam kerja, hari istirahat, hari libur resmi, dan cuti Anda mengikuti {law} serta aturan Perusahaan yang wajib Anda patuhi.",
    deposit: "Deposit", depositBody: "Anda menyerahkan deposit sebesar {amount}{note} kepada Perusahaan. Deposit menutupi bulan pertama; sisanya dikembalikan saat hubungan kerja berakhir, setelah kewajiban Anda kepada Perusahaan.",
    deductions: "Potongan", deductionsBody: "Mulai bulan kedua, denda (misalnya karena terlambat atau kerusakan) dapat dipotong dari gaji, masing-masing dengan alasannya pada penggajian.",
    conduct: "Sikap kerja dan kerahasiaan", conductBody: "Anda menjaga kerahasiaan informasi Perusahaan dan pelanggan serta bersikap hormat kepada pelanggan dan rekan kerja.",
    extra: "Ketentuan tambahan",
    notice: "Pemberitahuan dan berakhirnya hubungan kerja", noticeBody: "Salah satu pihak dapat mengakhiri hubungan kerja dengan pemberitahuan sesuai {law}.",
    law: "Hukum yang berlaku", lawBody: "Surat ini tunduk pada {law}.",
    closing: "Silakan tanda tangan di bawah untuk menerima pengangkatan ini. Berlaku setelah disetujui Perusahaan.",
    types: { full_time: "penuh waktu", part_time: "paruh waktu", contract: "waktu tertentu" },
    idTypes: { full_time: "tetap", part_time: "paruh waktu", contract: "waktu tertentu (PKWT)" },
  },
} as const;

const fill = (text: string, values: Record<string, string | number>) => Object.keys(values).reduce((out, key) => out.split(`{${key}}`).join(String(values[key])), text);

// "the law that applies" as a phrase for the country: the clauses of the contract and the letter say they follow it.
export function lawPhrase(lang: ContractLang, countryCode: string): string {
  const country = countryOf(countryCode);
  const rules = RULES[country.code];
  if (rules) return rules.law[lang];
  const name = country.name[lang];
  return { en: `the labour law of ${name}`, zh: `${name}的劳动法律`, id: `hukum ketenagakerjaan ${name}` }[lang];
}

export function buildAppointmentText(lang: ContractLang, f: ContractFields, countryCode: string): ContractText {
  const t = T[lang];
  const country = countryOf(countryCode);
  const countryName = country.name[lang];
  const rules = RULES[country.code];
  const law = lawPhrase(lang, countryCode);
  const typeWords = country.code === "ID" ? t.idTypes : t.types;
  const type = (typeWords as Record<string, string>)[f.employmentType] || typeWords.full_time;
  const clauses: { heading: string; body: string }[] = [];
  const details = employeeDetailsClause(lang, f);
  if (details) clauses.push(details);
  clauses.push({ heading: t.appoint, body: fill(t.appointBody, { job: f.jobTitle || "—", type, start: f.startDate || "—" }) });
  const probation = probationClause(lang, f);
  if (probation) clauses.push(probation);
  const probationLeave = probationLeaveClause(lang, law, f.probationMonths);
  if (probationLeave) clauses.push(probationLeave);
  if (f.jobScope?.trim()) clauses.push({ heading: t.scope, body: f.jobScope.trim() });
  if (usesTargetPay(f.payBasis, f.jobTitle)) clauses.push(targetPayClause(lang, f));
  else if (f.payType === "hourly") clauses.push({ heading: t.payHourly, body: fill(t.payHourlyBody, { amount: f.hourlyRate }) });
  else clauses.push({ heading: t.paySalary, body: fill(t.paySalaryBody, { amount: f.baseSalary }) });
  if (f.commissionRate > 0) clauses.push({ heading: t.commission, body: fill(t.commissionBody, { pct: f.commissionRate }) });
  clauses.push({ heading: t.statutory, body: rules ? rules.statutory[lang] : fill(GENERAL_STATUTORY[lang], { country: countryName }) });
  if (rules?.extra && rules.extraHeading) clauses.push({ heading: rules.extraHeading[lang], body: rules.extra[lang] });
  clauses.push({ heading: t.hours, body: fill(t.hoursBody, { law }) });
  if (f.deposit) clauses.push({ heading: t.deposit, body: fill(t.depositBody, { amount: f.deposit, note: f.depositNote ? ` (${f.depositNote})` : "" }) });
  clauses.push({ heading: t.deductions, body: t.deductionsBody });
  clauses.push({ heading: t.conduct, body: t.conductBody });
  if (f.extraTerms.trim()) clauses.push({ heading: t.extra, body: f.extraTerms.trim() });
  clauses.push({ heading: t.notice, body: fill(t.noticeBody, { law }) });
  clauses.push(rulesClause(lang));
  clauses.push(confidentialityClause(lang));
  clauses.push(serviceBonusClause(lang));
  clauses.push(responsibilityClause(lang, law));
  clauses.push(breachClause(lang, law));
  clauses.push({ heading: t.law, body: fill(t.lawBody, { law }) });
  return { title: t.title, intro: fill(t.intro, { company: f.company, staff: staffDisplayName(f), country: countryName }), clauses, closing: t.closing };
}
