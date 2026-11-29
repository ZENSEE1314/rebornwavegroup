import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "@/lib/i18n";

const TIER_EMOJI_RING: Record<string, string> = { bronze: "#cd7f32", silver: "#cbd5e1", gold: "#f5c542", rainbow: "#c084fc" };

type StripData = {
  on: boolean;
  pet: { name: string; level: number; exp: number; nextAt: number | null; progress: number } | null;
  eggs: { id: number; tier: string; ready: boolean; hatchAt: string }[];
};

// On the pet page: the pet's level, and the eggs waiting to hatch (an egg that is ready glows). Opens the puzzles page.
export function PuzzleStrip() {
  const { t } = useTranslation();
  const { data } = useQuery<StripData>({ queryKey: ["/api/reborn/puzzle/me"], queryFn: () => apiRequest("GET", "/api/reborn/puzzle/me").then((r) => r.json()), refetchInterval: 60_000 });
  if (!data?.on) return null;
  const now = Date.now();
  const readyCount = data.eggs.filter((egg) => egg.ready || new Date(egg.hatchAt).getTime() <= now).length;
  return (
    <a href="/puzzle" className="mt-4 block rounded-2xl border border-amber-300/25 bg-gradient-to-r from-amber-300/10 to-fuchsia-400/10 p-3 text-white no-underline">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-black">🥚 {t("pz.strip.title")}</p>
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">{t("pz.strip.open")} ›</span>
      </div>
      {data.pet && (
        <div className="mt-2">
          <div className="flex items-baseline justify-between text-xs"><span className="font-bold">{t("pz.level", { n: data.pet.level })}</span><span className="text-white/55">{data.pet.nextAt === null ? t("pz.expMax") : t("pz.exp", { a: data.pet.exp.toLocaleString(), b: data.pet.nextAt.toLocaleString() })}</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${Math.round(data.pet.progress * 100)}%`, background: "linear-gradient(90deg,#fbbf24,#f472b6)" }} /></div>
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        {data.eggs.length === 0 && <p className="text-xs text-white/55">{t("pz.strip.none")}</p>}
        {data.eggs.slice(0, 6).map((egg) => {
          const ready = egg.ready || new Date(egg.hatchAt).getTime() <= now;
          return <span key={egg.id} className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-lg ${ready ? "animate-pulse" : "opacity-70"}`} style={{ background: TIER_EMOJI_RING[egg.tier], boxShadow: ready ? "0 0 12px #fde68a" : undefined }}>🥚</span>;
        })}
        {readyCount > 0 ? <p className="text-xs font-bold text-emerald-300">{t("pz.strip.ready", { n: readyCount })}</p> : data.eggs.length > 0 && <p className="text-xs text-white/55">{t("pz.strip.waiting", { n: data.eggs.length })}</p>}
      </div>
    </a>
  );
}
