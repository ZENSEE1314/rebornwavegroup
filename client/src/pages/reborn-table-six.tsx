// Buddy Table 拼桌: book one seat, get matched with drinking buddies (table of 2/4/6),
// or host your own table and share an invite code (host approves joiners).
// Guest page: the Staff/Admin panel lives inside Admin
// (components/BuddyTableAdmin.tsx), never here (Zen 2026-12-29) — but
// admin/staff DO get a Close button on every table card here, so Zen can
// close any table (admin session or member-hosted) without hunting Admin.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { RebornLayout } from "@/components/RebornLayout";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  canCloseBuddyTable, t6Label, T6_AGE_GROUPS, T6_BILL_MODES, T6_DEFAULT_TABLE_SIZE, T6_DRINK_PREFS,
  T6_GENDERS, T6_JOIN_GENDERS, T6_TABLE_SIZES, T6_VENUE,
  type T6LabelKey,
} from "@shared/tableForSix";

const KEY = ["/api/reborn/table-six"];
const money = (n: number) => `RP ${Math.round(n).toLocaleString("id-ID")}`;
const inputCls = "w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-sm text-white";
const labelCls = "block text-xs font-bold text-white/60 mb-1";

export default function RebornTableSix() {
  const { language } = useTranslation();
  const lang = language === "zh" || language === "id" ? language : "en";
  const L = (k: T6LabelKey) => t6Label(k, lang);
  const { toast } = useToast();
  const { user } = useAuth();
  const isStaff = canCloseBuddyTable((user as any)?.role);
  const queryClient = useQueryClient();
  const refresh = () => { queryClient.invalidateQueries({ queryKey: KEY }); };
  const fail = (e: Error) => toast({ title: e.message, variant: "destructive" });

  const { data, isLoading } = useQuery<any>({ queryKey: KEY, queryFn: () => apiRequest("GET", KEY[0]).then((r) => r.json()) });

  // No questionnaire, no 18+ gate (Zen 2026-12-29): book/join directly.
  const book = useMutation({
    mutationFn: (sessionId: number) => apiRequest("POST", "/api/reborn/table-six/bookings", { sessionId }).then((r) => r.json()),
    onSuccess: (r) => { toast({ title: r.message }); refresh(); }, onError: fail,
  });
  const act = useMutation({
    mutationFn: ({ url, method = "POST", body }: any) => apiRequest(method, url, body).then((r) => r.json()),
    onSuccess: (r) => { if (r?.message) toast({ title: r.message }); refresh(); }, onError: fail,
  });


  // Member-hosted table: create form + join-by-code (share link ?code=XXXX).
  const [showCreate, setShowCreate] = useState(false);
  const [createError, setCreateError] = useState("");
  const [hostForm, setHostForm] = useState({ title: "", sessionDate: "", startTime: "20:00", tableSize: T6_DEFAULT_TABLE_SIZE as number, joinMode: "approve", note: "", hostGender: "other", joinGender: "any", billMode: "share", ageGroup: "any", drinkPref: "any" });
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
  // Host cancels their own table (confirm first; server notifies joiners).
  const cancelMyTable = (sessionId: number) => {
    if (window.confirm(`${L("cancelTable")}?`)) act.mutate({ url: `/api/reborn/table-six/host-sessions/${sessionId}/cancel`, body: {} });
  };
  // Admin/staff close ANY table (admin session or member-hosted) from its
  // card: confirm first; server cancels seats, paid -> refund-pending,
  // and notifies everyone seated or waiting.
  const closeTableAdmin = (sessionId: number) => {
    if (window.confirm(L("closeTableConfirm"))) act.mutate({ url: `/api/reborn/admin/table-six/sessions/${sessionId}`, method: "DELETE" });
  };
  // Host or admin/staff edits a table from its card (Zen 2026-12-29).
  const [editId, setEditId] = useState<number | null>(null);
  const [editMine, setEditMine] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState<any>(null);
  const startEdit = (s: any, mine: boolean) => {
    setEditMine(mine); setEditError("");
    setEditForm({ title: s.title || "", sessionDate: s.sessionDate || "", startTime: s.startTime || "20:00",
      tableSize: s.tableSize || T6_DEFAULT_TABLE_SIZE, joinMode: s.joinMode || "approve", note: s.note || "",
      hostGender: s.hostGender || "other", joinGender: s.joinGender || "any", billMode: s.billMode || "share",
      ageGroup: s.ageGroup || "any", drinkPref: s.drinkPref || "any" });
    setEditId(editId === s.id ? null : s.id);
  };
  const editBtn = (s: any, mine: boolean) => (mine || isStaff) ? (
    <button disabled={act.isPending} onClick={() => startEdit(s, mine)}
      className="rounded-xl bg-amber-400/20 border border-amber-400/50 px-4 py-2.5 text-sm font-extrabold text-amber-100 disabled:opacity-50">
      ✏️ {L("editTable")}
    </button>
  ) : null;
  const editPanel = (s: any) => editId === s.id && editForm ? (
    <div className="space-y-3 mt-3 rounded-xl bg-black/25 border border-amber-400/30 p-3">
      <div><label className={labelCls}>{L("tableTitle")}</label>
        <input className={inputCls} value={editForm.title} placeholder="Buddy Table" onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className={labelCls}>{L("date")}</label>
          <input type="date" className={inputCls} value={editForm.sessionDate} onChange={(e) => setEditForm({ ...editForm, sessionDate: e.target.value })} /></div>
        <div><label className={labelCls}>{L("startTime")}</label>
          <input type="time" className={inputCls} value={editForm.startTime} onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })} /></div>
      </div>
      <div>
        <label className={labelCls}>{L("tableSize")}</label>
        <div className="flex gap-1.5">
          {T6_TABLE_SIZES.map((n) => (
            <button key={n} type="button" onClick={() => setEditForm({ ...editForm, tableSize: n })}
              className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-extrabold border ${editForm.tableSize === n ? "bg-amber-400 text-black border-amber-400" : "border-white/20 bg-white/5 text-white/80"}`}>👥 {n}</button>
          ))}
        </div>
      </div>
      {choice(L("joinMode"), editForm.joinMode, (v) => setEditForm({ ...editForm, joinMode: v }), ["approve", "open"], (v) => L(v === "open" ? "joinOpen" : "joinApprove"))}
      {choice(L("hostGender"), editForm.hostGender, (v) => setEditForm({ ...editForm, hostGender: v }), T6_GENDERS, (v) => L(v as T6LabelKey))}
      {choice(L("joinGender"), editForm.joinGender, (v) => setEditForm({ ...editForm, joinGender: v }), T6_JOIN_GENDERS, (v) => L(v === "female" ? "femaleOnly" : v === "male" ? "maleOnly" : "anyone"))}
      {choice(L("billMode"), editForm.billMode, (v) => setEditForm({ ...editForm, billMode: v }), T6_BILL_MODES, (v) => L(v === "host_pays" ? "hostPays" : "shareBill"))}
      {choice(L("ageGroup"), editForm.ageGroup, (v) => setEditForm({ ...editForm, ageGroup: v }), T6_AGE_GROUPS, (v) => (v === "any" ? L("anyAge") : v))}
      {choice(L("drink"), editForm.drinkPref, (v) => setEditForm({ ...editForm, drinkPref: v }), T6_DRINK_PREFS, (v) => (v === "any" ? L("anyDrink") : L(v as T6LabelKey)))}
      <div><label className={labelCls}>{L("note")}</label>
        <input className={inputCls} value={editForm.note} onChange={(e) => setEditForm({ ...editForm, note: e.target.value })} /></div>
      {!!editError && <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-sm font-bold text-red-100">{editError}</p>}
      <button className="arc-play w-full justify-center disabled:opacity-50" style={{ padding: "10px 14px", fontSize: 13 }}
        disabled={!editForm.sessionDate || act.isPending}
        onClick={() => { setEditError(""); act.mutate({
          url: editMine ? `/api/reborn/table-six/host-sessions/${s.id}` : `/api/reborn/admin/table-six/sessions/${s.id}/edit`,
          method: "PUT", body: { ...editForm },
        }, { onSuccess: () => setEditId(null), onError: (e: Error) => setEditError(e.message) }); }}>
        {act.isPending ? "…" : `💾 ${L("saveChanges")}`}
      </button>
    </div>
  ) : null;
  const adminCloseBtn = (sessionId: number) => isStaff ? (
    <button disabled={act.isPending} onClick={() => closeTableAdmin(sessionId)}
      className="w-full mt-3 rounded-xl bg-red-500/20 border border-red-400/50 px-4 py-2.5 text-sm font-extrabold text-red-100 disabled:opacity-50">
      🛡️ ✕ {L("closeTableAdmin")}
    </button>
  ) : null;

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
  // Host preferences on a table card / invite, so joiners see them first.
  const prefChips = (s: any) => s?.hosted ? (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {[
        `👑 ${L((s.hostGender || "other") as T6LabelKey)}`,
        s.joinGender === "female" ? `🚺 ${L("femaleOnly")}` : s.joinGender === "male" ? `🚹 ${L("maleOnly")}` : `👥 ${L("anyone")}`,
        s.billMode === "host_pays" ? `🎁 ${L("hostPays")}` : `🧾 ${L("shareBill")}`,
        `🎂 ${s.ageGroup && s.ageGroup !== "any" ? s.ageGroup : L("anyAge")}`,
        `🍻 ${s.drinkPref && s.drinkPref !== "any" ? L(s.drinkPref as T6LabelKey) : L("anyDrink")}`,
      ].map((chip) => (
        <span key={chip} className="rounded-full bg-white/10 border border-white/15 px-2.5 py-1 text-[11px] font-bold">{chip}</span>
      ))}
    </div>
  ) : null;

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
            {b.isHost && ["booked", "matched", "pending"].includes(b.status) && (
              <button className="rounded-xl bg-red-500/20 border border-red-400/40 px-3 py-2 text-xs font-extrabold"
                onClick={() => cancelMyTable(b.sessionId)}>✕ {L("cancelTable")}</button>
            )}
            {["booked", "matched", "pending"].includes(b.status) && !b.isHost && (
              <button className="rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs font-bold"
                onClick={() => act.mutate({ url: `/api/reborn/table-six/bookings/${b.id}/cancel`, body: {} })}>{L("cancelSeat")}</button>
            )}
          </div>
          <p className="text-[11px] text-white/50 mt-2">{L("sosNote")}</p>
        </section>
      ))}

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
            {choice(L("hostGender"), hostForm.hostGender, (v) => setHostForm({ ...hostForm, hostGender: v }), T6_GENDERS, (v) => L(v as T6LabelKey))}
            {choice(L("joinGender"), hostForm.joinGender, (v) => setHostForm({ ...hostForm, joinGender: v }), T6_JOIN_GENDERS, (v) => L(v === "female" ? "femaleOnly" : v === "male" ? "maleOnly" : "anyone"))}
            {choice(L("billMode"), hostForm.billMode, (v) => setHostForm({ ...hostForm, billMode: v }), T6_BILL_MODES, (v) => L(v === "host_pays" ? "hostPays" : "shareBill"))}
            {choice(L("ageGroup"), hostForm.ageGroup, (v) => setHostForm({ ...hostForm, ageGroup: v }), T6_AGE_GROUPS, (v) => (v === "any" ? L("anyAge") : v))}
            {choice(L("drink"), hostForm.drinkPref, (v) => setHostForm({ ...hostForm, drinkPref: v }), T6_DRINK_PREFS, (v) => (v === "any" ? L("anyDrink") : L(v as T6LabelKey)))}
            <div><label className={labelCls}>{L("note")}</label>
              <input className={inputCls} value={hostForm.note} onChange={(e) => setHostForm({ ...hostForm, note: e.target.value })} /></div>
            <p className="text-xs text-white/50">🎟️ {L("freePayCounter")}</p>
            {!!createError && <p role="alert" className="rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-sm font-bold text-red-100">{createError}</p>}
            <button className="arc-play w-full justify-center disabled:opacity-50" style={{ padding: "10px 14px", fontSize: 13 }}
              disabled={!hostForm.sessionDate || act.isPending}
              onClick={() => { setCreateError(""); act.mutate({ url: "/api/reborn/table-six/host-sessions", body: { ...hostForm } }, {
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
              {prefChips(s)}
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="rounded-lg bg-black/30 border border-white/15 px-2.5 py-1.5 text-sm font-extrabold tracking-widest">{L("inviteCode")}: {s.inviteCode}</span>
                <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold" onClick={() => copyText(inviteLink(s.inviteCode))}>🔗 {L("copyLink")}</button>
                <button className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold" onClick={() => copyText(s.inviteCode)}>{L("copyCode")}</button>
                <button className="rounded-lg bg-red-500/20 border border-red-400/40 px-2.5 py-1.5 text-xs font-bold"
                  onClick={() => cancelMyTable(s.id)}>✕ {L("cancelTable")}</button>
                {editBtn(s, true)}
              </div>
              {editPanel(s)}
              {!!s.members?.length && (
                <p className="text-sm mt-2">👋 {L("members")}: {s.members.map((m: any) => `${m.isHost ? "👑 " : ""}${m.firstName}`).join(", ")}</p>
              )}
              {!!s.pending?.length && (
                <div className="mt-3 space-y-1.5">
                  <p className="text-xs font-bold text-amber-300">⏳ {L("pendingJoiners")}</p>
                  {s.pending.map((m: any) => (
                    <div key={m.bookingId} className="flex flex-wrap items-center gap-1.5 text-xs bg-black/25 rounded-lg px-2 py-1.5">
                      <span className="font-bold">{m.firstName}</span>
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
            {prefChips(invite)}
            {invite.isMineHost ? (
              <button className="rounded-xl bg-red-500/20 border border-red-400/40 px-4 py-2.5 text-sm font-extrabold mt-2 disabled:opacity-50"
                disabled={act.isPending} onClick={() => cancelMyTable(invite.id)}>✕ {L("cancelTable")}</button>
            ) : (
              <button className="arc-play justify-center disabled:opacity-50 mt-2" style={{ padding: "10px 14px", fontSize: 13 }}
                disabled={act.isPending}
                onClick={() => act.mutate({ url: "/api/reborn/table-six/join", body: { code: joinCode } })}>
                {invite.joinMode === "open" ? L("joinTable") : L("requestJoin")}
              </button>
            )}
            <div className="flex flex-wrap gap-2 mt-2">{editBtn(invite, !!invite.isMineHost)}</div>
            {editPanel(invite)}
            {adminCloseBtn(invite.id)}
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
                {prefChips(s)}
              </div>
              {s.isMineHost ? (
                <button disabled={act.isPending} onClick={() => cancelMyTable(s.id)}
                  className="rounded-xl bg-red-500/20 border border-red-400/40 px-4 py-2.5 text-sm font-extrabold disabled:opacity-50 shrink-0">
                  ✕ {L("cancelTable")}
                </button>
              ) : (
                <button disabled={(s.seatsLeft <= 0 && !(s.hosted && s.joinMode === "approve")) || book.isPending} onClick={() => book.mutate(s.id)}
                  className="arc-play justify-center disabled:opacity-50 shrink-0" style={{ padding: "10px 14px", fontSize: 13 }}>
                  {s.hosted ? (s.joinMode === "open" ? L("joinTable") : L("requestJoin")) : L("bookSeat")}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2 mt-3">{editBtn(s, !!s.isMineHost)}</div>
            {editPanel(s)}
            {adminCloseBtn(s.id)}
          </section>
        ))}
      </div>

    </RebornLayout>
  );
}
