// Admin › Redemptions: quests waiting for a staff check, and (main admin) the quest settings.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation, localeTag } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { QUEST_KEYS, type QuestConfig, type QuestKey } from "@shared/quests";

interface PendingClaim { id: number; questKey: QuestKey; proof: string; createdAt: string; memberName: string }

const CLAIMS_KEY = ["/api/reborn/admin/quest-claims"];
const CONFIG_KEY = ["/api/reborn/admin/quests"];
const REFRESH_MS = 20_000;
const LINK_FIELDS = [["reward", "qsa.reward"], ["googleUrl", "qsa.google"], ["instagramUrl", "qsa.instagram"], ["tiktokUrl", "qsa.tiktok"]] as const;

export function QuestReview() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [zoomed, setZoomed] = useState<string>("");
  const { data: claims = [] } = useQuery<PendingClaim[]>({ queryKey: CLAIMS_KEY, queryFn: () => apiRequest("GET", CLAIMS_KEY[0]).then((r) => r.json()), refetchInterval: REFRESH_MS });
  const review = useMutation({
    mutationFn: ({ id, approve }: { id: number; approve: boolean }) => apiRequest("POST", `${CLAIMS_KEY[0]}/${id}`, { approve }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: CLAIMS_KEY }),
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-2 mb-4">
      <p className="font-bold text-sm">🎯 {t("qsa.title")} {claims.length > 0 && <span className="text-amber-300">({claims.length})</span>}</p>
      {claims.length === 0 && <p className="text-xs text-white/40">{t("qsa.empty")}</p>}
      {claims.map((claim) => (
        <div key={claim.id} className="rounded-2xl border border-white/10 bg-white/5 p-3 flex gap-3">
          <button onClick={() => setZoomed(claim.proof)} className="p-0 flex-shrink-0" aria-label={t("qsa.open")}>
            <img src={claim.proof} alt={t("qsa.open")} className="w-16 h-24 object-cover rounded-lg" />
          </button>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm">{claim.memberName}</p>
            <p className="text-xs text-white/60">{t(`qs.${claim.questKey}.title`)}</p>
            <p className="text-[11px] text-white/40">{new Date(claim.createdAt).toLocaleString(localeTag())}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <button disabled={review.isPending} onClick={() => review.mutate({ id: claim.id, approve: true })} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-black">✓ {t("qsa.approve")}</button>
              <button disabled={review.isPending} onClick={() => review.mutate({ id: claim.id, approve: false })} className="rounded-xl bg-red-500/20 px-4 py-2 text-sm font-bold text-red-300">✕ {t("qsa.reject")}</button>
            </div>
          </div>
        </div>
      ))}
      {(user as any)?.role === "admin" && <QuestSettings />}
      {zoomed && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={() => setZoomed("")}>
          <img src={zoomed} alt={t("qsa.open")} className="max-w-full max-h-full rounded-xl" />
        </div>
      )}
    </div>
  );
}

function QuestSettings() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data } = useQuery<QuestConfig>({ queryKey: CONFIG_KEY, queryFn: () => apiRequest("GET", CONFIG_KEY[0]).then((r) => r.json()) });
  const [draft, setDraft] = useState<QuestConfig | null>(null);
  useEffect(() => { if (data) setDraft(data); }, [data]);
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", CONFIG_KEY[0], draft).then((r) => r.json()),
    onSuccess: (saved: QuestConfig) => { setDraft(saved); toast({ title: t("qsa.saved") }); },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
  });
  if (!draft) return null;

  return (
    <details className="rounded-2xl border border-white/10 bg-white/5 p-3">
      <summary className="text-sm font-bold cursor-pointer">⚙️ {t("qsa.settings")}</summary>
      <div className="space-y-2 mt-3">
        {QUEST_KEYS.map((key) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.enabled[key]} onChange={(e) => setDraft({ ...draft, enabled: { ...draft.enabled, [key]: e.target.checked } })} />
            {t(`qs.${key}.title`)}
          </label>
        ))}
        <p className="text-[11px] text-amber-200/80">{t("qsa.googleWarning")}</p>
        {LINK_FIELDS.map(([field, label]) => (
          <label key={field} className="block text-xs text-white/60">
            {t(label)}
            <input value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: e.target.value })} className="arc-input w-full mt-1 text-sm" />
          </label>
        ))}
        <button onClick={() => save.mutate()} disabled={save.isPending} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black">{t("qsa.save")}</button>
      </div>
    </details>
  );
}
