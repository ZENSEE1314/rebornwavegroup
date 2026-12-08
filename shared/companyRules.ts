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

const RESPONSIBILITY = {
  en: { heading: "Personal information and personal responsibility", body: "The Employee confirms that all personal information and documents given to the Company are true, including the name, age and identity document. If any of it is false or forged (for example a fake ID, name or age), or if the Employee uses drugs, commits any crime, has debts, or takes part in vice or illegal activities or services, the Employee alone is responsible. The Company is not responsible and bears no consequence for these matters, and may end the employment at once without notice, in line with {law}." },
  zh: { heading: "个人资料与个人责任", body: "员工确认提供给公司的所有个人资料和证件均真实，包括姓名、年龄和身份证件。如其中任何内容虚假或伪造（例如假身份证、假姓名或假年龄），或员工吸毒、犯罪、负有债务，或参与恶习或非法活动或服务，均由员工本人承担全部责任。公司对这些事项不承担任何责任和后果，并可依照{law}随时终止雇佣而无需通知。" },
  id: { heading: "Data pribadi dan tanggung jawab pribadi", body: "Karyawan menyatakan bahwa semua data pribadi dan dokumen yang diberikan kepada Perusahaan adalah benar, termasuk nama, usia, dan dokumen identitas. Jika ada yang palsu atau dipalsukan (misalnya KTP, nama, atau usia palsu), atau jika Karyawan memakai narkoba, melakukan tindak pidana, memiliki utang, atau terlibat dalam kegiatan atau layanan maksiat atau ilegal, maka Karyawan sendiri yang bertanggung jawab. Perusahaan tidak bertanggung jawab dan tidak menanggung akibat apa pun atas hal-hal tersebut, dan dapat mengakhiri hubungan kerja seketika tanpa pemberitahuan, sesuai {law}." },
} as const;

// False personal details, drugs, crime, debt or vice: the Company bears none of it.
export const responsibilityClause = (lang: ContractLang, law: string) => ({ heading: RESPONSIBILITY[lang].heading, body: RESPONSIBILITY[lang].body.split("{law}").join(law) });

const CONFIDENTIAL = {
  en: { heading: "Confidentiality", body: "The Employee must not tell, copy, post or sell any information of the Company to anyone outside the Company, during the employment and after it ends. This covers customer and member details, prices and costs, sales figures, suppliers, staff pay, recipes and methods, passwords, cameras and security arrangements, and anything the Company says is private. A leak is a serious breach: the Company may end the employment at once without notice and claim back any loss it causes." },
  zh: { heading: "保密", body: "员工在受雇期间及离职后，不得向公司以外的任何人透露、复制、发布或出售公司的任何信息，包括顾客和会员资料、价格和成本、销售数字、供应商、员工薪酬、配方和做法、密码、监控和安保安排，以及公司指明为保密的一切内容。泄露属于严重违规：公司可随时终止雇佣而无需通知，并可追讨由此造成的损失。" },
  id: { heading: "Kerahasiaan", body: "Karyawan tidak boleh memberitahukan, menyalin, mengunggah, atau menjual informasi apa pun milik Perusahaan kepada pihak di luar Perusahaan, selama bekerja maupun setelah berhenti. Ini mencakup data pelanggan dan member, harga dan biaya, angka penjualan, pemasok, gaji staf, resep dan cara kerja, kata sandi, kamera dan pengaturan keamanan, serta semua hal yang dinyatakan Perusahaan sebagai rahasia. Kebocoran adalah pelanggaran berat: Perusahaan dapat mengakhiri hubungan kerja seketika tanpa pemberitahuan dan menuntut ganti rugi atas kerugian yang timbul." },
} as const;

// No leaking of the Company's information.
export const confidentialityClause = (lang: ContractLang) => ({ heading: CONFIDENTIAL[lang].heading, body: CONFIDENTIAL[lang].body });

// The share of each month's company revenue that goes into the staff service fee bonus.
const SERVICE_BONUS_PERCENT = 5;
// The days of pay in a month: one day's pay is the basic monthly salary divided by this.
const SERVICE_BONUS_PAY_DAYS = 26;
// The MC day, and the late arrival with no special reason, of the month that takes the whole bonus away.
const SERVICE_BONUS_MC_DAY_LOSES_ALL = 3;
const SERVICE_BONUS_LATE_TIME_LOSES_ALL = 3;
// A staff member may be late this many times in a month (with a special reason told to the manager) and warned this many times before the bonus is lost.
const SERVICE_BONUS_MAX_LATE = 3;
const SERVICE_BONUS_MAX_WARNINGS = 3;

const BONUS = {
  en: { heading: "Monthly service fee bonus", items: [
    `The Company gives a monthly service fee bonus to all staff. The bonus pool is ${SERVICE_BONUS_PERCENT}% of the Company's total revenue for the month.`,
    "Any lost or damaged item of the month is taken off the pool first. What is left is divided equally among the staff who qualify.",
    `Medical leave (MC): the salary is still paid, except where this letter says leave during probation is unpaid. Each MC day takes one day of pay (basic monthly salary ÷ ${SERVICE_BONUS_PAY_DAYS}) off the Employee's bonus of that month, so 2 days take 2 days of pay. From MC day number ${SERVICE_BONUS_MC_DAY_LOSES_ALL} in the month the whole bonus is lost.`,
    `Late with no special reason: the hourly rate (one day of pay ÷ the working hours of the Employee's shift) is taken off the bonus for each hour late, a part of an hour counting as a full hour: up to 1 hour late is 1 hour, up to 2 hours is 2 hours, and so on. The late arrival number ${SERVICE_BONUS_LATE_TIME_LOSES_ALL} of this kind in the month loses the whole bonus.`,
    `The Employee loses the whole bonus of that month when: late more than ${SERVICE_BONUS_MAX_LATE} times in the month, even with a special reason; or complained about or warned by the manager or supervisor more than ${SERVICE_BONUS_MAX_WARNINGS} times in the month.`,
    "The Employee also loses the whole bonus of that month when: absent without telling the manager first or without a valid reason; leaving the shift early without approval; cash, stock or bill shortage or mistakes caused by the Employee; giving free items or discounts without approval; a confirmed customer complaint about the Employee's service or behaviour; breaking the company rules, honesty or confidentiality clauses; coming to work drunk or under drugs; or ending the employment, or being dismissed for a breach, before the month is paid.",
    "The bonus is not part of the basic pay, it is not guaranteed, and the Company's decision on the figures is final.",
  ] },
  zh: { heading: "每月服务费奖金", items: [
    `公司向全体员工发放每月服务费奖金。奖金总额为公司当月总营业额的 ${SERVICE_BONUS_PERCENT}%。`,
    "当月任何遗失或损坏的物品先从奖金总额中扣除，余额由符合资格的员工平均分配。",
    `病假（MC）：工资照常支付（本函规定试用期内假期无薪的情况除外）。每一天病假从员工当月奖金中扣除一天工资（基本月薪 ÷ ${SERVICE_BONUS_PAY_DAYS}），2 天即扣 2 天工资。当月第 ${SERVICE_BONUS_MC_DAY_LOSES_ALL} 天病假起，失去当月全部奖金。`,
    `无特殊原因迟到：按迟到小时数从奖金中扣除时薪（一天工资 ÷ 员工班次的工作小时数），不足 1 小时按 1 小时计：迟到 1 小时以内扣 1 小时，2 小时以内扣 2 小时，以此类推。当月第 ${SERVICE_BONUS_LATE_TIME_LOSES_ALL} 次此类迟到，失去当月全部奖金。`,
    `员工在以下情况失去当月全部奖金：当月迟到超过 ${SERVICE_BONUS_MAX_LATE} 次（即使有特殊原因）；或当月被经理或主管投诉或警告超过 ${SERVICE_BONUS_MAX_WARNINGS} 次。`,
    "员工在以下情况也失去当月全部奖金：未事先告知经理或无正当理由缺勤；未经批准提前离岗；因员工造成的现金、库存或账单短缺或错误；未经批准赠送商品或给予折扣；经查实的顾客对员工服务或行为的投诉；违反公司规定、诚信或保密条款；酒后或吸毒后上班；或在当月奖金发放前离职或因违规被解雇。",
    "奖金不属于基本薪酬，也不保证发放，公司对数字的决定为最终决定。",
  ] },
  id: { heading: "Bonus uang layanan bulanan", items: [
    `Perusahaan memberikan bonus uang layanan bulanan kepada seluruh staf. Total bonus adalah ${SERVICE_BONUS_PERCENT}% dari total pendapatan Perusahaan pada bulan itu.`,
    "Setiap barang hilang atau rusak pada bulan itu dikurangkan lebih dulu dari total bonus. Sisanya dibagi rata kepada staf yang memenuhi syarat.",
    `Cuti sakit (MC): gaji tetap dibayar, kecuali bila surat ini menyatakan cuti selama masa percobaan tidak dibayar. Setiap hari MC memotong satu hari gaji (gaji pokok bulanan ÷ ${SERVICE_BONUS_PAY_DAYS}) dari bonus Karyawan bulan itu, sehingga 2 hari memotong 2 hari gaji. Mulai hari MC ke-${SERVICE_BONUS_MC_DAY_LOSES_ALL} dalam sebulan, seluruh bonus hangus.`,
    `Terlambat tanpa alasan khusus: upah per jam (satu hari gaji ÷ jam kerja shift Karyawan) dipotong dari bonus untuk setiap jam terlambat, bagian dari satu jam dihitung satu jam penuh: terlambat sampai 1 jam dihitung 1 jam, sampai 2 jam dihitung 2 jam, dan seterusnya. Keterlambatan jenis ini yang ke-${SERVICE_BONUS_LATE_TIME_LOSES_ALL} dalam sebulan menghanguskan seluruh bonus.`,
    `Karyawan kehilangan seluruh bonus bulan itu bila: terlambat lebih dari ${SERVICE_BONUS_MAX_LATE} kali dalam sebulan, meskipun dengan alasan khusus; atau dikeluhkan atau diperingatkan oleh manajer atau supervisor lebih dari ${SERVICE_BONUS_MAX_WARNINGS} kali dalam sebulan.`,
    "Karyawan juga kehilangan seluruh bonus bulan itu bila: tidak masuk tanpa memberi tahu manajer lebih dulu atau tanpa alasan sah; pulang lebih awal tanpa izin; kekurangan atau kesalahan uang, stok, atau tagihan yang disebabkan Karyawan; memberi barang gratis atau diskon tanpa persetujuan; keluhan pelanggan yang terbukti tentang layanan atau sikap Karyawan; melanggar aturan Perusahaan, klausul kejujuran atau kerahasiaan; datang bekerja dalam keadaan mabuk atau di bawah pengaruh narkoba; atau berhenti, atau diberhentikan karena pelanggaran, sebelum bonus bulan itu dibayarkan.",
    "Bonus bukan bagian dari gaji pokok, tidak dijamin, dan keputusan Perusahaan atas angkanya bersifat final.",
  ] },
} as const;

// The monthly service fee bonus: its size, what comes off it, who loses it.
export const serviceBonusClause = (lang: ContractLang) => ({ heading: BONUS[lang].heading, body: BONUS[lang].items.map((line) => `- ${line}`).join("\n") });

export const breachClause = (lang: ContractLang, law: string) => ({ heading: T[lang].breach, body: T[lang].breachBody.split("{law}").join(law) });

// Only while the staff member is on probation.
export const probationLeaveClause = (lang: ContractLang, law: string, probationMonths: number | undefined) =>
  probationMonths && probationMonths > 0 ? { heading: T[lang].leave, body: T[lang].leaveBody.split("{law}").join(law) } : null;
