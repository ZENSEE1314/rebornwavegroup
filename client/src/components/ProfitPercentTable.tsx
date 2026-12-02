import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import type { ItemProfitReport, ItemProfitResponse, MenuKind } from "@shared/itemProfit";
import { percentOf, type StockBought } from "@shared/profitShare";

const COLUMNS: (MenuKind | "total")[] = ["total", "food", "drink", "other"];
const CELL = "px-1.5 py-1.5 text-right align-top tabular-nums";

export const percentText = (part: number, whole: number) => {
  const percent = percentOf(part, whole);
  return percent === null ? "—" : `${percent}%`;
};

// Revenue, cost of what was sold, profit and the stock bought in the same dates, each with its percentage of that column's revenue.
export function ProfitPercentTable({ report, bought, deductions }: { report: ItemProfitReport; bought: StockBought; deductions: ItemProfitResponse["deductions"] }) {
  const { t } = useTranslation();
  const columns = COLUMNS.map((key) => ({ key, totals: key === "total" ? report.total : report.kinds[key], bought: bought[key], discount: deductions.discount[key], staff: deductions.staff[key] }))
    .filter((column) => column.key !== "other" || column.totals.revenue > 0 || column.bought > 0);
  type Column = (typeof columns)[number];
  const row = (label: string, value: (column: Column) => number, tone: string, isShareOfTotal = false) => (
    <tr className="border-t border-white/10">
      <th className="py-1.5 pr-1 text-left align-top font-normal text-white/60">{label}</th>
      {columns.map((column) => (
        <td key={column.key} className={CELL}>
          <span className={"block " + tone}>{money(value(column))}</span>
          <span className="block text-[11px] font-bold text-white/80">{percentText(value(column), isShareOfTotal ? report.total.revenue : column.totals.revenue)}</span>
        </td>
      ))}
    </tr>
  );
  return (
    <div className="overflow-x-auto rounded-xl border border-amber-400/30 bg-black/20 p-3">
      <p className="text-sm font-extrabold">{t("ip.pct.title")}</p>
      <table className="mt-1 w-full text-xs">
        <thead>
          <tr><th />{columns.map((column) => <th key={column.key} className={CELL + " font-bold"}>{column.key === "total" ? t("ip.pct.total") : t(`ip.kind.${column.key}`)}</th>)}</tr>
        </thead>
        <tbody>
          {row(t("ip.pct.beforeDiscount"), (c) => c.totals.revenue + c.discount, "text-white")}
          {row(t("ip.pct.discount"), (c) => c.discount, "text-sky-300")}
          {row(t("ip.revenue"), (c) => c.totals.revenue, "text-emerald-300", true)}
          {row(t("ip.cost"), (c) => c.totals.cost, "text-red-300")}
          {row(t("ip.pct.givenOut"), (c) => c.totals.commission - c.staff, "text-red-300")}
          {row(t("ip.pct.staff"), (c) => c.staff, "text-red-300")}
          {row(t("ip.profit"), (c) => c.totals.profit, "font-bold text-amber-300")}
          {row(t("ip.pct.bought"), (c) => c.bought, "text-sky-300")}
          {row(t("ip.pct.afterStock"), (c) => c.totals.revenue - c.bought, "text-white")}
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-white/45">{t("ip.pct.note")}</p>
    </div>
  );
}
