// Admin › Expenses: the accounts staff upload the day's expenses (rent, electricity, salary, security ...) with the receipt photo. Every entry keeps who uploaded it and when;
// a mistake is voided with a reason (managers and the main admin), never deleted. Food and drinks bought for the shop (kind "Food & drinks") are not an expense upload: the lines go into the inventory
// stock and one purchase is booked, exactly like Inventory › Scan a supplier receipt (same route).
import { useEffect, useRef, useState, Fragment, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Receipt, Sparkles, X } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { money } from "@/lib/money";
import { ImageUpload } from "@/components/ImageUpload";
import { SuggestInput } from "@/components/SuggestInput";
import { ReceiptPhotoViewer } from "@/components/ReceiptPhotoViewer";
import { readReceipt } from "@/lib/receipt-ocr";
import { DEFAULT_TERMS_DAYS, dueDateFrom } from "@shared/payables";
import type { StaffSpend } from "@shared/expenseByStaff";
import { dayKeyOf } from "@shared/accountingEntries";
import { EXPENSE_GROUPS, GROUP_OF_SECTION, sectionOf, type ExpenseGroup } from "@shared/accountingReport";

const card = "rounded-2xl bg-white/5 border border-white/10 p-4";
const field = "min-w-0 w-full px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60";
const PHOTO_MAX_DIM = 1400;
const SEARCH_DELAY_MS = 350;
const PHOTO_QUALITY = 0.8;
// What the upload is for, grouped as the reports show it. Items bought for the shop's stock are not uploaded here (Inventory › Scan a supplier receipt).
const groupOf = (category: string): ExpenseGroup => GROUP_OF_SECTION[sectionOf(category)];
const CUSTOM_KIND_PREFIX = "x:"; // kinds the admin made himself are saved as their typed name behind this prefix
const isCustomKind = (category: string) => category.startsWith(CUSTOM_KIND_PREFIX);
const todayText = () => new Date().toISOString().slice(0, 10);
const nowTimeText = () => new Date().toTimeString().slice(0, 5);
const CHECK_RING = " ring-1 ring-amber-400";
const STOCK_KIND = "stock"; // food and drinks for the shop: added to the inventory
const UTILITY_WORDS: [RegExp, string][] = [[/electric|listrik|pln|power/i, "electricity"], [/water|air|pdam/i, "water"], [/internet|wifi|wi-fi|fiber|telkom|indihome/i, "internet"]];
// The reader says rental / utilities / salary / other (or goods); this screen's own list is finer.
function categoryFromRead(kind: string, category: string, hint: string): string {
  if (category === "rental") return "rent";
  if (category === "salary") return "salary";
  if (category === "utilities") return UTILITY_WORDS.find(([re]) => re.test(hint))?.[1] || "";
  return kind === "goods" ? STOCK_KIND : "";
}

interface Expense { payMethod?: string | null; canEdit?: boolean; bill?: { id?: number; status: string; dueDate?: string | null; payMethod?: string | null; paidOn?: string | null } | null; fixedCostId?: string | null; editedByName?: string | null; editCount?: number; id: number; category: string; amount: string; spentOn: string; spentTime?: string | null; payee?: string | null; payeeAddress?: string | null; payeePhone?: string | null; invoiceNo?: string | null; items?: { name: string; qty: number; unitCost: number }[]; note?: string | null; hasPhoto: boolean; status: string; voidReason?: string | null; uploadedByName?: string | null; createdAt?: string }
interface StockDelivery { hasPhoto?: boolean; bill?: Expense["bill"]; supplier?: string; invoiceNo?: string; items?: { name: string; qty: number }[]; canEdit?: boolean; id: number; amount: string; note: string | null; createdAt: string }
interface ExpenseList { byStaff?: StaffSpend[]; month: string; expenses: Expense[]; recent?: Expense[]; stockDeliveries?: StockDelivery[]; totals: Record<string, number>; total: number; canVoid: boolean; categories: string[]; runningCosts: { id: string; name: string }[] }
interface Line { key: number; name: string; qty: number; unitCost: number; productId?: number | null; packSize?: number }
interface Payable { spentOn?: string | null; hasPhoto?: boolean; ledgerEntryId?: number | null; id: number; supplier?: string | null; invoiceNo?: string | null; amount: string; dueDate?: string | null; isOverdue: boolean; kind: string; createdByName?: string | null; dupKey: string; items: { name: string; qty: number; unitCost: number | null }[] }
interface Vendor { name: string; address: string; phone: string; category: string; items: { name: string; qty: number; unitCost: number }[] }
let nextLineKey = 1;
const newLine = (line: Partial<Line> = {}): Line => ({ key: nextLineKey++, name: "", qty: 1, unitCost: 0, productId: null, packSize: 1, ...line });
const emptyForm = (category = "") => ({ category, amount: "", spentOn: todayText(), spentTime: nowTimeText(), payee: "", payeeAddress: "", payeePhone: "", invoiceNo: "", note: "", photoUrl: "", fixedCostId: "" });

interface PayableEdit { supplier: string; invoiceNo: string; dueDate: string; amount: string; items: { name: string; qty: string }[] }

// Fixes an unpaid bill before it is paid: a typing mistake, a new due day, or an item that was left out (a stock bill changes the stock by the difference).
function PayableEditor({ bill, hideDueDate, itemNames, supplierNames, isSaving, onSave, onCancel }: { bill: Payable; hideDueDate?: boolean; itemNames: string[]; supplierNames: string[]; isSaving: boolean; onSave: (body: any) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const hasLines = bill.kind === "stock";
  const [photoUrl, setPhotoUrl] = useState(""); // a new receipt photo: added, or replacing the one the bill has
  const [form, setForm] = useState<PayableEdit>({
    supplier: bill.supplier || "", invoiceNo: bill.invoiceNo || "", dueDate: bill.dueDate || "", amount: String(Number(bill.amount)),
    items: bill.items.map((item) => ({ name: item.name, qty: String(item.qty) })),
  });
  const sameName = (typed: string, known: string[]) => known.find((name) => name.trim().toLowerCase() === typed.trim().toLowerCase()); // a name typed with other capitals is the same thing: use the saved spelling
  const setItem = (index: number, patch: Partial<{ name: string; qty: string }>) => setForm({ ...form, items: form.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  const save = () => onSave({
    supplier: form.supplier, invoiceNo: form.invoiceNo, dueDate: form.dueDate, amount: Number(form.amount), photoUrl: photoUrl || undefined,
    ...(hasLines ? { items: form.items.filter((item) => item.name.trim()).map((item) => ({ name: item.name, qty: Number(item.qty) })) } : {}),
  });
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-amber-400/30 bg-white/5 p-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-white/55">{t("ex.pay.supplier")}<SuggestInput options={supplierNames} value={form.supplier} onChange={(value) => setForm({ ...form, supplier: value })} onBlur={() => setForm((current) => ({ ...current, supplier: sameName(current.supplier, supplierNames) ?? current.supplier }))} className={field} /></label>
        <label className="text-[11px] text-white/55">{t("ex.pay.invoice")}<input value={form.invoiceNo} onChange={(e) => setForm({ ...form, invoiceNo: e.target.value })} className={field} /></label>
        {!hideDueDate && <label className="text-[11px] text-white/55">{t("ex.pay.dueDay")}<input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={field} style={{ colorScheme: "dark" }} /></label>}
        <label className="text-[11px] text-white/55">{t("ex.pay.amount")}<input type="number" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={field} /></label>
      </div>
      {hasLines && (
        <div className="space-y-1">
          <p className="text-[11px] text-white/55">{t("ex.pay.editItems")}</p>
          {form.items.map((item, index) => (
            <div key={index} className="flex gap-1">
              <SuggestInput options={itemNames} value={item.name} onChange={(value) => setItem(index, { name: value })} onBlur={() => setItem(index, { name: sameName(item.name, itemNames) ?? item.name })} placeholder={t("ex.pay.itemName")} className={field} />
              <input type="number" min={1} value={item.qty} onChange={(e) => setItem(index, { qty: e.target.value })} className={field + " !w-20 flex-shrink-0"} aria-label={t("ex.pay.qty")} />
              <button type="button" onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== index) })} className="min-h-[40px] flex-shrink-0 rounded-lg bg-white/10 px-3 text-red-200" aria-label={t("ex.pay.removeItem")}>✕</button>
            </div>
          ))}
          <button type="button" onClick={() => setForm({ ...form, items: [...form.items, { name: "", qty: "1" }] })} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs font-bold text-cyan-200">+ {t("ex.pay.addItem")}</button>
          <p className="text-[10px] text-white/40">{t("ex.pay.stockNote")}</p>
        </div>
      )}
      <ImageUpload value={photoUrl} onChange={setPhotoUrl} label={t(bill.hasPhoto ? "ar.replacePhoto" : "ar.addPhoto")} output="jpeg" maxDim={PHOTO_MAX_DIM} quality={PHOTO_QUALITY} />
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={isSaving} className="min-h-[40px] rounded-lg bg-amber-400 px-4 text-xs font-bold text-black disabled:opacity-40">{t("ex.pay.save")}</button>
        <button type="button" onClick={onCancel} className="min-h-[40px] rounded-lg bg-white/10 px-4 text-xs">{t("ex.cancelEdit")}</button>
      </div>
    </div>
  );
}

/** startWith: the kind pre-picked in the form (the Accounting page opens it on "Other"). */
const EDIT_FORM_ID = "expense-edit-form";

// A box in front of the page (a portal, so it is never hidden below the list): void asks for a reason here, a receipt photo opens here.
function Popup({ children, onClose, labelledBy, wide = false }: { children: ReactNode; onClose: () => void; labelledBy: string; wide?: boolean }) {
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby={labelledBy} className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4" onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-white/15 bg-[#14101f] p-4 text-white shadow-2xl ${wide ? "max-w-2xl" : "max-w-sm"}`} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>,
    document.body,
  );
}

export default function ExpensesPanel({ startWith = "" }: { startWith?: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const kindLabel = (category: string) => (isCustomKind(category) ? category.slice(CUSTOM_KIND_PREFIX.length) : t(`ex.cat.${category}`));
  const [month, setMonth] = useState(todayText().slice(0, 7));
  // The search and the dates are asked from the server, which looks through every month (older bills are not in the month on screen).
  const [search, setSearch] = useState("");
  const [searched, setSearched] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  useEffect(() => { const timer = setTimeout(() => setSearched(search.trim()), SEARCH_DELAY_MS); return () => clearTimeout(timer); }, [search]);
  const [form, setForm] = useState(() => emptyForm(startWith));
  const [lines, setLines] = useState<Line[]>([]);
  const [readState, setReadState] = useState<"idle" | "reading" | "done" | "failed">("idle");
  const [readMessage, setReadMessage] = useState("");
  const [readPercent, setReadPercent] = useState(0);
  const [editingId, setEditingId] = useState<number | null>(null); // an upload being corrected: Save then changes it instead of adding one
  const [payMethod, setPayMethod] = useState(""); // cash | card, asked whenever it is paid
  const [isPaid, setIsPaid] = useState(true); // false = the supplier gives credit terms: booked now, listed under "not paid yet" until marked paid
  const [termsDays, setTermsDays] = useState(String(DEFAULT_TERMS_DAYS));
  const lastRead = useRef("");
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const [reason, setReason] = useState("");
  const [newKind, setNewKind] = useState(""); // the name of a kind of expense the admin is adding (renovation ...)
  const [photo, setPhoto] = useState<{ id: number; url: string | null } | null>(null);
  const isStock = form.category === STOCK_KIND; // while editing an upload this moves it to the stock: the expense is replaced by a stock delivery
  const dueDate = isPaid ? "" : dueDateFrom(form.spentOn, Number(termsDays));
  const { data: inventory = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/stock"], queryFn: () => apiRequest("GET", "/api/reborn/pos/stock").then((r) => r.json()), }); // also feeds the item-name suggestions when a bill or receipt is edited
  const inventoryByName = [...inventory].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const stockLines = lines.filter((l) => l.qty >= 1 && (l.productId || l.name.trim()));
  const url = `/api/reborn/expenses?month=${month}${searched.length >= 2 ? `&q=${encodeURIComponent(searched)}` : ""}${fromDay ? `&from=${fromDay}` : ""}${toDay ? `&to=${toDay}` : ""}`;
  const { data } = useQuery<ExpenseList>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()) });
  const refresh = () => { qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/expenses") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/fixed-costs"] }); qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/admin/accounting") }); };
  const fail = (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" });
  const save = useMutation({
    mutationFn: () => (editingId && isStock
      ? apiRequest("POST", `/api/reborn/expenses/${editingId}/to-stock`, { supplier: form.payee, supplierPhone: form.payeePhone, invoiceNo: form.invoiceNo, date: form.spentOn, photoUrl: form.photoUrl || null, paid: isPaid, dueDate, payMethod: isPaid ? payMethod : undefined, items: stockLines.map((l) => ({ productId: l.productId ?? null, name: l.name, qty: l.qty, unitCost: l.unitCost, packSize: l.packSize || 1 })) })
      : editingId
      ? apiRequest("POST", `/api/reborn/expenses/${editingId}/edit`, { ...form, photoUrl: form.photoUrl || undefined, fixedCostId: form.fixedCostId || null, paid: isPaid, dueDate, payMethod: isPaid ? payMethod : undefined, items: lines.filter((l) => l.name.trim()).map(({ name, qty, unitCost }) => ({ name, qty, unitCost })) })
      : isStock
      ? apiRequest("POST", "/api/reborn/admin/inventory/receipt/save", { kind: "goods", supplier: form.payee, supplierPhone: form.payeePhone, invoiceNo: form.invoiceNo, date: form.spentOn, photoUrl: form.photoUrl || null, paid: isPaid, dueDate, payMethod: isPaid ? payMethod : undefined, items: stockLines.map((l) => ({ productId: l.productId ?? null, name: l.name, qty: l.qty, unitCost: l.unitCost, packSize: l.packSize || 1 })) })
      : apiRequest("POST", "/api/reborn/expenses", { ...form, fixedCostId: form.fixedCostId || undefined, paid: isPaid, dueDate, payMethod: isPaid ? payMethod : undefined, items: lines.filter((l) => l.name.trim()).map(({ name, qty, unitCost }) => ({ name, qty, unitCost })) })
    ).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d?.message || t("ex.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/expenses/vendors"] }); for (const key of ["/api/reborn/pos/stock", "/api/reborn/pos/products", "/api/reborn/admin/inventory"]) qc.invalidateQueries({ queryKey: [key] }); setForm({ ...emptyForm(startWith), spentOn: form.spentOn }); setLines([]); setIsPaid(true); setPayMethod(""); setEditingId(null); setReadState("idle"); lastRead.current = ""; if (!isStock && /^\d{4}-\d{2}-\d{2}$/.test(form.spentOn)) setMonth(form.spentOn.slice(0, 7)); /* show the month the saved bill belongs to */ refresh(); },
    onError: fail,
  });
  const voidIt = useMutation({
    mutationFn: () => apiRequest("POST", `/api/reborn/expenses/${voiding!.id}/void`, { reason }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { toast({ title: t("ex.voidedToast") }); setVoiding(null); setReason(""); refresh(); },
    onError: fail,
  });
  const [editingReceipt, setEditingReceipt] = useState<number | null>(null); // the stock receipt being corrected (supplier, amount and items)
  const afterReceiptChange = (d: any) => { toast({ title: d.message }); setEditingReceipt(null); refresh(); for (const key of ["/api/reborn/pos/stock", "/api/reborn/pos/products", "/api/reborn/admin/inventory"]) qc.invalidateQueries({ queryKey: [key] }); };
  const editReceipt = useMutation({
    mutationFn: (v: { id: number; body: any }) => apiRequest("POST", `/api/reborn/expenses/receipts/${v.id}/edit`, v.body).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: afterReceiptChange,
    onError: fail,
  });
  const deleteReceipt = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/reborn/expenses/receipts/${id}/delete`, {}).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: afterReceiptChange,
    onError: fail,
  });
  const { data: payables } = useQuery<{ canPay: boolean; total: number; payables: Payable[] }>({ queryKey: ["/api/reborn/expenses/payables"], queryFn: () => apiRequest("GET", "/api/reborn/expenses/payables").then((r) => r.json()) });
  const markPaid = useMutation({
    mutationFn: ({ id, method }: { id: number; method: string }) => apiRequest("POST", `/api/reborn/expenses/payables/${id}/pay`, { method }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); refresh(); },
    onError: fail,
  });
  const [editingBillId, setEditingBillId] = useState<number | null>(null);
  const saveBill = useMutation({
    mutationFn: ({ id, body }: { id: number; body: any }) => apiRequest("POST", `/api/reborn/expenses/payables/${id}/edit`, body).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); setEditingBillId(null); for (const key of ["/api/reborn/pos/stock", "/api/reborn/pos/products", "/api/reborn/admin/inventory"]) qc.invalidateQueries({ queryKey: [key] }); refresh(); },
    onError: fail,
  });
  const [openBills, setOpenBills] = useState<number[]>([]);
  const [mergeAsk, setMergeAsk] = useState<number | null>(null); // the bill the manager is about to keep
  const toggleBill = (id: number) => setOpenBills((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  const mergeBills = useMutation({
    mutationFn: ({ keepId, removeIds }: { keepId: number; removeIds: number[] }) => apiRequest("POST", "/api/reborn/expenses/payables/merge", { keepId, removeIds }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); setMergeAsk(null); for (const key of ["/api/reborn/pos/stock", "/api/reborn/pos/products", "/api/reborn/admin/inventory"]) qc.invalidateQueries({ queryKey: [key] }); refresh(); },
    onError: fail,
  });
  const customKinds = (data?.categories || []).filter(isCustomKind);
  const addKind = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/expense-categories", { name: newKind }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); setNewKind(""); setForm((current) => ({ ...current, category: d.category })); refresh(); },
    onError: fail,
  });
  const removeKind = useMutation({
    mutationFn: (category: string) => apiRequest("POST", "/api/reborn/admin/expense-categories/remove", { category }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); refresh(); },
    onError: fail,
  });
  // "Move to stock" opens the edit form already set to stock, each line tied to the inventory item of the same name (a name not in the inventory becomes a new item on Save).
  const matchedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!editingId || !isStock || !inventory.length || matchedFor.current === editingId) return;
    matchedFor.current = editingId;
    setLines((current) => current.map((line) => {
      if (line.productId) return line;
      const hit = inventory.find((product) => String(product.name).trim().toLowerCase() === line.name.trim().toLowerCase());
      return hit ? { ...line, productId: hit.id } : line;
    }));
  }, [editingId, isStock, inventory]);
  const startEdit = (row: Expense, toStock = false) => {
    matchedFor.current = null;
    const termsFromDue = row.bill?.dueDate ? Math.max(0, Math.round((new Date(`${row.bill.dueDate}T00:00:00Z`).getTime() - new Date(`${row.spentOn}T00:00:00Z`).getTime()) / 86_400_000)) : DEFAULT_TERMS_DAYS;
    setEditingId(row.id);
    setForm({ ...emptyForm(), category: toStock ? STOCK_KIND : row.category, amount: String(Number(row.amount)), spentOn: row.spentOn, spentTime: row.spentTime || "", payee: row.payee || "", payeeAddress: row.payeeAddress || "", payeePhone: row.payeePhone || "", invoiceNo: row.invoiceNo || "", note: row.note || "", photoUrl: "", fixedCostId: row.fixedCostId || "" });
    setLines((row.items || []).map((it) => newLine(it)));
    setIsPaid(row.bill?.status !== "unpaid");
    setPayMethod(row.payMethod || "");
    setTermsDays(String(termsFromDue));
    setReadState("idle");
    // The form opens right under the row (see renderRow); keep that spot in view instead of jumping to the top.
    requestAnimationFrame(() => document.getElementById(EDIT_FORM_ID)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  const cancelEdit = () => { setEditingId(null); setForm(emptyForm(startWith)); setLines([]); setIsPaid(true); setPayMethod(""); };
  const showPhoto = async (id: number) => {
    setPhoto({ id, url: null });
    const r = await apiRequest("GET", `/api/reborn/expenses/${id}/photo`);
    setPhoto({ id, url: (await r.json()).photoUrl });
  };
  // A stock delivery or the bill behind an unpaid payable: its receipt photo is on the ledger line.
  const showLedgerPhoto = async (ledgerId: number) => {
    setPhoto({ id: ledgerId, url: null });
    const r = await apiRequest("GET", `/api/reborn/expenses/ledger/${ledgerId}/photo`);
    setPhoto({ id: ledgerId, url: (await r.json()).photoUrl });
  };
  const [payFilter, setPayFilter] = useState<"all" | "paid" | "unpaid">("all");
  const isUnpaid = (bill?: Expense["bill"]) => bill?.status === "unpaid";
  // Search the supplier, the items, the invoice, the amount ... and pick the dates: they work on the not paid bills, the uploads and the stock deliveries of the list.
  const needle = search.trim().toLowerCase();
  const isFiltering = !!needle || !!fromDay || !!toDay;
  const textOk = (parts: (string | number | null | undefined)[]) => !needle || parts.filter((part) => part !== null && part !== undefined && part !== "").join(" ").toLowerCase().includes(needle);
  const dayOk = (day: string | null | undefined) => (!fromDay || (!!day && day >= fromDay)) && (!toDay || (!!day && day <= toDay));
  const expenseMatches = (row: Expense) => textOk([kindLabel(row.category), row.payee, row.invoiceNo, row.note, row.payeePhone, row.uploadedByName, row.spentOn, Number(row.amount), ...(row.items || []).map((item) => item.name)]) && dayOk(row.spentOn);
  const deliveryMatches = (delivery: StockDelivery) => textOk([delivery.note, delivery.supplier, delivery.invoiceNo, Number(delivery.amount), ...(delivery.items || []).map((item) => item.name)]) && dayOk(dayKeyOf(delivery.createdAt));
  const payableMatches = (bill: Payable) => textOk([bill.supplier, bill.invoiceNo, Number(bill.amount), bill.createdByName, bill.spentOn, ...bill.items.map((item) => item.name)]) && dayOk(bill.spentOn);
  const matchesPayFilter = (row: { status?: string; bill?: Expense["bill"] }) => payFilter === "all" || (payFilter === "unpaid" ? isUnpaid(row.bill) : row.status !== "voided" && !isUnpaid(row.bill));
  const { data: reader } = useQuery<{ ai: boolean }>({ queryKey: ["/api/reborn/admin/inventory/receipt/ready"], queryFn: () => apiRequest("GET", "/api/reborn/admin/inventory/receipt/ready").then((r) => r.json()) });
  const { data: vendorList } = useQuery<{ vendors: Vendor[] }>({ queryKey: ["/api/reborn/expenses/vendors"], queryFn: () => apiRequest("GET", "/api/reborn/expenses/vendors").then((r) => r.json()) });
  const knownItemNames = inventoryByName.map((product) => String(product.name));
  // Suppliers already on file: saved vendors, the supplier of any stock item and of any bill still owed (deduplicated, any capitals).
  const knownSupplierNames = (() => {
    const seen = new Map<string, string>();
    const all = [...(vendorList?.vendors || []).map((vendor) => vendor.name), ...inventory.map((product) => String(product.supplierName || "")), ...(payables?.payables || []).map((bill) => bill.supplier || "")];
    for (const name of all) if (name.trim() && !seen.has(name.trim().toLowerCase())) seen.set(name.trim().toLowerCase(), name.trim());
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  })();
  // Typing the name of an item already in the stock list ties the line to it (same as picking it); the saved spelling is used.
  const setNewLineName = (key: number, typed: string) => {
    const hit = inventory.find((product) => String(product.name).trim().toLowerCase() === typed.trim().toLowerCase());
    setLine(key, hit ? { productId: hit.id, name: String(hit.name) } : { name: typed });
  };
  // Typing (or picking) the name of a supplier saved before fills its address, phone, kind and usual lines into the boxes that are still empty.
  const setPayee = (value: string) => {
    const known = (vendorList?.vendors || []).find((v) => v.name.toLowerCase() === value.trim().toLowerCase());
    setForm((current) => ({ ...current, payee: value, ...(known ? { payeeAddress: current.payeeAddress || known.address, payeePhone: current.payeePhone || known.phone, category: current.category || known.category } : {}) }));
    if (known && !lines.length && known.items.length) setLines(known.items.map((it) => newLine(it)));
  };
  const linesTotal =lines.reduce((sum, l) => sum + l.qty * l.unitCost, 0);
  const setLine = (key: number, patch: Partial<Line>) => {
    const next = lines.map((l) => (l.key === key ? { ...l, ...patch } : l));
    setLines(next);
    const sum = next.reduce((total, l) => total + l.qty * l.unitCost, 0);
    if (sum > 0) setForm((current) => ({ ...current, amount: String(Math.round(sum * 100) / 100) }));
  };
  // A new photo is read at once: whatever the reader finds fills the form; anything it could not read stays empty (ringed) for the person to type.
  useEffect(() => {
    if (!form.photoUrl || lastRead.current === form.photoUrl || !reader) return;
    lastRead.current = form.photoUrl;
    setReadState("reading");
    setReadPercent(0);
    readReceipt(form.photoUrl, reader.ai, setReadPercent).then((d) => {
      const vendor: Vendor | null = d.vendor || null;
      const readLines: any[] = (d.items || []).length ? d.items : vendor?.items || []; // nothing read: this supplier's usual lines from last time
      const read: Line[] = readLines.map((it: any) => newLine({ name: it.name, qty: Number(it.qty) || 1, unitCost: Number(it.unitCost) || 0, productId: it.productId ?? null, packSize: Math.max(1, Number(it.packSize) || 1) }));
      const sum = read.reduce((total, l) => total + l.qty * l.unitCost, 0);
      const total = Number(d.total) || sum;
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(d.date || "") && d.date <= todayText();
      setLines(read);
      setForm((current) => ({
        ...current,
        payee: d.supplier || vendor?.name || current.payee, payeeAddress: d.supplierAddress || vendor?.address || current.payeeAddress, payeePhone: d.supplierPhone || vendor?.phone || current.payeePhone, invoiceNo: d.invoiceNo || current.invoiceNo,
        spentOn: validDate ? d.date : current.spentOn, spentTime: d.time || current.spentTime,
        amount: total > 0 ? String(total) : current.amount,
        category: current.category || vendor?.category || categoryFromRead(d.kind, d.category, [d.supplier, ...(d.items || []).map((it: any) => it.name)].join(" ")),
      }));
      setReadState("done");
      setReadMessage(vendor ? t("ex.knownVendor", { name: vendor.name }) : d.kind === "goods" ? t("ex.readGoods") : "");
    }).catch((e: any) => { setReadState("failed"); setReadMessage(String(e.message || "").replace(/^\d{3}:\s*/, "")); });
  }, [form.photoUrl, reader?.ai]);
  const isChecked = readState === "done";
  const ring = (value: string | number) => (isChecked && !value ? CHECK_RING : "");
  const isReady = (!isPaid || !!payMethod) && (editingId && !isStock ? !!form.category && Number(form.amount) > 0 && !!form.spentOn : isStock ? stockLines.length > 0 && !!form.spentOn : !!form.category && Number(form.amount) > 0 && !!form.spentOn && (!!form.photoUrl || !!form.note.trim()));
  const formCard = (
      <div id={EDIT_FORM_ID} className={card + " space-y-3" + (editingId ? " border-amber-400/50" : "")}>
        <h3 className="font-extrabold flex items-center gap-2"><Receipt className="w-5 h-5 text-amber-300" /> {t("ex.title")}</h3>
        {editingId && <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 p-2 text-xs text-amber-200"><span>{t("ex.editing", { n: String(editingId) })}</span><button type="button" onClick={cancelEdit} className="min-h-[36px] rounded-lg bg-white/10 px-3 text-xs">{t("ex.cancelEdit")}</button></div>}
        <ImageUpload value={form.photoUrl} onChange={(photoUrl) => { setForm({ ...form, photoUrl }); if (!photoUrl) { setReadState("idle"); lastRead.current = ""; } }} label={t("ex.photo")} output="jpeg" maxDim={PHOTO_MAX_DIM} quality={PHOTO_QUALITY} />
        {readState === "reading" && <p className="text-xs text-amber-200 inline-flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> {reader?.ai ? t("ex.reading") : t("ex.readingFree", { n: String(readPercent) })}</p>}
        {readState === "done" && <p className="text-xs text-emerald-300">{t("ex.readDone")}{readMessage ? ` ${readMessage}` : ""}</p>}
        {readState === "failed" && <p className="text-xs text-amber-200">{readMessage || t("ex.readFail")} {t("ex.typeIn")}</p>}
        {readState === "done" && reader?.ai === false && <p className="text-xs text-amber-200">{t("ex.freeCheck")}</p>}
        <p className="text-[11px] text-white/50">{t("ex.intro")}</p>
        <p className="text-[11px] text-white/40">{t("ex.itemsNote")}</p>
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          <label className="block text-xs text-white/60">{t("ex.category")}
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={field + " mt-1" + ring(form.category)}>
              <option value="">—</option>
              <option value={STOCK_KIND}>{t("ex.cat.stock")}</option>
              {EXPENSE_GROUPS.filter((group) => (data?.categories || []).some((c) => groupOf(c) === group)).map((group) => (
                <optgroup key={group} label={t(`ar.group.${group}`)}>{(data?.categories || []).filter((c) => groupOf(c) === group).map((c) => <option key={c} value={c}>{kindLabel(c)}</option>)}</optgroup>
              ))}
            </select>
          </label>
          {data?.canVoid && (
            <div className="space-y-1.5" style={{ gridColumn: "1 / -1" }}>
              <div className="flex items-center gap-2">
                <input value={newKind} maxLength={30} onChange={(e) => setNewKind(e.target.value)} placeholder={t("ex.newKindHint")} aria-label={t("ex.newKind")} className={field} />
                <button type="button" disabled={!newKind.trim() || addKind.isPending} onClick={() => addKind.mutate()} className="min-h-[40px] shrink-0 rounded-lg bg-amber-400 px-3 text-xs font-bold text-black disabled:opacity-40">{t("ex.newKind")}</button>
              </div>
              {customKinds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {customKinds.map((c) => <span key={c} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px]">{kindLabel(c)}<button type="button" onClick={() => window.confirm(t("ex.removeKindAsk", { name: kindLabel(c) })) && removeKind.mutate(c)} aria-label={t("ex.removeKind", { name: kindLabel(c) })} className="h-5 w-5 p-0 text-white/60"><X className="h-3 w-3" /></button></span>)}
                </div>
              )}
            </div>
          )}
          <label className="block text-xs text-white/60">{t("ex.amount")}<input type="number" inputMode="numeric" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={field + " mt-1" + ring(form.amount)} /></label>
          <label className="block text-xs text-white/60">{t("ex.date")}<input type="date" max={todayText()} value={form.spentOn} onChange={(e) => setForm({ ...form, spentOn: e.target.value })} className={field + " mt-1"} /></label>
          <label className="block text-xs text-white/60">{t("ex.time")}<input type="time" value={form.spentTime} onChange={(e) => setForm({ ...form, spentTime: e.target.value })} className={field + " mt-1"} /></label>
          <label className="block text-xs text-white/60">{t("ex.payee")}<SuggestInput options={knownSupplierNames} value={form.payee} onChange={setPayee} onBlur={() => { const same = knownSupplierNames.find((name) => name.toLowerCase() === form.payee.trim().toLowerCase()); if (same && same !== form.payee) setPayee(same); }} className={field + " mt-1" + ring(form.payee)} /></label>
          <label className="block text-xs text-white/60">{t("ex.phone")}<input type="tel" value={form.payeePhone} onChange={(e) => setForm({ ...form, payeePhone: e.target.value })} className={field + " mt-1" + ring(form.payeePhone)} /></label>
          <label className="block text-xs text-white/60" style={{ gridColumn: "1 / -1" }}>{t("ex.address")}<input value={form.payeeAddress} onChange={(e) => setForm({ ...form, payeeAddress: e.target.value })} className={field + " mt-1" + ring(form.payeeAddress)} /></label>
          <label className="block text-xs text-white/60">{t("ex.invoice")}<input value={form.invoiceNo} onChange={(e) => setForm({ ...form, invoiceNo: e.target.value })} className={field + " mt-1"} /></label>
          <label className="block text-xs text-white/60">{t("ex.payment")}
            <select value={isPaid ? "paid" : "unpaid"} onChange={(e) => setIsPaid(e.target.value === "paid")} className={field + " mt-1"}>
              <option value="paid">{t("ex.paid")}</option>
              <option value="unpaid">{t("ex.notPaid")}</option>
            </select>
          </label>
          {isPaid && <label className="block text-xs text-white/60">{t("ex.payMethod")}<select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className={field + " mt-1"}><option value="">—</option><option value="cash">{t("ex.pm.cash")}</option><option value="card">{t("ex.pm.card")}</option><option value="transfer">{t("ex.pm.transfer")}</option></select></label>}
          {!isPaid && <label className="block text-xs text-white/60">{t("ex.termsDays")}<input type="number" inputMode="numeric" min={0} max={365} value={termsDays} onChange={(e) => setTermsDays(e.target.value)} className={field + " mt-1"} /><span className="mt-0.5 block text-[10px] text-white/40">{dueDate ? t("ex.dueOn", { d: dueDate }) : ""}</span></label>}
        </div>
        {(data?.runningCosts || []).length > 0 && (
          <label className="block text-xs text-white/60">{t("ex.settles")}
            <select value={form.fixedCostId} onChange={(e) => setForm({ ...form, fixedCostId: e.target.value })} className={field + " mt-1"}>
              <option value="">—</option>
              {data!.runningCosts.map((cost) => <option key={cost.id} value={cost.id}>{cost.name}</option>)}
            </select>
            <span className="mt-0.5 block text-[10px] text-white/40">{t("ex.settlesHint")}</span>
          </label>
        )}
        <label className="block text-xs text-white/60">{t("ex.note")}<input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={field + " mt-1"} /></label>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-white/60">{t("ex.items")}</p>
            <button type="button" onClick={() => setLines([...lines, newLine()])} className="min-h-0 px-2 py-1 rounded-lg bg-white/10 text-xs inline-flex items-center gap-1"><Plus className="w-3 h-3" /> {t("ex.addLine")}</button>
          </div>
          {isStock && editingId && <p className="text-[11px] font-semibold text-amber-200">{t("ex.moveNote")}</p>}
          {isStock && <p className="text-[11px] text-emerald-300">{t("ex.stockNote")}</p>}
          {isStock && lines.length > 0 && <p className="text-[11px] font-semibold text-white/70">{t("ex.stockSummary", { a: String(stockLines.filter((l) => l.productId).length), b: String(stockLines.filter((l) => !l.productId).length) })}</p>}
          {isStock && lines.map((line) => (
            <div key={line.key} className="space-y-1.5 rounded-xl border border-white/10 bg-black/20 p-2">
              <div className="flex items-center gap-1.5">
                <select value={line.productId ?? ""} onChange={(e) => setLine(line.key, { productId: e.target.value ? Number(e.target.value) : null })} aria-label={t("admin.rcpt.newItem")} className={field + " flex-1"}>
                  <option value="">{t("admin.rcpt.newItem")}</option>
                  {inventoryByName.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button type="button" onClick={() => setLines(lines.filter((l) => l.key !== line.key))} aria-label={t("ex.removeLine")} className="w-9 h-9 shrink-0 rounded-lg bg-white/10 inline-flex items-center justify-center p-0"><X className="w-4 h-4" /></button>
              </div>
              <p className={`text-[11px] font-bold ${line.productId ? "text-emerald-300" : "text-amber-300"}`}>{line.productId ? `✓ ${t("ex.inInventory")}` : `＋ ${t("ex.newItemBadge")}`}</p>
              {!line.productId && <SuggestInput options={knownItemNames} value={line.name} onChange={(value) => setNewLineName(line.key, value)} placeholder={t("admin.rcpt.newName")} ariaLabel={t("admin.rcpt.newName")} className={field} />}
              {line.productId && line.name && <p className="truncate text-[11px] text-white/40">{t("admin.rcpt.onReceipt", { name: line.name })}</p>}
              <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                <label className="text-[10px] text-white/50">{t("ex.qty")}<input type="number" inputMode="decimal" min={1} value={line.qty} onChange={(e) => setLine(line.key, { qty: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className={field + " mt-0.5"} /></label>
                <label className="text-[10px] text-white/50">{t("admin.rcpt.pack")}<input type="number" inputMode="decimal" min={1} value={line.packSize || 1} onChange={(e) => setLine(line.key, { packSize: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} className={field + " mt-0.5"} /></label>
                <label className="text-[10px] text-white/50">{t("ex.price")}<input type="number" inputMode="decimal" min={0} value={line.unitCost} onChange={(e) => setLine(line.key, { unitCost: Math.max(0, Number(e.target.value) || 0) })} className={field + " mt-0.5"} /></label>
              </div>
            </div>
          ))}
          {!isStock && lines.map((line) => (
            <div key={line.key} className="flex items-center gap-1.5">
              <input value={line.name} onChange={(e) => setLine(line.key, { name: e.target.value })} placeholder={t("ex.itemName")} aria-label={t("ex.itemName")} className={field + " flex-1"} />
              <input type="number" inputMode="decimal" min={0} value={line.qty} onChange={(e) => setLine(line.key, { qty: Number(e.target.value) })} aria-label={t("ex.qty")} className={field} style={{ width: 64 }} />
              <input type="number" inputMode="decimal" min={0} value={line.unitCost} onChange={(e) => setLine(line.key, { unitCost: Number(e.target.value) })} aria-label={t("ex.price")} className={field} style={{ width: 96 }} />
              <button type="button" onClick={() => setLines(lines.filter((l) => l.key !== line.key))} aria-label={t("ex.removeLine")} className="w-9 h-9 shrink-0 rounded-lg bg-white/10 inline-flex items-center justify-center p-0"><X className="w-4 h-4" /></button>
            </div>
          ))}
          {lines.length > 0 && <p className="text-[11px] text-white/50">{t("ex.itemsSum", { n: money(linesTotal) })}</p>}
        </div>
        <p className="text-[11px] text-white/40">{t("ex.needProof")}</p>
        {!isReady && isPaid && !payMethod && <p className="text-[11px] font-semibold text-amber-200">{t("ex.needPayMethod")}</p>}
        {!isReady && isStock && stockLines.length === 0 && <p className="text-[11px] font-semibold text-amber-200">{t("ex.needStockLine")}</p>}
        <button type="button" onClick={() => save.mutate()} disabled={!isReady || save.isPending} className="min-h-[44px] px-5 rounded-lg bg-amber-400 text-black text-sm font-bold disabled:opacity-40">{editingId ? (isStock ? t("ex.moveToStock") : t("ex.saveChanges")) : t("ex.save")}</button>
      </div>
  );
  return (
    <div className="space-y-3">
      {!editingId && formCard}

      {(payables?.payables || []).length > 0 && (
        <div className={card + " space-y-2 border-amber-400/30"}>
          <p className="font-bold text-sm">{t("ex.payables")} · <span className="text-amber-200">{t("ex.owed", { n: money(payables!.total) })}</span></p>
          {payables!.payables.filter(payableMatches).map((p) => {
            const twins = payables!.payables.filter((other) => other.dupKey === p.dupKey);
            const others = twins.filter((other) => other.id !== p.id);
            const isOpen = openBills.includes(p.id);
            return (
            <div key={p.id} className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
              <button type="button" onClick={() => toggleBill(p.id)} aria-expanded={isOpen} className="block min-h-[40px] w-full p-0 text-left">
                <span className="flex items-baseline justify-between gap-2"><span className="font-semibold">{p.supplier || "—"}{p.invoiceNo ? ` · ${p.invoiceNo}` : ""}</span><span className="font-black text-amber-200">{money(Number(p.amount))}</span></span>
                <span className={`mt-0.5 block ${p.isOverdue ? "text-red-300" : "text-white/50"}`}>{p.dueDate ? t("ex.dueOn", { d: p.dueDate }) : t("ex.noDue")}{p.isOverdue ? ` · ${t("ex.overdue")}` : ""}{p.createdByName ? ` · ${t("ex.by", { name: p.createdByName })}` : ""}{` · ${isOpen ? "▲" : "▼"} ${t("ex.pay.items", { n: String(p.items.length) })}`}</span>
              </button>
              <div className="mt-1 text-xs">{p.hasPhoto && p.ledgerEntryId ? <button type="button" onClick={() => showLedgerPhoto(p.ledgerEntryId!)} className="min-h-0 p-0 text-amber-300 underline">{t("ex.viewPhoto")}</button> : <span className="text-white/30">{t("ex.noPhoto")}</span>}</div>
              {others.length > 0 && <p className="mt-1 inline-block rounded-full bg-red-400/20 px-2 py-0.5 text-[11px] font-bold text-red-200">{t("ex.pay.dup", { n: String(twins.length) })}</p>}
              {isOpen && (
                <div className="mt-1 space-y-0.5 rounded-lg bg-white/5 p-2">
                  {p.items.length === 0 ? <p className="text-white/50">{t("ex.pay.noItems")}</p> : p.items.map((it, index) => (
                    <div key={index} className="flex justify-between gap-2"><span className="min-w-0 break-words">{it.qty} × {it.name}</span>{it.unitCost ? <span className="text-white/60">{money(it.qty * it.unitCost)}</span> : null}</div>
                  ))}
                </div>
              )}
              {payables!.canPay && others.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {mergeAsk === p.id ? (
                    <>
                      <span className="text-[11px] text-red-200">{t("ex.pay.mergeAsk", { n: String(others.length) })}</span>
                      <button type="button" disabled={mergeBills.isPending} onClick={() => mergeBills.mutate({ keepId: p.id, removeIds: others.map((other) => other.id) })} className="min-h-[40px] rounded-lg bg-red-400 px-3 text-xs font-bold text-black disabled:opacity-40">{t("ex.pay.mergeYes")}</button>
                      <button type="button" onClick={() => setMergeAsk(null)} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("ex.cancelEdit")}</button>
                    </>
                  ) : <button type="button" onClick={() => setMergeAsk(p.id)} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs font-bold text-red-200">{t("ex.pay.merge", { n: String(others.length) })}</button>}
                </div>
              )}
              {payables!.canPay && editingBillId === p.id && <PayableEditor bill={p} itemNames={knownItemNames} supplierNames={knownSupplierNames} isSaving={saveBill.isPending} onSave={(body) => saveBill.mutate({ id: p.id, body })} onCancel={() => setEditingBillId(null)} />}
              {payables!.canPay && <div className="mt-1 flex flex-wrap gap-2">{["cash", "card", "transfer"].map((method) => <button key={method} type="button" onClick={() => markPaid.mutate({ id: p.id, method })} disabled={markPaid.isPending} className="min-h-[40px] rounded-lg bg-emerald-500 px-4 text-xs font-bold text-black disabled:opacity-40">{t(`ex.markPaid.${method}`)}</button>)}<button type="button" onClick={() => setEditingBillId(editingBillId === p.id ? null : p.id)} className="min-h-[40px] rounded-lg bg-white/10 px-4 text-xs font-bold text-amber-200">✎ {t("ex.pay.edit")}</button></div>}
            </div>
            );
          })}
        </div>
      )}

      <div className={card}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="font-bold text-sm">{t("ex.list")}</p>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={field + " w-auto"} />
        </div>
        {data && <p className="mt-1 text-sm font-black text-amber-200">{t("ex.total", { n: money(data.total) })}</p>}
        {(data?.byStaff || []).length > 0 && (
          <div className="mt-2 rounded-xl border border-white/10 bg-black/20 p-2 text-[11px]">
            <p className="font-bold text-sky-200">{t("ex.byStaff")}</p>
            {data!.byStaff!.map((spend) => (
              <details key={spend.staffId || spend.name} className="mt-1 rounded-lg bg-white/5 p-1.5">
                <summary className="min-h-[40px] cursor-pointer">
                  <span className="flex justify-between gap-2"><span className="min-w-0 break-words font-semibold">{spend.name || "—"} <span className="font-normal text-white/40">· {t("ex.byStaffCount", { n: String(spend.count) })}</span></span><span className="font-bold text-amber-200">{money(spend.total)}</span></span>
                  <span className="flex justify-between gap-2 text-white/50"><span>{t("ex.byStaffPaid")} <span className="text-emerald-300">{money(spend.paid)}</span></span><span>{t("ex.byStaffOwed")} <span className="text-red-300">{money(spend.unpaid)}</span></span></span>
                </summary>
                <div className="mt-1 space-y-1">
                  {spend.receipts.map((receipt) => (
                    <div key={receipt.id} className="rounded bg-black/25 p-1.5">
                      <div className="flex justify-between gap-2"><span className="min-w-0 break-words font-semibold">{kindLabel(receipt.category)}{receipt.payee ? ` · ${receipt.payee}` : ""}</span><span className="font-bold text-amber-200">{money(receipt.amount)}</span></div>
                      <p className="text-white/50">{receipt.spentOn} · <span className={receipt.isPaid ? "text-emerald-300" : "text-red-300"}>{receipt.isPaid ? `${t("ex.paid")}${receipt.payMethod ? ` (${t(`ex.pm.${receipt.payMethod}`)})` : ""}` : t("ex.notPaid")}</span></p>
                      {receipt.items.map((it, index) => <div key={index} className="flex justify-between gap-2 text-white/60"><span className="min-w-0 break-words">{it.qty} × {it.name}</span><span>{money(it.qty * it.unitCost)}</span></div>)}
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
        {data && Object.keys(data.totals).length > 0 && (
          <div className="mt-1 space-y-0.5 text-[11px] text-white/50">
            {EXPENSE_GROUPS.map((group) => {
              const inGroup = Object.entries(data.totals).filter(([c]) => groupOf(c) === group);
              return inGroup.length ? <p key={group}><b className="text-amber-200">{t(`ar.group.${group}`)} {money(inGroup.reduce((sum, [, n]) => sum + n, 0))}</b> · {inGroup.map(([c, n]) => `${kindLabel(c)} ${money(n)}`).join(" · ")}</p> : null;
            })}
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ex.searchPh")} aria-label={t("ex.searchPh")} className={field + " col-span-2"} />
          <label className="text-[11px] text-white/50">{t("ex.dateFrom")}<input type="date" value={fromDay} max={toDay || undefined} onChange={(e) => { setFromDay(e.target.value); if (e.target.value) setMonth(e.target.value.slice(0, 7)); }} className={field + " mt-0.5 w-full"} style={{ colorScheme: "dark" }} /></label>
          <label className="text-[11px] text-white/50">{t("ex.dateTo")}<input type="date" value={toDay} min={fromDay || undefined} onChange={(e) => setToDay(e.target.value)} className={field + " mt-0.5 w-full"} style={{ colorScheme: "dark" }} /></label>
          {isFiltering && <button type="button" onClick={() => { setSearch(""); setFromDay(""); setToDay(""); }} className="col-span-2 min-h-[40px] rounded-lg bg-white/10 text-xs font-bold text-amber-200">{t("ex.clearFilters")}</button>}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("ex.filterPaid")}>
          {(["all", "paid", "unpaid"] as const).map((value) => <button key={value} type="button" aria-pressed={payFilter === value} onClick={() => setPayFilter(value)} className={`min-h-[40px] rounded-full border px-3 text-xs font-bold ${payFilter === value ? "border-amber-400 bg-amber-400 text-black" : "border-white/20 bg-white/5 text-white/70"}`}>{t(`ex.filter.${value}`)}</button>)}
        </div>
        {isFiltering && <p className="mt-2 text-[11px] text-sky-200">{t("ex.searchAll")}</p>}
        {isFiltering && data && [...(data.expenses || []), ...(data.recent || [])].filter((row) => matchesPayFilter(row) && expenseMatches(row)).length + (data.stockDeliveries || []).filter((delivery) => matchesPayFilter(delivery) && deliveryMatches(delivery)).length === 0 && <p className="mt-2 text-xs text-white/50">{t("ex.noMatch")}</p>}
        <div className="mt-3 space-y-2">
          {(() => {
            const payStatus = (bill: Expense["bill"], fallbackMethod?: string | null) => (
              <p className="mt-0.5 flex flex-wrap items-center gap-2">
                {isUnpaid(bill)
                  ? <span className="rounded-full bg-red-400/20 px-2 py-0.5 font-bold text-red-200">{t("ex.notPaidChip")}{bill?.dueDate ? ` · ${t("ex.dueOn", { d: bill.dueDate })}` : ""}</span>
                  : <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-bold text-emerald-200">{t("ex.paid")}{(bill?.payMethod || fallbackMethod) ? ` (${t(`ex.pm.${bill?.payMethod || fallbackMethod}`)})` : ""}</span>}
                {payables?.canPay && isUnpaid(bill) && bill?.id && ["cash", "card", "transfer"].map((method) => <button key={method} type="button" onClick={() => markPaid.mutate({ id: bill.id!, method })} disabled={markPaid.isPending} className="min-h-[40px] rounded-lg bg-emerald-500 px-3 text-xs font-bold text-black disabled:opacity-40">{t(`ex.markPaid.${method}`)}</button>)}
              </p>
            );
            const renderRow = (row: Expense) => !matchesPayFilter(row) || !expenseMatches(row) ? null : (
              <Fragment key={row.id}>
            <div key={row.id} className={`rounded-xl border p-3 text-xs ${row.status === "voided" ? "border-white/10 opacity-50" : "border-white/10 bg-black/20"}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{kindLabel(row.category)}{row.payee ? ` · ${row.payee}` : ""}</span>
                <span className={`font-black ${row.status === "voided" ? "line-through" : "text-amber-200"}`}>{money(Number(row.amount))}</span>
              </div>
              <p className="mt-0.5 text-white/50">{row.spentOn}{row.spentTime ? ` ${row.spentTime}` : ""}{row.payMethod ? ` · ${t(`ex.pm.${row.payMethod}`)}` : ""}{row.uploadedByName ? ` · ${t("ex.by", { name: row.uploadedByName })}` : ""}{row.note ? ` · ${row.note}` : ""}{row.editCount ? ` · ${t("ex.editedBy", { name: row.editedByName || "" })}` : ""}</p>
              {(row.payeePhone || row.payeeAddress || row.invoiceNo) && <p className="mt-0.5 text-white/40">{[row.invoiceNo, row.payeePhone, row.payeeAddress].filter(Boolean).join(" · ")}</p>}
              {(row.items || []).length > 0 && <p className="mt-0.5 text-white/40">{(row.items || []).map((it) => `${it.qty} × ${it.name} ${money(it.unitCost)}`).join(" · ")}</p>}
              {row.status !== "voided" && payStatus(row.bill ?? null, row.payMethod)}
              {row.status === "voided" && <p className="mt-0.5 text-red-300">{t("ex.voided", { reason: row.voidReason || "" })}</p>}
              <div className="mt-1 flex gap-3">
                {row.hasPhoto ? <button type="button" onClick={() => showPhoto(row.id)} className="min-h-0 p-0 text-amber-300 underline">{t("ex.viewPhoto")}</button> : <span className="text-white/30">{t("ex.noPhoto")}</span>}
                {row.canEdit && <button type="button" onClick={() => startEdit(row)} className="min-h-0 p-0 text-sky-300 underline">{t("ex.edit")}</button>}
                {row.canEdit && row.category !== STOCK_KIND && (row.items || []).length > 0 && <button type="button" onClick={() => startEdit(row, true)} className="min-h-0 p-0 text-emerald-300 underline">{t("ex.toStock")}</button>}
                {data?.canVoid && row.status === "active" && <button type="button" onClick={() => { setVoiding(row); setReason(""); }} className="min-h-0 p-0 text-red-300 underline">{t("ex.void")}</button>}
              </div>
            </div>
              {editingId === row.id && formCard}
              </Fragment>
            );
            return (<>
              {(data?.expenses || []).map(renderRow)}
              {(data?.recent || []).length > 0 && <p className="pt-2 text-[11px] font-bold text-sky-200">{t("ex.recentTitle")}</p>}
              {(data?.recent || []).map(renderRow)}
              {(data?.stockDeliveries || []).length > 0 && <p className="pt-2 text-[11px] font-bold text-emerald-200">{t("ex.stockTitle")}</p>}
              {(data?.stockDeliveries || []).filter((delivery) => matchesPayFilter(delivery) && deliveryMatches(delivery)).map((delivery) => (
                <div key={delivery.id} className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
                  <div className="flex items-baseline justify-between gap-2"><span className="font-semibold">{t("ex.cat.stock")}{delivery.supplier ? ` · ${delivery.supplier}` : ""}</span><span className="font-black text-amber-200">{money(Number(delivery.amount))}</span></div>
                  <p className="mt-0.5 text-white/50">{delivery.createdAt ? new Date(delivery.createdAt).toLocaleString() : ""}</p>
                  <p className="mt-0.5 text-white/40">{delivery.note}</p>
                  {payStatus(delivery.bill ?? null)}
                  <div className="mt-1">{delivery.hasPhoto ? <button type="button" onClick={() => showLedgerPhoto(delivery.id)} className="min-h-0 p-0 text-amber-300 underline">{t("ex.viewPhoto")}</button> : <span className="text-white/30">{t("ex.noPhoto")}</span>}</div>
                  {delivery.canEdit && (
                    <div className="mt-1.5 flex gap-4">
                      <button type="button" onClick={() => setEditingReceipt(delivery.id)} className="min-h-0 p-0 text-sky-300 underline">{t("ex.edit")}</button>
                      <button type="button" disabled={deleteReceipt.isPending} onClick={() => { if (window.confirm(t("ex.receiptDeleteAsk", { what: money(Number(delivery.amount)) }))) deleteReceipt.mutate(delivery.id); }} className="min-h-0 p-0 text-red-300 underline">{t("admin.c.delete")}</button>
                    </div>
                  )}
                  {editingReceipt === delivery.id && (
                    <PayableEditor hideDueDate itemNames={knownItemNames} supplierNames={knownSupplierNames} isSaving={editReceipt.isPending} onCancel={() => setEditingReceipt(null)} onSave={(body) => editReceipt.mutate({ id: delivery.id, body })}
                      bill={{ id: delivery.id, hasPhoto: delivery.hasPhoto, kind: "stock", supplier: delivery.supplier || "", invoiceNo: delivery.invoiceNo || "", amount: delivery.amount, dueDate: null, isOverdue: false, dupKey: "", items: (delivery.items || []).map((line) => ({ name: line.name, qty: line.qty, unitCost: null })) }} />
                  )}
                </div>
              ))}
            </>);
          })()}
          {data && data.expenses.length === 0 && <p className="text-xs text-white/40">{t("ex.none")}</p>}
        </div>
      </div>

      {voiding && (
        <Popup onClose={() => setVoiding(null)} labelledBy="void-title">
          <p id="void-title" className="text-sm font-semibold">{t("ex.voidAsk", { what: `${kindLabel(voiding.category)} ${money(Number(voiding.amount))}` })}</p>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("ex.voidReason")} aria-label={t("ex.voidReason")} className={field + " mt-3"} autoFocus />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => voidIt.mutate()} disabled={!reason.trim() || voidIt.isPending} className="min-h-[44px] px-4 rounded-lg bg-red-400 text-black text-sm font-bold disabled:opacity-40">{t("ex.void")}</button>
            <button type="button" onClick={() => setVoiding(null)} className="min-h-[44px] px-4 rounded-lg bg-white/10 text-sm">{t("ex.cancel")}</button>
          </div>
        </Popup>
      )}
      {photo && (photo.url
        ? <ReceiptPhotoViewer src={photo.url} name={t("ex.photo")} onClose={() => setPhoto(null)} />
        : <Popup onClose={() => setPhoto(null)} labelledBy="photo-title" wide><p id="photo-title" className="sr-only">{t("ex.photo")}</p><p className="text-xs text-white/50">…</p></Popup>)}
    </div>
  );
}
