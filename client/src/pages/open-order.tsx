import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Minus, Plus, ShoppingCart, Search, X } from "lucide-react";
import { filterMenuItems, menuCategories, menuFilterActive } from "@shared/menuFilter";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import { rememberOpenOrder } from "@/lib/open-orders";
import { FreeDrinkPicker, freeChoicesOf } from "@/components/FreeDrinkPicker";

interface Product { id: number; name: string; category: string; price: string; imageUrl?: string; recommended?: boolean; packageKind?: string | null; freeDrinkQty?: number; freeDrinkItems?: Array<{ id: number; name: string; stock?: number }> }
const RECOMMENDED = "__recommended__";
const BENEFITS = ["points", "discount", "daily", "songs", "pet", "referral"] as const;

// Order from a table QR with no account and no sign-in. The order goes to the counter like any app order; afterwards the person can sign up or log in to collect its points.
export default function OpenOrder() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const params = new URLSearchParams(window.location.search);
  const table = params.get("table") || "";
  const k = params.get("k") || "";
  const [cart, setCart] = useState<Record<number, number>>({});
  const [freePicks, setFreePicks] = useState<Record<number, Record<number, number>>>({});
  const [sent, setSent] = useState<{ orderNo: string } | null>(null);
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const clearFilters = () => { setQuery(""); setCatFilter(""); };

  const { data, isError, error } = useQuery<{ table: string; products: Product[] }>({
    queryKey: ["/api/open/menu", table, k],
    queryFn: () => apiRequest("GET", `/api/open/menu?table=${encodeURIComponent(table)}&k=${encodeURIComponent(k)}`).then((r) => r.json()),
    enabled: !!table && !!k,
    retry: false,
  });
  const products = data?.products ?? [];
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const menuFilter = { query, category: catFilter };
  const shown = useMemo(() => filterMenuItems(products, menuFilter), [products, query, catFilter]);
  const chips = useMemo(() => [
    { key: "", label: t("vn.order.all") },
    ...(products.some((p) => p.recommended && !p.packageKind) ? [{ key: RECOMMENDED, label: `⭐ ${t("vn.order.recommended")}` }] : []),
    ...menuCategories(products).map((c) => ({ key: c, label: c })),
  ], [products, t]);
  const groups = useMemo(() => {
    const all: Record<string, Product[]> = {};
    const picks = shown.filter((p) => p.recommended && !p.packageKind);
    if (picks.length) all[RECOMMENDED] = picks;
    for (const p of shown) if (!p.packageKind) (all[p.category] ||= []).push(p);
    if (catFilter) return all[catFilter]?.length ? { [catFilter]: all[catFilter] } : {};
    return all;
  }, [shown, catFilter]);
  const lines = Object.entries(cart).filter(([, q]) => q > 0);
  const total = lines.reduce((sum, [id, q]) => sum + Number(byId.get(Number(id))?.price || 0) * q, 0);
  const add = (id: number) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }));
  const sub = (id: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) - 1) }));

  const place = useMutation({
    mutationFn: () => apiRequest("POST", "/api/open/order", { table, k, items: lines.map(([id, q]) => { const freeChoices = freeChoicesOf(freePicks[Number(id)], (byId.get(Number(id))?.freeDrinkQty || 0) * q); return { productId: Number(id), qty: q, ...(freeChoices.length ? { freeChoices } : {}) }; }) }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { rememberOpenOrder({ orderNo: d.orderNo, token: d.token }); setCart({}); setFreePicks({}); setSent({ orderNo: d.orderNo }); },
    onError: (e: any) => toast({ title: t("vn.common.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const go = (tab: "login" | "register") => { window.location.href = `/login?tab=${tab}&next=${encodeURIComponent("/")}`; };
  const shell = "min-h-screen p-4 text-white";
  const background = { background: "radial-gradient(120% 100% at 50% 0%, #1a1030 0%, #0a0714 60%)" };

  if (!table || !k || isError) {
    return (
      <main className={shell + " flex items-center justify-center text-center"} style={background}>
        <p className="max-w-xs text-white/70">{isError ? String((error as any)?.message || "").replace(/^\d{3}:\s*/, "") : t("ac.open.badQr")}</p>
      </main>
    );
  }

  if (sent) {
    return (
      <main className={shell} style={background}>
        <div className="mx-auto max-w-sm pt-6">
          <p className="text-center text-6xl">✅</p>
          <h1 className="mt-2 text-center text-2xl font-extrabold text-emerald-300">{t("vn.otable.orderSent")}</h1>
          <p className="mt-1 text-center text-sm text-white/60">{t("ac.open.waiting", { no: sent.orderNo, t: table })}</p>
          <section className="mt-5 rounded-3xl border border-amber-400/40 bg-white/5 p-4" aria-labelledby="open-benefits">
            <h2 id="open-benefits" className="text-lg font-extrabold text-amber-300">{t("ac.guest.title")}</h2>
            <p className="mt-1 text-sm text-white/70">{t("ac.open.sub")}</p>
            <ul className="mt-3 space-y-1.5 text-sm">{BENEFITS.map((key) => <li key={key} className="flex gap-2"><span aria-hidden>✅</span><span>{t(`ac.guest.b.${key}`)}</span></li>)}</ul>
            <button type="button" onClick={() => go("register")} className="mt-4 min-h-11 w-full rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black">{t("ac.guest.signup")}</button>
            <button type="button" onClick={() => go("login")} className="mt-2 min-h-11 w-full rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("ac.guest.login")}</button>
          </section>
          <button type="button" onClick={() => setSent(null)} className="mt-3 min-h-11 w-full rounded-xl border border-white/15 py-2.5 text-sm font-bold">{t("vn.otable.orderMore")}</button>
        </div>
      </main>
    );
  }

  return (
    <main className={shell} style={background}>
      <div className="mx-auto max-w-2xl">
        <header className="mb-4">
          <h1 className="text-xl font-extrabold">{t("vn.order.heading")}</h1>
          <p className="text-sm text-white/55">{t("ac.open.table", { t: table })} · {t("ac.open.noSignup")}</p>
        </header>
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
            </div>
          </div>
        )}
        {Object.entries(groups).map(([name, items]) => (
          <section key={name} className="mb-5">
            <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wider text-white/50">{name === RECOMMENDED ? `⭐ ${t("vn.order.recommended")}` : name}</h2>
            <div className="space-y-2">
              {items.map((p) => (
                <div key={p.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                  {p.imageUrl ? <img src={p.imageUrl} alt="" width={48} height={48} loading="lazy" className="h-12 w-12 rounded-xl object-cover" /> : <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-lg">🍸</span>}
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}</p><p className="text-sm text-amber-300">{money(Number(p.price))}</p>{!!p.freeDrinkQty && <p className="mt-0.5 inline-block rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-bold text-emerald-200">{t("vn.free.badge", { n: p.freeDrinkQty })}</p>}</div>
                  {(cart[p.id] || 0) > 0 ? (
                    <div className="flex flex-shrink-0 items-center gap-2">
                      <button type="button" onClick={() => sub(p.id)} aria-label={t("vn.order.decrease")} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15"><Minus className="h-5 w-5" /></button>
                      <span className="min-w-5 text-center font-bold" aria-live="polite">{cart[p.id]}</span>
                      <button type="button" onClick={() => add(p.id)} aria-label={t("vn.order.increase")} className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400 text-black"><Plus className="h-5 w-5" /></button>
                    </div>
                  ) : <button type="button" onClick={() => add(p.id)} className="min-h-11 flex-shrink-0 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-black">{t("vn.order.add")}</button>}
                </div>
              ))}
            </div>
          </section>
        ))}
        {data && products.length === 0 && <p className="py-10 text-center text-white/40">{t("vn.order.menuSoon")}</p>}
        {products.length > 0 && shown.length === 0 && menuFilterActive(menuFilter) && (
          <div className="py-10 text-center">
            <p className="text-white/50">{t("vn.order.noMatch")}</p>
            <button type="button" onClick={clearFilters} className="mt-3 min-h-[44px] rounded-xl bg-amber-400 px-5 font-bold text-black">{t("vn.order.clearFilters")}</button>
          </div>
        )}
        {lines.length > 0 && <div aria-hidden className="h-40" />}
      </div>
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3">
          <div className="mx-auto max-w-2xl rounded-2xl border border-amber-400/30 bg-[#160f2a] p-3 shadow-2xl">
            <div className="mb-2 flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-amber-300" /><span className="text-sm font-bold">{t("vn.order.itemsN", { n: lines.reduce((s, [, q]) => s + q, 0) })}</span><span className="ml-auto font-extrabold text-amber-300">{money(total)}</span></div>
            <div className="max-h-64 overflow-y-auto">
              {lines.map(([id, q]) => { const p = byId.get(Number(id)); return p?.freeDrinkQty ? (
                <FreeDrinkPicker key={id} parentName={p.name} allowance={p.freeDrinkQty * q} options={p.freeDrinkItems || []} value={freePicks[p.id] || {}} onChange={(next) => setFreePicks((all) => ({ ...all, [p.id]: next }))} />
              ) : null; })}
            </div>
            <button type="button" onClick={() => place.mutate()} disabled={place.isPending} className="mt-2 min-h-12 w-full rounded-xl py-3 font-bold text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{t("vn.order.sendToTable")}</button>
          </div>
        </div>
      )}
    </main>
  );
}
