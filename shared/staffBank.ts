export const MAX_BANK_NAME = 60;
export const MAX_BANK_HOLDER = 80;
export const MIN_ACCOUNT_CHARS = 5;
export const MAX_ACCOUNT_CHARS = 34; // the longest IBAN

export interface BankDetails { bankName: string; accountNumber: string; accountHolder: string }
export type BankCheck = { ok: true; value: BankDetails } | { ok: false; error: "badNumber" | "incomplete" };

const ACCOUNT_SHAPE = /^[A-Za-z0-9][A-Za-z0-9 -]*$/;
const squash = (text: unknown, max: number) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Cleans what a person typed. Nothing typed at all = clear the details; otherwise the bank and the number are both needed. */
export function cleanBankDetails(input: { bankName?: unknown; accountNumber?: unknown; accountHolder?: unknown }): BankCheck {
  const bankName = squash(input.bankName, MAX_BANK_NAME);
  const accountNumber = squash(input.accountNumber, MAX_ACCOUNT_CHARS + 8);
  const accountHolder = squash(input.accountHolder, MAX_BANK_HOLDER);
  if (!bankName && !accountNumber && !accountHolder) return { ok: true, value: { bankName, accountNumber, accountHolder } };
  if (!bankName || !accountNumber) return { ok: false, error: "incomplete" };
  const length = accountNumber.replace(/[ -]/g, "").length;
  if (!ACCOUNT_SHAPE.test(accountNumber) || length < MIN_ACCOUNT_CHARS || length > MAX_ACCOUNT_CHARS) return { ok: false, error: "badNumber" };
  return { ok: true, value: { bankName, accountNumber, accountHolder } };
}
