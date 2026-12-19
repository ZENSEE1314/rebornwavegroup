import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { useAdminRole } from "@/hooks/useAdminRole";
import { eggImage } from "@/lib/egg-images";
import { PIECE_COUNTS } from "@shared/puzzleEggs";
import { ImageUpload } from "@/components/ImageUpload";

const EGG_TIERS = ["bronze", "silver", "gold", "rainbow"] as const;
const FIRST_TABLE_LEVEL = 2;
const MAX_LEVEL = 99;
const PERCENT = 100;
const SEARCH_DELAY_MS = 300;

type Config = {
  on: boolean; minSpend: number; bronzeMax: number; silverMax: number; rainbowFrom: number;
  hatchHours: Record<string, number>; staffBills: boolean; autoPrint: boolean; claimDays: number;
  rpPerExp: number; levelBase: number; levelStep: number; levelList: number[];
};
type Prize = { id: number; tier: string; name: string; imageUrl: string | null; emoji: string | null; weight: number; pieceCount: number; stockLimit: number | null; wonCount: number; homeItemId: string | null; productId: number | null; active: boolean; sortOrder: number };

const inputClass = "w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm text-white";
const panelClass = "rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3";
const goldButton = "rounded-xl px-4 py-2.5 text-sm font-black text-black disabled:opacity-40";
const goldStyle = { background: "linear-gradient(90deg,#c9a84c,#f0d787)" };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-xs text-white/60">{label}</span>{children}</label>;
}

function NumberBox({ value, onChange, min = 0 }: { value: number | string; onChange: (n: number) => void; min?: number }) {
  return <input type="number" inputMode="numeric" min={min} className={inputClass} value={value} onChange={(e) => onChange(Number(e.target.value))} />;
}

function Redeem() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<"pending" | "redeemed">("pending");
  const key = ["/api/reborn/admin/puzzle/wins", status];
  const { data } = useQuery<{ wins: { id: number; name: string; member: string; phone?: string | null; createdAt: string; redeemedAt?: string | null; hasPhoto?: boolean }[] }>({
    queryKey: key, queryFn: () => apiRequest("GET", `/api/reborn/admin/puzzle/wins?status=${status}`).then((r) => r.json()),
  });
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const hand = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/reborn/admin/puzzle/wins/${id}/redeem`, { photo: photos[id] || undefined }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { toast({ title: t("pza.red.handed") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/puzzle/wins"] }); },
    onError: (e: any) => toast({ title: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  return (
    <div className={panelClass}>
      <div className="flex gap-2">
        {(["pending", "redeemed"] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${status === s ? "bg-amber-300 text-black" : "bg-white/10 text-white/70"}`}>{t(s === "pending" ? "pza.red.pending" : "pza.red.done")}</button>
        ))}
      </div>
      {data?.wins.length === 0 && <p className="text-sm text-white/55">{t("pza.red.none")}</p>}
      {data?.wins.map((win) => (
        <div key={win.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/25 p-3">
          <div className="min-w-0"><p className="truncate text-sm font-bold">🏆 {win.name}</p><p className="truncate text-xs text-white/55">{win.member}{win.phone ? ` · ${win.phone}` : ""} · {new Date(win.redeemedAt || win.createdAt).toLocaleString()}</p></div>
          {status === "redeemed" && win.hasPhoto && <img src={`/api/reborn/puzzle/album/${win.id}/photo`} alt="" className="h-12 w-12 rounded-lg object-cover" />}
          {status === "pending" && (
            <div className="flex w-full items-center justify-between gap-3">
              <ImageUpload value={photos[win.id]} onChange={(photo) => setPhotos((all) => ({ ...all, [win.id]: photo }))} label={t("pza.red.photo")} output="jpeg" maxDim={900} quality={0.75} />
              <button onClick={() => hand.mutate(win.id)} disabled={hand.isPending} className={goldButton} style={goldStyle}>{t("pza.red.hand")}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Rules() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<{ config: Config; curve: number[] }>({ queryKey: ["/api/reborn/admin/puzzle/config"], queryFn: () => apiRequest("GET", "/api/reborn/admin/puzzle/config").then((r) => r.json()) });
  const [cfg, setCfg] = useState<Config | null>(null);
  const [curve, setCurve] = useState<number[]>([]);
  useEffect(() => { if (data) { setCfg(data.config); setCurve(data.curve); } }, [data]);
  const save = useMutation({
    mutationFn: (config: Config) => apiRequest("PUT", "/api/reborn/admin/puzzle/config", { config }).then((r) => r.json()),
    onSuccess: (d) => { toast({ title: t("pza.set.saved") }); setCfg(d.config); setCurve(d.curve); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/puzzle/config"] }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  if (!cfg) return null;
  const set = <K extends keyof Config>(key: K, value: Config[K]) => setCfg({ ...cfg, [key]: value });
  // Typing in the level table saves the whole table as the exact list, so every box keeps what the screen shows.
  const setLevel = (level: number, value: number) => {
    const next = curve.slice();
    next[level] = value;
    setCurve(next);
    set("levelList", next.slice(FIRST_TABLE_LEVEL, MAX_LEVEL + 1));
  };
  const fromFormula = () => { setCfg({ ...cfg, levelList: [] }); };
  const tick = (key: "on" | "staffBills" | "autoPrint", label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={cfg[key]} onChange={(e) => set(key, e.target.checked)} />{label}</label>
  );
  return (
    <div className={panelClass}>
      {tick("on", t("pza.set.on"))}
      <div className="flex flex-col gap-3">
        <Field label={t("pza.set.minSpend")}><NumberBox value={cfg.minSpend} onChange={(n) => set("minSpend", n)} /></Field>
        <Field label={t("pza.set.bronzeMax")}><NumberBox value={cfg.bronzeMax} onChange={(n) => set("bronzeMax", n)} /></Field>
        <Field label={t("pza.set.silverMax")}><NumberBox value={cfg.silverMax} onChange={(n) => set("silverMax", n)} /></Field>
        <Field label={t("pza.set.rainbowFrom")}><NumberBox value={cfg.rainbowFrom} onChange={(n) => set("rainbowFrom", n)} /></Field>
      </div>
      <p className="text-xs font-bold text-white/70">{t("pza.set.hatch")}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {EGG_TIERS.map((tier) => <Field key={tier} label={t(`pz.tier.${tier}`)}><NumberBox value={cfg.hatchHours[tier]} onChange={(n) => set("hatchHours", { ...cfg.hatchHours, [tier]: n })} /></Field>)}
      </div>
      {tick("staffBills", t("pza.set.staff"))}
      {tick("autoPrint", t("pza.set.autoPrint"))}
      <div className="flex flex-col gap-3">
        <Field label={t("pza.set.claimDays")}><NumberBox min={1} value={cfg.claimDays} onChange={(n) => set("claimDays", n)} /></Field>
        <Field label={t("pza.set.rpPerExp")}><NumberBox min={1} value={cfg.rpPerExp} onChange={(n) => set("rpPerExp", n)} /></Field>
        <Field label={t("pza.set.levelBase")}><NumberBox min={1} value={cfg.levelBase} onChange={(n) => set("levelBase", n)} /></Field>
        <Field label={t("pza.set.levelStep")}><NumberBox value={cfg.levelStep} onChange={(n) => set("levelStep", n)} /></Field>
      </div>
      <button onClick={() => save.mutate(cfg)} disabled={save.isPending} className={goldButton} style={goldStyle}>{t("pza.set.save")}</button>

      <details className="rounded-xl bg-black/25 p-3">
        <summary className="cursor-pointer text-sm font-bold">{t("pza.set.table")}</summary>
        <p className="my-2 text-xs text-white/55">{t("pza.set.tableHint")}</p>
        <button onClick={fromFormula} className="mb-3 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">{t("pza.set.fromFormula")}</button>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: MAX_LEVEL - FIRST_TABLE_LEVEL + 1 }, (_, i) => i + FIRST_TABLE_LEVEL).map((level) => (
            <label key={level} className="block text-[11px] text-white/55">{t("pza.set.level", { n: level })}
              <input type="number" min={1} className={inputClass} value={curve[level] ?? ""} onChange={(e) => setLevel(level, Number(e.target.value))} />
            </label>
          ))}
        </div>
        <button onClick={() => save.mutate(cfg)} disabled={save.isPending} className={`mt-3 ${goldButton}`} style={goldStyle}>{t("pza.set.save")}</button>
      </details>
    </div>
  );
}

const blankPrize = (tier: string): Partial<Prize> => ({ tier, name: "", imageUrl: null, emoji: "", weight: 10, pieceCount: 4, stockLimit: null, homeItemId: null, productId: null, active: true });

function PrizeForm({ initial, homeItems, products, onDone }: { initial: Partial<Prize>; homeItems: { id: string; name: string; emoji: string }[]; products: { id: number; name: string }[]; onDone: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [p, setP] = useState<Partial<Prize>>(initial);
  const save = useMutation({
    mutationFn: () => (p.id ? apiRequest("PATCH", `/api/reborn/admin/puzzle/prizes/${p.id}`, p) : apiRequest("POST", "/api/reborn/admin/puzzle/prizes", p)).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("pza.pr.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/puzzle/prizes"] }); onDone(); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  return (
    <div className="space-y-3 rounded-xl bg-black/30 p-3">
      <Field label={t("pza.pr.name")}><input className={inputClass} value={p.name || ""} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
      <div className="flex flex-col gap-3">
        <Field label={t("pza.pr.egg")}>
          <select className={inputClass} value={p.tier} onChange={(e) => setP({ ...p, tier: e.target.value })}>{EGG_TIERS.map((tier) => <option key={tier} value={tier}>{t(`pz.tier.${tier}`)}</option>)}</select>
        </Field>
        <Field label={t("pza.pr.pieces")}>
          <select className={inputClass} value={p.pieceCount ?? 4} onChange={(e) => setP({ ...p, pieceCount: Number(e.target.value) })}>{PIECE_COUNTS.map((n) => <option key={n} value={n}>{t("pza.pr.piecesN", { n })}</option>)}</select>
        </Field>
        <Field label={t("pza.pr.weight")}><NumberBox value={p.weight ?? 0} onChange={(n) => setP({ ...p, weight: n })} /></Field>
        <Field label={t("pza.pr.limit")}><input type="number" min={0} className={inputClass} value={p.stockLimit ?? ""} onChange={(e) => setP({ ...p, stockLimit: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
        <Field label={t("pza.pr.emoji")}><input className={inputClass} value={p.emoji || ""} maxLength={8} onChange={(e) => setP({ ...p, emoji: e.target.value })} /></Field>
        <Field label={t("pza.pr.homeItem")}>
          <select className={inputClass} value={p.homeItemId || ""} onChange={(e) => setP({ ...p, homeItemId: e.target.value || null })}>
            <option value="">{t("pza.pr.homeItemNone")}</option>
            {homeItems.map((item) => <option key={item.id} value={item.id}>{item.emoji} {item.name}</option>)}
          </select>
        </Field>
        <Field label={t("pza.pr.product")}>
          <select className={inputClass} value={p.productId || ""} onChange={(e) => setP({ ...p, productId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{t("pza.pr.productNone")}</option>
            {products.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
      </div>
      <div><p className="mb-1 text-xs text-white/60">{t("pza.pr.image")}</p><ImageUpload value={p.imageUrl || ""} onChange={(v: string) => setP({ ...p, imageUrl: v || null })} maxDim={800} label={t("pza.pr.image")} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={p.active !== false} onChange={(e) => setP({ ...p, active: e.target.checked })} />{t("pza.pr.active")}</label>
      <div className="flex gap-2">
        <button onClick={() => save.mutate()} disabled={save.isPending} className={goldButton} style={goldStyle}>{t("pza.pr.save")}</button>
        <button onClick={onDone} className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold">{t("pza.pr.cancel")}</button>
      </div>
    </div>
  );
}

function Prizes() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<{ prizes: Prize[]; homeItems: { id: string; name: string; emoji: string }[] }>({ queryKey: ["/api/reborn/admin/puzzle/prizes"], queryFn: () => apiRequest("GET", "/api/reborn/admin/puzzle/prizes").then((r) => r.json()) });
  const { data: products = [] } = useQuery<{ id: number; name: string }[]>({ queryKey: ["/api/reborn/pos/products"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
  const [editing, setEditing] = useState<Partial<Prize> | null>(null);
  const remove = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/puzzle/prizes/${id}`).then((r) => r.json()),
    onSuccess: (d) => { toast({ title: t("pza.pr.deleted"), description: d.switchedOff ? t("pza.pr.switchedOff") : undefined }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/puzzle/prizes"] }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  if (!data) return null;
  const done = () => setEditing(null);
  return (
    <div className="space-y-3">
      {EGG_TIERS.map((tier) => {
        const list = data.prizes.filter((p) => p.tier === tier);
        const total = list.filter((p) => p.active).reduce((sum, p) => sum + p.weight, 0);
        return (
          <div key={tier} className={panelClass}>
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-black"><img src={eggImage(tier)} alt="" width={36} height={36} className="h-9 w-9 object-contain" />{t(`pz.tier.${tier}`)}</p>
              <button onClick={() => setEditing(blankPrize(tier))} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold">+ {t("pza.pr.add")}</button>
            </div>
            {list.length === 0 && <p className="text-xs text-amber-200">{t("pza.pr.none")}</p>}
            {list.map((prize) => (
              <div key={prize.id} className={`flex items-center gap-3 rounded-xl bg-black/25 p-2.5 ${prize.active ? "" : "opacity-50"}`}>
                {prize.imageUrl ? <img src={prize.imageUrl} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-white/10 text-2xl">{prize.emoji || "🎁"}</span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{prize.name}{!prize.active && ` (${t("pza.pr.off")})`}</p>
                  <p className="text-[11px] text-white/55">{prize.active && total > 0 ? t("pza.pr.chance", { p: Math.round((prize.weight / total) * PERCENT) }) : ""} · {t("pza.pr.won", { n: prize.wonCount })}{prize.stockLimit !== null ? ` / ${prize.stockLimit}` : ""}</p>
                </div>
                <button onClick={() => setEditing(prize)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold">✎</button>
                <button onClick={() => { if (window.confirm(t("pza.pr.deleteAsk"))) remove.mutate(prize.id); }} className="rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-200">{t("pza.pr.delete")}</button>
              </div>
            ))}
            {editing && editing.tier === tier && (editing.id === undefined || list.some((p) => p.id === editing.id)) && <PrizeForm key={editing.id ?? "new"} initial={editing} homeItems={data.homeItems} products={products} onDone={done} />}
          </div>
        );
      })}
    </div>
  );
}

function Pets() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const id = setTimeout(() => setTerm(search.trim()), SEARCH_DELAY_MS); return () => clearTimeout(id); }, [search]);
  const { data } = useQuery<{ pets: { id: number; name: string; firstName?: string; lastName?: string; username?: string; phone?: string; level: number; exp: number; nextAt: number | null }[] }>({
    queryKey: ["/api/reborn/admin/puzzle/pets", term], queryFn: () => apiRequest("GET", `/api/reborn/admin/puzzle/pets?search=${encodeURIComponent(term)}`).then((r) => r.json()),
  });
  const [draft, setDraft] = useState<Record<number, { field: "level" | "exp" | "add"; value: string }>>({});
  const apply = useMutation({
    mutationFn: (v: { id: number; field: string; value: string }) => apiRequest("POST", `/api/reborn/admin/puzzle/pets/${v.id}/exp`, { [v.field]: v.value }).then((r) => r.json()),
    onSuccess: (_d, v) => { toast({ title: t("pza.pt.done") }); setDraft((d) => ({ ...d, [v.id]: { field: "level", value: "" } })); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/puzzle/pets"] }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  return (
    <div className={panelClass}>
      <input className={inputClass} placeholder={t("pza.pt.search")} value={search} onChange={(e) => setSearch(e.target.value)} />
      {data?.pets.length === 0 && <p className="text-sm text-white/55">{t("pza.pt.none")}</p>}
      {data?.pets.map((pet) => {
        const d = draft[pet.id] || { field: "level" as const, value: "" };
        const who = [pet.firstName, pet.lastName].filter(Boolean).join(" ") || pet.username || "—";
        return (
          <div key={pet.id} className="rounded-xl bg-black/25 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-bold">{pet.name} <span className="font-normal text-white/55">· {who}{pet.phone ? ` · ${pet.phone}` : ""}</span></p>
              <p className="shrink-0 text-xs font-black text-amber-200">{t("pz.level", { n: pet.level })} · {pet.exp.toLocaleString()} EXP</p>
            </div>
            <div className="mt-2 flex gap-2">
              <select className="rounded-xl border border-white/15 bg-black/30 px-2 text-sm" value={d.field} onChange={(e) => setDraft({ ...draft, [pet.id]: { ...d, field: e.target.value as any } })}>
                <option value="level">{t("pza.pt.setLevel")}</option><option value="exp">{t("pza.pt.setExp")}</option><option value="add">{t("pza.pt.addExp")}</option>
              </select>
              <input type="number" min={0} className={inputClass} value={d.value} onChange={(e) => setDraft({ ...draft, [pet.id]: { ...d, value: e.target.value } })} />
              <button onClick={() => apply.mutate({ id: pet.id, field: d.field, value: d.value })} disabled={!d.value || apply.isPending} className={goldButton} style={goldStyle}>{t("pza.pt.apply")}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Admin › Pet: prizes to hand over (staff too), then the egg rules, the prizes of each egg and every pet's level (main admin).
export function PuzzleAdmin() {
  const { t } = useTranslation();
  const role = useAdminRole();
  const isAdmin = role === "admin";
  const subs = [{ key: "redeem", label: t("pza.sub.redeem") }, ...(isAdmin ? [{ key: "rules", label: t("pza.sub.rules") }, { key: "prizes", label: t("pza.sub.prizes") }, { key: "pets", label: t("pza.sub.pets") }] : [])];
  const [sub, setSub] = useState("redeem");
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-black">🥚 {t("pza.title")}</h2>
      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/5 p-1">
        {subs.map((s) => <button key={s.key} onClick={() => setSub(s.key)} className={`min-w-[96px] flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold ${sub === s.key ? "text-black" : "text-white/60"}`} style={sub === s.key ? goldStyle : undefined}>{s.label}</button>)}
      </div>
      {sub === "redeem" && <Redeem />}
      {isAdmin && sub === "rules" && <Rules />}
      {isAdmin && sub === "prizes" && <Prizes />}
      {isAdmin && sub === "pets" && <Pets />}
    </section>
  );
}
