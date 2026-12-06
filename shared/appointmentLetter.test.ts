import test from "node:test";
import assert from "node:assert/strict";
import { buildAppointmentText, asContractKind, languageOfCountry } from "./appointmentLetter";
import { buildContractText } from "./staffContract";
import type { ContractFields } from "./staffContract";

const FIELDS: ContractFields = {
  company: "Test Club", staffName: "Wati", jobTitle: "Cashier", employmentType: "full_time", startDate: "2026-12-10", payType: "salary",
  baseSalary: "RP 5.000.000", hourlyRate: "", commissionRate: 0, deposit: "", depositNote: "", extraTerms: "", idNumber: "",
};
const textOf = (lang: "en" | "zh" | "id", country: string) => { const l = buildAppointmentText(lang, FIELDS, country); return [l.title, l.intro, ...l.clauses.map((c) => c.heading + c.body), l.closing].join("\n"); };

test("should name CPF for a Singapore letter", () => assert.match(textOf("en", "SG"), /CPF/));
test("should name BPJS and THR for an Indonesia letter", () => assert.match(textOf("en", "ID"), /BPJS[\s\S]*THR/));
test("should name EPF and SOCSO for a Malaysia letter", () => assert.match(textOf("en", "MY"), /EPF[\s\S]*SOCSO/));
test("should use the general wording with the country name for another country", () => assert.match(textOf("en", "TH"), /law of Thailand/));
test("should write the letter in Chinese when asked", () => assert.match(textOf("zh", "SG"), /任命书[\s\S]*新加坡/));
test("should write the letter in Bahasa Indonesia when asked", () => assert.match(textOf("id", "MY"), /Surat Pengangkatan[\s\S]*Malaysia/));
test("should leave no unfilled placeholder in any language or country", () => {
  for (const lang of ["en", "zh", "id"] as const) for (const country of ["SG", "ID", "MY", "TH"]) assert.doesNotMatch(textOf(lang, country), /\{\w+\}/);
});
test("should call an Indonesian full-time job permanent", () => assert.match(textOf("en", "ID"), /permanent/));
test("should read any kind other than appointment as a contract", () => assert.equal(asContractKind("x"), "contract"));
test("should follow Bahasa Indonesia in Indonesia", () => assert.equal(languageOfCountry("ID"), "id"));
test("should follow Chinese in China", () => assert.equal(languageOfCountry("CN"), "zh"));
test("should follow English in Singapore", () => assert.equal(languageOfCountry("SG"), "en"));
test("should say how long the probation is and when it ends", () => {
  const l = buildAppointmentText("en", { ...FIELDS, probationMonths: 3 }, "SG");
  assert.match(l.clauses.map((c) => c.heading + c.body).join("\n"), /Probation[\s\S]*3 month\(s\) from 2026-12-10 to 2027-03-09/);
});
test("should say confirmed when there is no probation", () => assert.match(textOf("en", "SG"), /confirmed full-time/));
test("should say nothing about status for a part-time person with no probation", () => {
  const l = buildAppointmentText("en", { ...FIELDS, employmentType: "part_time" }, "SG");
  assert.doesNotMatch(l.clauses.map((c) => c.heading).join("|"), /Status|Probation/);
});
test("should keep the plain contract free of a status clause when there is no probation", () => {
  const contract = buildContractText("en", FIELDS);
  assert.doesNotMatch(contract.clauses.map((c) => c.heading).join("|"), /Status|Probation/);
});
test("should put the probation in the plain contract when there is one", () => {
  assert.match(buildContractText("en", { ...FIELDS, probationMonths: 2 }).clauses.map((c) => c.heading).join("|"), /Probation/);
});
const clausesOf = (l: { clauses: { heading: string; body: string }[] }) => l.clauses.map((c) => c.heading + ": " + c.body).join("\n");
test("should let the company end the letter's employment without notice for breaking its rules", () => assert.match(clausesOf(buildAppointmentText("en", FIELDS, "ID")), /does not follow the Company's rules[\s\S]*without notice[\s\S]*Indonesia/));
test("should make MC and leave unpaid during probation, in line with the country's law", () => assert.match(clausesOf(buildAppointmentText("en", { ...FIELDS, probationMonths: 3 }, "ID")), /Leave during probation: During probation, medical leave \(MC\)[^\n]*unpaid[^\n]*Indonesia/));
test("should not talk about unpaid probation leave for a confirmed staff member", () => assert.doesNotMatch(clausesOf(buildAppointmentText("en", FIELDS, "ID")), /Leave during probation/));
test("should carry both rules in the plain contract too", () => {
  const text = clausesOf(buildContractText("id", { ...FIELDS, probationMonths: 3, countryCode: "ID" }));
  assert.match(text, /Pelanggaran aturan Perusahaan[\s\S]*tanpa pemberitahuan/);
  assert.match(text, /Cuti selama masa percobaan[\s\S]*tidak dibayar/);
});
test("should write the breach rule in Chinese", () => assert.match(clausesOf(buildAppointmentText("zh", FIELDS, "ID")), /无需提前通知/));
test("should list the company rules in the letter before the breach clause", () => {
  const text = clausesOf(buildAppointmentText("en", FIELDS, "ID"));
  assert.match(text, /Company rules:[\s\S]*Working hours[\s\S]*Follow orders[\s\S]*Service standard[\s\S]*Breach of company rules/);
});
test("should list the company rules in the plain contract in Bahasa Indonesia", () => assert.match(clausesOf(buildContractText("id", FIELDS)), /Aturan Perusahaan[\s\S]*Standar layanan/));
test("should say the company bears no consequence for false details, drugs, crime, debt or vice", () => {
  const text = clausesOf(buildAppointmentText("en", FIELDS, "ID"));
  assert.match(text, /fake ID, name or age[\s\S]*drugs[\s\S]*crime[\s\S]*debts[\s\S]*vice[\s\S]*Company is not responsible/);
});
test("should carry the personal-responsibility clause in the plain contract and in Bahasa Indonesia", () => assert.match(clausesOf(buildContractText("id", FIELDS)), /Data pribadi dan tanggung jawab pribadi[\s\S]*narkoba[\s\S]*utang/));
test("should write the real name, ID number and address the admin filled in", () => {
  const l = buildAppointmentText("en", { ...FIELDS, legalName: "Wati Susanti", idNumber: "2171000000000001", address: "Jl. Mawar 5, Batam" }, "ID");
  assert.match(l.intro, /Wati Susanti/);
  assert.match(clausesOf(l), /Employee details: Name: Wati Susanti\nID number: 2171000000000001\nAddress: Jl\. Mawar 5, Batam/);
});
test("should add no employee-details clause when nothing was filled in", () => assert.doesNotMatch(clausesOf(buildAppointmentText("en", FIELDS, "ID")), /Employee details/));
test("should give a Sales job target-based pay with no basic salary", () => {
  const text = clausesOf(buildAppointmentText("en", { ...FIELDS, jobTitle: "Sales", salesTarget: "RP 20.000.000" }, "ID"));
  assert.match(text, /no basic salary[\s\S]*target-based[\s\S]*RP 20\.000\.000/);
  assert.doesNotMatch(text, /basic salary is/);
});
test("should give a PR job target-based pay too", () => assert.match(clausesOf(buildAppointmentText("id", { ...FIELDS, jobTitle: "PR" }, "ID")), /tidak memiliki gaji pokok/));
test("should write a base salary entered for a target job as the target salary", () => assert.match(clausesOf(buildAppointmentText("en", { ...FIELDS, jobTitle: "Sales", targetSalary: "RP 3.000.000" }, "ID")), /target salary of RP 3\.000\.000/));
test("should keep a basic salary for a Cashier", () => assert.match(clausesOf(buildAppointmentText("en", { ...FIELDS, jobTitle: "Cashier" }, "ID")), /basic salary is RP 5\.000\.000/));
test("should let the admin force a basic salary for Sales", () => assert.match(clausesOf(buildAppointmentText("en", { ...FIELDS, jobTitle: "Sales", payBasis: "basic" }, "ID")), /basic salary is/));
test("should let the admin force target-based pay for a Cashier", () => assert.match(clausesOf(buildContractText("en", { ...FIELDS, jobTitle: "Cashier", payBasis: "target" })), /no basic salary/));
