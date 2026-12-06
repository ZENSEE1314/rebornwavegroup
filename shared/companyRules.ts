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

const RULES = {
  en: { heading: "Company rules", items: [
    "Working hours: arrive on time for every shift, clock in and out yourself, stay until the shift ends, and tell the manager before you are late or absent.",
    "Follow orders: follow the instructions of the manager and supervisors at once and politely.",
    "Service standard: greet every customer, serve quickly and politely, keep your work area clean, and follow the Company's service steps.",
    "Appearance: wear the uniform if one is given and keep yourself clean and tidy.",
    "Honesty: handle cash, stock and bills exactly; give no free items or discounts without approval; never take the Company's property.",
    "Conduct: do not come to work drunk or under drugs, and no fighting, harassment or rude behaviour towards customers or colleagues.",
    "Phone: no personal phone use while serving customers.",
    "Report: tell the manager at once about any problem, damage, complaint or lost item.",
  ] },
  zh: { heading: "公司规定", items: [
    "工作时间：每个班次准时到岗，自行打卡上下班，班次结束后才可离开，迟到或缺勤前须先通知经理。",
    "服从安排：立即并礼貌地服从经理和主管的指示。",
    "服务标准：问候每位顾客，快速礼貌地服务，保持工作区域整洁，并遵守公司的服务流程。",
    "仪容：如配发制服须穿着，并保持个人整洁。",
    "诚信：准确处理现金、库存和账单；未经批准不得赠送商品或给予折扣；不得拿走公司财物。",
    "行为：不得酒后或吸毒后上班，不得打架、骚扰或对顾客和同事言行粗鲁。",
    "手机：为顾客服务时不得使用个人手机。",
    "报告：任何问题、损坏、投诉或遗失物品须立即告知经理。",
  ] },
  id: { heading: "Aturan Perusahaan", items: [
    "Jam kerja: datang tepat waktu setiap shift, absen masuk dan pulang sendiri, tetap bekerja sampai shift selesai, dan beri tahu manajer sebelum terlambat atau tidak masuk.",
    "Mengikuti perintah: ikuti arahan manajer dan supervisor segera dan dengan sopan.",
    "Standar layanan: sapa setiap pelanggan, layani dengan cepat dan sopan, jaga area kerja tetap bersih, dan ikuti langkah layanan Perusahaan.",
    "Penampilan: kenakan seragam bila diberikan dan jaga diri tetap bersih dan rapi.",
    "Kejujuran: tangani uang, stok, dan tagihan dengan tepat; tidak memberi barang gratis atau diskon tanpa persetujuan; jangan mengambil milik Perusahaan.",
    "Sikap: tidak datang bekerja dalam keadaan mabuk atau di bawah pengaruh narkoba, serta tidak berkelahi, melecehkan, atau berperilaku kasar kepada pelanggan atau rekan kerja.",
    "Ponsel: tidak memakai ponsel pribadi saat melayani pelanggan.",
    "Melapor: segera beri tahu manajer tentang masalah, kerusakan, keluhan, atau barang hilang.",
  ] },
} as const;

// The rules every staff member agrees to, as one clause with a line for each (the admin's own rules go in "Extra terms").
export const rulesClause = (lang: ContractLang) => ({ heading: RULES[lang].heading, body: RULES[lang].items.map((line) => `- ${line}`).join("\n") });

export const breachClause = (lang: ContractLang, law: string) => ({ heading: T[lang].breach, body: T[lang].breachBody.split("{law}").join(law) });

// Only while the staff member is on probation.
export const probationLeaveClause = (lang: ContractLang, law: string, probationMonths: number | undefined) =>
  probationMonths && probationMonths > 0 ? { heading: T[lang].leave, body: T[lang].leaveBody.split("{law}").join(law) } : null;
