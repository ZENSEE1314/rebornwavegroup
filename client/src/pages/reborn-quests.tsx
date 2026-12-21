import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { RebornLayout } from "@/components/RebornLayout";
import { ImageUpload } from "@/components/ImageUpload";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import type { QuestKey, QuestStatus } from "@shared/quests";
import { openInApp } from "@shared/appLink";

interface QuestData {
  quests: { key: QuestKey; claim: { status: QuestStatus; reason: string | null } | null }[];
  reward: string;
  googleUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
}

const ICONS: Record<QuestKey, string> = { google: "⭐", post: "🎬", follow: "❤️" };
const STEPS = [1, 2, 3];
const PROOF_MAX_SIDE = 1280;
const QUESTS_KEY = ["/api/reborn/quests"];

export default function RebornQuests() {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<QuestData>({ queryKey: QUESTS_KEY, queryFn: () => apiRequest("GET", "/api/reborn/quests").then((r) => r.json()) });

  return (
    <RebornLayout active="/quests" title={t("qs.title")}>
      <h1 className="text-xl font-extrabold">🎯 {t("qs.title")}</h1>
      <p className="text-sm text-white/60 mb-4">{t("qs.sub", { reward: data?.reward || "" })}</p>
      {!isLoading && !data?.quests?.length && <p className="text-center py-16 text-white/40">{t("qs.none")}</p>}
      <div className="space-y-3">
        {data?.quests?.map((quest) => <QuestCard key={quest.key} quest={quest} data={data} />)}
      </div>
    </RebornLayout>
  );
}

function QuestCard({ quest, data }: { quest: QuestData["quests"][number]; data: QuestData }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [proof, setProof] = useState("");
  const { key, claim } = quest;
  const send = useMutation({
    mutationFn: () => apiRequest("POST", `/api/reborn/quests/${key}`, { proof }).then((r) => r.json()),
    onSuccess: (reply) => { setProof(""); toast({ title: reply.message }); queryClient.invalidateQueries({ queryKey: QUESTS_KEY }); },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
  });
  const links = key === "google"
    ? [{ label: t("qs.openGoogle"), url: data.googleUrl }]
    : [{ label: "Instagram", url: data.instagramUrl }, { label: "TikTok", url: data.tiktokUrl }].filter((link) => link.url);
  const canSend = !claim || claim.status === "rejected";

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="flex items-start gap-3">
        <span className="text-3xl" aria-hidden="true">{ICONS[key]}</span>
        <div className="flex-1 min-w-0">
          <h2 className="font-extrabold leading-tight">{t(`qs.${key}.title`)}</h2>
          <p className="text-sm font-bold text-amber-300">🍹 {t("qs.win", { reward: data.reward })}</p>
        </div>
      </div>

      {canSend && (
        <>
          <ol className="mt-3 space-y-1 text-sm text-white/75 list-decimal pl-5">
            {STEPS.map((step) => <li key={step}>{t(`qs.${key}.step${step}`)}</li>)}
          </ol>
          {claim?.status === "rejected" && <p className="mt-3 text-sm text-red-300" role="status">{t("qs.rejected")} {claim.reason || ""}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {links.map((link) => (
              <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" onClick={(e) => openInApp(e, link.url)} className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-bold">
                {link.label} ↗
              </a>
            ))}
          </div>
          <div className="mt-3">
            <ImageUpload value={proof} onChange={setProof} output="jpeg" maxDim={PROOF_MAX_SIDE} quality={0.75} label={t("qs.addShot")} />
          </div>
          <button onClick={() => send.mutate()} disabled={!proof || send.isPending} className="arc-play mt-3 w-full justify-center disabled:opacity-50" style={{ padding: 12, fontSize: 13 }}>
            {t("qs.send")}
          </button>
        </>
      )}
      {claim?.status === "pending" && <p className="mt-3 rounded-xl bg-amber-400/10 px-3 py-2.5 text-sm text-amber-200" role="status">⏳ {t("qs.pending")}</p>}
      {claim?.status === "approved" && (
        <button onClick={() => navigate("/spin?tab=prizes")} className="mt-3 w-full rounded-xl bg-emerald-500/15 px-3 py-2.5 text-sm font-bold text-emerald-300">
          ✅ {t("qs.approved")}
        </button>
      )}
    </section>
  );
}
