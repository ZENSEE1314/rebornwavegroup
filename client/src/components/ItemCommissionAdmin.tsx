import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { money } from "@/lib/money";

interface Row { id: number; userId: string; staffName: string; itemId: number; name: string; qty: number; base: string; amount: string; isSettled: boolean; isCashPaid: boolean }
interface Staff { id: string; name: string }
interface BillCommission { salesStaffId: string | null; salesStaffName: string | null; commissionLabel: string | null; commissionPayee: string | null; commissionAmount: string; bringerId: string | null; bringerName: string | null; base: number; isPaid: boolean }
interface BillDraft { payee: string; label: string; kind: Kind; value: string; bringerId: string }
interface BillItem { id: number; name: string; qty: number; lineTotal: string }
type Kind = "percent" | "amount";
interface AddDraft { staffId: string; kind: Kind; value: string }
const EMPTY_DRAFT: AddDraft = { staffId: "", kind: "percent", value: "" };

// Main admin: open one paid sale, see every item with its price, and set, change or cancel the commission on each item (who earns it, a % or a fixed amount). Payroll and accounting follow.
export function ItemCommissionAdmin({ ticketId }: { ticketId: number }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [adds, setAdds] = useState<Record<number, AddDraft>>({});
  const [billDraft, setBillDraft] = useState<BillDraft | null>(null);
  const { data } = useQuery<{ bill: BillCommission | null; items: BillItem[]; rows: Row[] }>({ queryKey: ["/api/reborn/admin/item-commissions", ticketId], queryFn: () => apiRequest("GET", `/api/reborn/admin/item-commissions?ticketId=${ticketId}`).then((r) => r.json()), enabled: isOpen });
  const { data: staff = [] } = useQuery<Staff[]>({ queryKey: ["/api/reborn/pos/staff"], enabled: isOpen });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["/api/reborn/admin/item-commissions"] }); qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/admin/accounting") }); };
  const onError = (e: any) => toast({ title: t("itemCom.fail"), description: e.message, variant: "destructive" });
  const saveBill = useMutation({ mutationFn: (v: { label: string; payee: string; kind: Kind; value: number; bringerId: string }) => apiRequest("POST", `/api/reborn/admin/accounting/orders/${ticketId}/commission`, v).then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body.message); return body; }), onSuccess: () => { setBillDraft(null); refresh(); qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/pos/orders") }); toast({ title: t("itemCom.saved") }); }, onError });
  const setSalesStaff = useMutation({ mutationFn: (staffId: string) => apiRequest("POST", `/api/reborn/admin/accounting/orders/${ticketId}/sales-staff`, { staffId }).then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body.message); return body; }), onSuccess: () => { refresh(); qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/pos/orders") }); toast({ title: t("itemCom.saved") }); }, onError });
  const edit = useMutation({ mutationFn: (v: { id: number; amount?: number; userId?: string }) => apiRequest("PATCH", `/api/reborn/admin/item-commissions/${v.id}`, v).then((r) => r.json()), onSuccess: () => { refresh(); toast({ title: t("itemCom.saved") }); }, onError });
  const cancel = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/item-commissions/${id}`).then((r) => r.json()), onSuccess: () => { refresh(); toast({ title: t("itemCom.cancelled") }); }, onError });
  const pay = useMutation({ mutationFn: (id: number) => apiRequest("POST", "/api/reborn/admin/item-commissions/pay", { ids: [id] }).then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body.message); return body; }), onSuccess: (d: any) => { refresh(); toast({ title: d.message }); }, onError });
  const unpay = useMutation({ mutationFn: (id: number) => apiRequest("POST", `/api/reborn/admin/item-commissions/${id}/unpay`, {}).then(async (r) => { const body = await r.json(); if (!r.ok) throw new Error(body.message); return body; }), onSuccess: () => { refresh(); toast({ title: t("itemCom.saved") }); }, onError });
  const add = useMutation({ mutationFn: (v: { itemId: number; userId: string; percent?: number; amount?: number }) => apiRequest("POST", "/api/reborn/admin/item-commissions", v).then((r) => r.json()), onSuccess: (_r, v) => { refresh(); setAdds((prev) => ({ ...prev, [v.itemId]: EMPTY_DRAFT })); toast({ title: t("itemCom.saved") }); }, onError });

  if (!isOpen) {
    return <button type="button" onClick={() => setIsOpen(true)} className="mt-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-100">{t("itemCom.editSale")}</button>;
  }
  const rows = data?.rows ?? [];
  const bill = data?.bill ?? null;
  const savedBillAmount = Number(bill?.commissionAmount) || 0;
  const billForm: BillDraft = billDraft ?? { payee: bill?.commissionPayee ?? "", label: bill?.commissionLabel ?? "", kind: "amount", value: savedBillAmount > 0 ? String(savedBillAmount) : "", bringerId: bill?.bringerId ?? "" };
  const setBillForm = (patch: Partial<BillDraft>) => setBillDraft({ ...billForm, ...patch });
  const billItems = data?.items ?? [];
  const draftOf = (itemId: number) => adds[itemId] ?? EMPTY_DRAFT;
  const setDraft = (itemId: number, patch: Partial<AddDraft>) => setAdds({ ...adds, [itemId]: { ...draftOf(itemId), ...patch } });
  return (
    <div className="mt-2 rounded-2xl border border-amber-400/25 bg-amber-500/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-amber-100">{t("itemCom.editTitle")}</p>
        <button onClick={() => setIsOpen(false)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold">{t("menuImage.close")}</button>
      </div>
      <p className="mt-1 text-xs text-white/45">{t("itemCom.editDesc")}</p>
      {bill?.isPaid && (
        <div className="mt-3 rounded-xl bg-white/5 p-2.5 text-xs">
          <label className="block font-semibold text-white">{t("itemCom.salesTo")}
            <select value={bill.salesStaffId ?? ""} disabled={setSalesStaff.isPending} onChange={(e) => setSalesStaff.mutate(e.target.value)} className="mt-1 w-full rounded-md border border-white/15 bg-black/40 px-2 py-1.5 text-white">
              <option value="">{t("itemCom.salesNone")}</option>
              {bill.salesStaffId && !staff.some((s) => s.id === bill.salesStaffId) && <option value={bill.salesStaffId}>{bill.salesStaffName}</option>}
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <p className="mb-2 mt-0.5 text-white/45">{t("itemCom.salesToHint")}</p>
          <p className="font-semibold text-white">{t("itemCom.billTitle")}{savedBillAmount > 0 ? ` · ${bill.commissionPayee || t("itemCom.billNoName")} · ${money(savedBillAmount)}` : ` · ${t("itemCom.billNone")}`}</p>
          <p className="mt-0.5 text-white/45">{t("itemCom.billHint", { base: money(bill.base) })}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <input list={`bill-who-${ticketId}`} value={billForm.payee} onChange={(e) => setBillForm({ payee: e.target.value })} placeholder={t("itemCom.billWho")} aria-label={t("itemCom.billWho")} className="w-36 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-white" />
            <datalist id={`bill-who-${ticketId}`}>{staff.map((s) => <option key={s.id} value={s.name} />)}</datalist>
            <input value={billForm.label} onChange={(e) => setBillForm({ label: e.target.value })} placeholder={t("itemCom.billLabel")} aria-label={t("itemCom.billLabel")} className="w-32 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-white" />
            <select value={billForm.kind} onChange={(e) => setBillForm({ kind: e.target.value as Kind })} aria-label={t("itemCom.kind")} className="rounded-md border border-white/15 bg-black/40 px-1.5 py-1 text-white">
              <option value="percent">%</option>
              <option value="amount">{t("itemCom.amount")}</option>
            </select>
            <input type="number" min={0} max={billForm.kind === "percent" ? 100 : undefined} value={billForm.value} onChange={(e) => setBillForm({ value: e.target.value })} aria-label={t("itemCom.value")} className="w-24 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-white" />
            <select value={billForm.bringerId} onChange={(e) => setBillForm({ bringerId: e.target.value })} aria-label={t("itemCom.bringer")} className="min-w-0 rounded-md border border-white/15 bg-black/40 px-1.5 py-1 text-white">
              <option value="">{t("itemCom.bringer")}</option>
              {bill.bringerId && !staff.some((s) => s.id === bill.bringerId) && <option value={bill.bringerId}>{bill.bringerName}</option>}
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button type="button" disabled={saveBill.isPending || billForm.value === ""} onClick={() => saveBill.mutate({ label: billForm.label, payee: billForm.payee, kind: billForm.kind, value: Number(billForm.value), bringerId: billForm.bringerId })} className="rounded-lg bg-amber-400 px-3 py-1 font-bold text-black disabled:opacity-40">{t("itemCom.save")}</button>
            {savedBillAmount > 0 && <button type="button" disabled={saveBill.isPending} onClick={() => window.confirm(t("itemCom.billRemoveAsk")) && saveBill.mutate({ label: "", payee: "", kind: "amount", value: 0, bringerId: "" })} className="rounded-lg bg-red-500/20 px-3 py-1 font-bold text-red-100">{t("itemCom.cancel")}</button>}
          </div>
        </div>
      )}
      <ul className="mt-3 space-y-2">
        {billItems.map((item) => {
          const lineRows = rows.filter((row) => row.itemId === item.id);
          const draft = draftOf(item.id);
          const isReady = draft.staffId !== "" && draft.value !== "";
          return (
            <li key={item.id} className="rounded-xl bg-white/5 p-2.5 text-xs">
              <p className="flex justify-between gap-2 font-semibold text-white"><span>{item.name} × {item.qty}</span><span>{money(item.lineTotal)}</span></p>
              {lineRows.map((row) => row.isSettled ? (
                <div key={row.id} className="mt-1 flex flex-wrap items-center gap-2 text-white/50">
                  <span>{row.staffName} · {money(row.amount)} · {row.isCashPaid ? t("cl.paid") : t("itemCom.paidOut")}</span>
                  {row.isCashPaid && <button type="button" disabled={unpay.isPending} onClick={() => unpay.mutate(row.id)} className="rounded-lg bg-white/10 px-3 py-1 font-bold text-white disabled:opacity-40">{t("itemCom.markUnpaid")}</button>}
                </div>
              ) : (
                <div key={row.id} className="mt-1.5 flex flex-wrap items-center gap-2">
                  <select value={row.userId} onChange={(e) => edit.mutate({ id: row.id, userId: e.target.value })} aria-label={t("itemCom.staff")} className="min-w-0 rounded-md border border-white/15 bg-black/40 px-1.5 py-1 text-white">
                    {!staff.some((s) => s.id === row.userId) && <option value={row.userId}>{row.staffName}</option>}
                    {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <input type="number" min={0} value={drafts[row.id] ?? row.amount} onChange={(e) => setDrafts({ ...drafts, [row.id]: e.target.value })} aria-label={t("itemCom.amount")} className="w-28 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-white" />
                  <button onClick={() => edit.mutate({ id: row.id, amount: Number(drafts[row.id] ?? row.amount) })} className="rounded-lg bg-amber-400 px-3 py-1 font-bold text-black">{t("itemCom.save")}</button>
                  <span className="rounded-md bg-amber-400/15 px-2 py-1 text-amber-200">{t("cl.unpaid")}</span>
                  <button type="button" disabled={pay.isPending} onClick={() => pay.mutate(row.id)} className="rounded-lg bg-emerald-500 px-3 py-1 font-bold text-black disabled:opacity-40">{t("itemCom.markPaid")}</button>
                  <button onClick={() => window.confirm(t("itemCom.cancelConfirm")) && cancel.mutate(row.id)} className="rounded-lg bg-red-500/20 px-3 py-1 font-bold text-red-100">{t("itemCom.cancel")}</button>
                </div>
              ))}
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <select value={draft.staffId} onChange={(e) => setDraft(item.id, { staffId: e.target.value })} aria-label={t("itemCom.pickStaff")} className="min-w-0 rounded-md border border-white/15 bg-black/40 px-1.5 py-1 text-white">
                  <option value="">{lineRows.length ? t("itemCom.addAnother") : t("itemCom.pickStaff")}</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select value={draft.kind} onChange={(e) => setDraft(item.id, { kind: e.target.value as Kind })} aria-label={t("itemCom.kind")} className="rounded-md border border-white/15 bg-black/40 px-1.5 py-1 text-white">
                  <option value="percent">%</option>
                  <option value="amount">{t("itemCom.amount")}</option>
                </select>
                <input type="number" min={0} max={draft.kind === "percent" ? 100 : undefined} value={draft.value} onChange={(e) => setDraft(item.id, { value: e.target.value })} aria-label={t("itemCom.value")} className="w-24 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-white" />
                <button disabled={!isReady || add.isPending} onClick={() => add.mutate({ itemId: item.id, userId: draft.staffId, [draft.kind]: Number(draft.value) })} className="rounded-lg bg-amber-400 px-3 py-1 font-bold text-black disabled:opacity-40">{t("itemCom.add")}</button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
