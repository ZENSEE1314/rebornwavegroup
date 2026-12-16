import test from "node:test";
import assert from "node:assert/strict";
import { cleanBankDetails } from "./staffBank";

test("keeps a normal bank account and tidies the spaces", () => {
  const out = cleanBankDetails({ bankName: "  BCA ", accountNumber: " 123 456  7890 ", accountHolder: "Siti  Aminah" });
  assert.deepEqual(out, { ok: true, value: { bankName: "BCA", accountNumber: "123 456 7890", accountHolder: "Siti Aminah" } });
});

test("typing nothing clears the details", () => {
  assert.deepEqual(cleanBankDetails({}), { ok: true, value: { bankName: "", accountNumber: "", accountHolder: "" } });
});

test("refuses a number with odd characters", () => {
  assert.deepEqual(cleanBankDetails({ bankName: "BCA", accountNumber: "12345<script>" }), { ok: false, error: "badNumber" });
});

test("refuses a number that is too short", () => {
  assert.deepEqual(cleanBankDetails({ bankName: "BCA", accountNumber: "1234" }), { ok: false, error: "badNumber" });
});

test("asks for the bank name when only the number is typed", () => {
  assert.deepEqual(cleanBankDetails({ accountNumber: "1234567890" }), { ok: false, error: "incomplete" });
});

test("accepts an IBAN with letters", () => {
  const out = cleanBankDetails({ bankName: "DBS", accountNumber: "SG12DBSS12345678901234" });
  assert.equal(out.ok, true);
});
