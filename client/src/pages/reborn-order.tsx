import { ScanFirstCard } from "@/components/VenueScan";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { RebornLayout } from "@/components/RebornLayout";
import { ZoomableImage } from "@/components/ZoomableImage";
import { useTranslation, localeTag } from "@/lib/i18n";
import { Plus, Minus, ShoppingCart, Utensils, Clock, Search, X } from "lucide-react";
import { filterMenuItems, menuCategories, menuFilterActive } from "@shared/menuFilter";
import { money } from "@/lib/money";
import { FreeDrinkPicker, freeChoicesOf } from "@/components/FreeDrinkPicker";

const RECOMMENDED_GROUP = "__recommended__";
const PACKAGES_GROUP = "__packages__";
const HAPPY_GROUP = "__happy__";
const PRODUCTS_REFRESH_MS = 60_000; // a happy hour starting or ending shows up without leaving the page
interface Product { id: number; name: string; category: string; price: string; stock: number; imageUrl?: string; soldOut?: boolean; recommended?: boolean; packageKind?: string | null; packageUses?: number | null; packageCredit?: string | null; packageValidDays?: number | null; packageItems?: string[]; freeDrinkQty?: number; freeDrinkItems?: Array<{ id: number; name: string; stock?: number }>; }

const rp = (n: any) => money(n);

export default function RebornOrder() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [cart, setCart] = useState<Record<number, number>>({});
  const [freePicks, setFreePicks] = useState<Record<number, Record<number, number>>>({});
  const [table, setTable] = useState("");
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const clearFilters = () => { setQuery(""); setCatFilter(""); setInStockOnly(false); };
  const { t } = useTranslation();
  // Checked in at a table (table QR or confirmed booking) → that's the order table.
  const { data: venue } = useQuery<any>({ queryKey: ["/api/reborn/venue/status"], queryFn: () => apiRequest("GET", "/api/reborn/venue/status").then((r) => r.json()) });
  useEffect(() => { if (venue?.table && !table) setTable(venue.table); }, [venue?.table]);

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/reborn/shop/products"],
    queryFn: () => apiRequest("GET", "/api/reborn/shop/products").then((r) => r.json()),
    refetchInterval: PRODUCTS_REFRESH_MS,
  });
  const { data: myOrders = [] } = useQuery<any[]>({
    queryKey: ["/api/reborn/shop/my-orders"],
    queryFn: () => apiRequest("GET", "/api/reborn/shop/my-orders").then((r) => r.json()),
    refetchInterval: 15000,
  });

  const menuFilter = { query, category: catFilter, inStockOnly };
  const shown = useMemo(() => filterMenuItems(products, menuFilter), [products, query, catFilter, inStockOnly]);
  const chips = useMemo(() => [
    { key: "", label: t("vn.order.all") },
    ...(products.some((p) => (p as any).happyNow && !p.packageKind) ? [{ key: HAPPY_GROUP, label: `🍹 ${t("vn.happy.now")}` }] : []),
    ...(products.some((p) => p.recommended) ? [{ key: RECOMMENDED_GROUP, label: `⭐ ${t("vn.order.recommended")}` }] : []),
    ...(products.some((p) => p.packageKind) ? [{ key: PACKAGES_GROUP, label: `📦 ${t("vn.order.packages")}` }] : []),
    ...menuCategories(products).map((c) => ({ key: c, label: c })),
  ], [products, t]);
  const categories = useMemo(() => {
    const groups: Record<string, Product[]> = {};
    const happy = shown.filter((p) => (p as any).happyNow && !p.packageKind);
    if (happy.length) groups[HAPPY_GROUP] = happy;
    const picks = shown.filter((p) => p.recommended);
    if (picks.length) groups[RECOMMENDED_GROUP] = picks;
    const bundles = shown.filter((p) => p.packageKind);
    if (bundles.length) groups[PACKAGES_GROUP] = bundles;
    for (const p of shown) if (!p.packageKind) (groups[p.category] ||= []).push(p);
    // A picked chip shows only its own group, not the item again under its category.
    if (catFilter) return groups[catFilter]?.length ? { [catFilter]: groups[catFilter] } : {};
    return groups;
  }, [shown, catFilter]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lines = Object.entries(cart).filter(([, q]) => q > 0);
  // A happy hour deal (buy X get Y free): the free units are not charged.
  const dealOf = (p: any) => (p?.happyNow && p?.deal ? (p.deal as { buy: number; free: number }) : null);
  const total = lines.reduce((s, [id, q]) => { const p: any = byId.get(Number(id)); const d = dealOf(p); const free = d ? Math.floor(q / (d.buy + d.free)) * d.free : 0; return s + Number(p?.price || 0) * (q - free); }, 0);

  const add = (id: number, count = 1) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + count }));
  const sub = (id: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) - 1) }));

  const place = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/shop/order", {
      tableNumber: table,
      items: lines.map(([id, q]) => { const freeChoices = freeChoicesOf(freePicks[Number(id)], (byId.get(Number(id))?.freeDrinkQty || 0) * q); return { productId: Number(id), qty: q, ...(freeChoices.length ? { freeChoices } : {}) }; }),
    }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }) => {
      if (!ok) { toast({ title: t("vn.order.couldntOrder"), description: d.message, variant: "destructive" }); return; }
      toast({ title: t("vn.order.sentToast"), description: d.message });
      setCart({}); setFreePicks({});
      qc.invalidateQueries({ queryKey: ["/api/reborn/shop/my-orders"] });
      qc.invalidateQueries({ queryKey: ["/api/reborn/shop/products"] });
    },
    onError: (e: any) => toast({ title: t("vn.common.failed"), description: e.message, variant: "destructive" }),
  });

  return (
    <RebornLayout active="/order" title={t("vn.order.title")}>
      <div className="flex items-center gap-2 mb-4">
        <span className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(78,205,196,0.15)", color: "#4ecdc4" }}><Utensils className="w-5 h-5" /></span>
        <div><h1 className="text-xl font-extrabold leading-none">{t("vn.order.heading")}</h1><p className="text-sm text-white/50">{t("vn.order.payAtTable")}</p></div>
      </div>

      <ScanFirstCard show={!!venue && !venue.checkedIn} what="food" />

      {myOrders.filter((o) => o.status === "open").length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3 space-y-2">
          {myOrders.filter((o) => o.status === "open").map((o) => (
            <div key={o.id} className="text-sm">
              <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-amber-300" /><span>{t("vn.order.orderLabel")} <b>{o.orderNo}</b> · {t("vn.order.tableN", { n: o.tableNumber })} · {rp(Number(o.total))}</span></div>
              {Array.isArray(o.items) && o.items.length > 0 && (
                <div className="mt-1 pl-6 space-y-0.5">
                  {o.items.filter((it: any) => it.status !== "lost").map((it: any) => (
                    <div key={it.id} className="flex items-center justify-between text-[13px] text-white/70">
                      <span className={it.status === "rejected" ? "line-through opacity-60" : ""}>{it.qty}× {it.name}</span>
                      <span className={
                        it.status === "served" ? "text-emerald-300 text-xs font-semibold" :
                        it.status === "accepted" ? "text-blue-300 text-xs font-semibold" :
                        it.status === "rejected" ? "text-red-300 text-xs font-semibold" : "text-amber-300 text-xs font-semibold"
                      }>
                        {it.status === "served" ? `✓ ${t("vn.order.served")}` : it.status === "accepted" ? `👍 ${t("vn.order.preparing")}` : it.status === "rejected" ? `✕ ${it.rejectReason || t("vn.order.unavailable")}` : `⏳ ${t("vn.order.waiting")}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {products.length > 0 && (
        <div className="sticky top-2 z-20 mb-4 rounded-2xl border border-white/10 bg-[#160f2a]/95 p-2 backdrop-blur">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("vn.order.searchPh")} aria-label={t("vn.order.searchPh")}
              className="w-full rounded-xl border border-white/10 bg-black/30 py-3 pl-10 pr-11 text-base text-white placeholder:text-white/35" />
            {query && <button type="button" onClick={() => setQuery("")} aria-label={t("vn.order.clearSearch")} className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white"><X className="h-5 w-5" /></button>}
          </div>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {chips.map((chip) => (
              <button key={chip.key || "all"} type="button" onClick={() => setCatFilter(chip.key)}
                className={`min-h-[40px] flex-shrink-0 rounded-full px-4 text-sm ${catFilter === chip.key ? "bg-amber-400 font-bold text-black" : "bg-white/5 text-white/70"}`}>{chip.label}</button>
            ))}
            <button type="button" onClick={() => setInStockOnly((v) => !v)} aria-pressed={inStockOnly}
              className={`min-h-[40px] flex-shrink-0 rounded-full px-4 text-sm ${inStockOnly ? "bg-emerald-400 font-bold text-black" : "bg-white/5 text-white/70"}`}>{inStockOnly ? "✓ " : ""}{t("vn.order.inStockOnly")}</button>
          </div>
        </div>
      )}

      {Object.entries(categories).map(([cat, items]) => (
        <div key={cat} className="mb-5">
          <h2 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-2 px-1">{cat === HAPPY_GROUP ? `🍹 ${t("vn.happy.now")}` : cat === RECOMMENDED_GROUP ? `⭐ ${t("vn.order.recommended")}` : cat === PACKAGES_GROUP ? `📦 ${t("vn.order.packages")}` : cat}</h2>
          <div className="space-y-2">
            {items.map((p) => (
              <div key={p.id} className={`flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 ${p.soldOut ? "opacity-50" : ""}`}>
                {p.imageUrl
                  ? <ZoomableImage src={p.imageUrl} name={p.name} className="w-12 h-12 rounded-xl object-cover" />
                  : <span className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-lg">🍸</span>}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{p.recommended && cat !== RECOMMENDED_GROUP ? "⭐ " : ""}{p.name}</p>
                  {p.packageKind && <p className="text-[11px] text-white/50 line-clamp-2">{p.packageKind === "uses" ? t("vn.order.pkgUses", { n: p.packageUses || 1, items: (p.packageItems || []).join(", ") || t("vn.order.pkgAnyItem") }) : t("vn.order.pkgCredit", { v: rp(Number(p.packageCredit || 0)) })}{p.packageValidDays ? ` · ${t("vn.order.pkgDays", { n: p.packageValidDays })}` : ""}</p>}
                  <p className="text-sm text-amber-300">{rp(Number(p.price))}{(p as any).happyNow && <span className="ml-1 text-[11px] text-pink-300">🍹 {t("vn.happy.now")}{(p as any).deal ? ` ${(p as any).deal.buy}+${(p as any).deal.free}` : ""}</span>}{p.soldOut && <span className="text-red-400 ml-2">{t("vn.order.soldOut")}</span>}</p>
                  {dealOf(p) && !p.soldOut && <p className="mt-0.5 inline-block rounded bg-pink-500/20 px-1.5 py-0.5 text-[11px] font-bold text-pink-200">{t("vn.happy.deal", { buy: dealOf(p)!.buy, free: dealOf(p)!.free, n: dealOf(p)!.buy + dealOf(p)!.free })}</p>}
                  {!!p.freeDrinkQty && !p.soldOut && <p className="mt-0.5 ml-1 inline-block rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-200">{t("vn.free.badge", { n: p.freeDrinkQty })}</p>}
                </div>
                {p.soldOut ? null : (cart[p.id] || 0) > 0 ? (
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button onClick={() => sub(p.id)} aria-label={t("vn.order.decrease")} className="w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center flex-shrink-0"><Minus className="w-5 h-5" /></button>
                    <span style={{ minWidth: 20 }} className="text-center font-bold">{cart[p.id]}</span>
                    <button onClick={() => add(p.id)} aria-label={t("vn.order.increase")} className="w-11 h-11 rounded-full bg-amber-400 text-black flex items-center justify-center flex-shrink-0"><Plus className="w-5 h-5" /></button>
                  </div>
                ) : (
                  <button onClick={() => { const d = dealOf(p); add(p.id, d ? d.buy + d.free : 1); }} className="px-4 py-2 rounded-xl bg-amber-400 text-black font-semibold text-sm flex-shrink-0">{t("vn.order.add")}</button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {products.length === 0 && <p className="text-center text-white/40 py-10">{t("vn.order.menuSoon")}</p>}
      {products.length > 0 && shown.length === 0 && menuFilterActive(menuFilter) && (
        <div className="py-10 text-center">
          <p className="text-white/50">{t("vn.order.noMatch")}</p>
          <button type="button" onClick={clearFilters} className="mt-3 min-h-[44px] rounded-xl bg-amber-400 px-5 font-bold text-black">{t("vn.order.clearFilters")}</button>
        </div>
      )}

      {/* The cart bar is fixed above the bottom menu: this room lets the last items scroll up clear of it, so their − and + can be tapped. */}
      {lines.length > 0 && <div aria-hidden className="h-72" />}

      {/* Cart bar */}
      {lines.length > 0 && (
        <div className="fixed bottom-16 left-0 right-0 z-30 px-4">
          <div className="max-w-2xl mx-auto rounded-2xl border border-amber-400/30 bg-[#160f2a] p-3 shadow-2xl">
            <div className="flex items-center gap-2 mb-2">
              <ShoppingCart className="w-4 h-4 text-amber-300" />
              <span className="text-sm font-bold">{t("vn.order.itemsN", { n: lines.reduce((s, [, q]) => s + q, 0) })}</span>
              <span className="ml-auto font-extrabold text-amber-300">{rp(total)}</span>
            </div>
            <div className="max-h-64 overflow-y-auto">
              {lines.map(([id, q]) => { const p = byId.get(Number(id)); return p?.freeDrinkQty ? (
                <FreeDrinkPicker key={id} parentName={p.name} allowance={p.freeDrinkQty * q} options={p.freeDrinkItems || []} value={freePicks[p.id] || {}} onChange={(next) => setFreePicks((all) => ({ ...all, [p.id]: next }))} />
              ) : null; })}
            </div>
            <input value={table} onChange={(e) => setTable(e.target.value)} placeholder={t("vn.order.tablePh")}
              className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white mb-2 text-sm" />
            <button onClick={() => place.mutate()} disabled={place.isPending || !table.trim()}
              className="w-full py-3 rounded-xl font-bold text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>
              {t("vn.order.sendToTable")}
            </button>
          </div>
        </div>
      )}
    </RebornLayout>
  );
}
