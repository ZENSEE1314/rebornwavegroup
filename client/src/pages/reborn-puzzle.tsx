import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RebornLayout } from "@/components/RebornLayout";
import { VenueScanner } from "@/components/VenueScan";
import { DressedPet } from "@/pages/reborn-pet";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";

export const PUZZLE_ME_KEY = ["/api/reborn/puzzle/me"];
const TICK_MS = 1000;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const PIECE_COUNT = 4;
const PIECE_GRID = 2;
const EGG_TIERS = ["bronze", "silver", "gold", "rainbow"] as const;
const TIER_COLOR: Record<string, string> = { bronze: "#cd7f32", silver: "#cbd5e1", gold: "#f5c542", rainbow: "linear-gradient(135deg,#f87171,#fbbf24,#4ade80,#60a5fa,#c084fc)" };

type Level = { level: number; exp: number; levelStart: number; nextAt: number | null; progress: number };
type Prize = { id: number; tier: string; name: string; imageUrl: string | null; emoji: string | null; pieces: number[]; setsWon: number; soldOut: boolean };
type Egg = { id: number; tier: string; hatchAt: string; ready: boolean };
type Mine = {
  on: boolean;
  rules: { minSpend: number; bronzeMax: number; silverMax: number; rainbowFrom: number; hatchHours: Record<string, number>; rpPerExp: number };
  pet: ({ id: number; name: string; gender?: string } & Level) | null;
  eggs: Egg[];
  opened: { id: number; tier: string; slot: number | null; won: boolean; prize: string | null }[];
  prizes: Prize[];
  wins: { id: number; name: string; status: string; createdAt: string }[];
};
type OpenResult = { prize: { name: string; imageUrl: string | null; emoji: string | null }; slot: number; isNew: boolean; wins: number; autoGiven: string[] };

export function useMyPuzzle() {
  return useQuery<Mine>({ queryKey: PUZZLE_ME_KEY, queryFn: () => apiRequest("GET", "/api/reborn/puzzle/me").then((r) => r.json()), refetchInterval: 60_000 });
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), TICK_MS); return () => clearInterval(id); }, []);
  return now;
}

export function EggBadge({ tier, size = 56 }: { tier: string; size?: number }) {
  const color = TIER_COLOR[tier] || TIER_COLOR.bronze;
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, background: color, fontSize: size * 0.58, boxShadow: "0 0 14px rgba(255,255,255,.18)" }}>
      <span style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,.4))" }}>🥚</span>
    </span>
  );
}

function useLeft(hatchAt: string) {
  const { t } = useTranslation();
  const now = useNow();
  const minutes = Math.max(0, Math.ceil((new Date(hatchAt).getTime() - now) / MS_PER_MINUTE));
  if (minutes <= 0) return null;
  return minutes >= MINUTES_PER_HOUR ? t("pz.hm", { h: Math.floor(minutes / MINUTES_PER_HOUR), m: minutes % MINUTES_PER_HOUR }) : t("pz.m", { m: minutes });
}

export function LevelBar({ pet }: { pet: Level & { name: string } }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-sm font-extrabold">{pet.name}</p>
        <p className="shrink-0 rounded-full bg-amber-300/20 px-2.5 py-0.5 text-xs font-black text-amber-200">{t("pz.level", { n: pet.level })}</p>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: `${Math.round(pet.progress * 100)}%`, background: "linear-gradient(90deg,#fbbf24,#f472b6)" }} />
      </div>
      <p className="mt-1 text-[11px] text-white/55">{pet.nextAt === null ? t("pz.expMax") : t("pz.exp", { a: pet.exp.toLocaleString(), b: pet.nextAt.toLocaleString() })}</p>
    </div>
  );
}

// The prize picture cut into 4 pieces: a piece you hold shows its part, the others stay hidden.
function PieceBoard({ prize, pieces, fresh, size }: { prize: Pick<Prize, "imageUrl" | "emoji" | "name">; pieces: number[]; fresh?: number; size: number }) {
  return (
    <div className="grid shrink-0 gap-0.5 overflow-hidden rounded-xl bg-black/40 p-0.5" style={{ width: size, height: size, gridTemplateColumns: `repeat(${PIECE_GRID}, 1fr)` }}>
      {Array.from({ length: PIECE_COUNT }, (_, i) => {
        const held = (pieces[i] || 0) > 0;
        const style = held && prize.imageUrl
          ? { backgroundImage: `url(${prize.imageUrl})`, backgroundSize: `${PIECE_GRID * 100}% ${PIECE_GRID * 100}%`, backgroundPosition: `${(i % PIECE_GRID) * 100}% ${Math.floor(i / PIECE_GRID) * 100}%` }
          : undefined;
        return (
          <div key={i} className={`relative flex items-center justify-center overflow-hidden rounded-md text-xs ${held ? "bg-white/15" : "bg-white/5 text-white/25"} ${fresh === i ? "ring-2 ring-amber-300" : ""}`} style={style}>
            {held && !prize.imageUrl && <span style={{ fontSize: size / 4 }}>{prize.emoji || "🎁"}</span>}
            {!held && <span className="font-black">{i + 1}</span>}
            {held && (pieces[i] || 0) > 1 && <span className="absolute bottom-0 right-0.5 rounded bg-black/60 px-1 text-[9px] font-bold">×{pieces[i]}</span>}
          </div>
        );
      })}
    </div>
  );
}

function EggCard({ egg, onOpen, opening }: { egg: Egg; onOpen: () => void; opening: boolean }) {
  const { t } = useTranslation();
  const left = useLeft(egg.hatchAt);
  const ready = egg.ready || left === null;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
      <EggBadge tier={egg.tier} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{t(`pz.tier.${egg.tier}`)}</p>
        <p className={`text-xs ${ready ? "font-bold text-emerald-300" : "text-white/55"}`}>{ready ? t("pz.ready") : t("pz.hatchIn", { t: left })}</p>
      </div>
      <button onClick={onOpen} disabled={!ready || opening} className="shrink-0 rounded-xl px-4 py-2 text-sm font-black text-black disabled:opacity-35" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>
        {opening ? t("pz.opening") : t("pz.open")}
      </button>
    </div>
  );
}

function ResultModal({ result, onClose }: { result: OpenResult; onClose: () => void }) {
  const { t } = useTranslation();
  const won = result.wins > 0;
  const given = result.autoGiven.includes(result.prize.name);
  const pieces = Array.from({ length: PIECE_COUNT }, (_, i) => (i === result.slot ? 1 : 0));
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 text-white">
      <div className="w-full max-w-xs rounded-3xl border border-white/15 bg-[#14101f] p-5 text-center">
        <p className="mb-3 text-lg font-black">{won ? t("pz.won", { name: result.prize.name }) : t("pz.got", { n: result.slot + 1, name: result.prize.name })}</p>
        <div className="mb-3 flex justify-center"><PieceBoard prize={result.prize} pieces={won ? [1, 1, 1, 1] : pieces} fresh={won ? undefined : result.slot} size={140} /></div>
        {!won && <p className="text-sm text-white/65">{result.isNew ? t("pz.gotNew") : t("pz.gotRepeat")}</p>}
        {won && <p className="text-sm text-amber-200">{given ? t("pz.wonAuto") : t("pz.wonShow")}</p>}
        <button onClick={onClose} className="mt-4 w-full rounded-xl px-4 py-3 font-black text-black" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{t("pz.close")}</button>
      </div>
    </div>
  );
}

function Rules({ rules }: { rules: Mine["rules"] }) {
  const { t } = useTranslation();
  return (
    <details className="rounded-2xl border border-white/10 bg-white/5 p-3 text-sm">
      <summary className="cursor-pointer font-bold">{t("pz.rules")}</summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-white/70">
        <li>{t("pz.rule.eggs", { min: money(rules.minSpend), b: money(rules.bronzeMax), s: money(rules.silverMax), g: money(rules.rainbowFrom - 1), r: money(rules.rainbowFrom) })}</li>
        <li>{t("pz.rule.hatch", { a: rules.hatchHours.bronze, b: rules.hatchHours.silver, c: rules.hatchHours.gold, d: rules.hatchHours.rainbow })}</li>
        <li>{t("pz.rule.puzzle")}</li>
        <li>{t("pz.rule.exp", { rp: money(rules.rpPerExp) })}</li>
      </ul>
    </details>
  );
}

// A scanned receipt QR holds a link such as https://host/egg?c=TOKEN; the page of that link claims the egg.
function eggSearchOf(scanned: string): string | null {
  try {
    const url = new URL(scanned);
    return url.pathname === "/egg" && url.searchParams.get("c") ? url.search : null;
  } catch {
    return null;
  }
}

function MineTab({ data }: { data: Mine }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<OpenResult | null>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const open = useMutation({
    mutationFn: (id: number) => { setOpeningId(id); return apiRequest("POST", `/api/reborn/eggs/${id}/open`).then((r) => r.json()); },
    onSuccess: (d: OpenResult) => { setResult(d); qc.invalidateQueries({ queryKey: PUZZLE_ME_KEY }); },
    onError: (e: any) => toast({ title: t("pz.openFailed"), description: e.message, variant: "destructive" }),
    onSettled: () => setOpeningId(null),
  });
  const onScan = (text: string) => {
    setScanning(false);
    const search = eggSearchOf(text);
    if (search) window.location.assign(`/egg${search}`);
    else toast({ title: t("pz.badQr"), variant: "destructive" });
  };
  const prizesByTier = EGG_TIERS.map((tier) => ({ tier, list: data.prizes.filter((p) => p.tier === tier) })).filter((g) => g.list.length);
  return (
    <div className="space-y-4">
      <button onClick={() => setScanning(true)} className="w-full rounded-2xl px-4 py-3.5 text-left font-black text-black" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>
        📷 {t("pz.scan")}<span className="block text-xs font-medium text-black/65">{t("pz.scanHint")}</span>
      </button>
      {scanning && <VenueScanner onDetect={onScan} onClose={() => setScanning(false)} />}

      <section>
        <h2 className="mb-2 text-sm font-black uppercase tracking-wider text-white/60">{t("pz.eggs")}</h2>
        {data.eggs.length === 0
          ? <p className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/55">{t("pz.noEggs", { min: money(data.rules.minSpend) })}</p>
          : <div className="space-y-2">{data.eggs.map((egg) => <EggCard key={egg.id} egg={egg} opening={openingId === egg.id} onOpen={() => open.mutate(egg.id)} />)}</div>}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-black uppercase tracking-wider text-white/60">{t("pz.prizes")}</h2>
        {prizesByTier.length === 0 && <p className="text-sm text-white/55">{t("pz.noPrizes")}</p>}
        {prizesByTier.map(({ tier, list }) => (
          <div key={tier} className="mb-3">
            <p className="mb-1.5 flex items-center gap-2 text-xs font-bold text-white/70"><EggBadge tier={tier} size={22} />{t(`pz.tier.${tier}`)}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {list.map((prize) => (
                <div key={prize.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-2.5">
                  <PieceBoard prize={prize} pieces={prize.pieces} size={76} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{prize.name}</p>
                    <p className="text-xs text-white/55">{t("pz.pieces", { n: prize.pieces.filter((n) => n > 0).length })}</p>
                    {prize.setsWon > 0 && <p className="text-xs font-bold text-amber-200">{t("pz.setsWon", { n: prize.setsWon })}</p>}
                    {prize.soldOut && <p className="text-xs font-bold text-rose-300">{t("pz.soldOut")}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-black uppercase tracking-wider text-white/60">{t("pz.wins")}</h2>
        {data.wins.length === 0
          ? <p className="text-sm text-white/55">{t("pz.noWins")}</p>
          : <div className="space-y-2">{data.wins.map((win) => (
            <div key={win.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
              <div className="min-w-0"><p className="truncate text-sm font-bold">🏆 {win.name}</p><p className="text-[11px] text-white/45">{new Date(win.createdAt).toLocaleDateString()}</p></div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${win.status === "pending" ? "bg-amber-300/20 text-amber-200" : "bg-emerald-400/15 text-emerald-200"}`}>{win.status === "pending" ? t("pz.winPending") : t("pz.winDone")}</span>
            </div>))}</div>}
      </section>

      {data.opened.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-black uppercase tracking-wider text-white/60">{t("pz.history")}</h2>
          <div className="space-y-1.5">{data.opened.map((egg) => (
            <p key={egg.id} className="flex items-center gap-2 text-xs text-white/65"><EggBadge tier={egg.tier} size={20} />{egg.prize && egg.slot !== null ? t("pz.histPiece", { n: egg.slot + 1, name: egg.prize }) : t("pz.histNone")}{egg.won && " 🏆"}</p>))}</div>
        </section>
      )}

      <Rules rules={data.rules} />
      {result && <ResultModal result={result} onClose={() => setResult(null)} />}
    </div>
  );
}

type RankRow = { rank: number; userId: string; name: string; petId: number; petName: string; gender?: string; level: number; exp: number; worn: Record<string, string>; isMe: boolean };

function RankRowView({ row, home }: { row: RankRow; home: any }) {
  const { t } = useTranslation();
  const medal = row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : null;
  return (
    <div className={`flex items-center gap-3 rounded-2xl border p-2.5 ${row.isMe ? "border-amber-300/60 bg-amber-300/10" : "border-white/10 bg-white/5"}`}>
      <span className="w-8 shrink-0 text-center text-sm font-black text-white/70">{medal || row.rank}</span>
      <div className="relative h-[72px] w-[60px] shrink-0 rounded-xl" style={{ background: "radial-gradient(circle at 50% 40%, #fff3d6, #f3c98b)" }}>
        {home ? <DressedPet home={home} worn={row.worn} alt={row.petName} gender={row.gender} /> : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-extrabold">{row.name}{row.isMe && <span className="ml-1.5 text-[11px] text-amber-200">({t("pz.rank.you")})</span>}</p>
        <p className="truncate text-xs text-white/55">{row.petName}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="rounded-full bg-amber-300/20 px-2.5 py-0.5 text-xs font-black text-amber-200">{t("pz.level", { n: row.level })}</p>
        <p className="mt-0.5 text-[10px] text-white/45">{row.exp.toLocaleString()} EXP</p>
      </div>
    </div>
  );
}

function RankTab() {
  const { t } = useTranslation();
  const { data } = useQuery<{ total: number; rows: RankRow[]; me: RankRow | null }>({ queryKey: ["/api/reborn/pet-ranking"], queryFn: () => apiRequest("GET", "/api/reborn/pet-ranking").then((r) => r.json()), refetchInterval: 60_000 });
  const { data: home } = useQuery<any>({ queryKey: ["/api/reborn/pet-home"], queryFn: () => apiRequest("GET", "/api/reborn/pet-home").then((r) => r.json()) });
  if (!data) return null;
  return (
    <div className="space-y-2">
      <p className="flex items-center justify-between text-xs text-white/55"><b className="text-sm text-white">{t("pz.rank.title")}</b>{t("pz.rank.of", { n: data.total })}</p>
      {data.rows.length === 0 && <p className="py-6 text-center text-sm text-white/55">{t("pz.rank.empty")}</p>}
      {data.rows.map((row) => <RankRowView key={row.userId} row={row} home={home} />)}
      {data.me && <><p className="pt-2 text-center text-xs text-white/50">{t("pz.rank.yours", { n: data.me.rank })}</p><RankRowView row={data.me} home={home} /></>}
    </div>
  );
}

export default function RebornPuzzle() {
  const { t } = useTranslation();
  const { data } = useMyPuzzle();
  const [tab, setTab] = useState<"mine" | "rank">(() => (new URLSearchParams(window.location.search).get("tab") === "rank" ? "rank" : "mine"));
  return (
    <RebornLayout active="/puzzle" title={t("pz.title")}>
      <div className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-3">
        {data?.pet ? <LevelBar pet={data.pet} /> : data && <p className="text-sm text-white/60">{t("pz.noPet")}</p>}
      </div>
      <div className="mb-4 flex gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
        {(["mine", "rank"] as const).map((key) => (
          <button key={key} onClick={() => setTab(key)} className={`flex-1 rounded-xl py-2 text-sm font-bold ${tab === key ? "text-black" : "text-white/60"}`} style={tab === key ? { background: "linear-gradient(90deg,#c9a84c,#f0d787)" } : undefined}>{t(`pz.tab.${key}`)}</button>
        ))}
      </div>
      {tab === "mine" ? data && <MineTab data={data} /> : <RankTab />}
    </RebornLayout>
  );
}

// The page a receipt QR opens: /egg?c=TOKEN. Logged-out visitors are sent to log in first and come back here.
export function RebornEggClaim() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const token = new URLSearchParams(window.location.search).get("c") || "";
  const [done, setDone] = useState<{ message: string; exp: number } | null>(null);
  const claim = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/egg/claim", { token }).then((r) => r.json()),
    onSuccess: (d) => { setDone({ message: d.message, exp: d.exp || 0 }); qc.invalidateQueries({ queryKey: PUZZLE_ME_KEY }); },
    onError: (e: any) => toast({ title: t("pz.claim.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <RebornLayout active="/puzzle" title={t("pz.claim.title")}>
      <div className="mx-auto max-w-sm rounded-3xl border border-white/10 bg-white/5 p-6 text-center">
        <div className="mb-3 text-6xl">🥚</div>
        {!token && <p className="text-sm text-white/65">{t("pz.claim.none")}</p>}
        {token && !done && <>
          <p className="mb-4 text-sm text-white/65">{t("pz.claim.intro")}</p>
          <button onClick={() => claim.mutate()} disabled={claim.isPending} className="w-full rounded-xl px-4 py-3 font-black text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{claim.isPending ? t("pz.claim.working") : t("pz.claim.btn")}</button>
        </>}
        {done && <>
          <p className="mb-1 text-base font-extrabold text-amber-200">{done.message}</p>
          {done.exp > 0 && <p className="mb-3 text-sm text-emerald-300">{t("pz.claim.exp", { n: done.exp })}</p>}
          <a href="/puzzle" className="mt-2 inline-block w-full rounded-xl bg-white/10 px-4 py-3 font-bold">{t("pz.claim.go")}</a>
        </>}
      </div>
    </RebornLayout>
  );
}
