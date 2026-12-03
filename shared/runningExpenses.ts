// Reports > Food & drinks: what was spent running the place in the same dates, read from the ledger, to take off the profit on sales.
// Stock bought, commission and refunds are left out: the report already has the cost of what was sold, the commission and only paid bills.
import { classifyLine, type CostSection, type LedgerLine, type UploadRef } from "./accountingReport";

export const RUNNING_EXPENSES = ["useItem", "others", "rental", "salary", "utilities"] as const;
export type RunningExpense = (typeof RUNNING_EXPENSES)[number];
export type RunningExpenses = Record<RunningExpense, number> & { total: number; lost: number };

const USE_ITEM_CATEGORY = "supplies";

const ROW_OF_SECTION: Partial<Record<CostSection, RunningExpense | "lost">> = {
  staff: "salary", rent: "rental", stockLoss: "lost",
  electricity: "utilities", water: "utilities", internet: "utilities", utilities: "utilities",
  security: "others", police: "others", other: "others",
};

/** The category the expense was uploaded as, for its ledger line or the line that voided it. */
function uploadedAs(line: LedgerLine, uploads: UploadRef[]): string | undefined {
  if (line.refType === "expense_upload") return uploads.find((upload) => upload.ledgerEntryId === line.id)?.category;
  if (line.category === "expense_reversal") return uploads.find((upload) => String(upload.id) === String(line.refId))?.category;
  return undefined;
}

/** `payrollCommission` (by "userId:month") is taken out of that pay, because the report already counts the commission on the sales. */
export function runningExpenses(lines: LedgerLine[], uploads: UploadRef[], payrollCommission: Map<string, number> = new Map()): RunningExpenses {
  const spent: RunningExpenses = { useItem: 0, others: 0, rental: 0, salary: 0, utilities: 0, total: 0, lost: 0 };
  const commissionLeft = new Map(payrollCommission);
  for (const line of lines) {
    const { group, amount } = classifyLine(line, uploads);
    if (group === "income") continue;
    const row = uploadedAs(line, uploads) === USE_ITEM_CATEGORY ? "useItem" : ROW_OF_SECTION[group];
    if (!row) continue;
    let counted = amount;
    if (line.refType === "payroll") {
      const commission = Math.min(counted, commissionLeft.get(String(line.refId)) ?? 0);
      commissionLeft.delete(String(line.refId));
      counted -= commission;
    }
    spent[row] += counted;
  }
  for (const row of RUNNING_EXPENSES) {
    spent[row] = Math.round(spent[row]);
    spent.total += spent[row];
  }
  spent.lost = Math.round(spent.lost);
  return spent;
}
