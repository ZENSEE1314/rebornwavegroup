import { Fragment } from "react";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import type { ItemProfitReport, ItemProfitResponse, MenuKind } from "@shared/itemProfit";
import { percentOf, type StockBought } from "@shared/profitShare";
import { RUNNING_EXPENSES } from "@shared/runningExpenses";

const COLUMNS: (MenuKind | "total")[] = ["total", "food", "drink", "other"];
const CELL = "px-1.5 py-1.5 text-right align-top tabular-nums";

export const percentText = (part: number, whole: number) => {
  const percent = percentOf(part, whole);
  return percent === null ? "—" : `${percent}%`;
};

// Revenue, cost of what was sold, profit and the stock bought in the same dates, each with its percentage of that column's revenue.
// Running expenses and lost or damaged items have a column of their own; they come off the total's net profit.
export function ProfitPercentTable({ report, bought, deductions, expenses }: { report: ItemProfitReport; bought: StockBought; deductions: ItemProfitResponse["deductions"]; expenses: ItemProfitResponse["expenses"] }) {
  const { t } = useTranslation();
  const columns = COLUMNS.map((key) => ({ key, totals: key === "total" ? report.total : report.kinds[key], bought: bought[key], discount: deductions.discount[key], staff: deductions.staff[key] }))
    .filter((column) => column.key !== "other" || column.totals.revenue > 0 || column.bought > 0);
  type Column = (typeof columns)[number];
  const cell = (key: string, amount: number | null, base: number, tone: string) => (
    <td key={key} className={CELL}>
      {amount === null ? <span className="text-white/30">—</span> : <>
        <span className={"block " + tone}>{money(amount)}</span>
        <span className="block text-[11px] font-bold text-white/80">{percentText(amount, base)}</span>
      </>}
    </td>
  );
  const line = (label: string, cells: React.ReactNode) => (
    <tr className="border-t border-white/10">
      <th className="py-1.5 pr-1 text-left align-top font-normal text-white/60">{label}</th>
      {cells}
    </tr>
  );
  const row = (label: string, value: (column: Column) => number, tone: string, isShareOfTotal = false) => line(label, <>
    {columns.map((column) => cell(column.key, value(column), isShareOfTotal ? report.total.revenue : column.totals.revenue, tone))}
    {cell("expenses", null, 0, tone)}
    {cell("lost", null, 0, tone)}
  </>);
  const spentRow = (label: string, amount: number, spentIn: "expenses" | "lost") => line(label, <>
    {columns.map((column) => cell(column.key, column.key === "total" ? amount : null, report.total.revenue, "text-red-300"))}
    {cell("expenses", spentIn === "expenses" ? amount : null, report.total.revenue, "text-red-300")}
    {cell("lost", spentIn === "lost" ? amount : null, report.total.revenue, "text-red-300")}
  </>);
  const netTone = "font-extrabold text-amber-300";
  return (
    <div className="overflow-x-auto rounded-xl border border-amber-400/30 bg-black/20 p-3">
      <p className="text-sm font-extrabold">{t("ip.pct.title")}</p>
      <table className="mt-1 w-full text-xs">
        <thead>
          <tr>
            <th />
            {columns.map((column) => <th key={column.key} className={CELL + " font-bold"}>{column.key === "total" ? t("ip.pct.total") : t(`ip.kind.${column.key}`)}</th>)}
            <th className={CELL + " font-bold"}>{t("ip.pct.expenses")}</th>
            <th className={CELL + " font-bold"}>{t("ip.pct.lost")}</th>
          </tr>
        </thead>
        <tbody>
          {row(t("ip.pct.beforeDiscount"), (c) => c.totals.revenue + c.discount, "text-white")}
          {row(t("ip.pct.discount"), (c) => c.discount, "text-sky-300")}
          {row(t("ip.revenue"), (c) => c.totals.revenue, "text-emerald-300", true)}
          {row(t("ip.cost"), (c) => c.totals.cost, "text-red-300")}
          {row(t("ip.pct.givenOut"), (c) => c.totals.commission - c.staff, "text-red-300")}
          {row(t("ip.pct.staff"), (c) => c.staff, "text-red-300")}
          {row(t("ip.profit"), (c) => c.totals.profit, "font-bold text-amber-300")}
          {RUNNING_EXPENSES.map((name) => <Fragment key={name}>{spentRow(t(`ip.pct.${name}`), expenses[name], "expenses")}</Fragment>)}
          {spentRow(t("ip.pct.lost"), expenses.lost, "lost")}
          {line(t("ip.pct.net"), <>
            {columns.map((column) => cell(column.key, column.key === "total" ? column.totals.profit - expenses.total - expenses.lost : column.totals.profit, column.totals.revenue, netTone))}
            {cell("expenses", -expenses.total, report.total.revenue, netTone)}
            {cell("lost", -expenses.lost, report.total.revenue, netTone)}
          </>)}
          {row(t("ip.pct.bought"), (c) => c.bought, "text-sky-300")}
          {row(t("ip.pct.afterStock"), (c) => c.totals.revenue - c.bought, "text-white")}
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-white/45">{t("ip.pct.note")}</p>
    </div>
  );
}
