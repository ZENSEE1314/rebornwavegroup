import { ScanFirstCard, VenueScanner, useVenueCheckIn } from "@/components/VenueScan";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { RebornLayout } from "@/components/RebornLayout";
import { useToast } from "@/hooks/use-toast";
import { useTranslation, localeTag } from "@/lib/i18n";
import { Search, Music2, Check, Clock, X, Plus, ExternalLink, Mic2, Loader2 } from "lucide-react";
import { filterSongs, isFilterOn, MAX_WORDS_STEP, SONG_LANGS, type SongFilter, type SongLang } from "@shared/songFilter";

const TABS = ["Songs", "Queue", "My Requests"] as const;
const TAB_KEYS: Record<(typeof TABS)[number], string> = { "Songs": "vn.song.tabSongs", "Queue": "vn.song.tabQueue", "My Requests": "vn.song.tabMine" };

function useDebounced(value: string, delay = 450) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(value.trim()), delay); return () => window.clearTimeout(timer); }, [value, delay]);
  return debounced;
}

const LIBRARY_SHOWN = 100;
const MATCHING_SINGERS_SHOWN = 12;
const SLOW_RETRY_MS = 4_000;
type SearchResponse = { songs: any[]; spotifyConnected: boolean; freeCatalogConnected: boolean; boxConnected?: boolean; slow?: boolean; youtubeOn?: boolean };

export default function RebornSong() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Songs");
  const { t: tr } = useTranslation();
  return (
    <RebornLayout active="/songs" title={tr("vn.song.title")}>
      <div className="flex gap-1 p-1 rounded-full bg-white/5 border border-white/10 mb-5">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 py-2 rounded-full text-xs font-semibold transition-colors ${tab === t ? "text-black" : "text-white/60"}`} style={tab === t ? { background: "linear-gradient(90deg,#c9a84c,#f0d787)" } : undefined}>{tr(TAB_KEYS[t])}</button>
        ))}
      </div>
      {tab !== "Queue" && <NowSinging onOpen={() => setTab("Queue")} />}
      {tab === "Songs" && <SongSystem />}
      {tab === "Queue" && <QueueBoard />}
      {tab === "My Requests" && <MyRequests />}
    </RebornLayout>
  );
}

// "400: message" → "message" (the server's translated text).
const errText = (e: any) => String(e?.message || "").replace(/^\d{3}:\s*/, "");
// Table mode: members must scan their table QR before any song request.
function useSongQueueInfo() {
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/song-queue-info"], queryFn: () => apiRequest("GET", "/api/reborn/song-queue-info").then((r) => r.json()), refetchInterval: 15000, refetchOnWindowFocus: true });
  return data;
}
function TableScanNotice({ qi }: { qi: any }) {
  const { t } = useTranslation();
  if (qi?.needTable) return <ScanFirstCard show what="song" />;
  if (qi?.mode === "table" && qi?.table) return <ScanAgainRow label={t("vn.kos.checkedInTable", { t: qi.table })} />;
  return null;
}
// Checked in: the table is shown with a camera button right at the top, to scan another table QR without scrolling.
function ScanAgainRow({ label }: { label: string }) {
  const { t } = useTranslation();
  const [scanning, setScanning] = useState(false);
  const checkIn = useVenueCheckIn();
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-emerald-300">✓ {label}</p>
        <button type="button" onClick={() => setScanning(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-300 px-3 py-2 text-xs font-bold text-black">📷 {t("vn.kos.scanTableQr")}</button>
      </div>
      {scanning && <VenueScanner onClose={() => setScanning(false)} onDetect={(code) => { setScanning(false); checkIn(code); }} />}
    </>
  );
}

// The live song queue (no staff approval): who's singing now and everyone waiting.
function useSongQueue() {
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/song-queue"], queryFn: () => apiRequest("GET", "/api/reborn/song-queue").then((r) => r.json()), refetchInterval: 8000, refetchOnWindowFocus: true });
  return data;
}
const who = (t: (k: string, v?: any) => string, r: any) => [r.table ? t("vn.song.tableShort", { t: r.table }) : "", r.name || t("vn.song.guest")].filter(Boolean).join(" · ");
function NowSinging({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const q = useSongQueue();
  if (!q?.nowPlaying && !q?.queue?.length) return null;
  const mine = (q.queue || []).find((r: any) => r.mine);
  return (
    <button onClick={onOpen} className="w-full mb-4 text-left rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-3 flex items-center gap-3">
      <Mic2 className="w-5 h-5 text-fuchsia-300 flex-shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block text-[11px] text-fuchsia-200/80">{q.nowPlaying ? t("vn.song.nowSinging") : t("vn.song.nobodySinging")}{q.paused ? ` · ⏸ ${t("vn.song.paused")}` : ""}</span>
        {q.nowPlaying && <span className="block text-sm font-bold truncate">{who(t, q.nowPlaying)} — {q.nowPlaying.title}</span>}
        <span className="block text-[11px] text-white/55">{mine ? t("vn.song.yourTurnIn", { n: mine.position }) : t("vn.song.waitingN", { n: q.queue?.length || 0 })}</span>
      </span>
      <span className="text-xs font-bold text-amber-300 flex-shrink-0">{t("vn.song.seeQueue")} →</span>
    </button>
  );
}
// Buttons for everyone at the venue: analog (the singer's own voice) and tone of the song on now, pause / play, mute and the volumes.
const MEMBER_CONTROLS = [["voice", "vn.song.ctlAnalog"], ["pause", "vn.song.ctlPause"], ["mute", "vn.song.ctlMute"], ["musicDown", "vn.song.ctlMusicDown"], ["musicUp", "vn.song.ctlMusicUp"], ["micDown", "vn.song.ctlMicDown"], ["micUp", "vn.song.ctlMicUp"], ["toneDown", "vn.song.ctlToneDown"], ["toneNormal", "vn.song.ctlToneNormal"], ["toneUp", "vn.song.ctlToneUp"]] as const;
function MemberControls() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const queue = useSongQueue();
  const isMine = !!queue?.nowPlaying?.mine; // the controls are for the song you chose in the app, while it plays; the rest is for staff
  const voiceOn = queue?.nowPlaying?.vocal === "original";
  // Analog is a set-state, not a blind toggle: one tap asks for the opposite of what is shown, carries a command id
  // (a retry/double-send is deduped on the server), and the button stays locked until the queue shows the new state
  // — before, it re-enabled the instant the server answered, so a second tap flipped the voice straight back.
  const voiceLock = useRef(0);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const press = useMutation({
    mutationFn: (v: { action: string; vocal?: string; commandId?: string }) => apiRequest("POST", "/api/reborn/songs/box-control", v).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (_d: any, v: any) => { if (v.action === "voice") qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); },
    onError: (e: any) => toast({ title: t("vn.common.failed"), description: errText(e), variant: "destructive" }),
  });
  const tap = (action: string) => {
    if (action !== "voice") { press.mutate({ action }); return; }
    if (voiceBusy || Date.now() - voiceLock.current < 3000) return;
    voiceLock.current = Date.now();
    setVoiceBusy(true);
    window.setTimeout(() => setVoiceBusy(false), 3000);
    press.mutate({ action, vocal: voiceOn ? "karaoke" : "original", commandId: Math.random().toString(36).slice(2) + Date.now().toString(36) });
  };
  if (!isMine) return <p className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/50">🎚️ {t("vn.song.ctlOwnOnly")}</p>;
  return (
    <div className="rounded-3xl border border-white/10 bg-white/5 p-3">
      <p className="mb-2 text-xs font-bold text-white/60">🎚️ {t("vn.song.ctlTitle")}</p>
      <div className="grid grid-cols-3 gap-2">
        {MEMBER_CONTROLS.map(([action, label]) => (
          <button key={action} type="button" onClick={() => tap(action)} disabled={press.isPending || (action === "voice" && voiceBusy)} aria-pressed={action === "voice" ? voiceOn : undefined} className={`rounded-xl px-2 py-2.5 text-xs font-bold disabled:opacity-50 ${action === "voice" ? `col-span-3 ${voiceOn ? "bg-amber-400 text-black" : "bg-white/10"}` : "bg-white/10"}`}>{t(label)}{action === "voice" ? ` · ${voiceOn ? t("vn.song.voiceOn") : t("vn.song.voiceOff")}` : ""}</button>
        ))}
      </div>
    </div>
  );
}

function QueueBoard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useSongQueue();
  // Skip / repeat the song you are singing: one tap, no confirmation.
  const act = useMutation({
    mutationFn: (v: { id: number; what: "skip" | "repeat" }) => apiRequest("POST", `/api/reborn/songs/my-requests/${v.id}/${v.what}`, {}).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); },
    onError: (e: any) => toast({ title: t("vn.common.failed"), description: errText(e), variant: "destructive" }),
  });
  const voice = useMutation({
    mutationFn: (v: { id: number; vocal: "original" | "karaoke" }) => apiRequest("POST", `/api/reborn/songs/my-requests/${v.id}/vocal`, { vocal: v.vocal }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/songs/my-requests"] }); },
    onError: (e: any) => toast({ title: t("vn.common.failed"), description: errText(e), variant: "destructive" }),
  });
  const flipping = useRef(false); // a fast double-tap must not send the voice change twice (off would turn back on)
  const flip = (song: any) => {
    if (flipping.current) return;
    flipping.current = true;
    voice.mutate({ id: song.id, vocal: song.vocal === "original" ? "karaoke" : "original" }, { onSettled: () => { flipping.current = false; } });
  };
  if (!q) return null;
  const list: any[] = q.queue || [];
  // With no app song on, the first song on the system itself is the one being sung; the rest wait under "ordered on the song system".
  const playingHidden = !q.nowPlaying && !!q.boxPlayingHidden; // the system is playing a song it does not list: the first listed one is only waiting
  const onBoxNow = !q.nowPlaying && !playingHidden ? (q.boxQueue || [])[0] : null;
  const onBox: any[] = q.boxQueue || []; // every song on the song system, the one playing first
  return (
    <div className="space-y-2">
      <div className="rounded-3xl p-4 border border-fuchsia-400/30" style={{ background: "linear-gradient(135deg,rgba(217,70,239,.18),rgba(201,168,76,.12))" }}>
        <p className="text-[11px] font-bold tracking-wider text-fuchsia-200/80 uppercase">🎤 {t("vn.song.nowSinging")}{q.paused ? ` · ⏸ ${t("vn.song.paused")}` : ""}</p>
        {q.nowPlaying ? (<>
          <p className="text-lg font-black mt-1">{q.nowPlaying.title}</p>
          <p className="text-xs text-white/60">{q.nowPlaying.artist || "—"}</p>
          <p className="mt-2 inline-block px-2.5 py-1 rounded-full bg-black/30 text-xs font-bold text-amber-200">{who(t, q.nowPlaying)}{q.nowPlaying.mine ? ` · ${t("vn.song.you")}` : ""} · {q.nowPlaying.vocal === "original" ? `🎤 ${t("vn.song.vocalOriginal")}` : `🎶 ${t("vn.song.vocalKaraoke")}`}</p>
          {q.nowPlaying.mine && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => flip(q.nowPlaying)} disabled={voice.isPending} aria-pressed={q.nowPlaying.vocal === "original"} className={`col-span-2 rounded-xl px-3 py-2.5 text-sm font-bold ${q.nowPlaying.vocal === "original" ? "bg-amber-400 text-black" : "bg-white/10"}`}>{q.nowPlaying.vocal === "original" ? t("vn.song.voiceOn") : t("vn.song.voiceOff")}</button>
              <button onClick={() => act.mutate({ id: q.nowPlaying.id, what: "repeat" })} disabled={act.isPending} className="rounded-xl bg-white/10 px-3 py-2.5 text-sm font-bold">🔁 {t("vn.song.repeat")}</button>
              <button onClick={() => act.mutate({ id: q.nowPlaying.id, what: "skip" })} disabled={act.isPending} className="rounded-xl bg-red-500/80 px-3 py-2.5 text-sm font-bold text-white">⏭ {t("vn.song.skip")}</button>
            </div>
          )}
        </>) : onBoxNow ? (<>
          <p className="text-lg font-black mt-1">{onBoxNow.title}</p>
          <p className="text-xs text-white/60">{onBoxNow.artist || "—"}</p>
          <p className="mt-2 inline-block px-2.5 py-1 rounded-full bg-black/30 text-xs font-bold text-cyan-200">{t("vn.song.orderedOnSystem")}</p>
        </>) : playingHidden ? <p className="text-lg font-black mt-1">{t("vn.song.playingOnSystem")}</p> : <p className="text-sm text-white/60 mt-1">{t("vn.song.nobodySinging")}</p>}
      </div>
      {onBox.length > 0 && (
        <div className="pt-1">
          <p className="px-1 pb-1 text-xs font-bold text-white/50">{t("vn.song.onSystem")}</p>
          {onBox.map((x, i) => (
            <div key={`${x.title}-${i}`} className="mb-2 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
              <Music2 className="h-5 w-5 flex-shrink-0 text-cyan-300" />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{x.title}{x.artist ? <span className="font-normal text-white/45"> · {x.artist}</span> : null}</span><span className="block text-xs text-white/50">{t("vn.song.orderedOnSystem")}</span></span>
              {i === 0 && !q.nowPlaying && !playingHidden && <span className="flex-shrink-0 text-[10px] font-bold text-fuchsia-300">{t("vn.song.onNow")}</span>}
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-white/50 px-1">{q.mode === "table" ? t("vn.song.fairNoteTable", { n: q.perTurn ?? 1 }) : t("vn.song.fairNoteUser", { n: q.perTurn ?? 1 })}</p>
      {list.length === 0 && <div className="text-center py-8 text-white/40"><Music2 className="w-9 h-9 mx-auto mb-2 opacity-30" /><p className="text-sm">{t("vn.song.queueEmpty")}</p></div>}
      {list.map((r) => (
        <div key={r.id} className={`flex items-center gap-3 p-3 rounded-2xl border ${r.mine ? "border-amber-400/60 bg-amber-400/10" : "border-white/10 bg-white/5"}`}>
          <span className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-black text-black" style={{ background: "linear-gradient(135deg,#c9a84c,#f0d787)" }}>{r.position}</span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold truncate">{r.title}{r.artist ? <span className="text-white/45 font-normal"> · {r.artist}</span> : null}</span>
            <span className="block text-xs text-white/55 truncate">{who(t, r)}{r.mine ? <b className="text-amber-300"> · {t("vn.song.you")}</b> : null} · {r.mine ? <button type="button" onClick={() => flip(r)} disabled={voice.isPending} className="min-h-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-amber-200">{r.vocal === "original" ? t("vn.song.voiceOn") : t("vn.song.voiceOff")}</button> : (r.vocal === "original" ? `🎤 ${t("vn.song.vocalOriginal")}` : `🎶 ${t("vn.song.vocalKaraoke")}`)}</span>
          </span>
          {r.position === 1 && <span className="text-[10px] font-bold text-emerald-300 flex-shrink-0">{t("vn.song.upNext")}</span>}
        </div>
      ))}
      <MemberControls />
    </div>
  );
}

const singerOf = (s: any) => ({ name: s.artist, photo: s.photo || "", photoUrl: s.artistPhoto || "" });

function SingerPicture({ photo, photoUrl, className }: { photo?: string; photoUrl?: string; className: string }) {
  if (photo) return <img src={`/api/reborn/karaoke/photo/${photo}`} alt="" loading="lazy" className={`${className} object-cover`} />;
  if (photoUrl) return <img src={photoUrl} alt="" loading="lazy" className={`${className} object-cover`} />;
  return <span className={`${className} flex items-center justify-center`} style={{ background: "rgba(201,168,76,0.15)" }}><Mic2 className="w-5 h-5 text-amber-300" /></span>;
}

// The picture of a song's singer; tapping it opens that singer's songs.
function SingerPhotoButton({ s, onSinger }: any) {
  const picture = <SingerPicture photo={s.photo} photoUrl={s.artistPhoto} className="w-11 h-11 rounded-xl flex-shrink-0" />;
  return s.artist && onSinger ? <button type="button" aria-label={s.artist} onClick={() => onSinger(singerOf(s))} className="min-h-0 p-0 flex-shrink-0">{picture}</button> : picture;
}

function SongRow({ s, onRequest, pending, onSinger }: any) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
      <SingerPhotoButton s={s} onSinger={onSinger} />
      <div className="flex-1 min-w-0">
        <p className="font-semibold truncate flex items-center gap-1">{s.source === "karaoke" && <span className="text-[10px] font-bold text-emerald-300" title={t("vn.song.inBox")}>{String(s.karaokeCode || "").startsWith("yt:") ? "▶" : "🎤"}</span>}{s.title}{s.isHit && <span className="text-[10px] font-bold text-amber-300 bg-amber-400/10 px-1.5 py-0.5 rounded">{t("vn.song.hit")}</span>}</p>
        <p className="text-xs text-white/50 truncate">{s.artist && onSinger ? <button type="button" onClick={() => onSinger(singerOf(s))} className="min-h-0 p-0 text-left underline decoration-white/20">{s.artist}</button> : s.artist || t("vn.song.singerOptional")}{s.spotifyUrl && <a href={s.spotifyUrl} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-emerald-400"><ExternalLink className="w-3 h-3" /> Spotify</a>}{!s.spotifyUrl && s.catalogUrl && <a href={s.catalogUrl} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-cyan-300"><ExternalLink className="w-3 h-3" /> {s.source === "apple" ? "Apple" : "MusicBrainz"}</a>}</p>
      </div>
      <button onClick={() => onRequest(s)} disabled={pending} className="px-3 py-1.5 rounded-full text-xs font-bold text-black flex-shrink-0" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{t("vn.song.request")}</button>
    </div>
  );
}

// One singer of the gallery: photo, name and number of songs; tapping opens the singer's songs.
function SingerTile({ x, onOpen }: { x: any; onOpen: (x: any) => void }) {
  const { t } = useTranslation();
  return (
    <button onClick={() => onOpen(x)} className="min-h-0 p-0 text-left">
      <span className="block overflow-hidden rounded-2xl border border-white/10 bg-white/5">
        {x.photo ? <img src={`/api/reborn/karaoke/photo/${x.photo}`} alt="" loading="lazy" className="aspect-square w-full object-cover" /> : <span className="flex aspect-square w-full items-center justify-center bg-amber-400/10"><Mic2 className="h-8 w-8 text-amber-300/70" /></span>}
        <span className="block px-2 py-1.5"><span className="block truncate text-[13px] font-semibold leading-tight">{x.name}</span><span className="block truncate text-[10px] text-white/40">{t("vn.song.songsN", { n: String(x.songs) })}</span></span>
      </span>
    </button>
  );
}

const LANG_KEYS: Record<SongLang, string> = { "": "vn.song.langAll", zh: "vn.song.langZh", en: "vn.song.langEn", id: "vn.song.langId", ja: "vn.song.langJa", ko: "vn.song.langKo" };
const WORD_STEPS = Array.from({ length: MAX_WORDS_STEP }, (_, i) => i + 1);

// Narrow the songs on screen by the language of the title and by how many words it has.
function SongFilterBar({ filter, onChange }: { filter: SongFilter; onChange: (next: SongFilter) => void }) {
  const { t } = useTranslation();
  return (
    <div className="mb-3 rounded-2xl border border-white/10 bg-white/5 p-3">
      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={t("vn.song.filterLang")}>
        {(["", ...SONG_LANGS] as SongLang[]).map((l) => (
          <button key={l || "all"} type="button" aria-pressed={filter.lang === l} onClick={() => onChange({ ...filter, lang: l })} className={`min-h-0 rounded-full border px-3 py-1.5 text-xs font-bold ${filter.lang === l ? "border-amber-300 bg-amber-400 text-black" : "border-white/10 bg-white/5 text-white/70"}`}>{t(LANG_KEYS[l])}</button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="song-words" className="text-xs font-bold text-white/60">{t("vn.song.filterWords")}</label>
        <select id="song-words" value={filter.words} onChange={(e) => onChange({ ...filter, words: Number(e.target.value) })} className="min-h-0 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-bold text-white">
          <option value={0}>{t("vn.song.wordsAny")}</option>
          {WORD_STEPS.map((n) => <option key={n} value={n}>{n === MAX_WORDS_STEP ? t("vn.song.wordsMore", { n }) : t("vn.song.wordsN", { n })}</option>)}
        </select>
        {isFilterOn(filter) && <button type="button" onClick={() => onChange({ lang: "", words: 0 })} className="ml-auto min-h-0 text-xs font-semibold text-white/60 underline">{t("vn.song.filterClear")}</button>}
      </div>
    </div>
  );
}

// The song system as members see it: search it, or browse its singers (photo + name, most songs first) and pick a song to request.
// Only songs the karaoke system has are offered, so what is ordered is what plays.
function SongSystem() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const [singer, setSinger] = useState<any>(null);
  const [singerPage, setSingerPage] = useState(1);
  const [gender, setGender] = useState<"" | "all" | "m" | "f">(""); // 1) all, male or female  2) the artists of that kind, searchable  3) one artist's songs
  const [artistQ, setArtistQ] = useState("");
  const [songPage, setSongPage] = useState(1);
  const [filter, setFilter] = useState<SongFilter>({ lang: "", words: 0 });
  const [browsePage, setBrowsePage] = useState(1);
  const [browseRows, setBrowseRows] = useState<any[]>([]);
  const [langPage, setLangPage] = useState(1);
  const [langRows, setLangRows] = useState<any[]>([]);
  const changeSingerFilter = (next: SongFilter) => { changeFilter(next); setSingerPage(1); setSingerRows([]); setRestSingers(false); }; // the language narrows the singers; the words apply to a singer's songs
  const changeFilter = (next: SongFilter) => { setFilter(next); setBrowsePage(1); setBrowseRows([]); setLangPage(1); setLangRows([]); };
  const [restSingers, setRestSingers] = useState(false); // after the singers the song system marks male / female, the others (it marks none) follow
  const [vocal, setVocal] = useState<"karaoke" | "original">("karaoke"); // the singer's own voice off (karaoke) or on (original / analog)
  const { data: status } = useQuery<{ online: boolean }>({ queryKey: ["/api/reborn/karaoke/status"], queryFn: () => apiRequest("GET", "/api/reborn/karaoke/status").then((r) => r.json()), refetchInterval: 15000 });
  const [source, setSource] = useState<"box" | "youtube">("box"); // where the search looks: the karaoke system or YouTube
  const isYoutube = source === "youtube";
  const { data: found, isFetching: isSearching } = useQuery<SearchResponse>({
    queryKey: ["/api/reborn/songs/search", search, source],
    queryFn: () => apiRequest("GET", `/api/reborn/songs/search?q=${encodeURIComponent(search)}${isYoutube ? "&source=youtube" : ""}`).then((r) => r.json()),
    enabled: search.length > 0, // offline, the server answers from our own library
    refetchInterval: (q: any) => (q?.state?.data?.slow ? SLOW_RETRY_MS : false), // the box was slow: ask again, its answer is kept when it arrives
  });
  const isOffline = !!status && !status.online;
  const [listKind, setListKind] = useState<"" | "top" | "new">(""); // top songs / new songs lists
  const [listPage, setListPage] = useState(1);
  const [listRows, setListRows] = useState<any[]>([]);
  const { data: listAnswer, isFetching: isLoadingList } = useQuery<any>({
    queryKey: ["/api/reborn/karaoke/list", listKind, listPage],
    queryFn: () => apiRequest("GET", `/api/reborn/karaoke/${listKind === "top" ? "top-songs" : "new-songs"}?page=${listPage}`).then((r) => r.json()),
    enabled: !!listKind && !search && !singer && status?.online !== false,
    refetchInterval: (qy: any) => (qy?.state?.data?.loading ? 5000 : false),
  });
  useEffect(() => { if (listAnswer?.songs) setListRows((rows) => (listPage === 1 ? listAnswer.songs : [...rows, ...listAnswer.songs.filter((x: any) => !rows.some((r) => r.code === x.code))])); }, [listAnswer, listPage]);
  const { data: library = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/songs"], queryFn: () => apiRequest("GET", "/api/reborn/songs").then((r) => r.json()), enabled: isOffline && (!search || !!singer) });
  // Singers: pages are added under each other ("Show more"); each page is one question to the song system.
  const [singerRows, setSingerRows] = useState<any[]>([]);
  const { data: singerAnswer, isFetching: isLoadingSingers } = useQuery<any>({
    queryKey: ["/api/reborn/karaoke/singers", restSingers ? "all" : gender, artistQ.trim(), singerPage, filter.lang],
    queryFn: () => apiRequest("GET", `/api/reborn/karaoke/singers?gender=${restSingers ? "all" : gender}&q=${encodeURIComponent(artistQ.trim())}&page=${singerPage}${filter.lang ? `&lang=${filter.lang}` : ""}`).then((r) => r.json()),
    enabled: status?.online !== false && !search && !singer && !!gender,
    // The song system is still reading its list: ask again until it is ready, so the singers fill in by themselves.
    refetchInterval: (q: any) => (q?.state?.data?.loading ? 5000 : false),
  });
  useEffect(() => { if (singerAnswer?.singers) setSingerRows((rows) => (singerPage === 1 && !restSingers ? singerAnswer.singers : [...rows, ...singerAnswer.singers.filter((x: any) => !rows.some((r) => r.name === x.name))])); }, [singerAnswer, singerPage, restSingers]);
  // Once the singers the system marks male / female are all shown, the others carry on in the same list, so every singer can be found.
  useEffect(() => {
    if (singerAnswer && !singerAnswer.loading && (gender === "m" || gender === "f") && !artistQ.trim() && !restSingers && singerPage >= (singerAnswer.maxPage || 1)) { setRestSingers(true); setSingerPage(1); }
  }, [singerAnswer, gender, artistQ, restSingers, singerPage]);
  const [singerSongs, setSingerSongs] = useState<any[]>([]);
  const { data: songsAnswer, isFetching: isLoadingSongs } = useQuery<any>({
    queryKey: ["/api/reborn/karaoke/singer-songs", singer?.name, songPage],
    queryFn: () => apiRequest("GET", `/api/reborn/karaoke/singer-songs?name=${encodeURIComponent(singer.name)}&page=${songPage}`).then((r) => r.json()),
    enabled: !!singer && status?.online === true,
    refetchInterval: (q: any) => (q?.state?.data?.loading ? 5000 : false),
  });
  useEffect(() => { if (songsAnswer?.songs) setSingerSongs((rows) => (songPage === 1 ? songsAnswer.songs : [...rows, ...songsAnswer.songs.filter((x: any) => !rows.some((r) => r.code === x.code))])); }, [songsAnswer, songPage]);
  const openSinger = (x: any) => { setSinger(x); setSongPage(1); setSingerSongs([]); };
  // Singers that match the search, with their photo: tapping one opens that singer's songs.
  const { data: matchingSingers } = useQuery<any>({
    queryKey: ["/api/reborn/karaoke/singers", "search", search],
    queryFn: () => apiRequest("GET", `/api/reborn/karaoke/singers?gender=&q=${encodeURIComponent(search)}&page=1`).then((r) => r.json()),
    enabled: search.length > 0 && !isYoutube && status?.online === true,
  });
  const singersInResults: any[] = isOffline
    ? Array.from(new Map((found?.songs || []).filter((x: any) => x.artist).map((x: any) => [x.artist, singerOf(x)])).values())
    : (matchingSingers?.singers || []).slice(0, MATCHING_SINGERS_SHOWN).map((x: any) => ({ name: x.name, photo: x.photo || "", photoUrl: "", songs: x.songs }));
  const req = useMutation({
    // A song picked from the song system is ordered by its number there, so the right song plays.
    mutationFn: (song: any) => apiRequest("POST", "/api/reborn/songs/request", { title: song.title, artist: song.artist, karaokeCode: song.karaokeCode || song.code, performanceMode: "self", vocal }).then((r) => r.json()),
    onSuccess: (d) => { toast({ title: t("vn.song.requested"), description: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/songs/my-requests"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); },
    onError: (e: any) => { qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue-info"] }); toast({ title: t("vn.common.failed"), description: errText(e), variant: "destructive" }); },
  });
  const qi = useSongQueueInfo();
  // The server decides whether the table was scanned: a copy of "not checked in" kept on the phone must never stop a request from being sent.
  // Only the song being sent is locked (not every button), so a member can pick the next song while the first is still going through on a slow line.
  const [sending, setSending] = useState<string[]>([]);
  const sendingNow = useRef(new Set<string>()); // checked at once, before the button re-renders disabled: a double-tap orders once
  const keyOf = (x: any) => String(x.karaokeCode || x.code || x.id || `${x.title}-${x.artist}`);
  const ask = (x: any) => {
    const k = keyOf(x);
    if (sendingNow.current.has(k)) return;
    sendingNow.current.add(k);
    setSending((l) => (l.includes(k) ? l : [...l, k]));
    req.mutate(x, { onSettled: () => { sendingNow.current.delete(k); setSending((l) => l.filter((v) => v !== k)); } });
  };
  const rowOf = (x: any) => <SongRow key={x.code || x.karaokeCode || `${x.title}-${x.artist}`} s={isOffline ? x : { ...x, source: "karaoke", karaokeCode: x.karaokeCode || x.code }} onRequest={ask} pending={sending.includes(keyOf(x))} onSinger={isYoutube ? undefined : openSinger} />;
  // Filter first, then choose: with a language and / or a number of words chosen on the main screen, the songs (and the singers of that language) are listed.
  const browseMode = !isYoutube && !isOffline && !search && !singer && !listKind && !gender && isFilterOn(filter);
  const { data: browseAnswer, isFetching: isLoadingBrowse } = useQuery<any>({
    queryKey: ["/api/reborn/karaoke/browse", filter.lang, filter.words, browsePage],
    queryFn: () => apiRequest("GET", `/api/reborn/karaoke/browse?lang=${filter.lang}&words=${filter.words}&page=${browsePage}`).then((r) => r.json()),
    enabled: browseMode && status?.online !== false,
    refetchInterval: (qy: any) => (qy?.state?.data?.loading || qy?.state?.data?.slow ? 5000 : false),
  });
  useEffect(() => { if (browseAnswer?.songs) setBrowseRows((rows) => (browsePage === 1 ? browseAnswer.songs : [...rows, ...browseAnswer.songs.filter((x: any) => !rows.some((r) => r.code === x.code))])); }, [browseAnswer, browsePage]);
  const showLangSingers = browseMode && !!filter.lang && filter.words === 0;
  const { data: langAnswer, isFetching: isLoadingLang } = useQuery<any>({
    queryKey: ["/api/reborn/karaoke/singers", "lang", filter.lang, langPage],
    queryFn: () => apiRequest("GET", `/api/reborn/karaoke/singers?gender=all&lang=${filter.lang}&q=&page=${langPage}`).then((r) => r.json()),
    enabled: showLangSingers && status?.online !== false,
    refetchInterval: (qy: any) => (qy?.state?.data?.loading ? 5000 : false),
  });
  useEffect(() => { if (langAnswer?.singers) setLangRows((rows) => (langPage === 1 ? langAnswer.singers : [...rows, ...langAnswer.singers.filter((x: any) => !rows.some((r) => r.name === x.name))])); }, [langAnswer, langPage]);
  const singerLibrarySongs = isOffline && singer ? library.filter((x) => x.artist === singer.name) : [];
  const showFilter = !isYoutube && (!!search || !!singer || !!listKind);
  const foundSongs = isYoutube ? (found?.songs || []) : filterSongs(found?.songs || [], filter);

  return (
    <div>
      <TableScanNotice qi={qi} />
      {!isOffline && <div className="mb-3"><MemberControls /></div>}
      {isOffline && <p className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">{t("vn.song.offlineNotice")}</p>}
      <button type="button" onClick={() => setVocal(vocal === "original" ? "karaoke" : "original")} aria-pressed={vocal === "original"} className={`mb-3 w-full rounded-2xl border px-3 py-3 text-sm font-bold ${vocal === "original" ? "border-amber-300 bg-amber-400 text-black" : "border-white/10 bg-white/5 text-white/70"}`}>{vocal === "original" ? t("vn.song.voiceOn") : t("vn.song.voiceOff")}</button>
      <div className="mb-3 grid grid-cols-2 gap-2" role="tablist">
        {(["box", "youtube"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={source === k} onClick={() => { setSource(k); setSinger(null); }} className={`rounded-full border px-3 py-2.5 text-sm font-bold ${source === k ? "border-amber-300 bg-amber-400 text-black" : "border-white/10 bg-white/5 text-white/70"}`}>{k === "box" ? t("vn.song.srcBox") : t("vn.song.srcYoutube")}</button>
        ))}
      </div>
      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setSinger(null); }} placeholder={isYoutube ? t("vn.song.youtubePh") : t("vn.song.searchSystemPh")} className="w-full pl-9 pr-4 py-3 rounded-full bg-black/30 border border-white/10 text-white placeholder-white/30 focus:outline-none focus:border-amber-400/60" />
      </div>
      {singer && !isYoutube ? (
        <>
          <button onClick={() => setSinger(null)} className="mb-3 inline-flex items-center gap-1 text-sm text-white/60">← {t("vn.song.backToSingers")}</button>
          <div className="mb-3 flex items-center gap-3">
            <SingerPicture photo={singer.photo} photoUrl={singer.photoUrl} className="h-16 w-16 rounded-2xl" />
            <div><p className="text-xl font-extrabold">{singer.name}</p>{singer.songs != null && <p className="text-xs text-white/50">{t("vn.song.songsN", { n: String(singer.songs) })}</p>}</div>
          </div>
          {showFilter && <SongFilterBar filter={filter} onChange={changeFilter} />}
          <div className="space-y-2">{filterSongs(isOffline ? singerLibrarySongs : singerSongs, filter).map(rowOf)}</div>
          {isFilterOn(filter) && !isLoadingSongs && !filterSongs(isOffline ? singerLibrarySongs : singerSongs, filter).length && <p className="py-4 text-center text-sm text-white/40">{t("vn.song.noMatchFilter")}</p>}
          {isLoadingSongs && <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-amber-300" /></div>}
          {songsAnswer && songPage < songsAnswer.maxPage && <button onClick={() => setSongPage((n) => n + 1)} className="mt-3 w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-white/80">{t("vn.song.showMoreSongs")}</button>}
        </>
      ) : search ? (
        <>
          <p className="mb-3 flex items-center gap-2 text-xs text-white/40">{isSearching && <Loader2 className="w-4 h-4 animate-spin text-amber-300" />}{isSearching ? t("vn.song.searchingAll") : t("vn.song.resultsBox")}</p>
          {showFilter && <SongFilterBar filter={filter} onChange={changeFilter} />}
          {singersInResults.length > 0 && (
            <div className="mb-3 flex gap-3 overflow-x-auto pb-1">
              {singersInResults.map((x) => (
                <button key={x.name} type="button" onClick={() => openSinger(x)} className="min-h-0 w-16 flex-shrink-0 p-0 text-center">
                  <SingerPicture photo={x.photo} photoUrl={x.photoUrl} className="mx-auto h-14 w-14 rounded-full" />
                  <span className="mt-1 block truncate text-[11px] text-white/70">{x.name}</span>
                </button>
              ))}
            </div>
          )}
          {isSearching && !foundSongs.length && <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin text-amber-300" /></div>}
          {!isSearching && !foundSongs.length && <div className="text-center py-10 text-white/40"><Music2 className="w-10 h-10 mx-auto mb-3 opacity-30" /><p>{isYoutube ? (found?.youtubeOn === false ? t("vn.song.youtubeOff") : t("vn.song.noYoutube")) : found?.slow ? t("vn.song.searchSlow") : (found?.songs || []).length && isFilterOn(filter) ? t("vn.song.noMatchFilter") : t("vn.song.noSongsSystem")}</p></div>}
          <div className="space-y-2">{foundSongs.map(rowOf)}</div>
          {!isYoutube && !isSearching && (
            <button type="button" onClick={() => { setSource("youtube"); setSinger(null); }} className="mt-3 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold text-white/80">▶ {t("vn.song.tryYoutube")}</button>
          )}
        </>
      ) : isYoutube ? (
        <div className="text-center py-10 text-white/40"><Music2 className="w-10 h-10 mx-auto mb-3 opacity-30" /><p>{t("vn.song.youtubeHint")}</p></div>
      ) : isOffline ? (
        <div className="space-y-2">{library.slice(0, LIBRARY_SHOWN).map((x) => <SongRow key={x.id} s={x} onRequest={ask} pending={sending.includes(keyOf(x))} />)}</div>
      ) : (
        <>
          <p className="mb-3 text-xs text-white/40">{t("vn.song.singersHint")}</p>
          {!gender && !listKind && <SongFilterBar filter={filter} onChange={changeFilter} />}
          {browseMode && (
            <>
              {showLangSingers && (
                <>
                  <p className="mb-2 text-sm font-extrabold text-white/80">{t("vn.song.artistsTitle")}</p>
                  <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                    {langRows.map((x) => <SingerTile key={x.name} x={x} onOpen={openSinger} />)}
                  </div>
                  {isLoadingLang && <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-amber-300" /></div>}
                  {langAnswer && langPage < langAnswer.maxPage && <button onClick={() => setLangPage((n) => n + 1)} className="mt-3 w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-white/80">{t("vn.song.showMoreSingers")}</button>}
                </>
              )}
              <p className="mb-2 mt-4 text-sm font-extrabold text-white/80">{t("vn.song.songsTitle")}</p>
              {browseAnswer?.loading && <p className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">{t("vn.song.loadingList")}</p>}
              <div className="space-y-2">{browseRows.map(rowOf)}</div>
              {isLoadingBrowse && <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-amber-300" /></div>}
              {!isLoadingBrowse && browseAnswer && !browseRows.length && !browseAnswer.loading && <p className="py-4 text-center text-sm text-white/40">{browseAnswer.slow ? t("vn.song.searchSlow") : t("vn.song.noMatchFilter")}</p>}
              {browseAnswer && browsePage < browseAnswer.maxPage && <button onClick={() => setBrowsePage((n) => n + 1)} className="mt-3 w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-white/80">{t("vn.song.showMoreSongs")}</button>}
            </>
          )}
          {listKind && (
            <>
              <button type="button" onClick={() => { setListKind(""); setListRows([]); }} className="mb-3 inline-flex items-center gap-1 text-sm text-white/60">← {listKind === "top" ? t("vn.song.topSongs") : t("vn.song.newSongs")}</button>
              {listAnswer?.loading && <p className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">{t("vn.song.loadingList")}</p>}
              {showFilter && <SongFilterBar filter={filter} onChange={changeFilter} />}
              <div className="space-y-2">{filterSongs(listRows, filter).map(rowOf)}</div>
              {isLoadingList && <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-amber-300" /></div>}
              {listAnswer && listPage < listAnswer.maxPage && <button onClick={() => setListPage((n) => n + 1)} className="mt-3 w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-white/80">{t("vn.song.showMoreSongs")}</button>}
            </>
          )}
          {!gender && !listKind && !browseMode && (
            <div className="mb-3 grid grid-cols-2 gap-2.5">
              {/* The song system files most big stars under neither male nor female, so "All singers" is where everyone is. */}
              <button type="button" onClick={() => { setGender("all"); setRestSingers(false); setSingerPage(1); setSingerRows([]); setArtistQ(""); }} className="col-span-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 py-6 text-base font-bold text-amber-100"><span className="block text-3xl mb-1">🎤</span>{t("vn.song.allSingers")}</button>
              {[{ g: "m" as const, label: t("vn.song.maleSingers"), icon: "👨‍🎤" }, { g: "f" as const, label: t("vn.song.femaleSingers"), icon: "👩‍🎤" }].map((x) => (
                <button key={x.g} type="button" onClick={() => { setGender(x.g); setRestSingers(false); setSingerPage(1); setSingerRows([]); setArtistQ(""); }} className="rounded-2xl border border-amber-400/30 bg-amber-400/10 py-8 text-base font-bold text-amber-100"><span className="block text-3xl mb-1">{x.icon}</span>{x.label}</button>
              ))}
              {[{ k: "top" as const, label: t("vn.song.topSongs"), icon: "🔥" }, { k: "new" as const, label: t("vn.song.newSongs"), icon: "🆕" }].map((x) => (
                <button key={x.k} type="button" onClick={() => { setListKind(x.k); setListPage(1); setListRows([]); }} className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 py-8 text-base font-bold text-fuchsia-100"><span className="block text-3xl mb-1">{x.icon}</span>{x.label}</button>
              ))}
            </div>
          )}
          {gender && (
            <>
              <button type="button" onClick={() => { setGender(""); setRestSingers(false); setSingerRows([]); setArtistQ(""); }} className="mb-3 inline-flex items-center gap-1 text-sm text-white/60">← {gender === "all" ? t("vn.song.allSingers") : gender === "m" ? t("vn.song.maleSingers") : t("vn.song.femaleSingers")}</button>
              <SongFilterBar filter={filter} onChange={changeSingerFilter} />
              <div className="relative mb-3">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                <input value={artistQ} onChange={(e) => { setArtistQ(e.target.value); setRestSingers(false); setSingerPage(1); setSingerRows([]); }} placeholder={t("vn.song.searchArtistPh")} className="w-full pl-9 pr-4 py-3 rounded-full bg-black/30 border border-white/10 text-white placeholder-white/30 focus:outline-none focus:border-amber-400/60" />
              </div>
            </>
          )}
          {singerAnswer?.loading && <p className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100">{t("vn.song.loadingList")}</p>}
          <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {(gender ? singerRows : []).map((x) => <SingerTile key={x.name} x={x} onOpen={openSinger} />)}
          </div>
          {isLoadingSingers && <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-amber-300" /></div>}
          {singerAnswer && singerPage < singerAnswer.maxPage && <button onClick={() => setSingerPage((n) => n + 1)} className="mt-3 w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-white/80">{t("vn.song.showMoreSingers")}</button>}
          {restSingers && <p className="mt-3 text-center text-xs text-white/40">{t("vn.song.otherSingersNote")}</p>}
        </>
      )}
    </div>
  );
}

function MyRequests() {
  const { t, language } = useTranslation();
  const { data: qi } = useQuery<any>({ queryKey: ["/api/reborn/song-queue-info"], queryFn: () => apiRequest("GET", "/api/reborn/song-queue-info").then((r) => r.json()) });
  const { data: venue } = useQuery<any>({ queryKey: ["/api/reborn/venue/status"], queryFn: () => apiRequest("GET", "/api/reborn/venue/status").then((r) => r.json()) });
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/songs/my-requests"], queryFn: () => apiRequest("GET", "/api/reborn/songs/my-requests").then((r) => r.json()), refetchInterval: 10000, refetchOnWindowFocus: true });
  const qc = useQueryClient();
  const { toast } = useToast();
  const cancel = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/reborn/songs/my-requests/${id}/cancel`, {}).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/songs/my-requests"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); },
    onError: (e: any) => toast({ title: t("vn.common.failed"), description: errText(e), variant: "destructive" }),
  });
  if (rows.length === 0) return <div className="text-center py-12 text-white/40"><Music2 className="w-10 h-10 mx-auto mb-3 opacity-30" /><p>{t("vn.song.noRequests")}</p></div>;
  return (
    <div className="space-y-2">
      {rows.some((r) => r.status === "pending") && <p className="text-xs text-white/50 px-1">{qi?.mode === "table" ? t("vn.song.fairNoteTable", { n: qi?.perTurn ?? 1 }) : t("vn.song.fairNoteUser", { n: qi?.perTurn ?? 1 })}{venue?.table ? ` ${t("vn.song.yourTable", { t: venue.table })}` : ""}</p>}
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10">
          <div className="flex-1 min-w-0"><p className="font-semibold truncate">{r.title}</p><p className="text-xs text-white/50 truncate">{r.artist || "—"} · {r.vocal === "original" ? t("vn.song.voiceOn") : t("vn.song.voiceOff")} · {new Date(r.createdAt).toLocaleDateString(localeTag(language))}</p></div>
          {r.status === "playing" ? <span className="inline-flex items-center gap-1 text-xs font-bold text-fuchsia-300"><Mic2 className="w-4 h-4" /> {t("vn.song.onNow")}</span>
            : r.status === "confirmed" ? <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400"><Check className="w-4 h-4" /> {t("vn.song.sung")}</span>
            : r.status === "skipped" ? <span className="inline-flex items-center gap-1 text-xs font-bold text-white/50">⏭ {t("vn.song.skipped")}</span>
            : r.status === "rejected" || r.status === "cancelled" ? <span className="inline-flex items-center gap-1 text-xs font-bold text-red-400"><X className="w-4 h-4" /> {t("vn.song.cancelled")}</span>
            : <span className="inline-flex flex-col items-end gap-1 text-xs font-bold text-amber-300"><span className="inline-flex items-center gap-1"><Clock className="w-4 h-4" /> {r.position ? t("vn.song.queuePos", { n: r.position }) : t("vn.song.waiting")}</span><button onClick={() => { if (confirm(t("vn.song.cancelConfirm"))) cancel.mutate(r.id); }} className="text-[11px] font-semibold text-white/50 underline">{t("vn.song.cancel")}</button></span>}
        </div>
      ))}
    </div>
  );
}
