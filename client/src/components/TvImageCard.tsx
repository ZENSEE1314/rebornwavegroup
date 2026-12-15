import { useEffect, useState } from "react";
import { ImageUp, X } from "lucide-react";
import { ImageUpload } from "@/components/ImageUpload";
import { useTranslation } from "@/lib/i18n";
import { apiRequest } from "@/lib/queryClient";

interface Props { screens: Array<{ token: string; name: string; view: string }> }
interface TvStatus { token: string; name: string; online?: number; upToDate?: number }

const UNTIL_REMOVED = 0; // the picture stays on until the admin takes it off
const SECONDS = [5, 10, 20, 30, 60, UNTIL_REMOVED];
const DEFAULT_SECONDS = 10;
const NOTICE_MS = 6000;
const STATUS_EVERY_MS = 8000;
const PICTURE_WIDTH = 1280; // a poster this wide is sharp on a TV and still only ~150 KB
const PICTURE_QUALITY = 0.8;
const ALL_TVS = "all";
const card = "rounded-2xl bg-white/5 border border-white/10 p-4";
const field = "min-w-0 px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60";
const button = "inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-lg text-xs font-semibold bg-white/5 text-white/80 border border-white/10 disabled:opacity-40";

/** Admin › Lights & TV › TV: put a poster or photo on the TVs for a few seconds (it covers the picture, then goes away by itself). */
export default function TvImageCard({ screens }: Props) {
  const { t } = useTranslation();
  const [picture, setPicture] = useState("");
  const [caption, setCaption] = useState("");
  const [seconds, setSeconds] = useState(DEFAULT_SECONDS);
  const [target, setTarget] = useState(ALL_TVS);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<{ isError: boolean; text: string } | null>(null);
  const saved = screens.filter((screen) => screen.token);
  const [status, setStatus] = useState<TvStatus[]>([]);

  // Which TVs have their page open right now: a picture (or a gift) can only show on a TV whose page is open.
  const loadStatus = async () => {
    try { setStatus((await (await apiRequest("GET", "/api/reborn/admin/tv")).json()).screens ?? []); } catch { /* the notice on pressing Show says what went wrong */ }
  };
  useEffect(() => {
    void loadStatus();
    const timer = window.setInterval(() => void loadStatus(), STATUS_EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);
  const closedTvs = status.filter((tv) => tv.token && !tv.online);
  const oldTvs = status.filter((tv) => tv.token && tv.online && !tv.upToDate); // open, but a page from before pictures existed

  const say = (text: string, isError = false) => {
    setNotice({ isError, text });
    window.setTimeout(() => setNotice(null), NOTICE_MS);
  };

  const show = async () => {
    setIsBusy(true);
    try {
      const data = await (await apiRequest("POST", "/api/reborn/admin/tv/show-image", { image: picture, caption, seconds, token: target })).json();
      void loadStatus();
      if (!data.shown) say(t("admin.tv.img.noTv"), true);
      else if (!data.delivered) say(t("admin.tv.testNobody"), true);
      else say(t("admin.tv.img.sent", { n: data.screens }));
    } catch (error) {
      say(errorText(error), true);
    } finally {
      setIsBusy(false);
    }
  };

  const hide = async () => {
    try {
      await apiRequest("POST", "/api/reborn/admin/tv/hide-image", { token: target });
      say(t("admin.tv.img.hidden"));
    } catch (error) {
      say(errorText(error), true);
    }
  };

  return (
    <div className={card}>
      <h3 className="font-bold mb-1 flex items-center gap-2"><ImageUp className="w-4 h-4 text-cyan-300" /> {t("admin.tv.img.title")}</h3>
      <p className="text-[11px] text-white/60 mb-3">{t("admin.tv.img.intro")}</p>
      {status.some((tv) => tv.token) && (
        <ul className="mb-3 space-y-1 text-xs">
          {status.filter((tv) => tv.token).map((tv) => (
            <li key={tv.token} className={!tv.online ? "text-red-300" : tv.upToDate ? "text-emerald-300" : "text-amber-300"}>{!tv.online ? "❌" : tv.upToDate ? "✅" : "⚠️"} {tv.name}: {tv.online ? t("admin.tv.online", { n: tv.online }) : t("admin.tv.offline")}</li>
          ))}
        </ul>
      )}
      {closedTvs.length > 0 && <p className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-[11px] text-red-100">{t("admin.tv.img.notOpen", { name: closedTvs[0].name })}</p>}
      {oldTvs.length > 0 && <p className="mb-3 rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-[11px] text-amber-100">{t("admin.tv.img.oldPage", { name: oldTvs[0].name })}</p>}
      <ImageUpload value={picture} onChange={setPicture} label={t("admin.tv.img.pick")} output="jpeg" maxDim={PICTURE_WIDTH} quality={PICTURE_QUALITY} />
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-white/60 grow basis-56">{t("admin.tv.img.caption")}
          <input value={caption} maxLength={80} placeholder={t("admin.tv.img.captionPh")} onChange={(event) => setCaption(event.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-white/60 grow basis-32">{t("admin.tv.img.seconds")}
          <select value={seconds} onChange={(event) => setSeconds(Number(event.target.value))} className={field}>
            {SECONDS.map((n) => <option key={n} value={n}>{n === UNTIL_REMOVED ? t("admin.tv.img.forever") : t("admin.tv.img.secondsOption", { n })}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-white/60 grow basis-40">{t("admin.tv.img.target")}
          <select value={target} onChange={(event) => setTarget(event.target.value)} className={field}>
            <option value={ALL_TVS}>{t("admin.tv.img.all")}</option>
            {saved.map((screen) => <option key={screen.token} value={screen.token}>{screen.name}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={show} disabled={!picture || isBusy || saved.length === 0} className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-lg font-bold text-black text-sm bg-amber-400 disabled:opacity-40"><ImageUp className="w-4 h-4" /> {t("admin.tv.img.show")}</button>
        <button type="button" onClick={hide} disabled={saved.length === 0} className={button}><X className="w-4 h-4" /> {t("admin.tv.img.hide")}</button>
        {notice && <span role={notice.isError ? "alert" : "status"} className={`text-xs ${notice.isError ? "text-red-300" : "text-emerald-300"}`}>{notice.text}</span>}
      </div>
    </div>
  );
}

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/^\d{3}:\s*/, "");
}
