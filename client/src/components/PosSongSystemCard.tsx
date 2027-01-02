import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Disc3 } from "lucide-react";

import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { apiRequest } from "@/lib/queryClient";

const APP_STATUS = "pos-song-system";
const CLOUD_STATUS = "/api/reborn/admin/karaoke";
const POLL_MS = 5000;
const CLOUD_POLL_MS = 15000;
const CARD = "mb-3 rounded-2xl border border-white/10 bg-white/5 p-3";
const LINK = "mb-3 mr-2 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70";

interface SongStatus { isOn: boolean; isRunning: boolean; lines: string[] }

// Admin: the song system connector inside the Reborn POS Windows app switches itself on when the POS opens, so opening
// the POS is all staff do. The button still turns it off for this session; reopening the POS turns it back on.
// A browser cannot run it, so there the setup file is offered instead.
export function PosSongSystemCard() {
  const desktop = typeof window !== "undefined" ? (window as any).rebornDesktop : undefined;
  const { t } = useTranslation();
  if (!desktop) return <a href="/api/reborn/admin/karaoke/setup-file" download className={LINK}>⬇ {t("pos.song.setupFile")}</a>;
  if (!desktop.setSongLink) return <p className={CARD + " text-xs text-white/70"}><a href="https://github.com/ZENSEE1314/rebornwavegroup/releases/download/pos-desktop-latest/RebornPOS-Setup.exe" target="_blank" rel="noreferrer" className="underline">{t("pos.song.update")}</a></p>;
  return <SongSwitch desktop={desktop} />;
}

function SongSwitch({ desktop }: { desktop: any }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: status } = useQuery<SongStatus | null>({ queryKey: [APP_STATUS], queryFn: () => desktop.songStatus(), refetchInterval: POLL_MS });
  const { data: cloud } = useQuery<{ online: boolean }>({ queryKey: [CLOUD_STATUS], queryFn: () => apiRequest("GET", CLOUD_STATUS).then((r) => r.json()), refetchInterval: CLOUD_POLL_MS });
  const isOn = !!status?.isOn;
  // Open POS = song system runs: link this PC once per POS opening when it is not linked yet.
  // A manual "Turn off" afterwards is respected until the POS is reopened (the ref is not reset).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!status || status.isOn || autoStarted.current) return;
    autoStarted.current = true;
    void (async () => {
      try {
        await desktop.setSongLink(await apiRequest("POST", `${CLOUD_STATUS}/pos-link`, {}).then((r) => r.json()));
        qc.invalidateQueries({ queryKey: [APP_STATUS] });
      } catch { /* POS keeps working; the button below can still turn it on */ }
    })();
  }, [status, desktop, qc]);
  const toggle = useMutation({
    mutationFn: async () => desktop.setSongLink(isOn ? null : await apiRequest("POST", `${CLOUD_STATUS}/pos-link`, {}).then((r) => r.json())),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [APP_STATUS] }); },
    onError: (error: Error) => { toast({ title: error.message, variant: "destructive" }); },
  });
  const isConnected = isOn && !!status?.isRunning && !!cloud?.online;
  const stateKey = isConnected ? "pos.song.connected" : isOn ? "pos.song.starting" : "pos.song.isOff";
  const lastLine = status?.lines[status.lines.length - 1];
  return (
    <div className={CARD}>
      <div className="flex items-center gap-2">
        <Disc3 className="h-4 w-4 text-fuchsia-300" />
        <p className="min-w-0 flex-1 text-sm font-bold">{t("pos.song.title")}</p>
        <button onClick={() => toggle.mutate()} disabled={toggle.isPending} className="min-h-11 rounded-xl bg-amber-300 px-4 text-sm font-black text-black disabled:opacity-50">{t(isOn ? "pos.song.off" : "pos.song.on")}</button>
      </div>
      <p className={"mt-1 text-xs " + (isConnected ? "text-emerald-300" : "text-white/60")} aria-live="polite">{isConnected ? "● " : "○ "}{t(stateKey)}</p>
      {isOn && lastLine && <p className="mt-1 break-all font-mono text-[10px] text-white/50">{lastLine}</p>}
      <p className="mt-1 text-[11px] text-white/50">{t("pos.song.help")}</p>
    </div>
  );
}
