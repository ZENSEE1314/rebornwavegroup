import { useEffect, useState, useId } from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RebornLayout } from "@/components/RebornLayout";
import { VenueScanner } from "@/components/VenueScan";
import { DressedPet } from "@/pages/reborn-pet";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { eggImage } from "@/lib/egg-images";
import { PIECE_LAYOUTS, PUZZLE_SLOTS } from "@shared/puzzleEggs";
import { money } from "@/lib/money";

export const PUZZLE_ME_KEY = ["/api/reborn/puzzle/me"];
const TICK_MS = 1000;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MANY_PIECES = 12;
const colsRowsOf = (count: number): [number, number] => PIECE_LAYOUTS[count] || PIECE_LAYOUTS[PUZZLE_SLOTS];
const EGG_TIERS = ["bronze", "silver", "gold", "rainbow"] as const;
const MS_PER_HOUR = 3_600_000;
const PORTRAIT_RATIO = 4 / 3;
const TIER_ACCENT: Record<string, string> = { bronze: "#e0955a", silver: "#cbd5e1", gold: "#fbbf24", rainbow: "#c084fc" };
const GOLD_BUTTON = "linear-gradient(90deg,#c9a84c,#f0d787)";

// Game-style motion for this page. Only transform / opacity move; reduced motion switches it all off.
const GAME_CSS = `
@keyframes pzg-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes pzg-wobble{0%,60%,100%{transform:rotate(0)}10%{transform:rotate(-9deg)}20%{transform:rotate(8deg)}30%{transform:rotate(-6deg)}40%{transform:rotate(4deg)}50%{transform:rotate(-2deg)}}
@keyframes pzg-shine{from{transform:translateX(-130%) skewX(-20deg)}to{transform:translateX(330%) skewX(-20deg)}}
@keyframes pzg-glow{0%,100%{opacity:.35}50%{opacity:1}}
@keyframes pzg-pop{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.1);opacity:1}100%{transform:scale(1)}}
@keyframes pzg-spin{to{transform:rotate(360deg)}}
@keyframes pzg-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes pzg-beat{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
.pzg-float{animation:pzg-float 3s ease-in-out infinite}
.pzg-wobble{animation:pzg-wobble 2.4s ease-in-out infinite;transform-origin:50% 85%}
.pzg-beat{animation:pzg-beat 1.4s ease-in-out infinite}
.pzg-in{animation:pzg-in .5s ease-out both}
.pzg-pop{animation:pzg-pop .55s cubic-bezier(.2,1.3,.4,1) both}
.pzg-glowlayer{animation:pzg-glow 1.8s ease-in-out infinite}
.pzg-shine{position:relative;overflow:hidden}
.pzg-shine::after{content:"";position:absolute;top:0;bottom:0;left:0;width:35%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:pzg-shine 2.6s ease-in-out infinite}
.pzg-rays{background:conic-gradient(from 0deg,rgba(253,230,138,0),rgba(253,230,138,.35),rgba(253,230,138,0) 12%,rgba(244,114,182,.3) 25%,rgba(253,230,138,0) 37%,rgba(253,230,138,.35) 50%,rgba(253,230,138,0) 62%,rgba(244,114,182,.3) 75%,rgba(253,230,138,0) 87%);animation:pzg-spin 9s linear infinite}
@media (prefers-reduced-motion:reduce){.pzg-float,.pzg-wobble,.pzg-beat,.pzg-in,.pzg-pop,.pzg-glowlayer,.pzg-rays,.pzg-shine::after{animation:none!important}}
`;

type Level = { level: number; exp: number; levelStart: number; nextAt: number | null; progress: number };
type Prize = { id: number; tier: string; pieceCount: number; name: string; imageUrl: string | null; emoji: string | null; pieces: number[]; setsWon: number; soldOut: boolean };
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
type OpenResult = { prize: { name: string; imageUrl: string | null; emoji: string | null; pieceCount?: number }; slot: number; isNew: boolean; wins: number; autoGiven: string[] };

export function useMyPuzzle() {
  return useQuery<Mine>({ queryKey: PUZZLE_ME_KEY, queryFn: () => apiRequest("GET", "/api/reborn/puzzle/me").then((r) => r.json()), refetchInterval: 60_000 });
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), TICK_MS); return () => clearInterval(id); }, []);
  return now;
}

export function EggBadge({ tier, size = 56 }: { tier: string; size?: number }) {
  return <img src={eggImage(tier)} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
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
        <div className="pzg-shine h-full rounded-full" style={{ width: `${Math.max(4, Math.round(pet.progress * 100))}%`, background: "linear-gradient(90deg,#fbbf24,#f472b6)", boxShadow: "0 0 12px rgba(251,191,36,.6)" }} />
      </div>
      <p className="mt-1 text-[11px] text-white/55">{pet.nextAt === null ? t("pz.expMax") : t("pz.exp", { a: pet.exp.toLocaleString(), b: pet.nextAt.toLocaleString() })}</p>
    </div>
  );
}

// Jigsaw geometry: the picture is a 300 x 400 sheet cut into cols x rows pieces with knobs on every inner edge.
const SHEET_W = 300;
const SHEET_H = 400;
const KNOB_POINTS: [number, number][] = [[0.35, 0], [0.44, 0], [0.4, 0.08], [0.39, 0.11], [0.34, 0.22], [0.44, 0.3], [0.5, 0.3], [0.56, 0.3], [0.66, 0.22], [0.61, 0.11], [0.6, 0.08], [0.56, 0], [0.65, 0]];

// One side of a piece from (ax,ay) to (bx,by); `bulge` +1 = knob sticks out, -1 = knob sits in, 0 = straight edge.
function jigsawSide(ax: number, ay: number, bx: number, by: number, nx: number, ny: number, bulge: number): string {
  if (!bulge) return ` L ${bx} ${by}`;
  const length = Math.hypot(bx - ax, by - ay);
  const at = ([u, w]: [number, number]) => `${(ax + (bx - ax) * u + nx * bulge * w * length).toFixed(1)} ${(ay + (by - ay) * u + ny * bulge * w * length).toFixed(1)}`;
  const p = KNOB_POINTS;
  return ` L ${at(p[0])} C ${at(p[1])}, ${at(p[2])}, ${at(p[3])} C ${at(p[4])}, ${at(p[5])}, ${at(p[6])} C ${at(p[7])}, ${at(p[8])}, ${at(p[9])} C ${at(p[10])}, ${at(p[11])}, ${at(p[12])} L ${bx} ${by}`;
}

const knobDown = (r: number, c: number) => (r * 7 + c * 13 + 3) % 2 === 0;
const knobRight = (r: number, c: number) => (r * 11 + c * 5 + 1) % 2 === 0;

function jigsawPath(col: number, row: number, cols: number, rows: number): string {
  const cw = SHEET_W / cols;
  const ch = SHEET_H / rows;
  const x0 = col * cw, y0 = row * ch, x1 = x0 + cw, y1 = y0 + ch;
  const top = row === 0 ? 0 : knobDown(row - 1, col) ? -1 : 1;
  const bottom = row === rows - 1 ? 0 : knobDown(row, col) ? 1 : -1;
  const left = col === 0 ? 0 : knobRight(row, col - 1) ? -1 : 1;
  const right = col === cols - 1 ? 0 : knobRight(row, col) ? 1 : -1;
  return `M ${x0} ${y0}` + jigsawSide(x0, y0, x1, y0, 0, -1, top) + jigsawSide(x1, y0, x1, y1, 1, 0, right) + jigsawSide(x1, y1, x0, y1, 0, 1, bottom) + jigsawSide(x0, y1, x0, y0, -1, 0, left) + " Z";
}

// The prize picture cut like a jigsaw: a piece you hold shows its part, the others stay hidden behind their number.
// Portrait (3:4). With no `size` it fills the width it is given.
function PieceBoard({ prize, pieces, fresh, size }: { prize: Pick<Prize, "imageUrl" | "emoji" | "name"> & { tier?: string }; pieces: number[]; fresh?: number; size?: number }) {
  const boardId = useId().replace(/:/g, "");
  const [cols, rows] = colsRowsOf(pieces.length);
  const cw = SHEET_W / cols;
  const ch = SHEET_H / rows;
  const unit = Math.min(cw, ch);
  const accent = TIER_ACCENT[prize.tier || ""] || TIER_ACCENT.bronze;
  const paths = pieces.map((_, i) => jigsawPath(i % cols, Math.floor(i / cols), cols, rows));
  const style = size ? { width: size, height: size * PORTRAIT_RATIO } : { aspectRatio: "3 / 4" };
  return (
    <div className={`overflow-hidden rounded-xl ${size ? "shrink-0" : "w-full"}`} style={{ ...style, background: `${accent}55` }}>
      <svg viewBox={`0 0 ${SHEET_W} ${SHEET_H}`} className="block h-full w-full" role="img" aria-label={prize.name}>
        <defs>{paths.map((d, i) => <clipPath key={i} id={`${boardId}-${i}`}><path d={d} /></clipPath>)}</defs>
        {pieces.map((count, i) => {
          const held = count > 0;
          const cx = (i % cols) * cw + cw / 2;
          const cy = Math.floor(i / cols) * ch + ch / 2;
          return (
            <g key={i}>
              <path d={paths[i]} fill={held ? `${accent}66` : `${accent}cc`} />
              {held && prize.imageUrl && <image href={prize.imageUrl} x={0} y={0} width={SHEET_W} height={SHEET_H} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${boardId}-${i})`} />}
              {held && !prize.imageUrl && <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={unit * 0.4}>{prize.emoji || "🎁"}</text>}
              {!held && <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={unit * 0.34} fontWeight={900} fill="#fff" fillOpacity={0.85}>{i + 1}</text>}
              <path d={paths[i]} fill="none" stroke={fresh === i ? "#fcd34d" : "rgba(20,16,31,.85)"} strokeWidth={fresh === i ? unit * 0.06 : unit * 0.03} strokeLinejoin="round" />
              {count > 1 && <g><circle cx={cx + cw * 0.22} cy={cy - ch * 0.22} r={unit * 0.15} fill="#fcd34d" /><text x={cx + cw * 0.22} y={cy - ch * 0.22} textAnchor="middle" dominantBaseline="central" fontSize={unit * 0.16} fontWeight={900} fill="#000">×{count}</text></g>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// The whole picture: pieces you hold show, the rest are covered. Duplicates are listed.
function PrizeView({ prize, onClose }: { prize: Prize; onClose: () => void }) {
  const { t } = useTranslation();
  const accent = TIER_ACCENT[prize.tier] || TIER_ACCENT.bronze;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/85 p-4 text-white" onClick={onClose}>
      <div className="pzg-pop w-full max-w-xs rounded-3xl border bg-[#14101f] p-4 text-center" style={{ borderColor: accent, boxShadow: `0 0 36px ${accent}55` }} onClick={(e) => e.stopPropagation()}>
        <p className="mb-3 text-base font-black">{prize.name}</p>
        <PieceBoard prize={prize} pieces={prize.pieces} />
        <div className="mt-3 flex max-h-28 flex-wrap justify-center gap-1.5 overflow-y-auto">
          {prize.pieces.map((count, i) => <span key={i} className={`rounded-full px-2.5 py-1 text-xs font-bold ${count > 1 ? "bg-amber-300 text-black" : count === 1 ? "bg-white/15" : "bg-white/5 text-white/35"}`}>{t("pz.pieceN", { n: i + 1 })} ×{count}</span>)}
        </div>
        <button onClick={onClose} className="mt-4 w-full rounded-xl px-4 py-3 font-black text-black" style={{ background: GOLD_BUTTON }}>{t("pz.close")}</button>
      </div>
    </div>,
    document.body
  );
}

function EggCard({ egg, hours, onOpen, opening }: { egg: Egg; hours: number; onOpen: () => void; opening: boolean }) {
  const { t } = useTranslation();
  const now = useNow();
  const left = useLeft(egg.hatchAt);
  const ready = egg.ready || left === null;
  const accent = TIER_ACCENT[egg.tier] || TIER_ACCENT.bronze;
  const total = Math.max(1, hours) * MS_PER_HOUR;
  const done = ready ? 1 : Math.min(1, Math.max(0, 1 - (new Date(egg.hatchAt).getTime() - now) / total));
  return (
    <div className="pzg-in relative overflow-hidden rounded-2xl border p-3" style={{ borderColor: ready ? accent : "rgba(255,255,255,.1)", background: ready ? `linear-gradient(135deg, ${accent}26, rgba(255,255,255,.04))` : "rgba(255,255,255,.05)" }}>
      {ready && <div className="pzg-glowlayer pointer-events-none absolute inset-0 rounded-2xl" style={{ boxShadow: `inset 0 0 22px ${accent}66, 0 0 22px ${accent}55` }} />}
      <div className="relative flex items-center gap-3">
        <div className="relative shrink-0">
          {ready && <div className="pzg-rays absolute -inset-3 rounded-full opacity-80" style={{ maskImage: "radial-gradient(circle, #000 35%, transparent 70%)", WebkitMaskImage: "radial-gradient(circle, #000 35%, transparent 70%)" }} />}
          <div className={ready ? "pzg-wobble relative" : "pzg-float relative opacity-80"}><EggBadge tier={egg.tier} size={64} /></div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black" style={{ color: accent }}>{t(`pz.tier.${egg.tier}`)}</p>
          <p className={`text-xs ${ready ? "font-black text-emerald-300" : "text-white/60"}`}>{ready ? t("pz.ready") : t("pz.hatchIn", { t: left })}</p>
          {!ready && (
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${Math.round(done * 100)}%`, background: `linear-gradient(90deg, ${accent}, #ffffff55)` }} />
            </div>
          )}
        </div>
        <button onClick={onOpen} disabled={!ready || opening} className={`shrink-0 rounded-xl px-4 py-2 text-sm font-black text-black disabled:opacity-30 ${ready && !opening ? "pzg-beat" : ""}`} style={{ background: GOLD_BUTTON, boxShadow: ready ? "0 0 16px rgba(240,215,135,.7)" : undefined }}>
          {opening ? t("pz.opening") : ready ? t("pz.tapOpen") : t("pz.open")}
        </button>
      </div>
    </div>
  );
}

// The "come back" line: what is ready now, or when the next egg hatches.
function ComeBack({ eggs, minSpend }: { eggs: Egg[]; minSpend: number }) {
  const { t } = useTranslation();
  const now = useNow();
  const ready = eggs.filter((egg) => egg.ready || new Date(egg.hatchAt).getTime() <= now).length;
  const waiting = eggs.filter((egg) => !egg.ready && new Date(egg.hatchAt).getTime() > now).map((egg) => new Date(egg.hatchAt).getTime()).sort((a, b) => a - b);
  const minutes = waiting.length ? Math.max(1, Math.ceil((waiting[0] - now) / MS_PER_MINUTE)) : 0;
  const when = minutes >= MINUTES_PER_HOUR ? t("pz.hm", { h: Math.floor(minutes / MINUTES_PER_HOUR), m: minutes % MINUTES_PER_HOUR }) : t("pz.m", { m: minutes });
  const text = ready > 0 ? t("pz.hook.ready", { n: ready }) : waiting.length ? t("pz.hook.next", { t: when }) : t("pz.hook.none", { min: money(minSpend) });
  return (
    <div className={`pzg-in flex items-center gap-3 rounded-2xl border px-3.5 py-3 ${ready > 0 ? "border-emerald-300/50 bg-emerald-400/10" : "border-white/10 bg-white/5"}`}>
      <span className={`text-2xl ${ready > 0 ? "pzg-beat" : "pzg-float"}`}>{ready > 0 ? "🎉" : waiting.length ? "⏳" : "🥚"}</span>
      <p className={`text-sm font-black ${ready > 0 ? "text-emerald-200" : "text-white/80"}`}>{text}</p>
    </div>
  );
}

function ResultModal({ result, onClose }: { result: OpenResult; onClose: () => void }) {
  const { t } = useTranslation();
  const won = result.wins > 0;
  const given = result.autoGiven.includes(result.prize.name);
  const total = result.prize.pieceCount || PUZZLE_SLOTS;
  const pieces = Array.from({ length: total }, (_, i) => (i === result.slot ? 1 : 0));
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/80 p-4 text-white">
      <div className="pzg-pop relative w-full max-w-xs overflow-hidden rounded-3xl border border-amber-300/40 bg-[#14101f] p-5 text-center" style={{ boxShadow: "0 0 40px rgba(251,191,36,.35)" }}>
        <div className="pzg-rays pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 opacity-70" />
        <div className="relative">
        <p className="mb-3 text-lg font-black">{won ? t("pz.won", { name: result.prize.name }) : t("pz.got", { n: result.slot + 1, name: result.prize.name })}</p>
        <div className="pzg-pop mb-3 flex justify-center"><PieceBoard prize={result.prize} pieces={won ? pieces.map(() => 1) : pieces} fresh={won ? undefined : result.slot} size={140} /></div>
        {!won && <p className="text-sm text-white/65">{result.isNew ? t("pz.gotNew") : t("pz.gotRepeat")}</p>}
        {won && <p className="text-sm text-amber-200">{given ? t("pz.wonAuto") : t("pz.wonShow")}</p>}
        <button onClick={onClose} className="mt-4 w-full rounded-xl px-4 py-3 font-black text-black" style={{ background: GOLD_BUTTON }}>{t("pz.close")}</button>
        </div>
      </div>
    </div>,
    document.body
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
  const { data: albumData } = useQuery<{ items: { id: number; prize: string; member: string; at: string }[] }>({ queryKey: ["/api/reborn/puzzle/album"], queryFn: () => apiRequest("GET", "/api/reborn/puzzle/album").then((r) => r.json()) });
  const album = albumData?.items ?? [];
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<OpenResult | null>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [viewing, setViewing] = useState<Prize | null>(null);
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
      <ComeBack eggs={data.eggs} minSpend={data.rules.minSpend} />

      <button onClick={() => setScanning(true)} className="pzg-shine w-full rounded-2xl px-4 py-3.5 text-left font-black text-black active:scale-[.98]" style={{ background: GOLD_BUTTON, boxShadow: "0 0 22px rgba(240,215,135,.35)" }}>
        📷 {t("pz.scan")}<span className="block text-xs font-medium text-black/65">{t("pz.scanHint")}</span>
      </button>
      {scanning && <VenueScanner onDetect={onScan} onClose={() => setScanning(false)} />}

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white/70 before:h-4 before:w-1 before:rounded-full before:bg-amber-300 before:content-['']">{t("pz.eggs")}</h2>
        {data.eggs.length === 0
          ? <p className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/55">{t("pz.noEggs", { min: money(data.rules.minSpend) })}</p>
          : <div className="space-y-2">{data.eggs.map((egg) => <EggCard key={egg.id} egg={egg} hours={data.rules.hatchHours[egg.tier] || 1} opening={openingId === egg.id} onOpen={() => open.mutate(egg.id)} />)}</div>}
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white/70 before:h-4 before:w-1 before:rounded-full before:bg-amber-300 before:content-['']">{t("pz.prizes")}</h2>
        {prizesByTier.length === 0 && <p className="text-sm text-white/55">{t("pz.noPrizes")}</p>}
        {prizesByTier.map(({ tier, list }) => (
          <div key={tier} className="mb-3">
            <p className="mb-1.5 flex items-center gap-2 text-xs font-black" style={{ color: TIER_ACCENT[tier] }}><EggBadge tier={tier} size={26} />{t(`pz.tier.${tier}`)}</p>
            <div className="grid grid-cols-2 gap-3">
              {list.map((prize) => {
                const held = prize.pieces.filter((n) => n > 0).length;
                const total = prize.pieces.length;
                const spare = prize.pieces.reduce((sum, n) => sum + Math.max(0, n - 1), 0);
                const accent = TIER_ACCENT[tier];
                return (
                <div key={prize.id} role="button" tabIndex={0} onClick={() => setViewing(prize)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setViewing(prize); }} className="pzg-in flex min-w-0 flex-col gap-2 rounded-2xl border p-2 text-left text-white cursor-pointer active:scale-[.98]" style={{ borderColor: held === total ? accent : `${accent}99`, background: `linear-gradient(160deg, ${accent}55, ${accent}1a)`, boxShadow: held === total ? `0 0 18px ${accent}88` : `0 0 10px ${accent}33` }}>
                  <PieceBoard prize={prize} pieces={prize.pieces} />
                  <div className="min-w-0 px-0.5">
                    <p className="truncate text-sm font-bold">{prize.name}</p>
                    <p className="text-xs text-white/60">{t("pz.pieces", { n: held, total })}</p>
                    <div className={`mt-1 flex ${total > MANY_PIECES ? "gap-px" : "gap-1"}`}>{prize.pieces.map((_, i) => <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i < held ? accent : "rgba(255,255,255,.12)", boxShadow: i < held ? `0 0 6px ${accent}` : undefined }} />)}</div>
                    {spare > 0 && <p className="mt-1 inline-block rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black text-black">{t("pz.spare", { n: spare })}</p>}
                    {prize.setsWon > 0 && <p className="text-xs font-bold text-amber-200">{t("pz.setsWon", { n: prize.setsWon })}</p>}
                    {prize.soldOut && <p className="text-xs font-bold text-rose-300">{t("pz.soldOut")}</p>}
                  </div>
                </div>
              ); })}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white/70 before:h-4 before:w-1 before:rounded-full before:bg-amber-300 before:content-['']">{t("pz.wins")}</h2>
        {data.wins.length === 0
          ? <p className="text-sm text-white/55">{t("pz.noWins")}</p>
          : <div className="space-y-2">{data.wins.map((win) => (
            <div key={win.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
              <div className="min-w-0"><p className="truncate text-sm font-bold">🏆 {win.name}</p><p className="text-[11px] text-white/45">{new Date(win.createdAt).toLocaleDateString()}</p></div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${win.status === "pending" ? "bg-amber-300/20 text-amber-200" : win.status === "rejected" ? "bg-rose-400/15 text-rose-200" : "bg-emerald-400/15 text-emerald-200"}`}>{win.status === "pending" ? t("pz.winPending") : win.status === "rejected" ? t("pz.winRejected") : t("pz.winDone")}</span>
            </div>))}</div>}
      </section>

      {album.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white/70 before:h-4 before:w-1 before:rounded-full before:bg-amber-300 before:content-['']">{t("pz.album")}</h2>
          <div className="grid grid-cols-2 gap-2">{album.map((item) => (
            <figure key={item.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
              <img src={`/api/reborn/puzzle/album/${item.id}/photo`} alt="" loading="lazy" className="aspect-square w-full object-cover" />
              <figcaption className="p-2 text-[11px] leading-tight text-white/75">{t("pz.albumGot", { name: item.member, prize: item.prize })}</figcaption>
            </figure>))}</div>
        </section>
      )}

      {data.opened.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white/70 before:h-4 before:w-1 before:rounded-full before:bg-amber-300 before:content-['']">{t("pz.history")}</h2>
          <div className="space-y-1.5">{data.opened.map((egg) => (
            <p key={egg.id} className="flex items-center gap-2 text-xs text-white/65"><EggBadge tier={egg.tier} size={20} />{egg.prize && egg.slot !== null ? t("pz.histPiece", { n: egg.slot + 1, name: egg.prize }) : t("pz.histNone")}{egg.won && " 🏆"}</p>))}</div>
        </section>
      )}

      <Rules rules={data.rules} />
      {result && <ResultModal result={result} onClose={() => setResult(null)} />}
      {viewing && <PrizeView prize={data.prizes.find((p) => p.id === viewing.id) || viewing} onClose={() => setViewing(null)} />}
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
      <div className="relative h-[72px] w-[60px] shrink-0 overflow-hidden rounded-xl [&_img]:!max-w-none" style={{ background: "radial-gradient(circle at 50% 40%, #fff3d6, #f3c98b)" }}>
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
      <style>{GAME_CSS}</style>
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-300/30 p-3" style={{ background: "linear-gradient(135deg, rgba(251,191,36,.14), rgba(192,132,252,.12))", boxShadow: "0 0 24px rgba(251,191,36,.15)" }}>
        {data?.pet && (
          <div className="pzg-float flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full border-2 border-amber-300 text-amber-100" style={{ background: "radial-gradient(circle at 35% 30%, #7c3aed, #1e1038)", boxShadow: "0 0 18px rgba(251,191,36,.55)" }}>
            <span className="text-[9px] font-black leading-none tracking-widest text-amber-300">LV</span>
            <span className="text-xl font-black leading-none">{data.pet.level}</span>
          </div>
        )}
        {data?.pet ? <LevelBar pet={data.pet} /> : data && <p className="text-sm text-white/60">{t("pz.noPet")}</p>}
      </div>
      <div className="mb-4 flex gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
        {(["mine", "rank"] as const).map((key) => (
          <button key={key} onClick={() => setTab(key)} className={`flex-1 rounded-xl py-2 text-sm font-black transition-all ${tab === key ? "text-black" : "text-white/60"}`} style={tab === key ? { background: GOLD_BUTTON, boxShadow: "0 0 14px rgba(240,215,135,.5)" } : undefined}>{key === "mine" ? "🧩 " : "🏆 "}{t(`pz.tab.${key}`)}</button>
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
        <div className="mb-3 flex justify-center gap-2">{["bronze", "silver", "gold", "rainbow"].map((tier) => <EggBadge key={tier} tier={tier} size={52} />)}</div>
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
