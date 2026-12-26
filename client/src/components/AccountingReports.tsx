// Admin › Accounting › Reports: one month (or everything) in plain lines — money in from sales, then every cost the owner cares about
// (stock bought, staff, electricity, water, internet, rent, security, police ...) and what is left. Built from the same ledger as the rest of Accounting.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { translations, useTranslation, localeTag } from "@/lib/i18n";
import { apiRequest } from "@/lib/queryClient";
import { money } from "@/lib/money";
import { ImageUpload } from "@/components/ImageUpload";
import { ReceiptPhotoViewer } from "@/components/ReceiptPhotoViewer";
import { ProfitPercentTable, percentText } from "@/components/ProfitPercentTable";
import { ReceiptItemsEditor } from "@/components/ReceiptItemsEditor";
import { SALE_TIMES, type ItemProfitReport, type ItemProfitResponse, type MenuKind, type ReceiptRow, type SaleRow, type SaleTime, type Totals, type WastageReport } from "@shared/itemProfit";
import { EXPENSE_GROUPS, sectionsOfGroup, type CostSection, type ExpenseGroup, type PeriodReport, type ReportGroup } from "@shared/accountingReport";
import { matchesAccountQuery } from "@shared/accountSearch";
import type { HardLiquorReport } from "@shared/hardLiquor";

const card = "rounded-2xl bg-white/5 border border-white/10 p-4";
const field = "min-w-0 px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60";
const chip = (isActive: boolean) => `min-h-[44px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap ${isActive ? "bg-amber-400 text-black" : "bg-white/5 text-white/70 border border-white/10"}`;
const todayMonth = () => new Date().toISOString().slice(0, 7);

interface MonthlyData { month: string; report: PeriodReport; plannedRunningCosts: number; pendingBills: string[]; prizePool: number }
interface OverallData { total: PeriodReport; months: { month: string; report: PeriodReport }[]; prizePool: number }

interface DrillLine {
  id: number; at: string | null; amount: number; category: string; refType: string | null; note: string | null; itemNames?: string; canEdit?: boolean; canDelete?: boolean; by: string; hasPhoto: boolean;
  payable?: { id: number; status: string; dueDate: string | null; payMethod: string | null; paidOn: string | null; supplier: string | null; invoiceNo: string | null } | null;
  bill: { id: number; orderNo: string; table: string | null; member: string | null } | null;
  upload: { id: number; hasItems?: boolean; payee: string | null; uploadedBy: string | null; spentOn: string; status: string; voidReason: string | null; hasPhoto: boolean } | null;
}
interface Drill { group: string; count: number; total: number; truncated: boolean; unpaidCount?: number; unpaidTotal?: number; lines: DrillLine[] }
// Lines a person types in or uploads as a purchase: they are paid at once or kept as a bill to pay, so they show Paid / Not paid.
const BILL_REFS = ["stock_movement", "receipt", "receipt_expense", "expense_upload"];
const PAY_METHODS = ["cash", "card", "transfer"] as const;
const SEARCH_DELAY_MS = 350;

function Detail({ group, scope }: { group: ReportGroup; scope: string }) {
  const { t, language } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [photo, setPhoto] = useState<{ id: number; url: string | null } | null>(null);
  const [editing, setEditing] = useState<{ id: number; amount: string; note: string; photoUrl?: string } | null>(null);
  const [search, setSearch] = useState("");
  const [searched, setSearched] = useState("");
  const [payFilter, setPayFilter] = useState<"all" | "paid" | "unpaid">("all");
  const [noPhotoOnly, setNoPhotoOnly] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSearched(search.trim()), SEARCH_DELAY_MS); return () => clearTimeout(timer); }, [search]);
  const url = `/api/reborn/admin/accounting/report-lines?group=${group}${scope ? `&${scope}` : ""}${searched ? `&q=${encodeURIComponent(searched)}` : ""}${payFilter !== "all" ? `&pay=${payFilter}` : ""}${noPhotoOnly ? "&photo=none" : ""}`;
  const { data } = useQuery<Drill>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()) });
  const saveEdit = useMutation({
    mutationFn: (v: { id: number; amount: number; note: string; photoUrl?: string }) => apiRequest("PATCH", `/api/reborn/admin/accounting/ledger/${v.id}`, { amount: v.amount, note: v.note, photoUrl: v.photoUrl }).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return body; }),
    onSuccess: () => { toast({ title: t("ar.edited") }); setEditing(null); setPhoto(null); qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/admin/accounting") }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const receiptIds = new Set((data?.lines ?? []).filter((line) => line.refType === "receipt").map((line) => line.id));
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [addingPhotoId, setAddingPhotoId] = useState<number | null>(null);
  const refreshAccounting = () => qc.invalidateQueries({ predicate: (q) => { const key = String(q.queryKey[0]); return key.startsWith("/api/reborn/admin/accounting") || key.startsWith("/api/reborn/pos") || key.startsWith("/api/reborn/admin/inventory"); } });
  const fail = (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" });
  const removeLine = useMutation({
    mutationFn: (v: { id: number; keepStock: boolean }) => (receiptIds.has(v.id)
      ? apiRequest("POST", `/api/reborn/expenses/receipts/${v.id}/delete`, v.keepStock ? { keepStock: true } : {})
      : apiRequest("DELETE", `/api/reborn/admin/accounting/ledger/${v.id}${v.keepStock ? "?keepStock=1" : ""}`)).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return body; }),
    onSuccess: () => { toast({ title: t("ar.deleted") }); setDeletingId(null); refreshAccounting(); },
    onError: (e: any) => { setDeletingId(null); fail(e); },
  });
  const replacePhoto = useMutation({
    mutationFn: (v: { id: number; photoUrl: string }) => apiRequest("PATCH", `/api/reborn/admin/accounting/ledger/${v.id}`, { photoUrl: v.photoUrl }).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return v; }),
    onSuccess: (v) => { toast({ title: t("ar.photoReplaced") }); setPhoto({ id: v.id, url: v.photoUrl }); refreshAccounting(); },
    onError: fail,
  });
  const addPhoto = useMutation({
    mutationFn: (v: { id: number; photoUrl: string }) => apiRequest("PATCH", `/api/reborn/admin/accounting/ledger/${v.id}`, { photoUrl: v.photoUrl }).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return body; }),
    onSuccess: () => { toast({ title: t("ar.photoAdded") }); setAddingPhotoId(null); refreshAccounting(); },
    onError: fail,
  });
  const [movingId, setMovingId] = useState<number | null>(null); // the upload the admin is about to move to stock
  const moveToStock = useMutation({
    mutationFn: (uploadId: number) => apiRequest("POST", `/api/reborn/expenses/${uploadId}/to-stock-auto`, {}).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return body; }),
    onSuccess: (d: any) => {
      toast({ title: d.message });
      setMovingId(null);
      qc.invalidateQueries({ predicate: (q) => { const key = String(q.queryKey[0]); return key.startsWith("/api/reborn/admin/accounting") || key.startsWith("/api/reborn/expenses") || key.startsWith("/api/reborn/pos") || key.startsWith("/api/reborn/admin/inventory"); } });
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  // Pay a bill right on its line (the same call as the Not paid list in Expenses).
  const markPaid = useMutation({
    mutationFn: (v: { id: number; method: string }) => apiRequest("POST", `/api/reborn/expenses/payables/${v.id}/pay`, { method: v.method }).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return body; }),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ predicate: (q) => { const key = String(q.queryKey[0]); return key.startsWith("/api/reborn/admin/accounting") || key.startsWith("/api/reborn/expenses"); } }); },
    onError: fail,
  });
  // Every active upload on this list in one go (e.g. all "water" that was really stock): each one is moved like its own Move to stock button, one after the other.
  const movable = (data?.lines ?? []).filter((line) => line.refType === "expense_upload" && line.upload?.status === "active").map((line) => line.upload!.id);
  const [movingAll, setMovingAll] = useState(false);
  const [moveAllBusy, setMoveAllBusy] = useState(false);
  const moveAll = async () => {
    setMoveAllBusy(true);
    let moved = 0; let failed = 0;
    for (const id of movable) {
      try { const r = await apiRequest("POST", `/api/reborn/expenses/${id}/to-stock-auto`, {}); if (r.ok) moved++; else failed++; } catch { failed++; }
    }
    setMoveAllBusy(false); setMovingAll(false);
    toast({ title: t("ar.toStockAllDone", { n: moved, f: failed }) });
    qc.invalidateQueries({ predicate: (q) => { const key = String(q.queryKey[0]); return key.startsWith("/api/reborn/admin/accounting") || key.startsWith("/api/reborn/expenses") || key.startsWith("/api/reborn/pos") || key.startsWith("/api/reborn/admin/inventory"); } });
  };
  const showPhoto = async (id: number) => {
    setPhoto({ id, url: null });
    const r = await apiRequest("GET", `/api/reborn/admin/accounting/ledger/${id}/photo`);
    setPhoto({ id, url: (await r.json()).photoUrl });
  };
  const sourceLabel = (line: DrillLine) => {
    const key = `ar.src.${line.refType}`;
    return line.refType && translations[key] ? t(key) : line.refType || line.category;
  };
  const payChip = (active: boolean) => `min-h-[40px] rounded-full border px-3 text-xs font-bold ${active ? "border-amber-400 bg-amber-400 text-black" : "border-white/20 bg-white/5 text-white/70"}`;
  return (
    <div className="mb-2 rounded-xl border border-white/10 bg-black/30 p-2 space-y-1.5">
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ar.search")} aria-label={t("ar.search")} className={field + " w-full"} />
      {group !== "income" && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("ex.filterPaid")}>
          {(["all", "paid", "unpaid"] as const).map((value) => <button key={value} type="button" aria-pressed={payFilter === value} onClick={() => setPayFilter(value)} className={payChip(payFilter === value)}>{t(`ex.filter.${value}`)}</button>)}
          <button type="button" aria-pressed={noPhotoOnly} onClick={() => setNoPhotoOnly(!noPhotoOnly)} className={payChip(noPhotoOnly)}>{t("ar.filter.noPhoto")}</button>
        </div>
      )}
      {!data && <p className="py-2 text-[11px] text-white/40">…</p>}
      {data && data.lines.length === 0 && <p className="py-2 text-[11px] text-white/40">{t("ar.noLines")}</p>}
      {movable.length > 1 && (movingAll
        ? <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] text-emerald-200">{t("ar.toStockAllAsk", { n: movable.length })}</span>
            <button type="button" disabled={moveAllBusy} onClick={moveAll} className="min-h-[40px] rounded-lg bg-emerald-400 px-3 text-xs font-bold text-black disabled:opacity-40">{moveAllBusy ? "…" : t("ar.toStockYes")}</button>
            <button type="button" disabled={moveAllBusy} onClick={() => setMovingAll(false)} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("admin.c.cancel")}</button></div>
        : <button type="button" onClick={() => setMovingAll(true)} className="min-h-[40px] rounded-lg bg-emerald-500/20 px-3 text-xs font-bold text-emerald-200">{t("ar.toStockAll", { n: movable.length })}</button>)}
      {data && data.lines.length > 0 && <p className="text-[11px] text-white/50">{t("ar.lineCount", { n: data.count, total: money(data.total) })}{(data.unpaidCount ?? 0) > 0 ? ` · ${t("ar.unpaidTotal", { n: data.unpaidCount ?? 0, total: money(data.unpaidTotal ?? 0) })}` : ""}</p>}
      {(data?.lines ?? []).map((line) => (
        <div key={line.id} className="rounded-lg bg-white/5 p-2 text-[11px]">
          <div className="flex items-baseline justify-between gap-2"><span className="text-white/60">{line.at ? new Date(line.at).toLocaleString(localeTag(language)) : ""}</span><span className={`font-bold ${line.amount < 0 ? "text-red-300" : "text-white"}`}>{money(line.amount)}</span></div>
          <p className="text-white/80">{sourceLabel(line)}{line.bill ? ` · ${t("ar.bill", { no: line.bill.orderNo })}${line.bill.table ? ` · ${t("ar.table", { t: line.bill.table })}` : ""}${line.bill.member ? ` · ${line.bill.member}` : ""}` : ""}</p>
          {line.upload && <p className="text-white/60">{t("ar.uploadBy", { name: line.upload.uploadedBy || "?" })}{line.upload.payee ? ` · ${line.upload.payee}` : ""} · {t("ar.receiptDate", { d: line.upload.spentOn })}{line.upload.status === "voided" ? ` · ${t("ar.voided", { reason: line.upload.voidReason || "" })}` : ""}</p>}
          {line.note && <p className="text-white/45 break-words">{line.note}</p>}
          {line.itemNames && <p className="text-white/35 break-words">{line.itemNames}</p>}
          {(line.payable || BILL_REFS.includes(line.refType || "")) && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {line.payable?.status === "unpaid"
                ? <span className="rounded-full bg-red-400/20 px-2 py-0.5 font-bold text-red-200">{t("ex.notPaidChip")}{line.payable.dueDate ? ` · ${t("ex.dueOn", { d: line.payable.dueDate })}` : ""}</span>
                : <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-bold text-emerald-200">{t("ex.paid")}{line.payable?.payMethod ? ` (${t(`ex.pm.${line.payable.payMethod}`)})` : ""}</span>}
              {line.payable?.status === "unpaid" && PAY_METHODS.map((method) => <button key={method} type="button" disabled={markPaid.isPending} onClick={() => markPaid.mutate({ id: line.payable!.id, method })} className="min-h-[40px] rounded-lg bg-emerald-500 px-3 text-xs font-bold text-black disabled:opacity-40">{t(`ex.markPaid.${method}`)}</button>)}
            </div>
          )}
          <div className="flex gap-3 text-white/40">{line.by && !line.upload && <span>{t("ar.by", { name: line.by })}</span>}{line.hasPhoto && <button type="button" onClick={() => showPhoto(line.id)} className="min-h-0 p-0 text-amber-300 underline">{t("ar.viewPhoto")}</button>}{line.canEdit && editing?.id !== line.id && <button type="button" onClick={() => setEditing({ id: line.id, amount: String(Math.abs(line.amount)), note: line.note || "" })} className="min-h-0 p-0 text-sky-300 underline">{t("ex.edit")}</button>}</div>
          {line.refType === "expense_upload" && line.upload?.status === "active" && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {movingId === line.upload.id ? (
                <>
                  <span className="text-[11px] text-emerald-200">{t("ar.toStockAsk")}</span>
                  <button type="button" disabled={moveToStock.isPending} onClick={() => moveToStock.mutate(line.upload!.id)} className="min-h-[40px] rounded-lg bg-emerald-400 px-3 text-xs font-bold text-black disabled:opacity-40">{t("ar.toStockYes")}</button>
                  <button type="button" onClick={() => setMovingId(null)} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("admin.c.cancel")}</button>
                </>
              ) : <button type="button" onClick={() => setMovingId(line.upload!.id)} className="min-h-[40px] rounded-lg bg-emerald-500/20 px-3 text-xs font-bold text-emerald-200">{t("ex.toStock")}</button>}
            </div>
          )}
          {((line.canEdit && !line.hasPhoto && line.refType === "stock_movement") || line.canDelete) && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {line.canEdit && !line.hasPhoto && line.refType === "stock_movement" && (addingPhotoId === line.id
                ? <div className="w-full"><ImageUpload value="" onChange={(url) => { if (url) addPhoto.mutate({ id: line.id, photoUrl: url }); }} label={t("admin.rcpt.photo")} output="jpeg" maxDim={1600} quality={0.85} /></div>
                : <button type="button" onClick={() => setAddingPhotoId(line.id)} className="min-h-[40px] rounded-lg bg-amber-500/20 px-3 text-xs font-bold text-amber-200">{t("ar.addPhoto")}</button>)}
              {line.canDelete && (deletingId === line.id ? (
                <>
                  <span className="text-[11px] text-red-200">{line.refType === "stock_movement" || line.refType === "receipt" ? t("ar.deleteStockAsk") : line.refType === "stock_out" ? t("ar.deleteLossAsk") : line.refType ? t("ar.deleteAnyAsk") : t("ar.deleteAsk")}</span>
                  <button type="button" disabled={removeLine.isPending} onClick={() => removeLine.mutate({ id: line.id, keepStock: false })} className="min-h-[40px] rounded-lg bg-red-500 px-3 text-xs font-bold text-white disabled:opacity-40">{line.refType === "stock_movement" || line.refType === "receipt" ? t("ar.deleteWithStock") : t("ar.deleteYes")}</button>
                  {(line.refType === "stock_movement" || line.refType === "receipt") && <button type="button" disabled={removeLine.isPending} onClick={() => removeLine.mutate({ id: line.id, keepStock: true })} className="min-h-[40px] rounded-lg bg-amber-400 px-3 text-xs font-bold text-black disabled:opacity-40">{t("ar.deleteMoneyOnly")}</button>}
                  <button type="button" onClick={() => setDeletingId(null)} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("admin.c.cancel")}</button>
                </>
              ) : <button type="button" onClick={() => setDeletingId(line.id)} className="min-h-[40px] rounded-lg bg-red-500/15 px-3 text-xs font-bold text-red-200">{t("ar.delete")}</button>)}
            </div>
          )}
          {editing?.id === line.id && line.refType === "receipt" && <ReceiptItemsEditor id={line.id} amount={Math.abs(line.amount)} hasPhoto={line.hasPhoto} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); setPhoto(null); refreshAccounting(); }} />}
          {editing?.id === line.id && line.refType !== "receipt" && (
            <div className="mt-1.5 space-y-1.5 rounded-lg border border-sky-400/30 bg-black/30 p-2">
              <label className="block text-[10px] text-white/50">{t("admin.acc.amount")}<input type="number" inputMode="decimal" min={0} value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: e.target.value })} className={field + " mt-0.5 w-full"} /></label>
              <label className="block text-[10px] text-white/50">{t("admin.acc.note")}<input value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} className={field + " mt-0.5 w-full"} /></label>
              <ImageUpload value={editing.photoUrl || ""} onChange={(photoUrl) => setEditing({ ...editing, photoUrl })} label={t(line.hasPhoto ? "ar.replacePhoto" : "ar.addPhoto")} output="jpeg" maxDim={1600} quality={0.85} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditing(null)} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("admin.c.cancel")}</button>
                <button type="button" disabled={saveEdit.isPending || !(Number(editing.amount) > 0)} onClick={() => saveEdit.mutate({ id: line.id, amount: Number(editing.amount), note: editing.note, photoUrl: editing.photoUrl || undefined })} className="min-h-[40px] rounded-lg bg-amber-400 px-4 text-xs font-bold text-black disabled:opacity-40">{t("admin.c.save")}</button>
              </div>
            </div>
          )}
          {photo?.id === line.id && (photo.url
            ? <ReceiptPhotoViewer src={photo.url} name={t("ar.viewPhoto")} onClose={() => setPhoto(null)} onReplace={line.canEdit ? (url) => replacePhoto.mutate({ id: line.id, photoUrl: url }) : undefined} />
            : <p className="text-white/40">…</p>)}
        </div>
      ))}
      {data?.truncated && <p className="text-[11px] text-amber-200">{t("ar.truncated")}</p>}
    </div>
  );
}

function Lines({ report, scope }: { report: PeriodReport; scope: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<ReportGroup | null>(null);
  const toggle = (group: ReportGroup) => setOpen(open === group ? null : group);
  const row = (group: ReportGroup, label: string, amount: number, tone: string) => (
    <div key={group}>
      <button type="button" onClick={() => toggle(group)} aria-expanded={open === group} className={`w-full min-h-[40px] flex items-center justify-between gap-2 rounded-lg px-1 py-1 text-left text-sm hover:bg-white/5 ${amount === 0 ? "text-white/30" : tone}`}>
        <span>{open === group ? "▼" : "▶"} {label}</span><span>{money(amount)}</span>
      </button>
      {open === group && <Detail group={group} scope={scope} />}
    </div>
  );
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] text-white/40">{t("ar.open")}</p>
      {row("income", t("ar.moneyIn"), report.income, "text-emerald-300 font-semibold")}
      {EXPENSE_GROUPS.map((group: ExpenseGroup) => (
        <div key={group} className="pt-2">
          <div className="flex items-baseline justify-between border-b border-white/10 pb-0.5"><p className="text-[11px] font-bold uppercase tracking-wide text-amber-200">{t(`ar.group.${group}`)}</p><p className="text-xs font-bold text-red-300">{money(report.groups[group])}</p></div>
          {sectionsOfGroup(group).map((section: CostSection) => row(section, t(`ar.sec.${section}`), report.costs[section], "text-white/80"))}
        </div>
      ))}
      <div className="flex justify-between border-t border-white/10 pt-1.5 text-sm"><span className="font-semibold text-red-300">{t("ar.costTotal")}</span><span className="font-bold text-red-300">{money(report.costTotal)}</span></div>
      <div className="flex justify-between text-sm"><span className="text-white/60">{t("ar.grossProfit")}</span><span>{money(report.grossProfit)}</span></div>
      <div className="flex justify-between border-t-2 border-amber-300/50 pt-2"><span className="font-extrabold">{t("ar.net")}</span><span className={`text-lg font-black ${report.net >= 0 ? "text-amber-300" : "text-red-300"}`}>{money(report.net)}</span></div>
    </div>
  );
}

function MonthlyReport() {
  const { t } = useTranslation();
  const [month, setMonth] = useState(todayMonth());
  const url = `/api/reborn/admin/accounting/monthly?month=${month}`;
  const { data } = useQuery<MonthlyData>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()) });
  const booked = data ? data.report.costTotal - data.report.costs.stock - data.report.costs.refunds : 0;
  return (
    <div className="space-y-3">
      <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label={t("ar.month")} className={field} />
      {data && (
        <>
          <Lines report={data.report} scope={`month=${month}`} />
          <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-1 text-xs">
            <p className="font-semibold text-white/70">{t("ar.running")}</p>
            <div className="flex justify-between text-white/60"><span>{t("ar.planned")}</span><span>{money(data.plannedRunningCosts)}</span></div>
            <div className="flex justify-between text-white/60"><span>{t("ar.booked")}</span><span>{money(booked)}</span></div>
            {data.pendingBills.length > 0 && <p className="text-amber-200">{t("ar.pending", { names: data.pendingBills.join(", ") })}</p>}
          </div>
          <p className="text-[11px] text-white/40">{t("ar.staffNote")}</p>
          <p className="text-[11px] text-white/40">{t("ar.pool", { n: money(data.prizePool) })}</p>
        </>
      )}
    </div>
  );
}

function OverallReport() {
  const { t } = useTranslation();
  const { data } = useQuery<OverallData>({ queryKey: ["/api/reborn/admin/accounting/overall"], queryFn: () => apiRequest("GET", "/api/reborn/admin/accounting/overall").then((r) => r.json()) });
  if (!data) return null;
  return (
    <div className="space-y-3">
      <Lines report={data.total} scope="" />
      {data.months.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-white/40"><th className="py-1 pr-2">{t("ar.month")}</th><th className="pr-2 text-right">{t("ar.moneyIn")}</th>{EXPENSE_GROUPS.map((group) => <th key={group} className="pr-2 text-right">{t(`ar.group.${group}`)}</th>)}<th className="text-right">{t("ar.net")}</th></tr></thead>
            <tbody>
              {data.months.map(({ month, report }) => (
                <tr key={month} className="border-t border-white/5">
                  <td className="py-1 pr-2 font-semibold">{month}</td>
                  <td className="pr-2 text-right text-emerald-300">{money(report.income)}</td>
                  {EXPENSE_GROUPS.map((group) => <td key={group} className="pr-2 text-right">{money(report.groups[group])}</td>)}
                  <td className={`text-right font-bold ${report.net >= 0 ? "text-amber-300" : "text-red-300"}`}>{money(report.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-white/40">{t("ar.pool", { n: money(data.prizePool) })}</p>
    </div>
  );
}

const KIND_ORDER: MenuKind[] = ["food", "drink", "other"];

function TotalsRows({ totals }: { totals: Totals }) {
  const { t } = useTranslation();
  const line = (label: string, value: string, tone = "text-white/80") => <div className="flex justify-between text-xs"><span className="text-white/50">{label}</span><span className={tone}>{value}</span></div>;
  return (
    <div className="space-y-0.5">
      {line(t("ip.qty"), String(totals.qty))}
      {line(t("ip.revenue"), money(totals.revenue), "text-emerald-300")}
      {line(t("ip.cost"), money(totals.cost), "text-red-300")}
      {line(t("ip.promotion"), money(totals.promotion), "text-sky-300")}
      {line(t("ip.commission"), money(totals.commission), "text-red-300")}
      <div className="flex justify-between border-t border-white/10 pt-1 text-sm font-bold"><span>{t("ip.profit")}</span><span className={totals.profit >= 0 ? "text-amber-300" : "text-red-300"}>{money(totals.profit)} · {percentText(totals.profit, totals.revenue)}</span></div>
    </div>
  );
}

function SalesList({ receipts, time, kind }: { receipts: ReceiptRow[]; time: SaleTime; kind?: MenuKind }) {
  const { t } = useTranslation();
  const shown = receipts.filter((receipt) => receipt.lines.some((sale) => sale.time === time && (!kind || sale.kind === kind)));
  if (shown.length === 0) return null;
  return (
    <details className="mt-2">
      <summary className="min-h-[40px] cursor-pointer py-2 text-[11px] font-semibold text-amber-200">{t("ip.sales", { n: String(shown.length) })}</summary>
      <div className="max-h-[70vh] space-y-1.5 overflow-y-auto">
        {shown.map((receipt) => (
          <div key={receipt.orderNo} className="rounded-md bg-white/5 p-1.5 text-[11px]">
            <div className="flex justify-between gap-2"><b>{receipt.orderNo}</b><span className="text-white/40">{new Date(receipt.at).toLocaleString(localeTag())}</span></div>
            <div className="flex justify-between gap-2 text-white/60"><span className="min-w-0 break-words">{receipt.customer || t("ip.walkIn")}{receipt.table ? ` · ${t("ip.table", { n: receipt.table })}` : ""}</span><span>{t("ip.billTotal")} {money(receipt.billTotal)}</span></div>
            <div className="mt-1 space-y-1">
              {receipt.lines.map((sale, index) => (
                <div key={index} className="rounded bg-black/25 p-1">
                  <div className="flex justify-between gap-2"><span className="min-w-0 break-words">{sale.qty}× {sale.name}{sale.by ? <span className="text-white/40"> · {t("ip.orderedBy", { name: sale.by })}</span> : null}</span><span className="text-emerald-300">{money(sale.revenue)}</span></div>
                  <div className="flex justify-between gap-2 text-white/50"><span className={sale.time === "happy" ? "font-bold text-amber-300" : ""}>{t(`ip.time.${sale.time}`)} · {t("ip.promotion")} <span className="text-sky-300">{money(sale.promotion)}</span></span><span>{t("ip.cost")} <span className="text-red-300">{money(sale.cost)}</span></span></div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

function SaleTimeSplit({ bySale, receipts, kind }: { bySale: Record<SaleTime, Totals>; receipts: ReceiptRow[]; kind?: MenuKind }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
      {SALE_TIMES.map((time) => (
        <div key={time} className="rounded-lg bg-black/25 p-2">
          <p className="mb-1 text-[11px] font-bold text-amber-200">{t(`ip.time.${time}`)}</p>
          <TotalsRows totals={bySale[time]} />
          <SalesList receipts={receipts} time={time} kind={kind} />
        </div>
      ))}
    </div>
  );
}

function ReceiptsByCustomer({ receipts }: { receipts: ReceiptRow[] }) {
  const { t } = useTranslation();
  const [isHappyOnly, setIsHappyOnly] = useState(false);
  const [search, setSearch] = useState("");
  const shown = receipts.filter((receipt) => (!isHappyOnly || receipt.hasHappy) && matchesAccountQuery([receipt.customer, receipt.table, receipt.orderNo, ...receipt.lines.map((line) => line.name)], search));
  return (
    <details className="rounded-xl border border-white/10 bg-black/20 p-3">
      <summary className="min-h-[40px] cursor-pointer py-2 text-sm font-extrabold">{t("ip.receipts", { n: String(receipts.length) })}</summary>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ip.search")} aria-label={t("ip.search")} className={field} />
        <button type="button" onClick={() => setIsHappyOnly(!isHappyOnly)} aria-pressed={isHappyOnly} className={chip(isHappyOnly)}>{t("ip.onlyHappy")}</button>
      </div>
      <div className="max-h-[70vh] space-y-1.5 overflow-y-auto">
        {shown.map((receipt) => (
          <details key={receipt.orderNo} className="rounded-lg bg-white/5 p-2">
            <summary className="min-h-[40px] cursor-pointer text-xs">
              <span className="font-bold">{receipt.customer || t("ip.walkIn")}</span>
              {receipt.table && <span className="text-white/50"> · {t("ip.table", { n: receipt.table })}</span>}
              {receipt.hasHappy && <span className="ml-1 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-black">{t("ip.time.happy")}</span>}
              <span className="block text-[11px] text-white/50">{receipt.orderNo} · {new Date(receipt.at).toLocaleString(localeTag())} · {t("ip.billTotal")} {money(receipt.billTotal)}</span>
            </summary>
            <div className="mt-1 space-y-1">
              {receipt.lines.map((sale, index) => (
                <div key={index} className="rounded-md bg-black/25 p-1.5 text-[11px]">
                  <div className="flex justify-between gap-2"><span className="min-w-0 break-words">{sale.qty}× {sale.name}{sale.by ? <span className="text-white/40"> · {t("ip.orderedBy", { name: sale.by })}</span> : null}</span><span className="text-emerald-300">{money(sale.revenue)}</span></div>
                  <div className="flex justify-between gap-2 text-white/50"><span className={sale.time === "happy" ? "font-bold text-amber-300" : ""}>{t(`ip.time.${sale.time}`)}</span><span>{t("ip.promotion")} <span className="text-sky-300">{money(sale.promotion)}</span></span></div>
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}

function WastageView({ wastage }: { wastage: WastageReport }) {
  const { t } = useTranslation();
  const line = (label: string, qty: number, cost: number) => <div className="flex justify-between text-xs"><span className="text-white/50">{label}</span><span>{qty} · <span className="text-red-300">{money(cost)}</span></span></div>;
  return (
    <div className="rounded-xl border border-red-400/30 bg-black/20 p-3 space-y-1">
      <p className="text-sm font-extrabold">{t("ip.waste.title")}</p>
      {wastage.total.qty === 0 ? <p className="text-xs text-white/50">{t("ip.waste.none")}</p> : (
        <>
          {KIND_ORDER.filter((kind) => wastage.kinds[kind].qty > 0).map((kind) => <div key={kind}>{line(t(`ip.kind.${kind}`), wastage.kinds[kind].qty, wastage.kinds[kind].cost)}</div>)}
          <div className="border-t border-white/10 pt-1 text-sm font-bold">{line(t("ip.waste.total"), wastage.total.qty, wastage.total.cost)}</div>
          <details>
            <summary className="min-h-[40px] cursor-pointer py-2 text-[11px] font-semibold text-amber-200">{t("ip.waste.list", { n: String(wastage.rows.length) })}</summary>
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {wastage.rows.map((row, index) => (
                <div key={index} className="rounded-md bg-white/5 p-1.5 text-[11px]">
                  <div className="flex justify-between gap-2"><b>{row.orderNo}</b><span className="text-white/40">{new Date(row.at).toLocaleString(localeTag())}</span></div>
                  <div className="flex justify-between gap-2"><span className="min-w-0 break-words">{row.qty}× {row.name} · {t(`ip.kind.${row.kind}`)}</span><span className="text-red-300">{money(row.cost)}</span></div>
                  <p className="text-white/50">{[row.reason, row.by].filter(Boolean).join(" · ")}</p>
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </div>
  );
}

function HardLiquorCard() {
  const { t } = useTranslation();
  const { data } = useQuery<HardLiquorReport>({ queryKey: ["/api/reborn/admin/accounting/hard-liquor"], queryFn: () => apiRequest("GET", "/api/reborn/admin/accounting/hard-liquor").then((r) => r.json()) });
  if (!data) return null;
  const periods = [["allTime", data.allTime], ["thisMonth", data.thisMonth], ["today", data.today]] as const;
  return (
    <div className="rounded-xl border border-amber-400/30 bg-black/20 p-3 space-y-2">
      <p className="text-sm font-extrabold">{t("ip.liquor.title")}</p>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        {periods.map(([key, period]) => (
          <div key={key} className="rounded-lg bg-black/25 p-2">
            <p className="text-[11px] font-bold text-amber-200">{t(`ip.liquor.${key}`)}</p>
            <p className="text-lg font-extrabold">{period.qty}</p>
            <p className="text-[11px] text-white/50">{t("ip.liquor.units", { n: String(period.qty) })}</p>
            <p className="text-xs text-emerald-300">{money(period.revenue)}</p>
          </div>
        ))}
      </div>
      {data.allTime.items.length === 0 ? <p className="text-xs text-white/50">{t("ip.liquor.none")}</p> : (
        <div className="space-y-1">
          {data.allTime.items.map((item) => (
            <div key={item.name} className="flex justify-between gap-2 text-xs">
              <span className="min-w-0 break-words">{item.qty}× {item.name}</span>
              <span className="text-emerald-300">{money(item.revenue)}</span>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-white/40">{t("ip.liquor.note")}</p>
    </div>
  );
}

function ItemProfitView() {
  const { t } = useTranslation();
  const [month, setMonth] = useState(todayMonth());
  const [isAllTime, setIsAllTime] = useState(false);
  const [isDates, setIsDates] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const hasDates = isDates && !!dateFrom && !!dateTo;
  const url = `/api/reborn/admin/accounting/item-profit${hasDates ? `?from=${dateFrom}&to=${dateTo}` : isAllTime || isDates ? "" : `?month=${month}`}`;
  const { data } = useQuery<ItemProfitResponse>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()), enabled: !isDates || hasDates });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="month" value={month} disabled={isAllTime || isDates} onChange={(e) => setMonth(e.target.value)} aria-label={t("ar.month")} className={field} />
        <button type="button" onClick={() => { setIsAllTime(!isAllTime); setIsDates(false); }} className={chip(isAllTime)}>{t("ip.allTime")}</button>
        <button type="button" onClick={() => { setIsDates(!isDates); setIsAllTime(false); }} className={chip(isDates)}>📅 {t("admin.acc.pickDates")}</button>
      </div>
      {isDates && (
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} aria-label={t("admin.acc.dateFrom")} className={field} />
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} aria-label={t("admin.acc.dateTo")} className={field} />
        </div>
      )}
      <p className="text-[11px] text-white/50">{t("ip.intro")}</p>
      <HardLiquorCard />
      {data && (
        <>
          <ProfitPercentTable report={data} bought={data.stockBought} deductions={data.deductions} expenses={data.expenses} />
          <div className="rounded-xl border border-amber-400/30 bg-black/20 p-3 space-y-2">
            <p className="text-sm font-extrabold">{t("ip.all")}</p>
            <TotalsRows totals={data.total} />
            <SaleTimeSplit bySale={data.total.bySale} receipts={data.receipts} />
          </div>
          <WastageView wastage={data.wastage} />
          <ReceiptsByCustomer receipts={data.receipts} />
          {KIND_ORDER.filter((kind) => data.kinds[kind].qty > 0).map((kind) => (
            <div key={kind} className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
              <p className="text-sm font-extrabold">{t(`ip.kind.${kind}`)}</p>
              <TotalsRows totals={data.kinds[kind]} />
              <SaleTimeSplit bySale={data.kinds[kind].bySale} receipts={data.receipts} kind={kind} />
              <details>
                <summary className="min-h-[40px] cursor-pointer py-2 text-xs font-semibold text-amber-200">{t("ip.perItem", { n: String(data.items.filter((item) => item.kind === kind).length) })}</summary>
                <div className="space-y-2">
                  {data.items.filter((item) => item.kind === kind).map((item) => (
                    <div key={item.key} className="rounded-lg bg-white/5 p-2">
                      <p className="mb-1 break-words text-xs font-bold">{item.name}</p>
                      <TotalsRows totals={item} />
                      {item.bySale.happy.qty > 0 && <p className="mt-1 text-[11px] text-white/50">{t("ip.happyOf", { qty: String(item.bySale.happy.qty), revenue: money(item.bySale.happy.revenue), profit: money(item.bySale.happy.profit) })}</p>}
                    </div>
                  ))}
                </div>
              </details>
            </div>
          ))}
          <p className="text-[11px] text-white/40">{t("ip.note")}</p>
        </>
      )}
    </div>
  );
}

export default function AccountingReports() {
  const { t } = useTranslation();
  const [view, setView] = useState<"monthly" | "overall" | "items">("monthly");
  return (
    <div className={card + " space-y-3"}>
      <h3 className="font-extrabold flex items-center gap-2"><BarChart3 className="w-5 h-5 text-amber-300" /> {t("ar.title")}</h3>
      <p className="text-[11px] text-white/50">{t("ar.intro")}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => setView("monthly")} className={chip(view === "monthly")}>{t("ar.monthly")}</button>
        <button type="button" onClick={() => setView("overall")} className={chip(view === "overall")}>{t("ar.overall")}</button>
        <button type="button" onClick={() => setView("items")} className={chip(view === "items")}>{t("ip.tab")}</button>
      </div>
      {view === "monthly" ? <MonthlyReport /> : view === "overall" ? <OverallReport /> : <ItemProfitView />}
    </div>
  );
}

interface TaxFeeMonth { month: string; serviceFee: number; tax: number; bills: number }
interface PeriodData { days: number; report: PeriodReport; prizePool: number; taxFees?: { serviceFee: number; tax: number; bills: number; months: TaxFeeMonth[] } }

/** The top of Accounting for the last 7 / 30 / 90 days: money in, all costs and what is left, then every cost in its group — each line opens to the entries behind it. */
export function PeriodBreakdown({ days, range, waiting }: { days: number; range: { from: string; to: string } | null; waiting: boolean }) {
  const { t } = useTranslation();
  const scope = range ? `from=${range.from}&to=${range.to}` : `days=${days}`;
  const url = `/api/reborn/admin/accounting/period?${scope}`;
  const { data } = useQuery<PeriodData>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()), enabled: !waiting });
  if (waiting || !data) return null;
  const { report } = data;
  const tile = (label: string, value: string, tone: string) => <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center"><p className="text-[11px] text-white/50">{label}</p><p className={`text-base font-extrabold ${tone}`}>{value}</p></div>;
  return (
    <div className="space-y-2">
      {range && <p className="text-sm font-bold text-amber-200">📅 {t("ar.rangeTitle", { from: range.from, to: range.to })}</p>}
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        {tile(t("ar.moneyIn"), money(report.income), "text-emerald-300")}
        {tile(t("ar.costTotal"), money(report.costTotal), "text-red-300")}
        {tile(t("ar.net"), money(report.net), report.net >= 0 ? "text-amber-300" : "text-red-300")}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
        {tile(t("ar.grossProfit"), money(report.grossProfit), "text-white")}
        {tile(t("admin.acc.prizePool"), money(data.prizePool), "text-amber-300")}
      </div>
      {data.taxFees && (
        <div className={card}>
          <p className="text-sm font-bold">{t("ar.taxFees.title")}</p>
          <p className="mb-2 text-[11px] text-white/45">{t("ar.taxFees.hint", { n: String(data.taxFees.bills) })}</p>
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {tile(t("ar.taxFees.service"), money(data.taxFees.serviceFee), "text-white")}
            {tile(t("ar.taxFees.tax"), money(data.taxFees.tax), "text-white")}
            {tile(t("ar.taxFees.both"), money(data.taxFees.serviceFee + data.taxFees.tax), "text-amber-300")}
          </div>
          {data.taxFees.months.length > 0 && (
            <details className="mt-2 text-xs text-white/70">
              <summary className="cursor-pointer font-semibold">{t("ar.taxFees.byMonth")}</summary>
              <div className="mt-1 space-y-1">
                {data.taxFees.months.map((m) => (
                  <div key={m.month} className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2 py-1.5"><span className="font-semibold">{m.month}</span><span className="text-white/50">{m.bills}</span><span>{t("ar.taxFees.service")} {money(m.serviceFee)}</span><span>{t("ar.taxFees.tax")} {money(m.tax)}</span></div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      <div className={card}><Lines report={report} scope={scope} /><p className="mt-2 text-[11px] text-white/40">{t("ar.pool", { n: money(data.prizePool) })}</p></div>
    </div>
  );
}
