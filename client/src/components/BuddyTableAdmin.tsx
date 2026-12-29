// Buddy Table Staff/Admin panel — rendered ONLY inside Admin
// (client/src/pages/reborn-admin.tsx), never on the guest Buddy Table page
// (Zen 2026-12-29). Admin can close any member-hosted table here; the server
// cancels its seats and notifies everyone seated or waiting.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { t6Label, T6_DEFAULT_TABLE_SIZE, T6_TABLE_SIZES, type T6LabelKey } from "@shared/tableForSix";

const ADMIN_KEY = ["/api/reborn/admin/table-six"];
const GUEST_KEY = ["/api/reborn/table-six"];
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
  closeTable: { en: "Close this table", zh: "关闭这桌", id: "Tutup meja ini" },
  closeConfirm: { en: "Close this hosted table? Everyone seated or waiting will be told.", zh: "关闭这张会员开的桌？已入座和等待的客人都会收到通知。", id: "Tutup meja buatan anggota ini? Semua yang duduk atau menunggu akan diberi tahu." },
} as const;
type AdminKey = keyof typeof ADMIN;

export function BuddyTableAdmin() {
  const { language } = useTranslation();
  const lang = language === "zh" || language === "id" ? language : "en";
  const L = (k: T6LabelKey) => t6Label(k, lang);
  const A = (k: AdminKey) => ADMIN[k][lang];
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ADMIN_KEY }); queryClient.invalidateQueries({ queryKey: GUEST_KEY }); };
  const fail = (e: Error) => toast({ title: e.message, variant: "destructive" });
  const { data: admin } = useQuery<any>({ queryKey: ADMIN_KEY, queryFn: () => apiRequest("GET", ADMIN_KEY[0]).then((r) => r.json()) });
  const act = useMutation({
    mutationFn: ({ url, method = "POST", body }: any) => apiRequest(method, url, body).then((r) => r.json()),
    onSuccess: (r) => { if (r?.message) toast({ title: r.message }); refresh(); }, onError: fail,
  });
  const [sessionForm, setSessionForm] = useState({ title: "Buddy Table", sessionDate: "", startTime: "20:00", price: 0, capacityTables: 1, tableSize: T6_DEFAULT_TABLE_SIZE as number, firstDrinkIncluded: false, status: "open", note: "" });
  const [editId, setEditId] = useState<number | null>(null);
  const [pos, setPos] = useState({ sessionId: 0, name: "", phone: "", paidAtCounter: true });
  return (
  <section className="rounded-2xl border border-violet-400/30 bg-violet-400/10 p-4 mb-4 space-y-4">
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
            {s.status === "open" && <button className="rounded-lg bg-red-500/25 border border-red-400/40 px-2.5 py-1.5 text-xs font-extrabold"
              onClick={() => { if (window.confirm(s.hosted ? A("closeConfirm") : `${A("removeTable")} #${s.id}?`)) act.mutate({ url: `/api/reborn/admin/table-six/sessions/${s.id}`, method: "DELETE" }); }}>{s.hosted ? `✕ ${A("closeTable")}` : `🗑️ ${A("removeTable")}`}</button>}
          </div>
          <div className="mt-2 space-y-1.5">
            {bookings.map((b: any) => (
              <div key={b.id} className="flex flex-wrap items-center gap-1.5 text-xs bg-white/5 rounded-lg px-2 py-1.5">
                <span className="font-bold">{b.tableNo ? `${A("table")} ${b.tableNo}` : `⏳ ${A("waiting")}`}</span>
                <span>{b.isHost ? "👑 " : ""}{b.memberName}{b.phone ? ` · ${b.phone}` : ""} · {b.source.toUpperCase()} · {b.status} · {b.paymentState}</span>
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
  );
}
