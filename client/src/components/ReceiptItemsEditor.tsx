import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toUnits } from "@shared/boxUnits";

import { ImageUpload } from "@/components/ImageUpload";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import { apiRequest } from "@/lib/queryClient";

const RECEIPTS = "/api/reborn/expenses/receipts";
const ITEM_NAMES_ID = "receipt-item-names";
const PHOTO_MAX_DIM = 1600;
const PHOTO_QUALITY = 0.85;
const FIELD = "w-full rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-sm text-white outline-none focus:border-amber-300";
const LABEL = "block text-[10px] text-white/50";

interface SavedItem { name: string; qty: number; unitsInOne?: number; unitCost: number | null } // as keyed in: qty boxes of unitsInOne, unitCost the price of one box
interface Receipt { supplier: string; invoiceNo: string; items: SavedItem[] }
// `unitsInOne`: how many single units one of `qty` holds (24 for a box); the price is then the price of one box.
interface Row { name: string; qty: string; unitsInOne: string; unitCost: string; savedCost: string }

interface Props { id: number; amount: number; hasPhoto: boolean; onSaved: () => void; onCancel: () => void }

const toRow = (item: SavedItem): Row => {
  const cost = item.unitCost === null ? "" : String(item.unitCost);
  return { name: item.name, qty: String(item.qty), unitsInOne: String(Math.max(1, item.unitsInOne || 1)), unitCost: cost, savedCost: cost };
};

const inUnits = (row: Row) => toUnits(Number(row.qty) || 0, Number(row.unitsInOne) || 1, Number(row.unitCost) || undefined);
const isBoxed = (row: Row) => Number(row.unitsInOne) > 1;

// A stock receipt edited item by item: what was bought, how many and the price of one. The stock moves by the difference.
export function ReceiptItemsEditor(props: Props) {
  const { t } = useTranslation();
  const { data, error } = useQuery<Receipt>({ queryKey: [RECEIPTS, props.id], queryFn: () => apiRequest("GET", `${RECEIPTS}/${props.id}`).then((r) => r.json()), staleTime: Infinity, gcTime: 0, retry: false });
  if (error) return <p className="mt-1.5 text-xs text-red-300">{(error as Error).message}</p>;
  if (!data) return <p className="mt-1.5 text-white/40">…</p>;
  return <ReceiptForm {...props} receipt={data} label={t("ar.items.title")} />;
}

function ReceiptForm({ id, amount, hasPhoto, onSaved, onCancel, receipt, label }: Props & { receipt: Receipt; label: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [supplier, setSupplier] = useState(receipt.supplier);
  const [invoiceNo, setInvoiceNo] = useState(receipt.invoiceNo);
  const [rows, setRows] = useState<Row[]>(() => receipt.items.map(toRow));
  const [total, setTotal] = useState(String(amount));
  const [photoUrl, setPhotoUrl] = useState("");
  const { data: products = [] } = useQuery<{ id: number; name: string }[]>({ queryKey: ["/api/reborn/pos/products"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
  const known = new Set(products.map((product) => product.name.trim().toLowerCase()));
  const setRow = (index: number, patch: Partial<Row>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const filled = rows.filter((row) => row.name.trim());
  const itemsTotal = filled.reduce((sum, row) => sum + (Number(row.qty) || 0) * (Number(row.unitCost) || 0), 0);
  const isPriced = filled.length > 0 && filled.every((row) => Number(row.unitCost) > 0);
  const isReady = filled.length > 0 && filled.every((row) => Number(row.qty) >= 1) && Number(total) > 0;
  const save = useMutation({
    mutationFn: () => apiRequest("POST", `${RECEIPTS}/${id}/edit`, {
      supplier, invoiceNo, amount: Number(total), photoUrl: photoUrl || undefined,
      // Sent as keyed in (boxes, units in one, price of one box); the server works out units for stock and keeps the
      // box split, so reopening Edit shows 14 / 24 / 480,000 again. A price is sent only when boxed or changed, so
      // an untouched delivery keeps exactly what it cost.
      items: filled.map((row) => ({ name: row.name.trim(), qty: Number(row.qty) || 0, unitsInOne: Math.max(1, Number(row.unitsInOne) || 1), unitCost: isBoxed(row) || row.unitCost !== row.savedCost ? Number(row.unitCost) || undefined : undefined })),
    }).then((r) => r.json()),
    onSuccess: (d: { message: string }) => { toast({ title: d.message }); onSaved(); },
    onError: (e: Error) => { toast({ title: t("admin.c.failed"), description: e.message.replace(/^\d{3}:\s*/, ""), variant: "destructive" }); },
  });
  return (
    <div className="mt-1.5 space-y-2 rounded-lg border border-sky-400/30 bg-black/30 p-2">
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>{t("ex.pay.supplier")}<input value={supplier} onChange={(e) => setSupplier(e.target.value)} className={FIELD} /></label>
        <label className={LABEL}>{t("ex.pay.invoice")}<input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className={FIELD} /></label>
      </div>
      <p className="text-xs font-bold text-white/80">{label}</p>
      <datalist id={ITEM_NAMES_ID}>{products.map((product) => <option key={product.id} value={product.name} />)}</datalist>
      {rows.map((row, index) => (
        <div key={index} className="flex flex-wrap items-end gap-1.5 border-b border-white/5 pb-1.5">
          <label className={LABEL + " min-w-[12rem] flex-1"}>{t("ex.pay.itemName")}<input list={ITEM_NAMES_ID} value={row.name} onChange={(e) => setRow(index, { name: e.target.value })} className={FIELD} /></label>
          <label className={LABEL + " w-20"}>{t(isBoxed(row) ? "ar.items.qtyBoxes" : "ex.pay.qty")}<input type="number" inputMode="numeric" min={1} value={row.qty} onChange={(e) => setRow(index, { qty: e.target.value })} className={FIELD} /></label>
          <label className={LABEL + " w-24"}>{t("ar.items.unitsInOne")}<input type="number" inputMode="numeric" min={1} value={row.unitsInOne} onChange={(e) => setRow(index, { unitsInOne: e.target.value })} className={FIELD} /></label>
          <label className={LABEL + " w-32"}>{t(isBoxed(row) ? "ar.items.eachBox" : "ar.items.each")}<input type="number" inputMode="decimal" min={0} value={row.unitCost} onChange={(e) => setRow(index, { unitCost: e.target.value })} className={FIELD} /></label>
          <span className="w-28 pb-2 text-right text-xs tabular-nums text-amber-200">{money((Number(row.qty) || 0) * (Number(row.unitCost) || 0))}</span>
          <button type="button" aria-label={t("ex.pay.removeItem")} onClick={() => setRows(rows.filter((_, i) => i !== index))} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-red-200">✕</button>
          {isBoxed(row) && <p className="w-full text-[11px] font-bold text-emerald-300">{t("ar.items.units", { units: inUnits(row).qty, price: money(inUnits(row).unitCost ?? 0) })}</p>}
          {!!row.name.trim() && products.length > 0 && !known.has(row.name.trim().toLowerCase()) && <p className="w-full text-[10px] text-amber-300">{t("ar.items.new")}</p>}
        </div>
      ))}
      <button type="button" onClick={() => setRows([...rows, { name: "", qty: "1", unitsInOne: "1", unitCost: "", savedCost: "" }])} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs font-bold text-cyan-200">+ {t("ex.pay.addItem")}</button>
      <div className="flex flex-wrap items-end gap-2">
        <label className={LABEL + " w-44"}>{t("admin.acc.amount")}<input type="number" inputMode="decimal" min={0} value={total} onChange={(e) => setTotal(e.target.value)} className={FIELD} /></label>
        {isPriced && Math.round(itemsTotal) !== Math.round(Number(total)) && <button type="button" onClick={() => setTotal(String(Math.round(itemsTotal)))} className="min-h-[40px] rounded-lg bg-amber-400/20 px-3 text-xs font-bold text-amber-200">{t("ar.items.useTotal", { total: money(itemsTotal) })}</button>}
      </div>
      <p className="text-[10px] text-white/40">{t("ex.pay.stockNote")}</p>
      <ImageUpload value={photoUrl} onChange={setPhotoUrl} label={t(hasPhoto ? "ar.replacePhoto" : "ar.addPhoto")} output="jpeg" maxDim={PHOTO_MAX_DIM} quality={PHOTO_QUALITY} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("admin.c.cancel")}</button>
        <button type="button" disabled={!isReady || save.isPending} onClick={() => save.mutate()} className="min-h-[40px] rounded-lg bg-amber-400 px-4 text-xs font-bold text-black disabled:opacity-40">{t("admin.c.save")}</button>
      </div>
    </div>
  );
}
