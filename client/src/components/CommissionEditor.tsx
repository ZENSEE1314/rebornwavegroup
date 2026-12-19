import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";

interface Bill { ticketId: number; receiptSeq: number | null; day: string | null; table: string; total: number }
interface Bills { sales: (Bill & { counted: number })[]; lines: (Bill & { isPr: boolean; name: string; qty: number; amount: number })[] }

// Admin › Payroll, inside a person's commission: type a different amount for this pay period, and open the list of invoices behind the worked-out figure.
export function CommissionEditor({ userId, name, month, worked, edit }: { userId: string; name: string; month: string; worked: number; edit: { amount: number; note: string } | null }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [amount, setAmount] = useState(String(edit?.amount ?? ""));
  const [note, setNote] = useState(edit?.note ?? "");
  const [showBills, setShowBills] = useState(false);
  const save = useMutation({
    mutationFn: (value: number | null) => apiRequest("PUT", "/api/reborn/admin/payroll/commission-edit", { userId, name, month, amount: value, note }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { toast({ title: t("admin.pr.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/payroll"] }); },
    onError: (e: any) => toast({ title: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const { data: bills } = useQuery<Bills>({
    queryKey: ["/api/reborn/admin/payroll/commission-bills", userId, month],
    queryFn: () => apiRequest("GET", `/api/reborn/admin/payroll/commission-bills?userId=${encodeURIComponent(userId)}&month=${month}`).then((r) => r.json()),
    enabled: showBills,
  });
  const field = "w-full rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-sm text-white";
  const label = (bill: Bill) => `${bill.day ?? ""}${bill.receiptSeq ? ` · No. ${String(bill.receiptSeq).padStart(3, "0")}` : ""}${bill.table ? ` · ${bill.table}` : ""}`;
  return (
    <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
      {edit && <p className="text-[11px] text-amber-300">{t("admin.pr.comEdited", { v: money(worked) })}{edit.note ? ` · ${edit.note}` : ""}</p>}
      <div className="grid grid-cols-2 gap-2">
        <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={t("admin.pr.comEdit")} aria-label={t("admin.pr.comEdit")} className={field} />
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={t("admin.pr.comEditNote")} aria-label={t("admin.pr.comEditNote")} className={field} />
      </div>
      <button type="button" disabled={amount === "" || save.isPending} onClick={() => save.mutate(Number(amount))} className="w-full rounded-lg bg-amber-400 py-2 text-xs font-bold text-black disabled:opacity-40">{t("admin.pr.comEditSave")}</button>
      {edit && <button type="button" disabled={save.isPending} onClick={() => save.mutate(null)} className="w-full rounded-lg bg-white/10 py-2 text-[11px] font-bold">{t("admin.pr.comEditReset", { v: money(worked) })}</button>}
      <button type="button" onClick={() => setShowBills((v) => !v)} className="w-full rounded-lg bg-white/10 py-2 text-[11px] font-bold">🧾 {showBills ? t("admin.pr.comBillsHide") : t("admin.pr.comBills")}</button>
      {showBills && bills && (
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {!bills.sales?.length && !bills.lines?.length && <p className="text-white/45">{t("admin.pr.comBillsNone")}</p>}
          {bills.sales?.length > 0 && <p className="font-bold text-white/60">{t("admin.pr.comBillsSales")}</p>}
          {bills.sales?.map((b) => <p key={b.ticketId} className="flex justify-between gap-2"><span className="min-w-0 truncate">{label(b)}</span><span className="shrink-0">{money(b.total)} <span className="text-white/45">({t("admin.pr.comCounted", { v: money(b.counted) })})</span></span></p>)}
          {bills.lines?.length > 0 && <p className="font-bold text-white/60">{t("admin.pr.comBillsLines")}</p>}
          {bills.lines?.map((b, i) => <p key={`${b.ticketId}-${i}`} className="flex justify-between gap-2"><span className="min-w-0 truncate">{label(b)} · {b.isPr ? "PR" : `${b.name} ×${b.qty}`}</span><b className="shrink-0">{money(b.amount)}</b></p>)}
        </div>
      )}
    </div>
  );
}
