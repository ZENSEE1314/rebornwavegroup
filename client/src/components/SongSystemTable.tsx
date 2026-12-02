import { useTranslation } from "@/lib/i18n";

export interface SystemSong { id: string; title: string; artist: string; app?: boolean }

interface Props {
  songs: SystemSong[];
  isBusy: boolean;
  onControl: (action: "skip" | "repeat") => void;
  onOrder: (ids: string[]) => void;
  onRemove: (id: string) => void;
}

const HEAD = "px-2 py-1 text-left text-[11px] font-bold uppercase text-white/45";
const CELL = "px-2 py-2 align-top";
const BUTTON = "min-h-11 min-w-11 rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-30";
const PLAIN = BUTTON + " bg-white/10";
const DANGER = BUTTON + " bg-red-500/80 text-white";

const moved = (ids: string[], from: number, to: number) => {
  const next = ids.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

// The song system's own list in the order it plays. The first row is on now; staff re-order or remove the songs ordered on the system.
// The app's songs keep the order of the app queue (changed in its own table), so they only move when another song is moved past them.
export function SongSystemTable({ songs, isBusy, onControl, onOrder, onRemove }: Props) {
  const { t } = useTranslation();
  const waiting = songs.slice(1).map((song) => song.id);
  return (
    <table className="mt-2 w-full table-fixed text-sm">
      <thead>
        <tr><th className={HEAD + " w-9"}>#</th><th className={HEAD}>{t("admin.req.colSong")}</th><th className={HEAD + " w-[11.5rem]"}>{t("admin.req.colChange")}</th></tr>
      </thead>
      <tbody>
        {songs.map((song, row) => {
          const at = row - 1;
          const canMove = row > 0 && !song.app && !!song.id;
          return (
            <tr key={`${song.id}-${row}`} className={"border-t border-white/10 " + (row === 0 ? "bg-fuchsia-400/10" : "")}>
              <td className={CELL + " font-black text-amber-300"}>{row === 0 ? "▶" : row}</td>
              <td className={CELL + " break-words"}>
                <span className="font-semibold">{song.title}</span>{song.artist ? <span className="text-white/50"> · {song.artist}</span> : null}
                <span className={"block text-[11px] " + (song.app ? "text-amber-200" : "text-cyan-200")}>{row === 0 ? `${t("admin.req.nowPlaying")} · ` : ""}{t(song.app ? "admin.req.fromApp" : "vn.song.orderedOnSystem")}</span>
              </td>
              <td className={CELL}>
                <div className="flex flex-wrap gap-1">
                  {row === 0 && (<>
                    <button className={DANGER} disabled={isBusy} onClick={() => onControl("skip")}>⏭ {t("admin.req.skip")}</button>
                    <button className={PLAIN} disabled={isBusy} onClick={() => onControl("repeat")}>{t("admin.req.ctlRepeat")}</button>
                  </>)}
                  {canMove && (<>
                    <button className={PLAIN} disabled={isBusy || at === 0} aria-label={t("admin.req.boxNext")} title={t("admin.req.boxNext")} onClick={() => onOrder(moved(waiting, at, 0))}>⏫</button>
                    <button className={PLAIN} disabled={isBusy || at === 0} aria-label={t("admin.req.moveUp")} title={t("admin.req.moveUp")} onClick={() => onOrder(moved(waiting, at, at - 1))}>▲</button>
                    <button className={PLAIN} disabled={isBusy || at === waiting.length - 1} aria-label={t("admin.req.moveDown")} title={t("admin.req.moveDown")} onClick={() => onOrder(moved(waiting, at, at + 1))}>▼</button>
                    <button className={DANGER} disabled={isBusy} aria-label={t("admin.req.boxRemove")} title={t("admin.req.boxRemove")} onClick={() => onRemove(song.id)}>🗑</button>
                  </>)}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
