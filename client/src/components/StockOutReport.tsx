// Admin › Inventory › "Stock out": every item that was sold or taken off the shelf in a period (From / To), what came back is taken off, with the
// hand-made removals (damaged, expired ...) listed and traced. Reads GET /api/reborn/admin/inventory/stock-out.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import type { StockOutRow } from "../../../shared/stockOut";

const inp = "rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-white outline-none focus:border-amber-300";
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const monthStart = () => { const d = new Date(); d.setDate(1); return ymd(d); };

export function StockOutReport() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(ymd(new Date()));
  const [query, setQuery] = useState("");
  const { data, isFetching } = useQuery<{ rows: StockOutRow[]; totals: { sold: number; removed: number; total: number; value: number }; removed: Array<{ at: string; name: string; qty: number; note: string }> }>({
    queryKey: ["/api/reborn/admin/inventory/stock-out", from, to],
    queryFn: () => apiRequest("GET", `/api/reborn/admin/inventory/stock-out?from=${from}&to=${to}`).then((r) => r.json()),
    enabled: isOpen,
  });
  const rows = (data?.rows || []).filter((r) => `${r.name} ${r.category}`.toLowerCase().includes(query.trim().toLowerCase()));
  const preset = (a: string, b: string) => { setFrom(a); setTo(b); };
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="min-h-0 p-0 text-left text-red-200" style={{ fontSize: 13, fontWeight: 700 }}>📤 {t("admin.so.title")} {isOpen ? "▲" : "▼"}</button>
      {isOpen && (
        <div className="mt-2 space-y-3">
          <p className="text-[11px] text-white/50">{t("admin.so.hint")}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-white/50">{t("admin.happy.from")}<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={inp + " mt-0.5 block"} style={{ colorScheme: "dark" }} /></label>
            <label className="text-[11px] text-white/50">{t("admin.happy.to")}<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inp + " mt-0.5 block"} style={{ colorScheme: "dark" }} /></label>
            {([["admin.so.today", () => preset(ymd(new Date()), ymd(new Date()))], ["admin.so.days7", () => preset(daysAgo(6), ymd(new Date()))], ["admin.so.month", () => preset(monthStart(), ymd(new Date()))]] as const).map(([label, go]) => (
              <button key={label} type="button" onClick={go} className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/80">{t(label)}</button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-white/5 border border-white/10 p-2 text-center"><p className="text-[11px] text-white/50">{t("admin.so.sold")}</p><p className="text-base font-extrabold">{(data?.totals.sold || 0).toLocaleString()}</p></div>
            <div className="rounded-xl bg-red-500/10 border border-red-400/30 p-2 text-center"><p className="text-[11px] text-white/50">{t("admin.so.removed")}</p><p className="text-base font-extrabold text-red-300">{(data?.totals.removed || 0).toLocaleString()}</p></div>
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-2 text-center"><p className="text-[11px] text-white/50">{t("admin.so.value")}</p><p className="text-base font-extrabold text-amber-300">{money(data?.totals.value || 0)}</p></div>
          </div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("admin.search.ph")} className={inp + " w-full"} />
          <div className="max-h-96 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2">
            {isFetching && !data && <p className="p-2 text-xs text-white/40">…</p>}
            {rows.map((r) => (
              <div key={r.productId} className="flex items-start justify-between gap-2 border-b border-white/5 py-1.5 text-xs last:border-0">
                <div className="min-w-0"><p className="truncate font-semibold">{r.name}</p><p className="text-[10px] text-white/45">{t("admin.so.sold")} {r.netSold}{r.removed ? ` · ${t("admin.so.removed")} ${r.removed} (${Object.entries(r.why).map(([why, n]) => `${why} ${n}`).join(", ")})` : ""}</p></div>
                <div className="shrink-0 text-right"><p className="text-sm font-extrabold">{r.total}</p><p className="text-[10px] text-white/45">{money(r.value)}</p></div>
              </div>
            ))}
            {data && !rows.length && <p className="p-2 text-xs text-white/40">{t("admin.so.none")}</p>}
          </div>
          {!!data?.removed?.length && (
            <div>
              <p className="mb-1 text-xs font-bold text-red-200">{t("admin.so.removedLog")}</p>
              <div className="max-h-60 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2 text-[11px]">
                {data.removed.map((m, i) => <p key={i} className="border-b border-white/5 py-1 last:border-0"><span className="text-white/45">{new Date(m.at).toLocaleString()}</span> · <b>{m.qty} × {m.name}</b>{m.note ? <span className="text-white/60"> · {m.note}</span> : null}</p>)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
