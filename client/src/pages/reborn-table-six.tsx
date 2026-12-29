// Buddy Table 拼桌: book one seat, get matched with drinking buddies (table of 2/4/6),
// or host your own table and share an invite code (host approves joiners).
// Staff/admin see the session + POS counter-sale panel on the same page.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { RebornLayout } from "@/components/RebornLayout";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  t6Label, T6_AGE_RANGES, T6_DEFAULT_TABLE_SIZE, T6_DRINKS, T6_GENDERS, T6_LANGUAGES, T6_TABLE_SIZES, T6_VENUE, T6_VIBES,
  type T6LabelKey,
} from "@shared/tableForSix";

const KEY = ["/api/reborn/table-six"];
const ADMIN_KEY = ["/api/reborn/admin/table-six"];
const money = (n: number) => `RP ${Math.round(n).toLocaleString("id-ID")}`;
const inputCls = "w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-sm text-white";
const labelCls = "block text-xs font-bold text-white/60 mb-1";

const ADMIN = {
  panel: { en: "Staff / Admin — Buddy Table", zh: "员工 / 管理员 — 拼桌", id: "Staf / Admin — Meja Teman" },
  tableSize: { en: "People per table", zh: "每桌人数", id: "Orang per meja" },
  seatsTotal: { en: "seats total", zh: "个座位总计", id: "kursi total" },
  newSession: { en: "New session", zh: "新建场次", id: "Sesi baru" },
  date: { en: "Date", zh: "日期", id: "Tanggal" },
  time: { en: "Start time", zh: "开始时间", id: "Jam mulai" },
  price: { en: "Price / person (RP, 0 = not set)", zh: "每人价格（RP，0 = 未设定）", id: "Harga / orang (RP, 0 = belum diatur)" },
  tables: { en: "Tables (capacity)", zh: "桌数（容量）", id: "Meja (kapasitas)" },
  firstDrink: { en: "First drink included", zh: "含第一杯酒", id: "Minuman pertama termasuk" },
  create: { en: "Create session", zh: "创建场次", id: "Buat sesi" },
  save: { en: "Save", zh: "保存", id: "Simpan" },
  runMatch: { en: "Run matching", zh: "运行配桌", id: "Jalankan pencocokan" },
  posSale: { en: "POS counter sale (joins same pool)", zh: "柜台售票（加入同一拼桌池）", id: "Penjualan kasir POS (masuk pool yang sama)" },
  guestName: { en: "Guest name", zh: "客人姓名", id: "Nama tamu" },
  phone: { en: "Phone (member lookup)", zh: "电话（查会员）", id: "Telepon (cari anggota)" },
  sellSeat: { en: "Sell seat (paid at counter)", zh: "售出座位（柜台已付款）", id: "Jual kursi (bayar di kasir)" },
  checkIn: { en: "Check in", zh: "签到", id: "Check-in" },
  cancel: { en: "Cancel", zh: "取消", id: "Batalkan" },
  refund: { en: "Cancel + refund", zh: "取消并退款", id: "Batalkan + refund" },
  refundDone: { en: "Refund done", zh: "退款完成", id: "Refund selesai" },
  block: { en: "Block member", zh: "拉黑会员", id: "Blokir anggota" },
  reports: { en: "Open reports / SOS", zh: "待处理举报 / SOS", id: "Laporan / SOS terbuka" },
  done: { en: "Done", zh: "已处理", id: "Selesai" },
  waiting: { en: "waiting", zh: "等待中", id: "menunggu" },
  table: { en: "Table", zh: "桌", id: "Meja" },
  hosted: { en: "member-hosted", zh: "会员开桌", id: "buatan anggota" },
  host: { en: "host", zh: "桌主", id: "tuan rumah" },
  removeTable: { en: "Remove table (moderation)", zh: "移除这桌（管理）", id: "Hapus meja (moderasi)" },
} as const;
type AdminKey = keyof typeof ADMIN;

export default function RebornTableSix() {
  const { language } = useTranslation();
  const lang = language === "zh" || language === "id" ? language : "en";
  const L = (k: T6LabelKey) => t6Label(k, lang);
  const A = (k: AdminKey) => ADMIN[k][lang];
  const { toast } = useToast();
  const { user } = useAuth() as any;
  const isStaff = user?.role === "admin" || user?.role === "staff";
  const queryClient = useQueryClient();
  const refresh = () => { queryClient.invalidateQueries({ queryKey: KEY }); queryClient.invalidateQueries({ queryKey: ADMIN_KEY }); };
  const fail = (e: Error) => toast({ title: e.message, variant: "destructive" });

  const { data, isLoading } = useQuery<any>({ queryKey: KEY, queryFn: () => apiRequest("GET", KEY[0]).then((r) => r.json()) });
  const { data: admin } = useQuery<any>({ queryKey: ADMIN_KEY, enabled: isStaff, queryFn: () => apiRequest("GET", ADMIN_KEY[0]).then((r) => r.json()) });

  const [form, setForm] = useState({ ageRange: "25-34", gender: "female", language: lang, vibe: "chill", drink: "beer", groupPref: "mixed", ageConfirmed: false });
  const book = useMutation({
    mutationFn: (sessionId: number) => apiRequest("POST", "/api/reborn/table-six/bookings", { sessionId, ...form }).then((r) => r.json()),
    onSuccess: (r) => { toast({ title: r.message }); refresh(); }, onError: fail,
  });
  const act = useMutation({
    mutationFn: ({ url, method = "POST", body }: any) => apiRequest(method, url, body).then((r) => r.json()),
    onSuccess: (r) => { if (r?.message) toast({ title: r.message }); refresh(); }, onError: fail,
  });

  const [sessionForm, setSessionForm] = useState({ title: "Buddy Table", sessionDate: "", startTime: "20:00", price: 0, capacityTables: 1, tableSize: T6_DEFAULT_TABLE_SIZE as number, firstDrinkIncluded: false, status: "open", note: "" });
  const [editId, setEditId] = useState<number | null>(null);
  const [pos, setPos] = useState({ sessionId: 0, name: "", phone: "", ageRange: "25-34", gender: "female", language: lang, vibe: "chill", drink: "beer", groupPref: "mixed", ageConfirmed: true, paidAtCounter: true });

  // Member-hosted table: create form + join-by-code (share link ?code=XXXX).
  const [showCreate, setShowCreate] = useState(false);
  const [createError, setCreateError] = useState("");
  const [hostForm, setHostForm] = useState({ title: "", sessionDate: "", startTime: "20:00", tableSize: T6_DEFAULT_TABLE_SIZE as number, joinMode: "approve", note: "" });
  const [joinCode, setJoinCode] = useState("");
  const [invite, setInvite] = useState<any>(null);
  const lookupInvite = (code: string) =>
    apiRequest("GET", `/api/reborn/table-six/invite/${encodeURIComponent(code.trim())}`)
      .then((r) => r.json()).then((r) => setInvite(r.session))
      .catch((e: Error) => { setInvite(null); fail(e); });
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    if (code) { setJoinCode(code.toUpperCase()); lookupInvite(code); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast({ title: L("copied") }); }
    catch { window.prompt(L("inviteCode"), text); }
  };
  const inviteLink = (code: string) => `${window.location.origin}/table-six?code=${code}`;

  const choice = (label: string, value: string, set: (v: string) => void, options: readonly string[], labelOf: (v: string) => string) => (
    <div>
      <label className={labelCls}>{label}</label>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o} type="button" onClick={() => set(o)}
            className={`flex-1 min-w-[140px] max-w-full whitespace-normal break-words text-center leading-tight rounded-full px-3 py-2 text-xs font-bold border ${value === o ? "bg-amber-400 text-black border-amber-400" : "border-white/20 bg-white/5 text-white/80"}`}>
            {labelOf(o)}
          </button>
        ))}
      </div>
    </div>
  );
  const questionnaire = (q: any, setQ: (q: any) => void) => (
    <div className="space-y-3">
      {choice(L("ageRange"), q.ageRange, (v) => setQ({ ...q, ageRange: v }), T6_AGE_RANGES, (v) => v)}
      {choice(L("gender"), q.gender, (v) => setQ({ ...q, gender: v, groupPref: v === "female" ? q.groupPref : "mixed" }), T6_GENDERS, (v) => L(v as T6LabelKey))}
      {choice(L("language"), q.language, (v) => setQ({ ...q, language: v }), T6_LANGUAGES, (v) => (v === "zh" ? "中文" : v === "id" ? "Bahasa" : "English"))}
      {choice(L("vibe"), q.vibe, (v) => setQ({ ...q, vibe: v }), T6_VIBES, (v) => L(v as T6LabelKey))}
      {choice(L("drink"), q.drink, (v) => setQ({ ...q, drink: v }), T6_DRINKS, (v) => L(v as T6LabelKey))}
      {q.gender === "female" && choice(L("groupPref"), q.groupPref, (v) => setQ({ ...q, groupPref: v }), ["mixed", "all_women"], (v) => L(v === "all_women" ? "allWomen" : "mixed"))}
    </div>
  );

  return (
    <RebornLayout active="/table-six" title={L("title")}>
      <h1 className="text-xl font-extrabold">{L("title")}</h1>
      <p className="text-sm text-white/60">{L("sub")}</p>
      <p className="text-xs text-amber-300/90 mb-4">📍 {T6_VENUE[lang]} · WhatsApp {data?.whatsapp || "+6281336361314"}</p>

      {data?.myBookings?.map((b: any) => (
        <section key={b.id} className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 mb-3">
          <h2 className="font-extrabold">🎟️ {L("mySeat")} · {b.sessionDate} {b.startTime}{b.tableSize ? ` · 👥 ${b.tableSize} ${L("perTable")}` : ""}</h2>
          <p className="text-sm text-white/80 mt-1">
            {b.isHost ? `👑 ${L("youHost")} · ` : ""}
            {b.status === "pending" ? L("pendingSeat") : b.status === "checked_in" ? L("checkedIn") : b.reveal ? `${L("yourTable")} ${b.tableNo}` : b.tableNo || b.status === "matched" ? L("matched") : L("waiting")}
            {b.firstDrinkIncluded ? ` · 🍹 ${L("firstDrink")}` : ""}
          </p>
          {b.reveal && b.tablemates?.length > 0 && (
            <div className="mt-2">
              <p className="text-sm">👋 {L("tablemates")}:</p>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {b.tablemates.map((m: any) => (
                  <span key={m.bookingId} className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-1 text-xs font-bold">
                    {m.firstName}
                    <button aria-label={`${L("report")} ${m.firstName}`} title={L("report")} className="text-red-300"
                      onClick={() => { const reason = window.prompt(`${L("report")}: ${m.firstName}`) || ""; act.mutate({ url: "/api/reborn/table-six/report", body: { bookingId: m.bookingId, reason, block: true } }); }}>⚠️</button>
                  </span>
                ))}
              </div>
            </div>
          )}
          {b.reveal && b.topicCards?.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-xs font-bold text-amber-300">🦖 {L("topicCards")}</p>
              {b.topicCards.map((c: any, i: number) => (
                <div key={i} className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 text-sm">{c[lang]}</div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-3">
            <button className="rounded-xl bg-red-500/20 border border-red-400/40 px-3 py-2 text-xs font-bold"
              onClick={() => act.mutate({ url: "/api/reborn/table-six/sos", body: { sessionId: b.sessionId } })}>{L("sos")}</button>
            {["booked", "matched", "pending"].includes(b.status) && !b.isHost && (
              <button className="rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-bold"
                onClick={() => act.mutate({ url: `/api/reborn/table-six/bookings/${b.id}/cancel`, body: {} })}>{L("cancelSeat")}</button>
            )}
          </div>
          <p className="text-[11px] text-white/50 mt-2">{L("sosNote")}</p>
        </section>
      ))}

      <section className="rounded-2xl border border-white/10 bg-white/5 p-4 mb-3">
        {questionnaire(form, setForm)}
        <label className="flex items-center gap-2 mt-4 text-sm font-bold">
          <input type="checkbox" checked={form.ageConfirmed} onChange={(e) => setForm({ ...form, ageConfirmed: e.target.checked })} className="w-5 h-5" />
          {L("ageConfirm")} (18+)
        </label>
      </section>

      <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 mb-3">
        <button className="w-full text-left font-extrabold text-base" onClick={() => setShowCreate(!showCreate)}>
          {L("createMyTable")} {showCreate ? "▾" : "▸"}
        </button>
        {showCreate && (
          <div className="space-y-3 mt-3">
            <p className="text-sm text-white/70">{L("createTableSub")}</p>
            <div><label className={labelCls}>{L("tableTitle")}</label>
              <input className={inputCls} value={hostForm.title} placeholder="Buddy Table" onChange={(e) => setHostForm({ ...hostForm, title: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>{L("date")}</label>
                <input type="date" className={inputCls} value={hostForm.sessionDate} onChange={(e) => setHostForm({ ...hostForm, sessionDate: e.target.value })} /></div>
              <div><label className={labelCls}>{L("startTime")}</label>
                <input type="time" className={inputCls} value={hostForm.startTime} onChange={(e) => setHostForm({ ...hostForm, startTime: e.target.value })} /></div>
            </div>
            <p className="text-[11px] text-white/50">{L("venueHoursNote")}</p>
            <div>
              <label className={labelCls}>{L("tableSize")}</label>
              <div className="flex gap-1.5">
                {T6_TABLE_SIZES.map((n) => (
                  <button key={n} type="button" onClick={() => setHostForm({ ...hostForm, tableSize: n })}
                    className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-extrabold border ${hostForm.tableSize === n ? "bg-amber-400 text-black border-amber-400" : "border-white/20 bg-white/5 text-white/80"}`}>👥 {n}</button>
                ))}
              </div>
            </div>
            {choice(L("joinMode"), hostForm.joinMode, (v) => setHostForm({ ...hostForm, joinMode: v }), ["approve", "open"], (v) => L(v === "open" ? "joinOpen" : "joinApprove"))}
            <div><label className={labelCls}>{L("note")}</label>
              <input className={inputCls} value={hostForm.note} onChange={(e) => setHostForm({ ...hostForm, note: e.target.value })} /></div>
            <p className="text-xs text-white/50">🎟️ {L("freePayCounter")} · {L("ageConfirm")} (18+)</p>
            {!!createError && <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-sm font-bold text-red-100">{createError}</p>}
            <button className="arc-play w-full justify-center disabled:opacity-50" style={{ padding: "10px 14px", fontSize: 13 }}
              disabled={!form.ageConfirmed || !hostForm.sessionDate || act.isPending}
              onClick={() => { setCreateError(""); act.mutate({ url: "/api/reborn/table-six/host-sessions", body: { ...hostForm, ...form } }, {
                onSuccess: (r: any) => { setShowCreate(false); window.scrollTo({ top: 0, behavior: "smooth" }); if (r?.session?.inviteCode) toast({ title: `${L("inviteCode")}: ${r.session.inviteCode}` }); },
                onError: (e: Error) => setCreateError(e.message),
              }); }}>
              {act.isPending ? "…" : L("createTable")}
            </button>
          </div>
        )}
      </section>

      {!!data?.myHosted?.length && (
        <section className="space-y-3 mb-3">
          <h2 className="font-extrabold">👑 {L("myHosted")}</h2>
          {data.myHosted.map((s: any) => (
            <div key={s.id} className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4">
              <p className="font-extrabold">{s.title}</p>
              <p className="text-sm text-white/70">📅 {s.sessionDate} · 🕗 {s.startTime} · 👥 {s.tableSize} {L("perTable")} · {s.seatsLeft} {L("seatsLeft")}</p>
              {s.note && <p className="text-sm text-white/60">{s.note}</p>}
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="rounded-lg bg-black/30 border border-white/15 px-2.5 py-1.5 text-sm font-extrabold tracking-widest">{L("inviteCode")}: {s.inviteCode}</span>
                <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold" onClick={() => copyText(inviteLink(s.inviteCode))}>🔗 {L("copyLink")}</button>
                <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold" onClick={() => copyText(s.inviteCode)}>{L("copyCode")}</button>
                <button className="rounded-lg bg-red-500/20 border border-red-400/40 px-2.5 py-1.5 text-xs font-bold"
                  onClick={() => { if (window.confirm(`${L("cancelTable")}?`)) act.mutate({ url: `/api/reborn/table-six/host-sessions/${s.id}/cancel`, body: {} }); }}>{L("cancelTable")}</button>
              </div>
              {!!s.members?.length && (
                <p className="text-sm mt-2">👋 {L("members")}: {s.members.map((m: any) => `${m.isHost ? "👑 " : ""}${m.firstName}`).join(", ")}</p>
              )}
              {!!s.pending?.length && (
                <div className="mt-3 space-y-1.5">
                  <p className="text-xs font-bold text-amber-300">⏳ {L("pendingJoiners")}</p>
                  {s.pending.map((m: any) => (
                    <div key={m.bookingId} className="flex flex-wrap items-center gap-1.5 text-xs bg-black/25 rounded-lg px-2 py-1.5">
                      <span className="font-bold">{m.firstName}</span>
                      <span className="text-white/60">{m.language}/{L(m.vibe as T6LabelKey)}/{m.ageRange}/{L(m.drink as T6LabelKey)}</span>
                      <span className="flex-1" />
                      <button className="rounded bg-emerald-500/30 px-2.5 py-1 font-bold"
                        onClick={() => act.mutate({ url: `/api/reborn/table-six/host-sessions/${s.id}/bookings/${m.bookingId}/approve`, body: {} })}>✅ {L("approve")}</button>
                      <button className="rounded bg-red-500/25 px-2.5 py-1 font-bold"
                        onClick={() => act.mutate({ url: `/api/reborn/table-six/host-sessions/${s.id}/bookings/${m.bookingId}/reject`, body: {} })}>✕ {L("reject")}</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="rounded-2xl border border-white/10 bg-white/5 p-4 mb-3">
        <p className="font-extrabold text-sm">🎟️ {L("joinByCode")}</p>
        <div className="flex gap-2 mt-2">
          <input className={inputCls} value={joinCode} placeholder="BUDDY7K2" autoCapitalize="characters"
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
          <button className="rounded-xl bg-white/10 px-4 py-2 text-sm font-extrabold shrink-0 disabled:opacity-50"
            disabled={joinCode.trim().length < 6} onClick={() => lookupInvite(joinCode)}>🔍</button>
        </div>
        {invite && (
          <div className="mt-3 rounded-xl bg-black/25 border border-white/10 p-3">
            <p className="font-bold">{invite.title} · 👑 {L("hostedBy")} {invite.hostFirstName}</p>
            <p className="text-sm text-white/70">📅 {invite.sessionDate} · 🕗 {invite.startTime} · 👥 {invite.tableSize} {L("perTable")} · {invite.seatsLeft} {L("seatsLeft")} · {L("freePayCounter")}</p>
            <button className="arc-play justify-center disabled:opacity-50 mt-2" style={{ padding: "10px 14px", fontSize: 13 }}
              disabled={!form.ageConfirmed || act.isPending}
              onClick={() => act.mutate({ url: "/api/reborn/table-six/join", body: { code: joinCode, ...form } })}>
              {invite.joinMode === "open" ? L("joinTable") : L("requestJoin")}
            </button>
          </div>
        )}
      </section>

      {!isLoading && !data?.sessions?.length && (
        <section className="rounded-2xl border border-dashed border-white/20 bg-white/5 px-4 py-10 text-center mb-3">
          <p className="text-3xl mb-2">🍻</p>
          <p className="font-bold">{L("title")}</p>
          <p className="text-sm text-white/50 mt-1">{L("noSessions")}</p>
        </section>
      )}
      <div className="space-y-3">
        {data?.sessions?.map((s: any) => (
          <section key={s.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-extrabold">{s.title}{s.hosted ? ` · 👑 ${L("hostBadge")}` : ""}</h2>
                {s.hosted && <p className="text-sm text-white/70">{L("hostedBy")} {s.hostFirstName}</p>}
                <p className="text-sm text-white/70">📅 {s.sessionDate} · 🕗 {s.startTime}{s.weekdayFocus ? ` · 🌙 ${L("weekdayFocus")}` : ""}</p>
                <p className="text-sm font-bold text-amber-300">
                  {s.hosted ? L("freePayCounter") : s.price > 0 ? `${money(s.price)} / ${L("perPerson")}` : L("priceAtCounter")}
                  {s.firstDrinkIncluded ? ` · 🍹 ${L("firstDrink")}` : ""}
                </p>
                <p className="text-xs text-white/50">👥 {s.tableSize || 6} {L("perTable")} · {s.seatsLeft > 0 ? `${s.seatsLeft} ${L("seatsLeft")}` : L("full")}</p>
              </div>
              <button disabled={!form.ageConfirmed || (s.seatsLeft <= 0 && !(s.hosted && s.joinMode === "approve")) || book.isPending} onClick={() => book.mutate(s.id)}
                className="arc-play justify-center disabled:opacity-50 shrink-0" style={{ padding: "10px 14px", fontSize: 13 }}>
                {s.hosted ? (s.joinMode === "open" ? L("joinTable") : L("requestJoin")) : L("bookSeat")}
              </button>
            </div>
          </section>
        ))}
      </div>

      {isStaff && (
        <section className="rounded-2xl border border-violet-400/30 bg-violet-400/10 p-4 mt-6 space-y-4">
          <h2 className="font-extrabold">🛠️ {A("panel")}</h2>
          <div className="space-y-2">
            <p className="text-sm font-bold">{editId ? `#${editId}` : A("newSession")}</p>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>{A("date")}</label><input type="date" className={inputCls} value={sessionForm.sessionDate} onChange={(e) => setSessionForm({ ...sessionForm, sessionDate: e.target.value })} /></div>
              <div><label className={labelCls}>{A("time")}</label><input type="time" className={inputCls} value={sessionForm.startTime} onChange={(e) => setSessionForm({ ...sessionForm, startTime: e.target.value })} /></div>
              <div><label className={labelCls}>{A("price")}</label><input type="number" min={0} className={inputCls} value={sessionForm.price} onChange={(e) => setSessionForm({ ...sessionForm, price: Number(e.target.value) || 0 })} /></div>
              <div><label className={labelCls}>{A("tables")}</label><input type="number" min={1} max={50} className={inputCls} value={sessionForm.capacityTables} onChange={(e) => setSessionForm({ ...sessionForm, capacityTables: Number(e.target.value) || 1 })} /></div>
              <div>
                <label className={labelCls}>{A("tableSize")}</label>
                <div className="flex gap-1.5">
                  {T6_TABLE_SIZES.map((n) => (
                    <button key={n} type="button" onClick={() => setSessionForm({ ...sessionForm, tableSize: n })}
                      className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-extrabold border ${sessionForm.tableSize === n ? "bg-amber-400 text-black border-amber-400" : "border-white/20 bg-white/5 text-white/80"}`}>{n}</button>
                  ))}
                </div>
              </div>
              <div className="flex items-end pb-2 text-sm font-bold text-amber-300">= {sessionForm.capacityTables * sessionForm.tableSize} {A("seatsTotal")}</div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sessionForm.firstDrinkIncluded} onChange={(e) => setSessionForm({ ...sessionForm, firstDrinkIncluded: e.target.checked })} className="w-5 h-5" />{A("firstDrink")}</label>
            <div className="flex gap-2">
              <button className="rounded-xl bg-amber-400 text-black px-4 py-2 text-sm font-extrabold" disabled={!sessionForm.sessionDate}
                onClick={() => act.mutate({ url: editId ? `/api/reborn/admin/table-six/sessions/${editId}` : "/api/reborn/admin/table-six/sessions", method: editId ? "PUT" : "POST", body: sessionForm })}>
                {editId ? A("save") : A("create")}
              </button>
              {editId && <button className="rounded-xl border border-white/20 px-4 py-2 text-sm font-bold" onClick={() => setEditId(null)}>✕</button>}
            </div>
          </div>

          {admin?.sessions?.map((s: any) => {
            const bookings = (admin.bookings || []).filter((b: any) => b.sessionId === s.id);
            return (
              <div key={s.id} className="rounded-xl bg-black/25 border border-white/10 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-sm flex-1">#{s.id} {s.sessionDate} {s.startTime} · {s.price > 0 ? money(s.price) : "RP 0"} · {s.capacityTables} 🪑 × 👥{s.tableSize || 6} · {s.status} · {s.seatsLeft} {L("seatsLeft")}{s.hosted ? ` · 👑 ${A("hosted")}: ${s.hostName || s.hostFirstName || ""} · ${L("inviteCode")} ${s.inviteCode || ""}` : ""}</p>
                  {!s.hosted && <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold" onClick={() => { setEditId(s.id); setSessionForm({ title: s.title, sessionDate: s.sessionDate, startTime: s.startTime, price: s.price, capacityTables: s.capacityTables, tableSize: s.tableSize || 6, firstDrinkIncluded: s.firstDrinkIncluded, status: s.status, note: s.note || "" }); }}>✏️</button>}
                  {!s.hosted && <button className="rounded-lg bg-emerald-500/25 px-2.5 py-1.5 text-xs font-bold" onClick={() => act.mutate({ url: `/api/reborn/admin/table-six/sessions/${s.id}/match`, body: {} })}>🧩 {A("runMatch")}</button>}
                  <button className="rounded-lg bg-red-500/20 px-2.5 py-1.5 text-xs font-bold" title={A("removeTable")}
                    onClick={() => { if (window.confirm(`${A("removeTable")} #${s.id}?`)) act.mutate({ url: `/api/reborn/admin/table-six/sessions/${s.id}`, method: "DELETE" }); }}>🗑️</button>
                </div>
                <div className="mt-2 space-y-1.5">
                  {bookings.map((b: any) => (
                    <div key={b.id} className="flex flex-wrap items-center gap-1.5 text-xs bg-white/5 rounded-lg px-2 py-1.5">
                      <span className="font-bold">{b.tableNo ? `${A("table")} ${b.tableNo}` : `⏳ ${A("waiting")}`}</span>
                      <span>{b.isHost ? "👑 " : ""}{b.memberName}{b.phone ? ` · ${b.phone}` : ""} · {b.source.toUpperCase()} · {b.language}/{b.vibe}/{b.ageRange} · {b.status} · {b.paymentState}</span>
                      <span className="flex-1" />
                      {["booked", "matched"].includes(b.status) && <button className="rounded bg-emerald-500/25 px-2 py-1 font-bold" onClick={() => act.mutate({ url: `/api/reborn/admin/table-six/bookings/${b.id}/check-in`, body: {} })}>{A("checkIn")}</button>}
                      {["booked", "matched", "checked_in"].includes(b.status) && <>
                        <button className="rounded bg-white/10 px-2 py-1 font-bold" onClick={() => act.mutate({ url: `/api/reborn/admin/table-six/bookings/${b.id}/cancel`, body: {} })}>{A("cancel")}</button>
                        <button className="rounded bg-amber-500/25 px-2 py-1 font-bold" onClick={() => act.mutate({ url: `/api/reborn/admin/table-six/bookings/${b.id}/cancel`, body: { refund: true } })}>{A("refund")}</button>
                      </>}
                      {b.status === "refund_pending" && <button className="rounded bg-amber-400 text-black px-2 py-1 font-bold" onClick={() => act.mutate({ url: `/api/reborn/admin/table-six/bookings/${b.id}/refund-done`, body: {} })}>{A("refundDone")}</button>}
                      {(b.userId || b.phone) && <button className="rounded bg-red-500/25 px-2 py-1 font-bold" onClick={() => act.mutate({ url: "/api/reborn/admin/table-six/block", body: { userId: b.userId, phone: b.phone } })}>{A("block")}</button>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="space-y-2">
            <p className="text-sm font-bold">🧾 {A("posSale")}</p>
            <select className={inputCls} value={pos.sessionId} onChange={(e) => setPos({ ...pos, sessionId: Number(e.target.value) })}>
              <option value={0}>— {A("date")} —</option>
              {(admin?.sessions || []).filter((s: any) => s.status === "open" && !s.hosted).map((s: any) => <option key={s.id} value={s.id}>#{s.id} {s.sessionDate} {s.startTime} · 👥{s.tableSize || 6} · {money(s.price)}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>{A("guestName")}</label><input className={inputCls} value={pos.name} onChange={(e) => setPos({ ...pos, name: e.target.value })} /></div>
              <div><label className={labelCls}>{A("phone")}</label><input className={inputCls} value={pos.phone} onChange={(e) => setPos({ ...pos, phone: e.target.value })} /></div>
            </div>
            {questionnaire(pos, setPos)}
            <button className="rounded-xl bg-amber-400 text-black px-4 py-2 text-sm font-extrabold disabled:opacity-50" disabled={!pos.sessionId || !pos.name.trim()}
              onClick={() => act.mutate({ url: "/api/reborn/admin/table-six/bookings", body: pos })}>{A("sellSeat")}</button>
          </div>

          {!!admin?.reports?.length && (
            <div className="space-y-1.5">
              <p className="text-sm font-bold">⚠️ {A("reports")}</p>
              {admin.reports.map((r: any) => (
                <div key={r.id} className="flex items-center gap-2 text-xs bg-red-500/10 border border-red-400/20 rounded-lg px-2 py-1.5">
                  <span className="flex-1">{r.kind.toUpperCase()} #{r.id} {r.reason}</span>
                  <button className="rounded bg-white/10 px-2 py-1 font-bold" onClick={() => act.mutate({ url: `/api/reborn/admin/table-six/reports/${r.id}`, body: { status: "actioned" } })}>{A("done")}</button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </RebornLayout>
  );
}
