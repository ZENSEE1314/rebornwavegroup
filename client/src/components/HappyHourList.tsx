// Admin › Inventory (under "All bundles & packages"): every item that has a happy hour, each row editable on the spot — price, hours, days, buy X get Y free,
// "only in these hours" — with its own Save and Remove. Uses the same route as Happy hour › Each item.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { money } from "@/lib/money";
import { HappyDays } from "@/components/HappyDays";

const inp = "rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-white outline-none focus:border-amber-300";
type Row = { price: string; start: string; end: string; days: string; only: boolean; buy: string; free: string };
const rowOf = (item: any): Row => ({ price: item.happyPrice === null || item.happyPrice === undefined || item.happyPrice === "" ? "" : String(Number(item.happyPrice)), start: item.happyStart || "", end: item.happyEnd || "", days: item.happyDays || "", only: !!item.happyOnly, buy: item.happyBuyQty ? String(item.happyBuyQty) : "", free: item.happyFreeQty ? String(item.happyFreeQty) : "" });

export function HappyHourList() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Record<number, Row>>({});
  const { data: all = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/products", "happy-list"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
  const list = all.filter((x) => x.happyStart && x.happyEnd);
  const save = useMutation({
    mutationFn: ({ item, row }: { item: any; row: Row }) => apiRequest("POST", "/api/reborn/admin/happy-hour/items", { items: [{ id: item.id, happyStart: row.start, happyEnd: row.end, happyDays: row.days, appDiscountOk: item.appDiscountOk !== false, referralOk: item.referralOk !== false, happyPrice: row.price === "" ? null : Number(row.price), happyOnly: row.only, happyBuyQty: Number(row.buy) || 0, happyFreeQty: Number(row.free) || 0 }] }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (_d, { item }) => {
      toast({ title: t("admin.hh.saved", { n: "1" }) });
      setEdits((current) => { const next = { ...current }; delete next[item.id]; return next; });
      qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/inventory"] });
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const change = (item: any, next: Partial<Row>) => setEdits((current) => ({ ...current, [item.id]: { ...(current[item.id] ?? rowOf(item)), ...next } }));
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
      <p className="mb-2 text-sm font-bold text-pink-200">🍹 {t("admin.hh.listTitle")} ({list.length})</p>
      {list.length === 0 && <p className="text-xs text-white/40">{t("admin.hh.listEmpty")}</p>}
      <div className="space-y-2">
        {list.map((item) => {
          const row = edits[item.id] ?? rowOf(item);
          const isChanged = !!edits[item.id];
          return (
            <div key={item.id} className={`rounded-lg border p-2 ${isChanged ? "border-pink-400/60 bg-pink-400/5" : "border-white/10"}`}>
              <div className="flex items-center justify-between gap-2 text-xs"><span className="min-w-0 truncate font-semibold">{item.name}</span><span className="shrink-0 text-white/45">{money(Number(item.price))}</span></div>
              <div className="mt-1 flex flex-wrap items-end gap-2">
                <label className="text-[10px] text-white/45">{t("admin.happy.price")}<input type="number" inputMode="numeric" min={0} value={row.price} onChange={(e) => change(item, { price: e.target.value })} className={inp + " mt-0.5 block w-28"} /></label>
                <label className="text-[10px] text-white/45">{t("admin.happy.from")}<input type="time" value={row.start} onChange={(e) => change(item, { start: e.target.value })} className={inp + " mt-0.5 block"} style={{ colorScheme: "dark" }} /></label>
                <label className="text-[10px] text-white/45">{t("admin.happy.to")}<input type="time" value={row.end} onChange={(e) => change(item, { end: e.target.value })} className={inp + " mt-0.5 block"} style={{ colorScheme: "dark" }} /></label>
                <span className="flex items-center gap-1 pb-2 text-[10px] text-white/45">{t("admin.hh.deal")}
                  <input type="number" inputMode="numeric" min={0} max={10} value={row.buy} placeholder="0" aria-label={t("admin.hh.dealBuy")} onChange={(e) => change(item, { buy: e.target.value })} className={inp + " w-14"} />
                  {t("admin.hh.dealGet")}
                  <input type="number" inputMode="numeric" min={0} max={10} value={row.free} placeholder="0" aria-label={t("admin.hh.dealFree")} onChange={(e) => change(item, { free: e.target.value })} className={inp + " w-14"} />
                  {t("admin.hh.dealFree")}
                </span>
                <label className="flex items-center gap-1 pb-2 text-[11px] text-white/60"><input type="checkbox" checked={row.only} onChange={(e) => change(item, { only: e.target.checked })} />{t("admin.hh.onlyShort")}</label>
              </div>
              <div className="mt-1"><HappyDays value={row.days} onChange={(next) => change(item, { days: next })} /></div>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={save.isPending || !isChanged || !row.start || !row.end} onClick={() => save.mutate({ item, row })} className="rounded-lg bg-pink-400 px-4 py-2 text-xs font-bold text-black disabled:opacity-40">{t("admin.c.save")}</button>
                <button type="button" disabled={save.isPending} onClick={() => save.mutate({ item, row: { price: "", start: "", end: "", days: "", only: false, buy: "", free: "" } })} className="rounded-lg bg-white/10 px-4 py-2 text-xs font-bold text-white/80 disabled:opacity-40">{t("admin.hh.rowRemove")}</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
