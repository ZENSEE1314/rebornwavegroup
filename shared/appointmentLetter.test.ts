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
