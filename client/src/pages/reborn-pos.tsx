import type { AgencyRates } from "@shared/agencyCommission";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { canEarn, eligibleStaffOf } from "@shared/itemCommission";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAdminRole } from "@/hooks/useAdminRole";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { RebornLayout } from "@/components/RebornLayout";
import { PosSongSystemCard } from "@/components/PosSongSystemCard";
import { CloseDrawer, DrawerCount, useDrawer } from "@/components/DrawerCount";
import { openCashDrawer, connectDrawerSerial, getDrawerUrl, setDrawerUrl, serialSupported, drawerConfigured } from "@/lib/cashDrawer";
import { businessDayOf } from "@shared/businessDay";
import { LineCommissionSplit } from "@/components/LineCommissionSplit";
import { ItemCommissionAdmin } from "@/components/ItemCommissionAdmin";
import { LineCommissionPick } from "@/components/LineCommissionPick";
import { MemberSearchBox } from "@/components/MemberSearchBox";
import { StaffPriceCaps } from "@/components/StaffPriceCaps";
import { MenuImageMaker } from "@/components/MenuImageMaker";
import { printBottleSlip, printClosingReport, printReceipt, printBill, printOnAccountBill, printKitchen, printPaperTest, printStockDay, getReceiptPaper, saveReceiptPaper, getReceiptCopies, saveReceiptCopies, syncReceiptSettings, canPrintSilently, lastPrintError, lastPrintDestination } from "@/lib/receipt";
import { ACCEPT_PRINT_EVENT, cleanPrintCopies, createCoalescedRunner, printClaimedOrders, printOrderCopies, printRetryDelayMs, shortPrintError, shouldPrintOnItemStatus, type ClaimedOrder } from "@shared/orderTicket";
import { filterMenuItems, menuCategories, menuFilterActive } from "@shared/menuFilter";
import { cleanNetworkPrinterIp, DEFAULT_NETWORK_PRINTER_IP, DEFAULT_NETWORK_PRINTER_WIDTH_MM, networkPrinterLabel } from "@shared/networkPrinter";
import { parseFreeDrinkIds } from "@shared/freeDrinks";
import { FreeDrinkPicker, freeChoicesOf } from "@/components/FreeDrinkPicker";
import { ImageUpload } from "@/components/ImageUpload";
import { printEggQr, type EggQrOutcome } from "@/lib/egg-qr";
import { printClaimQrs, type ClaimQrOutcome } from "@/lib/claim-qr";
import ClaimScan from "@/components/ClaimScan";
import { EggTestCard } from "@/components/EggTestCard";
import ReceiptScan from "@/components/ReceiptScan";
import { useTranslation, translate, localeTag } from "@/lib/i18n";
import { PhotoLightbox, ZoomableImage } from "@/components/ZoomableImage";
import { Plus, Minus, Trash2, UserCheck, X, Store, Search, PackagePlus, Receipt, LayoutGrid, ChevronLeft, Bell, Settings, Wine, Printer, History, RotateCcw, Gift, ZoomIn, Download } from "lucide-react";
import { StaffGuideButton } from "@/components/StaffGuideButton";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ReasonDialog } from "@/components/ReasonDialog";
import { publishScreen, useMirrorBill } from "@/lib/customer-screen";
import { useTopUpPackages } from "@/components/TopUpPackages";
import { EMPTY_SPLIT, SplitPayBox, isSplitReady, splitPayments, type SplitForm } from "@/components/SplitPayBox";
import { readSplit } from "@shared/payments";
import { prepareOfflinePos, savedReceiptMeta, submitSale, useOfflineSales } from "@/lib/offline-sales";
import { money, roundMoney } from "@/lib/money";

interface Product { freeDrinkQty?: number | null; freeDrinkItemIds?: string | null; staffCommissionStaffIds?: string | null; staffCommissionKind?: string | null; staffCommissionValue?: string | null; deal?: { buy: number; free: number } | null; bundleItemId?: number | null; bundleQty?: number | null; isService?: boolean; salePrice?: string; happyNow?: boolean; offHours?: boolean; recommended?: boolean; id: number; name: string; category: string; department?: string | null; price: string; stock: number; soldOut?: boolean; imageUrl?: string; packageKind?: string | null; packageUses?: number | null; packageCredit?: string | null; }
// A product's department holds one or more industries as a comma-separated list (e.g. "KTV,Bar").
const deptList = (d?: string | null): string[] => (d || "").split(",").map((s) => s.trim()).filter(Boolean);
const deptHas = (d: string | null | undefined, ind: string): boolean => deptList(d).includes(ind);
interface Staff { id: string; name: string; role: string; }
interface Order { memberId?: string | null; onAccount?: boolean; onAccountCustomer?: string | null; onAccountPhone?: string | null; onAccountDay?: string | null; onAccountNote?: string | null; id: number; orderNo: string; tableNumber?: string; memberName?: string; memberCode?: string; salesStaffName?: string; total: string; source: string; orderMode?: string; items?: any[]; paymentMethod?: string; paymentReference?: string; cashReceived?: string; changeGiven?: string; subtotal?: string; discount?: string; serviceFee?: string; tax?: string; paidAt?: string; }
type Tab = "tables" | "sell" | "sales" | "stock" | "bottles" | "packages";
const OPEN_TICKETS = ["/api/reborn/pos/orders"];
// A line that no longer counts on the bill: rejected before it was served, or lost (spilled / broken) after.
const OFF_BILL = ["rejected", "lost"];
// POS work area. Phone: one column, the bill / cart on top and the ordering below it. PC (lg): two side-by-side panes, each scrolls on its own and fills the screen below the
// header, so the bill is never far down the page; the second pane is the bill (360 px, 340 px for Quick sale).
const PANE_HEIGHT = "lg:h-[calc(100vh-6.5rem)]";
const TWO_PANES = `flex flex-col lg:grid lg:grid-cols-[1fr_360px] lg:gap-6 ${PANE_HEIGHT}`;
const TWO_PANES_QUICK = `flex flex-col lg:grid lg:grid-cols-[1fr_340px] lg:gap-6 ${PANE_HEIGHT}`;
const PANE_SCROLL = "lg:min-h-0 lg:overflow-y-auto lg:pr-1";
const WORK_AREA_ID = "pos-work-area";
// On a PC the two panes fill the screen: when a bill or Quick sale opens, bring them to the top of the window (a phone keeps its normal scroll).
function useBringWorkAreaIntoView() {
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) document.getElementById(WORK_AREA_ID)?.scrollIntoView({ block: "start" });
  }, []);
}
const RECOMMENDED_GROUP = "__recommended__";
const HAPPY_GROUP = "__happy__";
const PACKAGES_GROUP = "__packages__";
// Translate a server-provided enum value, falling back to the raw value when no key exists.
const tOr = (t: (k: string) => string, key: string, fallback: string) => { const v = t(key); return v === key ? fallback : v; };
const rp = (n: any) => money(n);

async function post(url: string, body?: any) {
  const r = await apiRequest("POST", url, body ?? {});
  const d = await r.json();
  if (!r.ok) throw new Error(d.message || translate("pos.failed"));
  return d;
}
const SEND_RETRIES = 2;
const SEND_RETRY_WAIT_MS = 1500;

// For a save that is safe to send again: the same key goes with every try, so a request that did reach the server is never applied twice.
// Only a dropped connection is tried again; an answer from the server (a refusal, an error) is shown at once.
async function postWithRetry(url: string, body: Record<string, unknown>) {
  const clientKey = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  for (let attempt = 0; ; attempt++) {
    try { return await post(url, { ...body, clientKey }); }
    catch (error: any) {
      if (error?.message !== translate("srv.err.offline") || attempt >= SEND_RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, SEND_RETRY_WAIT_MS));
    }
  }
}
function useProducts() {
  return useQuery<Product[]>({ queryKey: ["/api/reborn/pos/products"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
}
function useStaff() {
  return useQuery<Staff[]>({ queryKey: ["/api/reborn/pos/staff"], queryFn: () => apiRequest("GET", "/api/reborn/pos/staff").then((r) => r.json()) });
}
function beep() {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ac = new Ctx(); const o = ac.createOscillator(); const g = ac.createGain();
    o.connect(g); g.connect(ac.destination); o.type = "sine"; o.frequency.value = 880;
    g.gain.setValueAtTime(0.001, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.3, ac.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.5);
    o.start(); o.stop(ac.currentTime + 0.5);
  } catch {}
}

// Commission for a sale (an agent, a driver ...): our own cost, kept out of the bill and off the customer's receipt.
interface CommissionInput { label: string; payee: string; kind: "percent" | "amount"; value: number; bringerId?: string }
const AGENCY_RATES_QUERY = ["/api/reborn/pos/agency-rates"];
const emptyCommission = (): CommissionInput => ({ label: "", payee: "", kind: "percent", value: 0 });
// The commission picked on an open table bill is kept on this device until the bill is paid, so leaving the bill and coming back (or a refresh) does not lose the name.
const SAVED_COMMISSION_KEY = "rw.pos.commission.";
interface SavedCommission { sales: string; commission: CommissionInput }
function readSavedCommission(billId: number): SavedCommission {
  try {
    const raw = localStorage.getItem(SAVED_COMMISSION_KEY + billId);
    if (raw) { const saved = JSON.parse(raw); return { sales: typeof saved.sales === "string" ? saved.sales : "", commission: { ...emptyCommission(), ...saved.commission } }; }
  } catch { /* storage blocked or unreadable: start with no commission */ }
  return { sales: "", commission: emptyCommission() };
}
function writeSavedCommission(billId: number, saved: SavedCommission | null) {
  try {
    if (saved) localStorage.setItem(SAVED_COMMISSION_KEY + billId, JSON.stringify(saved));
    else localStorage.removeItem(SAVED_COMMISSION_KEY + billId);
  } catch { /* storage blocked: the commission just is not remembered */ }
}
// `serverSales` = who the bill already credits in the data: the pick is saved on the bill itself (any device or cashier sees it), this device's copy only keeps the rest.
function useSavedCommission(billId: number, serverSales?: string | null) {
  const [initial] = useState(() => { const saved = readSavedCommission(billId); return { ...saved, sales: saved.sales || serverSales || "" }; });
  const [sales, setSales] = useState(initial.sales);
  const [commission, setCommission] = useState(initial.commission);
  const lastSaved = useRef(serverSales || "");
  useEffect(() => {
    const isEmpty = !sales && !commission.payee && commission.value <= 0 && !commission.bringerId;
    writeSavedCommission(billId, isEmpty ? null : { sales, commission });
  }, [billId, sales, commission]);
  useEffect(() => {
    if (sales === lastSaved.current) return;
    lastSaved.current = sales;
    apiRequest("POST", `/api/reborn/pos/orders/${billId}/sales-staff`, { staffId: sales }).catch(() => { lastSaved.current = "\u0000"; });
  }, [billId, sales]);
  return { sales, setSales, commission, setCommission };
}
// A bill can carry a second person (the PR who accompanied the client) with no agency on it, so it is sent for that too.
const commissionToSend = (c: CommissionInput) => (c.value > 0 || c.bringerId ? c : undefined);
const commissionAmountOf = (c: CommissionInput, base: number) => (c.value > 0 ? Math.min(Math.max(0, base), roundMoney(c.kind === "percent" ? (base * c.value) / 100 : c.value)) : 0);
const commissionPreview = (c: CommissionInput, base: number) => { const amount = commissionAmountOf(c, base); return amount > 0 ? { commissionLabel: c.label, commissionPayee: c.payee, commissionAmount: amount } : {}; };

// Staff / boss price, ticked on a bill: 50% off or every item at its cost, both with no service fee and no tax (tick again to take it off).
type AtCostInput = { mode: "" | "half" | "cost"; who: "staff" | "boss"; name: string; userId: string };
const emptyAtCost = (): AtCostInput => ({ mode: "", who: "staff", name: "", userId: "" });
const atCostToSend = (a: AtCostInput) => (a.mode ? { mode: a.mode, who: a.who, name: a.name.trim(), ...(a.userId ? { userId: a.userId } : {}) } : undefined);
interface StaffPricePerson { id: string; name: string; role: string; spent: number; cap: number; isCapReached: boolean }
function AtCostBox({ value, onChange }: { value: AtCostInput; onChange: (next: AtCostInput) => void }) {
  const { t } = useTranslation();
  const { data: people } = useQuery<{ discountPercent: number; people: StaffPricePerson[] }>({ queryKey: ["/api/reborn/pos/staff-price-people"], enabled: !!value.mode });
  // The names must never be an empty list: while the cap figures load (or if they cannot), the plain staff list the POS already has is used.
  const { data: plainStaff } = useStaff();
  const choices: StaffPricePerson[] = people?.people?.length ? people.people : (plainStaff ?? []).map((person) => ({ id: person.id, name: person.name, role: person.role || "staff", spent: 0, cap: 0, isCapReached: false }));
  const picked = choices.find((p) => p.id === value.userId);
  const pickPerson = (id: string) => {
    const person = choices.find((p) => p.id === id);
    onChange(person ? { ...value, userId: person.id, name: person.name, who: person.role === "admin" ? "boss" : "staff" } : { ...value, userId: "", name: "" });
  };
  const labelOf = (p: StaffPricePerson) => `${p.name}${p.role === "admin" ? ` (${t("pos.atCost.boss")})` : ""}${p.cap > 0 ? ` · ${rp(p.spent)} / ${rp(p.cap)}` : ""}${p.isCapReached ? ` · ${t("pos.atCost.capShort", { p: people?.discountPercent ?? 0 })}` : ""}`;
  const pick = (mode: "half" | "cost") => (
    <button key={mode} type="button" onClick={() => onChange(value.mode === mode ? { ...value, mode: "" } : { ...value, mode })} aria-pressed={value.mode === mode} className={`py-2 rounded-xl border font-semibold text-xs ${value.mode === mode ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/60"}`}>{value.mode === mode ? "☑" : "☐"} {t(`pos.atCost.${mode}`)}</button>
  );
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-2 mb-2">
      <p className="text-xs text-white/50 mb-1">{t("pos.atCost.title")}</p>
      <div className="grid grid-cols-2 gap-2">{pick("half")}{pick("cost")}</div>
      {value.mode && (
        <>
          <select value={value.userId} onChange={(e) => pickPerson(e.target.value)} aria-label={t("pos.atCost.name")} className="mt-2 w-full px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm">
            <option value="">{t("pos.atCost.name")}</option>
            {choices.map((p) => <option key={p.id} value={p.id}>{labelOf(p)}</option>)}
          </select>
          {picked?.isCapReached && <p className="mt-1 text-[11px] text-sky-200">{t("pos.atCost.capNote", { p: people?.discountPercent ?? 0 })}</p>}
          <p className="mt-1 text-[11px] text-amber-200/80">{t("pos.atCost.note")}</p>
        </>
      )}
    </div>
  );
}

const AGENCY_CHOICE = "__agency__";

// One "Commission to" choice on the pay panels: a staff member (credited with the sale; paid through payroll at their own commission rate, nothing else is booked)
// or an agency / other person whose name is typed by hand (our own cost, booked as a commission expense; never on the customer's copy of the receipt).
function CommissionPayer({ sales, onSales, value, onChange, base }: { sales: string; onSales: (id: string) => void; value: CommissionInput; onChange: (next: CommissionInput) => void; base: number }) {
  const { t } = useTranslation();
  const { data: staff = [] } = useStaff();
  const { data: types = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/commission-types"], queryFn: () => apiRequest("GET", "/api/reborn/pos/commission-types").then((r) => r.json()) });
  const { data: rates } = useQuery<AgencyRates>({ queryKey: AGENCY_RATES_QUERY, queryFn: () => apiRequest("GET", AGENCY_RATES_QUERY[0]).then((r) => r.json()) });
  const [isAgencyPicked, setIsAgencyPicked] = useState(false);
  const isAgency = !sales && (isAgencyPicked || value.payee !== "" || value.value > 0);
  const amount = commissionAmountOf(value, base);
  const field = "mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
  const choose = (choice: string) => {
    if (choice === AGENCY_CHOICE) {
      onSales(""); setIsAgencyPicked(true);
      if (value.value <= 0 && rates) onChange({ ...value, kind: "percent", value: rates.agencyPercent });
      return;
    }
    setIsAgencyPicked(false);
    onChange({ ...emptyCommission(), bringerId: value.bringerId });
    onSales(choice);
  };
  return (
    <div className="mb-2 rounded-xl border border-white/10 bg-black/20 p-2 text-xs text-white/70">
      <label className="block font-semibold">💼 {t("pos.com.to")}{amount > 0 && <span className="ml-2 text-amber-300">{rp(amount)}</span>}
        <select value={sales || (isAgency ? AGENCY_CHOICE : "")} onChange={(e) => choose(e.target.value)} className={field}>
          <option value="">{t("pos.com.none")}</option>
          {staff.map((person) => <option key={person.id} value={person.id}>{person.name}{person.role === "admin" ? t("pos.adminSuffix") : ""}</option>)}
          <option value={AGENCY_CHOICE}>{t("pos.com.agency")}</option>
        </select>
      </label>
      {sales && <p className="mt-2 text-white/45">{t("pos.com.staffNote")}</p>}
      <label className="mt-2 block font-semibold">🙋 {t("pos.com.bringer", { p: rates?.bringerPercent ?? 0 })}
        <select value={value.bringerId ?? ""} onChange={(e) => onChange({ ...value, bringerId: e.target.value })} className={field}>
          <option value="">{t("pos.com.bringerNone")}</option>
          {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </label>
      {value.bringerId && <p className="mt-1 text-white/45">{t("pos.com.bringerNote", { p: rates?.bringerPercent ?? 0 })}</p>}
      {isAgency && (
        <>
          <p className="my-2 text-white/45">{t("pos.com.hint")}</p>
          <label className="block">{t("pos.com.agencyName")}<input value={value.payee} onChange={(e) => onChange({ ...value, payee: e.target.value })} maxLength={60} className={field} /></label>
          {types.length > 0 && (
            <select value="" onChange={(e) => { const type = types.find((x: any) => x.id === e.target.value); if (type) onChange({ ...value, label: type.name, kind: type.kind, value: Number(type.value) }); }} className={field}>
              <option value="">{t("pos.com.pick")}</option>
              {types.map((x: any) => <option key={x.id} value={x.id}>{x.name} · {x.kind === "percent" ? `${x.value}%` : rp(x.value)}</option>)}
            </select>
          )}
          <p className="mt-2 font-semibold text-white/70">{t("pos.com.base", { amount: rp(base) })}</p>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <select value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value === "percent" ? "percent" : "amount" })} className={field}>
              <option value="percent">%</option>
              <option value="amount">{t("pos.rpAmount")}</option>
            </select>
            <input type="number" min={0} value={value.value || ""} onChange={(e) => onChange({ ...value, value: Math.max(0, Number(e.target.value)) })} className={field} />
          </div>
          <p className="mt-1 text-white/45">{t("pos.com.leftOut")}</p>
          <button type="button" onClick={() => { onChange(emptyCommission()); setIsAgencyPicked(false); }} className="mt-2 text-white/50 underline">{t("pos.com.clear")}</button>
        </>
      )}
    </div>
  );
}

// Admin: the usual agency % and the extra % of the PR / staff who brought them.
function AgencyRatesFields() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: saved } = useQuery<AgencyRates>({ queryKey: AGENCY_RATES_QUERY, queryFn: () => apiRequest("GET", AGENCY_RATES_QUERY[0]).then((r) => r.json()) });
  const [draft, setDraft] = useState<AgencyRates | null>(null);
  const rates = draft ?? saved;
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", "/api/reborn/admin/agency-rates", rates).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("pos.com.saved") }); setDraft(null); qc.invalidateQueries({ queryKey: AGENCY_RATES_QUERY }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  if (!rates) return null;
  const input = (key: keyof AgencyRates, label: string) => (
    <label className="flex items-center justify-between gap-2">{label}
      <input type="number" min={0} max={100} value={rates[key]} onChange={(e) => setDraft({ ...rates, [key]: Number(e.target.value) })} className="w-20 rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-sm text-white" />
    </label>
  );
  return (
    <div className="mb-3 space-y-1 border-b border-white/10 pb-3">
      {input("agencyPercent", t("pos.com.agencyPct"))}
      {input("bringerPercent", t("pos.com.bringerPct"))}
      <button onClick={() => save.mutate()} disabled={save.isPending || !draft} className="w-full rounded-lg bg-amber-400/20 px-3 py-2 font-semibold text-amber-200 disabled:opacity-40">{t("pos.com.save")}</button>
    </div>
  );
}

// Admin: the saved commissions the cashier can pick from (name + % or amount).
function CommissionTypesSetting() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [rows, setRows] = useState<Array<{ id: string; name: string; kind: "percent" | "amount"; value: number }>>([]);
  const { data: saved } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/commission-types"], queryFn: () => apiRequest("GET", "/api/reborn/pos/commission-types").then((r) => r.json()) });
  useEffect(() => { if (saved) setRows(saved.map((x: any) => ({ id: x.id, name: x.name, kind: x.kind, value: Number(x.value) }))); }, [saved]);
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", "/api/reborn/admin/commission-types", { types: rows }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("pos.com.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/commission-types"] }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const update = (index: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const field = "rounded-lg border border-white/10 bg-black/40 px-2 py-2 text-sm text-white";
  return (
    <div className="mb-3 inline-block align-top mr-2">
      <button onClick={() => setIsOpen(!isOpen)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">💼 {t("pos.com.manage")}</button>
      {isOpen && (
        <div className="mt-2 w-80 max-w-full rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-white/80">
          <AgencyRatesFields />
          <p className="mb-2 text-white/50">{t("pos.com.manageHint")}</p>
          {rows.map((row, i) => (
            <div key={row.id || i} className="mb-2 grid gap-1" style={{ gridTemplateColumns: "minmax(0,1fr) 4rem 5rem 2rem" }}>
              <input value={row.name} onChange={(e) => update(i, { name: e.target.value })} maxLength={40} placeholder={t("pos.com.name")} className={field} />
              <select value={row.kind} onChange={(e) => update(i, { kind: e.target.value === "percent" ? "percent" : "amount" })} className={field}><option value="percent">%</option><option value="amount">RP</option></select>
              <input type="number" min={0} value={row.value || ""} onChange={(e) => update(i, { value: Math.max(0, Number(e.target.value)) })} className={field} />
              <button aria-label={t("pos.com.remove")} onClick={() => setRows(rows.filter((_, j) => j !== i))} className="w-8 h-9 rounded-lg bg-white/10">×</button>
            </div>
          ))}
          <div className="flex gap-2">
            <button onClick={() => setRows([...rows, { id: "", name: "", kind: "percent", value: 0 }])} className="flex-1 rounded-lg bg-white/10 px-3 py-2 font-semibold">+ {t("pos.com.add")}</button>
            <button onClick={() => save.mutate()} disabled={save.isPending} className="flex-1 rounded-lg bg-amber-400/20 px-3 py-2 font-semibold text-amber-200">{t("pos.com.save")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Which roll is in the receipt printer of this PC: width and how far to move the print right (saved in this browser).
function ReceiptPaperSetting() {
  const { t } = useTranslation();
  const [paper, setPaper] = useState(getReceiptPaper);
  const [isOpen, setIsOpen] = useState(false);
  const change = (next: { widthMm: number; shiftMm: number }) => { setPaper(next); saveReceiptPaper(next); };
  const [copies, setCopies] = useState(getReceiptCopies);
  useEffect(() => { void syncReceiptSettings().then((isShared) => { if (isShared) { setPaper(getReceiptPaper()); setCopies(getReceiptCopies()); } }); }, []);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const applyRuler = () => {
    const a = Number(first), b = Number(last);
    if (Number.isFinite(a) && Number.isFinite(b) && b - a >= 40) change({ widthMm: Math.min(80, b - a), shiftMm: Math.max(0, a) });
  };
  return (
    <div className="mb-3 inline-block align-top mr-2">
      <button onClick={() => setIsOpen(!isOpen)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">🧾 {t("pos.rc.paperSetting")}</button>
      {isOpen && (
        <div className="mt-2 w-72 rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-white/80">
          <label className="block mb-2">{t("pos.rc.paperWidth")}
            <input type="number" min={40} max={80} value={paper.widthMm} onChange={(e) => change({ ...paper, widthMm: Math.max(40, Math.min(80, Number(e.target.value) || 80)) })} className="mt-1 w-full rounded-lg bg-black/40 border border-white/10 px-2 py-2 text-white" />
          </label>
          <label className="block mb-2">{t("pos.rc.paperShift")}
            <input type="number" min={0} max={40} step={1} value={paper.shiftMm} onChange={(e) => change({ ...paper, shiftMm: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })} className="mt-1 w-full rounded-lg bg-black/40 border border-white/10 px-2 py-2 text-white" />
          </label>
          <label className="block mb-2">{t("pos.rc.copies")}
            <select value={copies} onChange={(e) => { const next = e.target.value === "two" ? "two" : "one"; setCopies(next); saveReceiptCopies(next); }} className="mt-1 w-full rounded-lg bg-black/40 border border-white/10 px-2 py-2 text-white">
              <option value="one">{t("pos.rc.copiesOne")}</option>
              <option value="two">{t("pos.rc.copiesTwo")}</option>
            </select>
            <span className="mt-1 block text-white/45">{t("pos.rc.copiesHint")}</span>
          </label>
          <p className="mb-2 text-white/50">{t("pos.rc.paperHint")}</p>
          <button onClick={() => printPaperTest()} className="w-full rounded-lg bg-white/10 px-3 py-2 font-semibold text-white">{t("pos.rc.paperTest")}</button>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block">{t("pos.rc.paperFirst")}<input type="number" min={0} max={80} value={first} onChange={(e) => setFirst(e.target.value)} className="mt-1 w-full rounded-lg bg-black/40 border border-white/10 px-2 py-2 text-white" /></label>
            <label className="block">{t("pos.rc.paperLast")}<input type="number" min={0} max={80} value={last} onChange={(e) => setLast(e.target.value)} className="mt-1 w-full rounded-lg bg-black/40 border border-white/10 px-2 py-2 text-white" /></label>
          </div>
          <button onClick={applyRuler} className="mt-2 w-full rounded-lg bg-amber-400/20 px-3 py-2 font-semibold text-amber-200">{t("pos.rc.paperFromRuler")}</button>
        </div>
      )}
    </div>
  );
}

export default function RebornPos() {
  const [, navigate] = useLocation();
  const { user, isLoading } = useAuth();
  const role = (user as any)?.role;
  const isStaff = role === "admin" || role === "staff";
  const [tab, setTab] = useState<Tab>("tables");
  const [showDrawer, setShowDrawer] = useState(false);
  const { t } = useTranslation();
  // Managers (staff with the company role "manager") close the day here too.
  const { data: myRole } = useQuery<{ role: string }>({ queryKey: ["/api/reborn/my-role"], queryFn: () => apiRequest("GET", "/api/reborn/my-role").then((r) => r.json()), enabled: isStaff });
  const companyRole = myRole?.role;
  useEffect(() => { void prepareOfflinePos(); void syncReceiptSettings(); }, []);

  if (!isLoading && !isStaff) {
    return <RebornLayout active="/pos" title={t("pos.title")}><div className="text-center py-16 text-white/50">{t("pos.staffOnly")} <button className="text-amber-300 underline" onClick={() => navigate("/")}>{t("pos.goHome")}</button></div></RebornLayout>;
  }
  return (
    <RebornLayout active="/pos" title={t("pos.title")} wide>
      <div className="flex items-center gap-2 mb-4">
        <span className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(201,168,76,0.15)", color: "#c9a84c" }}><Store className="w-5 h-5" /></span>
        <h1 className="text-xl font-extrabold">{t("pos.heading")}</h1>
        <button onClick={() => setShowDrawer(true)} className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-sm text-white/70"><Settings className="w-4 h-4" /> {t("pos.cashDrawer")}</button>
      </div>
      <StaffGuideButton />
      <OfflineBanner />
      <ReceiptPaperSetting />
      <CounterAutoPrint />
      <UploadReceiptCard />
      {(role === "admin" || companyRole === "manager") && <EggTestCard />}
      {(role === "admin" || companyRole === "manager") && <a href="https://github.com/ZENSEE1314/rebornwavegroup/releases/download/pos-desktop-latest/RebornPOS-Setup.exe" target="_blank" rel="noreferrer" className="mb-3 mr-2 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">⬇ {t("pos.appDownload")}</a>}
      {(role === "admin" || companyRole === "manager") && <a href="/venue-pc" className="mb-3 mr-2 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">⬇ {t("pos.offlineDownload")}</a>}
      {role === "admin" && <PosSongSystemCard />}
      {role === "admin" && <CommissionTypesSetting />}
      <button onClick={() => window.open("/customer", "rw-customer", "popup,width=1024,height=768")} className="mb-3 mr-2 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">🖥 {t("cs.open")}</button>
      <a href="/kitchen" className="mb-3 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">🍳 {t("pos.kitchen.open")}</a>
      {(role === "admin" || companyRole === "manager") && <MenuImageMaker />}
      {role === "admin" && <StaffPriceCaps />}
      <ClaimScan />
      <DrawerCount />
      {(role === "admin" || companyRole === "manager") && <ClosePosDay />}
      <div className="grid gap-2 mb-4 max-w-3xl" style={{ gridTemplateColumns: "repeat(6, minmax(0, 1fr))" }}>
        {([["tables", t("pos.tab.tables"), <LayoutGrid className="w-4 h-4" />], ["sell", t("pos.tab.sell"), <Receipt className="w-4 h-4" />], ["sales", t("pos.tab.sales"), <History className="w-4 h-4" />], ["stock", t("pos.tab.stock"), <PackagePlus className="w-4 h-4" />], ["bottles", t("pos.tab.bottles"), <Wine className="w-4 h-4" />], ["packages", t("pos.tab.packages"), <Gift className="w-4 h-4" />]] as const).map(([k, l, ic]) => (
          <button key={k} onClick={() => setTab(k as Tab)} className={`min-w-0 px-1 py-2 sm:py-2.5 rounded-xl border font-semibold text-[10px] sm:text-sm flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${tab === k ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-white/5 text-white/60"}`}>{ic}<span className="hidden sm:inline">{l}</span><span className="sm:hidden max-w-full truncate">{l.split(" ")[0]}</span></button>
        ))}
      </div>
      {tab === "tables" && <TablesTab />}
      {tab === "sell" && <QuickSaleTab />}
      {tab === "sales" && <SalesTodayTab isAdmin={role === "admin"} />}
      {tab === "stock" && <StockTab />}
      {tab === "bottles" && <BottlesTab />}
      {tab === "packages" && <PackagesTab />}
      {showDrawer && createPortal(<DrawerSetup onClose={() => setShowDrawer(false)} />, document.body)}
    </RebornLayout>
  );
}
function usePosSettings() {
  return useQuery<any>({ queryKey: ["/api/reborn/pos/settings"], queryFn: () => apiRequest("GET", "/api/reborn/pos/settings").then((r) => r.json()) });
}
function billTotals(subtotal: number, discount: number, settings: any) {
  const taxable = Math.max(0, subtotal - Math.min(subtotal, Math.max(0, discount || 0)));
  const serviceFee = roundMoney(taxable * (Number(settings?.serviceFeePercent) || 0) / 100);
  const tax = roundMoney(taxable * (Number(settings?.taxPercent) || 0) / 100);
  return { taxable, serviceFee, tax, total: taxable + serviceFee + tax };
}

// Edit one bill line in an in-app box (a phone browser blocks prompt()): the price of one, the quantity, a discount (% or RP off the line) or "at cost".
function LineEditDialog({ item, onSave, onCancel }: { item: any; onSave: (body: any) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const role = useAdminRole();
  const canSellAtCost = role === "admin" || role === "manager";
  const [price, setPrice] = useState(String(Number(item.price)));
  const [qty, setQty] = useState(String(item.qty));
  const [percent, setPercent] = useState("");
  const [amount, setAmount] = useState("");
  const [isAtCost, setIsAtCost] = useState(false);
  const [isHappyKept, setIsHappyKept] = useState(false);
  const canKeepHappyPrice = role === "admin";
  const unit = Number(price) || 0;
  const count = Math.max(1, Math.floor(Number(qty) || 1));
  const afterPercent = roundMoney(unit * (1 - Math.min(100, Math.max(0, Number(percent) || 0)) / 100));
  const preview = isAtCost ? null : Math.max(0, roundMoney(afterPercent * count - Math.max(0, Number(amount) || 0)));
  const input = "w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm";
  const save = () => onSave({ price: unit, qty: count, ...(isAtCost ? { atCost: true } : {}), ...(isHappyKept ? { happyPrice: true } : {}), ...(Number(percent) > 0 ? { discountPercent: Number(percent) } : {}), ...(Number(amount) > 0 ? { discountAmount: Number(amount) } : {}) });
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 text-white" onClick={onCancel} role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#160f2a] p-4" onClick={(event) => event.stopPropagation()}>
        <p className="font-bold">{t("pos.line.title", { name: item.name })}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="text-[11px] text-white/55">{t("pos.line.price")}<input type="number" min={0} value={price} onChange={(e) => { setPrice(e.target.value); setIsAtCost(false); }} className={input} /></label>
          <label className="text-[11px] text-white/55">{t("pos.line.qty")}<input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className={input} /></label>
          <label className="text-[11px] text-white/55">{t("pos.line.percent")}<input type="number" min={0} max={100} value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="0" className={input} /></label>
          <label className="text-[11px] text-white/55">{t("pos.line.amount")}<input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={input} /></label>
        </div>
        {canSellAtCost && <button type="button" onClick={() => setIsAtCost(!isAtCost)} className={`mt-2 w-full rounded-xl border py-2 text-xs font-bold ${isAtCost ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/70"}`}>{t("pos.line.atCost")}</button>}
        {canKeepHappyPrice && <button type="button" onClick={() => setIsHappyKept(!isHappyKept)} className={`mt-2 w-full rounded-xl border py-2 text-xs font-bold ${isHappyKept ? "border-pink-400 bg-pink-400/15 text-pink-200" : "border-white/10 bg-black/30 text-white/70"}`}>🍹 {t("pos.line.keepHappy")}</button>}
        {isHappyKept && <p className="mt-1 text-[11px] text-pink-200">{t("pos.line.happyHint")}</p>}
        <p className="mt-2 text-xs text-white/60">{isAtCost ? t("pos.line.atCostNote") : t("pos.line.preview", { total: rp(preview ?? 0) })}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className="rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("pos.item.dialogCancel")}</button>
          <button type="button" onClick={save} className="rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black">{t("pos.line.save")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Staff upload a supplier or expense receipt here: the stock and the expense are booked for the accountant, and the cashier never sees the accounts.
function UploadReceiptCard() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="mb-3 rounded-2xl border border-white/10 bg-white/5 p-3">
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="min-h-0 p-0 text-left text-cyan-200" style={{ fontSize: 13, fontWeight: 700 }}>📄 {t("pos.receiptUpload")} {isOpen ? "▲" : "▼"}</button>
      {isOpen && <div className="mt-2"><p className="mb-2 text-[11px] text-white/50">{t("pos.receiptUploadHint")}</p><ReceiptScan /></div>}
    </div>
  );
}

const CLOSINGS_URL = "/api/reborn/admin/accounting/closings?days=90";
function ClosePosDay() {
  const { toast } = useToast();
  const [showPast, setShowPast] = useState(false);
  const { data: pastReports = [] } = useQuery<any[]>({ queryKey: [CLOSINGS_URL], queryFn: () => apiRequest("GET", CLOSINGS_URL).then((r) => r.json()), enabled: showPast });
  const qc = useQueryClient();
  const [report, setReport] = useState<any>(null);
  const { t } = useTranslation();
  const close = useMutation({
    mutationFn: () => post("/api/reborn/admin/venue/close"),
    onSuccess: (d) => {
      setReport(d.report);
      toast({ title: t("pos.close.toastOk"), description: d.message });
      qc.invalidateQueries({ queryKey: ["/api/reborn/admin/venue/session"] });
      qc.invalidateQueries({ queryKey: ["/api/reborn/kos/checked-in"] });
    },
    onError: (e: any) => toast({ title: t("pos.close.toastFail"), description: e.message, variant: "destructive" }),
  });
  const { data: drawer } = useDrawer();
  const [countFirst, setCountFirst] = useState<any>(null); // the drawer still open: it is counted before the day is closed
  const confirmClose = () => {
    if (drawer?.open) return setCountFirst(drawer.open);
    if (window.confirm(t("pos.close.confirm"))) close.mutate();
  };
  return <><div className="mb-4 max-w-2xl rounded-2xl border border-red-400/25 bg-red-500/5 p-3 sm:flex sm:items-center sm:justify-between sm:gap-4">
    <div className="mb-3 sm:mb-0"><p className="text-sm font-bold text-red-100">{t("pos.close.title")}</p><p className="text-xs text-white/45">{t("pos.close.desc")}</p></div>
    <button onClick={confirmClose} disabled={close.isPending} className="w-full rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-2.5 text-sm font-bold text-red-100 disabled:opacity-50 sm:w-auto">{close.isPending ? t("pos.close.closing") : t("pos.close.button")}</button>
  </div>
  <div className="mb-4 max-w-2xl">
    <button onClick={() => setShowPast(!showPast)} className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-white/80">{t("pos.close.past")}</button>
    {showPast && <div className="mt-2 space-y-1.5">
      {pastReports.map((row) => <button key={row.id} onClick={() => setReport(row)} className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-left text-sm"><span><b>{row.day}</b> <span className="text-[11px] text-white/40">{t("pos.report.paidOrders", { n: row.ticketCount })}</span>{row.notClosed && <span className="ml-1.5 rounded bg-amber-400/20 px-1.5 text-[10px] font-bold text-amber-200">{t("pos.close.notClosed")}</span>}</span><span className="font-bold text-emerald-300">{rp(row.totals?.revenue)}</span></button>)}
      {pastReports.length === 0 && <p className="text-xs text-white/40">{t("pos.close.pastEmpty")}</p>}
    </div>}
  </div>{countFirst && <CloseDrawer session={drawer?.open ?? countFirst} onClose={() => setCountFirst(null)} onSaved={() => { setCountFirst(null); if (window.confirm(t("pos.close.confirm"))) close.mutate(); }} />}{report && createPortal(<ClosingReport report={report} onClose={()=>setReport(null)} />, document.body)}</>;
}

function ClosingReport({ report, onClose }: { report: any; onClose: () => void }) {
  const { t: tr } = useTranslation();
  const t=report.totals||{};
  return <div className="fixed inset-0 z-[90] overflow-y-auto bg-black/85 p-4 backdrop-blur-sm"><div className="relative mx-auto my-4 max-w-md rounded-3xl border border-white/15 bg-[#160f2a] p-5"><button onClick={onClose} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/10" aria-label={tr("pos.report.closeAria")}><X className="h-5 w-5"/></button><h2 className="pr-10 text-xl font-black">{tr("pos.report.title")}</h2><p className="text-sm text-white/50">{report.day} · {tr("pos.report.paidOrders", { n: report.ticketCount })}</p><div className="my-4 max-h-56 space-y-2 overflow-y-auto border-y border-white/10 py-3">{(report.items||[]).map((item:any)=><div key={item.name} className="flex justify-between gap-3 text-sm"><span>{item.quantity}× {item.name}</span><span>{rp(item.sales)}</span></div>)}{!(report.items||[]).length&&<p className="text-sm text-white/40">{tr("pos.report.noItems")}</p>}</div><div className="space-y-1 text-sm"><div className="flex justify-between"><span>{tr("pos.report.gross")}</span><span>{rp(t.subtotal)}</span></div><div className="flex justify-between"><span>{tr("pos.report.discounts")}</span><span>- {rp(t.discount)}</span></div><div className="flex justify-between"><span>{tr("pos.serviceFee")}</span><span>{rp(t.serviceFee)}</span></div><div className="flex justify-between"><span>{tr("pos.tax")}</span><span>{rp(t.tax)}</span></div><div className="flex justify-between text-lg font-black text-amber-300"><span>{tr("pos.report.revenue")}</span><span>{rp(t.revenue)}</span></div><div className="flex justify-between text-white/60"><span>{tr("pos.report.cashCard")}</span><span>{rp(t.cash)} / {rp(t.card)}</span></div>{Number(t.credits) > 0 && <div className="flex justify-between text-white/60"><span>{tr("pos.pay.credits")}</span><span>{rp(t.credits)}</span></div>}{Number(t.packageCredit) > 0 && <div className="flex justify-between text-white/60"><span>{tr("pos.rc.packageCredit")}</span><span>{rp(t.packageCredit)}</span></div>}<div className="mt-2 flex justify-between border-t border-white/10 pt-2"><span>{tr("pos.report.cost")}</span><span>- {rp(t.cost)}</span></div><div className="flex justify-between text-lg font-black text-emerald-300"><span>{tr("pos.report.profit")}</span><span>{rp(t.profit)}</span></div></div>{(report.drawer||[]).map((d:any)=><div key={d.id} className="mt-3 space-y-1 rounded-xl border border-white/10 bg-black/20 p-3 text-sm"><div className="flex justify-between font-bold"><span>{tr("pos.drawer.title")}</span><span>{Number(d.difference)===0?`✓ ${tr("pos.drawer.tally")}`:tr(Number(d.difference)<0?"pos.drawer.short":"pos.drawer.over",{amount:rp(Math.abs(Number(d.difference)))})}</span></div><div className="flex justify-between text-white/60"><span>{tr("pos.drawer.opening")}</span><span>{rp(d.openingAmount)}</span></div><div className="flex justify-between text-white/60"><span>{tr("pos.drawer.expected")}</span><span>{rp(d.expected)}</span></div><div className="flex justify-between"><span>{tr("pos.drawer.counted")}</span><span>{rp(d.counted)}</span></div>{d.closingNote&&<p className="text-xs text-white/45">{d.closingNote}</p>}</div>)}<div className="mt-5 grid grid-cols-2 gap-2"><button onClick={()=>printClosingReport(report,{clubName:"Reborn Wave Group"})} className="flex items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 py-3 font-bold text-black"><Printer className="h-4 w-4"/> {tr("pos.print")}</button><button onClick={onClose} className="rounded-xl bg-white/10 px-4 py-3 font-bold">{tr("pos.done")}</button></div>{Number(report.onAccount?.count) > 0 && <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm"><div className="flex justify-between font-bold text-amber-200"><span>{tr("pos.acct.carried", { n: report.onAccount.count })}</span><span>{rp(report.onAccount.total)}</span></div>{(report.onAccount.bills || []).map((b: any) => <div key={b.orderNo} className="flex justify-between text-xs text-white/70"><span>{b.customer || b.orderNo}{b.since ? ` · ${b.since}` : ""}</span><span>{rp(b.total)}</span></div>)}</div>}<p className="mt-3 text-center text-xs text-white/40">{tr("pos.report.saved")}</p></div></div>;
}

function SalesPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data: staff = [] } = useStaff();
  const { t } = useTranslation();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm">
      <option value="">{t("pos.salesperson")}</option>
      {staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.role === "admin" ? t("pos.adminSuffix") : ""}</option>)}
    </select>
  );
}

// ── Product picker: pending cart → onCommit(items) ──────────────────────────
function ProductPicker({ label, onCommit, onCartChange, busy, displayTotal }: { label: string; onCommit: (items: any[]) => void | Promise<unknown>; onCartChange?: (items: any[]) => void; busy?: boolean; displayTotal?: number }) {
  const { data: products = [] } = useProducts();
  const { t } = useTranslation();
  const [cart, setCart] = useState<Record<number, number>>({});
  const [freePicks, setFreePicks] = useState<Record<number, Record<number, number>>>({});
  const [zoomed, setZoomed] = useState<{ src: string; name: string } | null>(null);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lines = Object.entries(cart).filter(([, q]) => q > 0);
  const cartItems = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ ...byId.get(Number(id))!, price: byId.get(Number(id))!.salePrice ?? byId.get(Number(id))!.price, qty })), [cart, byId]);
  useEffect(() => { onCartChange?.(cartItems); }, [cartItems, onCartChange]);
  // A happy hour deal (buy X get Y free): one tap adds a whole group (X + Y units); the free units are not charged.
  const total = lines.reduce((s, [id, q]) => { const p = byId.get(Number(id)); const d = p?.happyNow ? p?.deal : null; const free = d ? Math.floor(q / (d.buy + d.free)) * d.free : 0; return s + Number(p?.salePrice ?? p?.price ?? 0) * (q - free); }, 0);
  const add = (id: number, count = 1) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + count }));
  const sub = (id: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) - 1) }));
  // A caller that answers with a promise keeps the picked items until the server took them, so a failed send never loses the selection.
  const freeOptionsOf = (p: Product) => parseFreeDrinkIds(p.freeDrinkItemIds).map((id) => byId.get(id)).filter(Boolean).map((x) => ({ id: x!.id, name: x!.name, stock: x!.stock }));
  const commit = () => {
    const sent = onCommit(lines.map(([id, q]) => { const p = byId.get(Number(id))!; const freeChoices = freeChoicesOf(freePicks[p.id], (p.freeDrinkQty || 0) * q); return { productId: p.id, name: p.name, price: Number(p.salePrice ?? p.price), qty: q, ...(freeChoices.length ? { freeChoices } : {}) }; }));
    if (sent instanceof Promise) sent.then(() => { setCart({}); setFreePicks({}); }, () => {});
    else { setCart({}); setFreePicks({}); }
  };
  const [industry, setIndustry] = useState("");
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const clearFilters = () => { setQuery(""); setCatFilter(""); setInStockOnly(false); };
  const menuFilter = { query, category: catFilter, inStockOnly };
  const industries = useMemo(() => Array.from(new Set(products.flatMap((p) => deptList(p.department)))).sort() as string[], [products]);
  const sellable = useMemo(() => products.filter((p) => Number(p.price) > 0 && !p.soldOut && !(industry && !deptHas(p.department, industry))), [products, industry]); // an item with no price isn't offered for sale
  const chips = useMemo(() => [
    { key: "", label: t("pos.all") },
    ...(sellable.some((p) => p.happyNow && !p.packageKind) ? [{ key: HAPPY_GROUP, label: `🍹 ${t("pos.happyGroup")}` }] : []),
    ...(sellable.some((p) => p.recommended) ? [{ key: RECOMMENDED_GROUP, label: `⭐ ${t("pos.recommended")}` }] : []),
    ...(sellable.some((p) => p.packageKind) ? [{ key: PACKAGES_GROUP, label: `📦 ${t("pos.packagesGroup")}` }] : []),
    ...menuCategories(sellable).map((c) => ({ key: c, label: c })),
  ], [sellable, t]);
  const shownCount = useMemo(() => filterMenuItems(sellable, menuFilter).length, [sellable, query, catFilter, inStockOnly]);
  const groups = useMemo(() => {
    const g: Record<string, Product[]> = {};
    const shown = filterMenuItems(sellable, menuFilter);
    const happy = shown.filter((p) => p.happyNow && !p.packageKind);
    if (happy.length) g[HAPPY_GROUP] = happy;
    const picks = shown.filter((p) => p.recommended);
    if (picks.length) g[RECOMMENDED_GROUP] = picks;
    const bundles = shown.filter((p) => p.packageKind);
    if (bundles.length) g[PACKAGES_GROUP] = bundles;
    for (const p of shown) if (!p.packageKind) (g[p.category || ""] ||= []).push(p);
    // A picked chip shows only its own group, not the item again under its category.
    if (catFilter) return (g[catFilter]?.length ? [[catFilter, g[catFilter]]] : []) as [string, Product[]][];
    return Object.entries(g);
  }, [sellable, query, catFilter, inStockOnly]);
  return (
    <div>
      {industries.length > 0 && <div className="flex items-center gap-2 flex-wrap mb-3"><span className="text-xs text-white/50">{t("pos.industry")}</span>{["", ...industries].map((d) => <button key={d || "all"} onClick={() => setIndustry(d)} className={`rounded-full px-3 py-1 text-xs ${industry === d ? "bg-amber-400 text-black font-bold" : "bg-white/5 text-white/60"}`}>{d || t("pos.all")}</button>)}</div>}
      <div className="sticky top-2 z-20 mb-3 rounded-2xl border border-white/10 bg-[#160f2a]/95 p-2 backdrop-blur">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-white/40" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("pos.searchItemsPh")} aria-label={t("pos.searchItemsPh")}
            className="w-full rounded-xl border border-white/10 bg-black/30 py-3 pl-10 pr-11 text-base text-white placeholder:text-white/35" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label={t("pos.clearSearch")} className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white"><X className="h-5 w-5" /></button>}
        </div>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {chips.map((chip) => (
            <button key={chip.key || "all"} type="button" onClick={() => setCatFilter(chip.key)}
              className={`min-h-[40px] flex-shrink-0 rounded-full px-4 text-sm ${catFilter === chip.key ? "bg-amber-400 font-bold text-black" : "bg-white/5 text-white/70"}`}>{chip.label}</button>
          ))}
          <button type="button" onClick={() => setInStockOnly((v) => !v)} aria-pressed={inStockOnly}
            className={`min-h-[40px] flex-shrink-0 rounded-full px-4 text-sm ${inStockOnly ? "bg-emerald-400 font-bold text-black" : "bg-white/5 text-white/70"}`}>{inStockOnly ? "✓ " : ""}{t("pos.inStockOnly")}</button>
        </div>
      </div>
      {groups.map(([cat, items]) => (
        <div key={cat} className="mb-4">
          <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2 px-1">{cat === HAPPY_GROUP ? `🍹 ${t("pos.happyGroup")}` : cat === RECOMMENDED_GROUP ? `⭐ ${t("pos.recommended")}` : cat === PACKAGES_GROUP ? `📦 ${t("pos.packagesGroup")}` : cat || t("pos.other")}</p>
          {/* 2–3 tiles per row on phones, more on wider screens (inline template:
              the phone-wide grid-cols-* override would make it one huge column). */}
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 112px), 1fr))" }}>
            {items.map((p) => (
              <div key={p.id} className="relative min-w-0">
              <button onClick={() => add(p.id, p.happyNow && p.deal ? p.deal.buy + p.deal.free : 1)} disabled={!p.packageKind && !p.isService && p.stock <= 0} className="min-w-0 rounded-2xl border border-white/10 bg-white/5 text-left active:scale-95 transition-all disabled:opacity-40 relative overflow-hidden">
                {p.imageUrl
                  ? <img src={p.imageUrl} alt="" className="w-full aspect-square object-cover" />
                  : <div className="w-full aspect-square flex items-center justify-center text-2xl bg-white/5">{p.packageKind === "uses" ? "📦" : p.packageKind === "credit" ? "💳" : "🍸"}</div>}
                <div className="p-2">
                  <p className="text-[13px] font-semibold leading-tight line-clamp-2 break-words">{p.recommended && cat !== RECOMMENDED_GROUP ? "⭐ " : ""}{p.name}</p>
                  <p className="text-xs text-amber-300">{rp(Number(p.salePrice ?? p.price))}{p.happyNow && <span className="ml-1 text-[10px] text-pink-300">🍹 {t("pos.happy.now")}{p.deal ? ` ${p.deal.buy}+${p.deal.free}` : ""}</span>}</p>
                  {p.happyNow && p.deal && <p className="mt-0.5 rounded bg-pink-500/20 px-1 py-0.5 text-[10px] font-bold leading-tight text-pink-200">{t("pos.happy.deal", { buy: p.deal.buy, free: p.deal.free, n: p.deal.buy + p.deal.free })}</p>}
                  {!!p.freeDrinkQty && <p className="mt-0.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[10px] font-bold leading-tight text-emerald-200">{t("vn.free.badge", { n: p.freeDrinkQty })}</p>}
                  <p className="text-[10px] text-white/40">{p.isService ? "🛎️" : p.packageKind === "uses" ? t("pos.pkg.tileUses", { n: p.packageUses || 1 }) : p.packageKind === "credit" ? t("pos.pkg.tileCredit", { n: rp(Number(p.packageCredit)) }) : t("pos.stockCount", { n: p.stock })}</p>
                </div>
                {(cart[p.id] || 0) > 0 && <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-amber-400 text-black text-xs font-bold flex items-center justify-center">{cart[p.id]}</span>}
              </button>
              {p.imageUrl && <button type="button" onClick={() => setZoomed({ src: p.imageUrl!, name: p.name })} aria-label={t("vn.order.viewPhoto", { name: p.name })} style={{ minHeight: 0, width: 28, height: 28, padding: 0 }} className="absolute left-1.5 top-1.5 flex items-center justify-center rounded-full bg-black/60 text-white"><ZoomIn className="h-4 w-4" /></button>}
              {/* A whole pack in one tap, under the tile (not over it). Bundles and packages are not sold by the pack. */}
              {p.unitsPerPack > 1 && p.stock >= p.unitsPerPack && !p.bundleItemId && !p.packageKind && <button type="button" onClick={() => add(p.id, p.unitsPerPack)} title={t("pos.packBtnTitle", { n: p.unitsPerPack, price: rp(Number(p.price) * p.unitsPerPack) })} style={{ minHeight: 0, height: 32, padding: "0 8px" }} className="mt-1 w-full rounded-xl bg-amber-400 text-[12px] font-bold text-black">{t("pos.packBtn", { n: p.unitsPerPack })}</button>}
              </div>
            ))}
          </div>
        </div>
      ))}
      {products.length === 0 && <p className="text-center text-white/40 py-6 text-sm">{t("pos.noProductsPicker")}</p>}
      {sellable.length > 0 && shownCount === 0 && menuFilterActive(menuFilter) && (
        <div className="py-8 text-center">
          <p className="text-sm text-white/50">{t("pos.noMatch")}</p>
          <button type="button" onClick={clearFilters} className="mt-3 min-h-[44px] rounded-xl bg-amber-400 px-5 font-bold text-black">{t("pos.clearFilters")}</button>
        </div>
      )}
      {zoomed && <PhotoLightbox src={zoomed.src} name={zoomed.name} onClose={() => setZoomed(null)} />}
      {lines.length > 0 && (
        <div className="sticky bottom-20 z-30 mb-3 rounded-2xl border border-amber-400/30 bg-[#160f2a] p-3 shadow-2xl lg:bottom-2">
          <div className="max-h-40 overflow-y-auto">
          {lines.map(([id, q]) => {
            const p = byId.get(Number(id))!;
            return (
              <div key={id} className="py-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex-1 text-sm">{p.name}</span>
                  <button onClick={() => sub(Number(id))} style={{ width: 32, height: 32 }} className="rounded-full bg-white/15 text-white flex items-center justify-center text-xl leading-none font-bold flex-shrink-0">−</button>
                  <span style={{ minWidth: 20 }} className="text-center text-sm font-bold">{q}</span>
                  <button onClick={() => add(Number(id))} style={{ width: 32, height: 32 }} className="rounded-full bg-white/15 text-white flex items-center justify-center text-xl leading-none font-bold flex-shrink-0">+</button>
                  <span className="w-20 text-right text-sm text-amber-300">{rp(Number(p.salePrice ?? p.price) * q)}</span>
                </div>
                {!!p.freeDrinkQty && <FreeDrinkPicker parentName={p.name} allowance={p.freeDrinkQty * q} options={freeOptionsOf(p)} value={freePicks[p.id] || {}} onChange={(next) => setFreePicks((all) => ({ ...all, [p.id]: next }))} />}
              </div>
            );
          })}
          </div>
          <div className="flex justify-between items-center border-t border-white/10 mt-2 pt-2">
            <button onClick={() => { setCart({}); setFreePicks({}); }} className="text-xs text-red-400 flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> {t("pos.clear")}</button>
            <span className="text-lg font-extrabold text-amber-300">{rp(total)}</span>
          </div>
          <button onClick={commit} disabled={busy} className="w-full py-3 rounded-xl font-bold text-black mt-2 disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{label} · {rp(displayTotal ?? total)}</button>
        </div>
      )}
    </div>
  );
}


// ── Counter item receipts: a new order prints by itself on the counter printer ─────────────────────
// The server hands each new item out once (kitchen/claim), so the counter and the kitchen screen never
// print the same order twice. Only the Windows POS app claims here: it is the one that can print silently,
// a staff phone must never take a docket it cannot print. A failed print is handed back (unclaim) and
// retried, so no order is lost when the printer is off or out of paper.
const COUNTER_AUTO_PRINT_KEY = "rw.pos.counterAutoPrint";
export const ITEM_PRINT_COPIES_KEY = "rw.pos.itemPrintCopies";
function CounterAutoPrint() {
  const { t } = useTranslation();
  const { toast } = useToast();
  // The desktop bridge can appear a moment after the page loads; keep checking until it does, or
  // auto-print stayed off for the whole visit and staff had to press Print themselves.
  const [isDesktop, setIsDesktop] = useState(canPrintSilently);
  useEffect(() => {
    if (isDesktop) return;
    const timer = setInterval(() => { if (canPrintSilently()) setIsDesktop(true); }, 1000);
    return () => clearInterval(timer);
  }, [isDesktop]);
  const [isOn, setIsOn] = useState(() => { try { return localStorage.getItem(COUNTER_AUTO_PRINT_KEY) !== "off"; } catch { return true; } });
  const [copies, setCopies] = useState(() => { try { return cleanPrintCopies(localStorage.getItem(ITEM_PRINT_COPIES_KEY)); } catch { return 2; } });
  const copiesRef = useRef(copies);
  copiesRef.current = copies;
  const [warning, setWarning] = useState(false);
  // Visible proof of what the poll is doing: last check time, waiting items, last print, last error.
  // "ON but nothing prints" must say why on this card, not need a guess.
  const [diag, setDiag] = useState<{ at: number; kind: "waiting" | "printed" | "error"; detail: string } | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [printerIp, setPrinterIp] = useState(DEFAULT_NETWORK_PRINTER_IP);
  const [counterIp, setCounterIp] = useState("");
  const [counterPrinterName, setCounterPrinterName] = useState("");
  const [windowsPrinters, setWindowsPrinters] = useState<Array<{name:string;isDefault?:boolean;status?:number}>>([]);
  const [routingOld, setRoutingOld] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [printerSavedIp, setPrinterSavedIp] = useState("");
  const [printerBusy, setPrinterBusy] = useState(false);
  // The Windows POS app owns the Wi-Fi printer address (ESC/POS :9100); show it here so staff
  // do not need the hidden Ctrl+Shift+S settings window to check or fix it.
  useEffect(() => {
    const desktop = (window as any).rebornDesktop;
    if (!desktop?.getConfig) return;
    setRoutingOld(!(desktop.printerRouting >= 3));
    setAppVersion(String(desktop.appVersion || "old"));
    desktop.getConfig().then((config: any) => {
      const ip = cleanNetworkPrinterIp(config?.wifiPrinterIp || config?.drawerIp) || DEFAULT_NETWORK_PRINTER_IP;
      setPrinterIp(ip);
      const c = cleanNetworkPrinterIp(config?.counterPrinterIp);
      setCounterIp(c === ip ? "" : c);
      setCounterPrinterName(String(config?.printerName || ""));
      if (config?.appVersion) setAppVersion(String(config.appVersion));
      setPrinterSavedIp(ip);
    }).catch(() => {});
    desktop.printers?.().then((list: any) => setWindowsPrinters(Array.isArray(list) ? list : [])).catch(() => {});
  }, [isDesktop]);
  const [lastOrders, setLastOrders] = useState<ClaimedOrder[]>([]);
  const [stockBusy, setStockBusy] = useState(false);
  const busy = useRef(false);
  const failures = useRef(0);
  const retryAt = useRef(0);

  // A confirmed order prints its copies by itself (COPY 1 / COPY 2), no press. If any copy fails,
  // the whole docket is handed back and both copies retry together.
  // Zen split: copy 1 counter printer, copy 2 new Wi-Fi printer. Total 2, never 2+2.
  const printOrder = (order: ClaimedOrder, reprint = false) => printOrderCopies(order, 2, (_o, copy, total) => printKitchen({
    orderNo: order.orderNo, tableNumber: order.tableNumber || undefined, memberName: order.memberName || undefined,
    orderedByName: order.orderedByName || undefined, orderMode: order.orderMode || undefined,
    createdAt: order.addedAt || order.createdAt,
    items: order.items.map((item) => ({ ...item, price: 0, lineTotal: 0 })),
  } as any, t("pos.rc.newOrder"), { reprint, copy, copies: total, target: copy === 1 ? "counter" : "wifi" }));

  useEffect(() => {
    if (!isDesktop || !isOn) return;
    const claimOnce = async (force = false) => {
      // A counter Accept tap forces a claim right now, even inside a printer-failure backoff.
      if (busy.current || (!force && Date.now() < retryAt.current)) return;
      busy.current = true;
      try {
        // A hung request must not kill the poll for the whole visit (busy stuck on, no warning).
        const res = await Promise.race([
          apiRequest("POST", "/api/reborn/kitchen/claim", { station: "all" }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("claim check timed out (15s)")), 15_000)),
        ]);
        const { orders: fresh, waiting } = await res.json() as { orders: ClaimedOrder[]; waiting?: Array<{ status: string; n: number }> };
        const waitingText = (waiting || []).filter((w) => w.n > 0).map((w) => `${w.status} ${w.n}`).join(", ");
        if (!fresh.length) setDiag({ at: Date.now(), kind: "waiting", detail: waitingText });
        if (fresh.length) {
          const run = await printClaimedOrders(fresh, (order) => printOrder(order));
          if (run.printedOrders.length) {
            setLastOrders(run.printedOrders); setWarning(false);
            setDiag({ at: Date.now(), kind: "printed", detail: run.printedOrders.map((o) => `${o.tableNumber || "-"} ${o.orderNo}`).join(", ") });
          }
          if (run.failedItemIds.length) {
            failures.current += 1;
            retryAt.current = Date.now() + printRetryDelayMs(failures.current);
            setWarning(true);
            setDiag({ at: Date.now(), kind: "error", detail: lastPrintError() || "printer refused the job" });
            await apiRequest("POST", "/api/reborn/kitchen/unclaim", { itemIds: run.failedItemIds }).catch(() => {});
          } else failures.current = 0;
        }
      } catch (e: any) {
        // Offline / signed out / server error: show it here, keep trying every round.
        setDiag({ at: Date.now(), kind: "error", detail: shortPrintError(e) });
      } finally { busy.current = false; }
    };
    // Coalesced: an Accept tap during a running claim queues one re-run, never a pile-up.
    const trigger = createCoalescedRunner(claimOnce);
    trigger(); // straight away on open / turn-on
    const timer = setInterval(() => trigger(), 4000); // poll: accepts from a phone/browser print within seconds
    // Counter Accept on this screen prints immediately, no waiting for the poll.
    const onAccept = () => trigger(true);
    window.addEventListener(ACCEPT_PRINT_EVENT, onAccept);
    return () => { clearInterval(timer); window.removeEventListener(ACCEPT_PRINT_EVENT, onAccept); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, isOn]);

  const toggle = (on: boolean) => {
    setIsOn(on);
    try { localStorage.setItem(COUNTER_AUTO_PRINT_KEY, on ? "on" : "off"); } catch { /* choice lasts this visit */ }
  };
  const chooseCopies = (value: number) => {
    const next = cleanPrintCopies(value);
    setCopies(next);
    try { localStorage.setItem(ITEM_PRINT_COPIES_KEY, String(next)); } catch { /* choice lasts this visit */ }
  };
  // One tap proves the printer path itself: if this slip comes out, claim/order state is the issue;
  // if it does not, the error text says what the printer/app answered.
  const saveNetworkPrinter = async (): Promise<string> => {
    const ip = cleanNetworkPrinterIp(printerIp);
    if (!ip) throw new Error(t("pos.counter.printerIpBad"));
    // Non-IP text (e.g. the placeholder typed/saved as a value) means USB main printer: blank.
    const counter = cleanNetworkPrinterIp(counterIp);
    if (counter && counter === ip) throw new Error("Counter and Wi-Fi printer IP must be different");
    const desktop = (window as any).rebornDesktop;
    if (!desktop?.setConfig) throw new Error(t("pos.counter.desktopOnly"));
    await desktop.setConfig({ wifiPrinterIp: ip, drawerIp: ip, counterPrinterIp: counter, printerName: counterPrinterName, directPrint: true, printWidthMm: DEFAULT_NETWORK_PRINTER_WIDTH_MM, mainPrintWidthMm: 48, printLeftMm: 0 });
    setPrinterIp(ip); setCounterIp(counter);
    setPrinterSavedIp(ip);
    chooseCopies(2);
    return ip;
  };
  const savePrinterOnly = async () => {
    setPrinterBusy(true);
    try {
      const ip = await saveNetworkPrinter();
      setWarning(false);
      setDiag({ at: Date.now(), kind: "waiting", detail: networkPrinterLabel(ip) });
      toast({ title: t("pos.counter.printerSaved", { address: networkPrinterLabel(ip) }) });
    } catch (e: any) {
      setWarning(true);
      setDiag({ at: Date.now(), kind: "error", detail: shortPrintError(e) });
    } finally { setPrinterBusy(false); }
  };
  const testPrint = async (target: "counter" | "wifi" = "wifi") => {
    if (!canPrintSilently()) { setDiag({ at: Date.now(), kind: "error", detail: t("pos.counter.desktopOnly") }); return; }
    setTestBusy(true);
    try {
      if ((window as any).rebornDesktop?.setConfig) await saveNetworkPrinter();
      const ok = await printKitchen({ orderNo: "TEST", tableNumber: target === "counter" ? "COUNTER" : "WI-FI", createdAt: new Date().toISOString(), items: [{ id: 0, name: t("pos.counter.testItem"), qty: 1, price: 0, lineTotal: 0 }] } as any, t("pos.counter.testTitle"), { target });
      setDiag({ at: Date.now(), kind: ok ? "printed" : "error", detail: ok ? `${t("pos.counter.testOk")} → ${lastPrintDestination()}` : (lastPrintError() || "printer refused the job") });
      if (!ok) setWarning(true);
    } catch (e: any) {
      setWarning(true);
      setDiag({ at: Date.now(), kind: "error", detail: shortPrintError(e) });
    } finally { setTestBusy(false); }
  };
  // End of day: per item only in today / out today / left.
  const printStock = async () => {
    setStockBusy(true);
    try {
      const data = await (await apiRequest("GET", "/api/reborn/pos/stock-day")).json();
      if (!(await printStockDay(data.day, data.rows || []))) toast({ title: t("pos.counter.stockFailed"), variant: "destructive" });
    } catch (e: any) {
      toast({ title: t("pos.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" });
    } finally { setStockBusy(false); }
  };

  return (
    <div className="mb-3 rounded-2xl border border-white/10 bg-white/5 p-3">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={isOn} disabled={!isDesktop} onChange={(e) => toggle(e.target.checked)} />
        {t("pos.counter.autoPrint")}
      </label>
      <p className="mt-1 text-[11px] text-white/45">{isDesktop ? t("pos.counter.autoPrintHint") : t("pos.counter.desktopOnly")}</p>
      <a href="https://github.com/ZENSEE1314/rebornwavegroup/releases/download/pos-desktop-latest/RebornPOS-Setup.exe" target="_blank" rel="noreferrer" className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 py-3 text-sm font-extrabold text-black">
        <Download className="h-4 w-4" /> Install / Update POS app
      </a>
      <p className="mt-1 text-center text-[11px] text-white/45">Counter PC: click above to install/update, then close the old POS app fully and reopen it. Printer settings stay.</p>
      {isDesktop && (
        <p className={`mt-2 rounded-xl border px-3 py-2 text-xs font-semibold ${isOn ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-100" : "border-amber-400/40 bg-amber-500/10 text-amber-100"}`}>
          {isOn ? t("pos.counter.onStatus", { n: copies }) : t("pos.counter.offStatus")}
        </p>
      )}
      <p className="mt-2 text-xs font-semibold text-white/70">Counter printer 1 copy + new Wi-Fi printer 1 copy</p>
      {isDesktop && (
        <div className="mt-2 rounded-xl border border-white/10 bg-black/30 p-2.5">
          {routingOld && <p className="mb-2 rounded-lg border border-red-400/40 bg-red-500/10 px-2 py-1.5 text-xs font-bold text-red-100">Old POS app v{appVersion}: bills blocked (would go to Wi-Fi). Click Install / Update POS app above (v1.3.10), close old app fully, reopen. Card must show v1.3.10.</p>}
          {!routingOld && <p className="mb-2 text-[11px] font-semibold text-emerald-200/80">POS app v{appVersion || "1.3.8"} · bills = counter only · Wi-Fi fallback blocked{lastPrintDestination() ? ` · last print: ${lastPrintDestination()}` : ""}</p>}
          <div className="mb-2 rounded-xl border border-emerald-400/30 bg-emerald-500/5 p-2.5">
          <p className="mb-1 text-sm font-bold text-emerald-100">1 · Main printer — counter</p>
          <p className="mb-2 text-[11px] text-white/55">Bills print here only + order copy 1. Narrow front paper (58mm, 48mm print width), clean raw print like kitchen. Choose USB main printer.</p>
          <label className="mb-2 block text-xs font-semibold text-white/70">
            Main printer for bills (USB, not kitchen Wi-Fi)
            <select value={counterPrinterName} onChange={(e) => { const v = e.target.value; setCounterPrinterName(v); (window as any).rebornDesktop?.setConfig?.({ printerName: v }).catch(() => {}); }} className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white">
              <option value="">Auto (best USB counter printer, never Wi-Fi)</option>
              {counterPrinterName && !windowsPrinters.some((pr) => pr.name === counterPrinterName) && <option value={counterPrinterName}>{counterPrinterName} (saved, NOT in Windows — will auto-pick)</option>}
              {windowsPrinters.map((pr) => { const bad = /pdf|xps|onenote|fax|hf-?lpt230|lpt230|192\.168\.1\.(108|79)/i.test(pr.name); return <option key={pr.name} value={pr.name} disabled={bad}>{pr.name}{pr.isDefault ? " (Windows default)" : ""}{bad ? " — Wi-Fi/virtual, not for bills" : ""}</option>; })}
            </select>
          </label>
          <p className="mb-2 text-[11px] text-white/50">Windows printers: {windowsPrinters.length ? windowsPrinters.map((pr) => `${pr.name}${pr.isDefault ? " (default)" : ""}${pr.status ? ` [status ${pr.status}${(pr.status & 1) ? " PAUSED" : ""}${(pr.status & 128) ? " OFFLINE" : ""}${(pr.status & 16) ? " PAPER OUT" : ""}${(pr.status & 8) ? " PAPER JAM" : ""}]` : ""}`).join(" · ") : "none seen — main printer self-test OK means check USB cable + Windows Printers queue (not paused/offline)"}</p>
          <label className="mb-2 block text-xs font-semibold text-white/70">
            Main printer IP (leave blank for USB above)
            <input value={counterIp} onChange={(e) => setCounterIp(e.target.value)} inputMode="decimal" autoComplete="off" spellCheck={false}
              className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 font-mono text-sm text-white" placeholder="Leave blank for USB" />
          </label>
          <button type="button" disabled={testBusy} onClick={() => void testPrint("counter")} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400/20 px-3 py-2 text-xs font-bold text-emerald-100 disabled:opacity-50"><Printer className="h-3.5 w-3.5" /> Test main printer</button>
          </div>
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-2.5">
          <p className="mb-1 text-sm font-bold text-amber-100">2 · Kitchen printer — Wi-Fi</p>
          <p className="mb-2 text-[11px] text-white/55">Order copy 2 only. Kitchen 80mm paper (72mm print width). Bills never print here.</p>
          <label className="block text-xs font-semibold text-white/70">
            Kitchen Wi-Fi printer IP (ESC/POS port 9100)
            <span className="mt-1 flex gap-2">
              <input value={printerIp} onChange={(e) => setPrinterIp(e.target.value)} inputMode="decimal" autoComplete="off" spellCheck={false}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 font-mono text-sm text-white" placeholder={DEFAULT_NETWORK_PRINTER_IP} />
              <button type="button" disabled={printerBusy || testBusy} onClick={() => void savePrinterOnly()}
                className="shrink-0 rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-50">
                {t("pos.counter.printerSave")}
              </button>
            </span>
          </label>
          <p className="mt-1.5 text-[11px] text-white/45">
            {printerSavedIp
              ? t("pos.counter.printerReady", { address: networkPrinterLabel(printerSavedIp) })
              : t("pos.counter.printerHint", { address: networkPrinterLabel(printerIp) })}
          </p>
          <button type="button" disabled={testBusy} onClick={() => void testPrint("wifi")} className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-amber-400/20 px-3 py-2 text-xs font-bold text-amber-100 disabled:opacity-50"><Printer className="h-3.5 w-3.5" /> Test kitchen printer</button>
          </div>
        </div>
      )}
      {isDesktop && warning && <p className="mt-2 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-100">{t("pos.counter.printFailed")}</p>}
      {isDesktop && diag && (
        <p className={`mt-2 rounded-xl border px-3 py-2 text-xs ${diag.kind === "error" ? "border-red-400/40 bg-red-500/10 text-red-100" : "border-white/10 bg-black/30 text-white/60"}`}>
          {diag.kind === "printed" ? t("pos.counter.diagPrinted", { time: new Date(diag.at).toLocaleTimeString(), detail: diag.detail })
            : diag.kind === "error" ? t("pos.counter.diagError", { time: new Date(diag.at).toLocaleTimeString(), detail: diag.detail })
            : t("pos.counter.diagWaiting", { time: new Date(diag.at).toLocaleTimeString(), detail: diag.detail || "0" })}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {lastOrders.length > 0 && (
          <button type="button" onClick={() => { void (async () => { for (const order of lastOrders) await printOrder(order, true); })(); }} className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white/80">
            <Printer className="h-3.5 w-3.5" /> {t("pos.counter.reprintLast")}
          </button>
        )}
        <button type="button" disabled={stockBusy} onClick={() => void printStock()} className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white/80 disabled:opacity-50">
          <Printer className="h-3.5 w-3.5" /> {t("pos.counter.stockDay")}
        </button>
      </div>
    </div>
  );
}

// ── Tables: running tabs + new-order alerts ─────────────────────────────────
// Not paid at closing time: who owes it, then the bill is kept open on account (table freed), printed for them, and stays in the POS until it is paid.
function OnAccountBox({ order, printable, onDone }: { order: Order; printable: Order; onDone: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [customer, setCustomer] = useState(order.memberName || "");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const keep = useMutation({
    mutationFn: (andPrint: boolean) => post(`/api/reborn/pos/orders/${order.id}/on-account`, { customer, phone, note }).then((d) => ({ d, andPrint })),
    onSuccess: ({ d, andPrint }) => {
      toast({ title: d.message });
      if (andPrint) printOnAccountBill(printable, savedReceiptMeta(), { customer: d.customer, phone: d.phone, day: d.day });
      qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] });
      onDone();
    },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const input = "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
  if (!isOpen) return <button type="button" onClick={() => setIsOpen(true)} className="mb-2 w-full rounded-xl border border-amber-400/40 bg-amber-400/10 py-2.5 text-sm font-semibold text-amber-200">{t("pos.acct.keep")}</button>;
  return (
    <div className="mb-2 space-y-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3">
      <p className="text-sm font-bold text-amber-200">{t("pos.acct.keep")}</p>
      <p className="text-[11px] text-white/50">{t("pos.acct.hint")}</p>
      <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder={t("pos.acct.customer")} aria-label={t("pos.acct.customer")} className={input} />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("pos.acct.phone")} aria-label={t("pos.acct.phone")} type="tel" className={input} />
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("pos.acct.note")} aria-label={t("pos.acct.note")} className={input} />
      <div className="flex gap-2">
        <button type="button" onClick={() => keep.mutate(true)} disabled={!customer.trim() || keep.isPending} className="min-h-[44px] flex-1 rounded-lg bg-amber-300 px-3 text-sm font-bold text-black disabled:opacity-40">{t("pos.acct.savePrint")}</button>
        <button type="button" onClick={() => keep.mutate(false)} disabled={!customer.trim() || keep.isPending} className="min-h-[44px] rounded-lg bg-white/10 px-3 text-sm disabled:opacity-40">{t("pos.acct.saveOnly")}</button>
        <button type="button" onClick={() => setIsOpen(false)} className="min-h-[44px] rounded-lg bg-white/5 px-3 text-sm text-white/60">{t("pos.fee.cancel")}</button>
      </div>
    </div>
  );
}

function TablesTab() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [openId, setOpenId] = useState<number | null>(null);
  const [table, setTable] = useState("");
  const [code, setCode] = useState("");
  const [sales, setSales] = useState("");
  const seen = useRef<Set<number> | null>(null);
  const { t } = useTranslation();
  const { data: orders = [] } = useQuery<Order[]>({
    queryKey: ["/api/reborn/pos/orders"],
    queryFn: () => apiRequest("GET", "/api/reborn/pos/orders?status=open").then((r) => r.json()),
    refetchInterval: 8000,
  });

  // Alert staff when a new app order arrives so they can prepare it.
  useEffect(() => {
    if (seen.current === null) { seen.current = new Set(orders.map((o) => o.id)); return; }
    for (const o of orders) {
      if (!seen.current.has(o.id)) {
        seen.current.add(o.id);
        if (o.source === "app") { beep(); toast({ title: t("pos.newOrderTitle"), description: t("pos.newOrderDesc", { table: o.tableNumber || "—", member: o.memberName || t("pos.memberFallback"), total: rp(Number(o.total)) }) }); }
      }
    }
  }, [orders, toast]);
  const normal = orders.filter((o) => !o.onAccount);
  const unpaid = orders.filter((o) => o.onAccount); // not paid yet, kept on account
  const appCount = normal.filter((o) => o.source === "app").length;

  const openTicket = useMutation({
    mutationFn: () => post("/api/reborn/pos/orders", { tableNumber: table, memberCode: code || undefined, salesStaffId: sales || undefined }),
    onSuccess: (d) => { toast({ title: d.message }); setTable(""); setCode(""); setSales(""); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] }); setOpenId(d.order.id); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });

  const active = orders.find((o) => o.id === openId);
  if (openId && active) return <TicketDetail order={active} onBack={() => setOpenId(null)} />;

  return (
    <div className="lg:grid lg:grid-cols-[340px_1fr] lg:gap-6">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3 mb-4 lg:mb-0 h-fit">
        <p className="font-bold mb-2 text-sm">{t("pos.openNew")}</p>
        <input value={table} onChange={(e) => setTable(e.target.value)} placeholder={t("pos.tableNumber")} className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm mb-2" />
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("pos.memberLookup")} className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm mb-2" />
        <div className="mb-2"><SalesPicker value={sales} onChange={setSales} /></div>
        <button onClick={() => openTicket.mutate()} disabled={!table.trim() || openTicket.isPending} className="w-full py-2.5 rounded-xl font-bold text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{t("pos.openTicket")}</button>
      </div>
      <div>
        <p className="text-xs text-white/40 px-1 mb-2 flex items-center gap-2">{t("pos.openTickets")} {appCount > 0 && <span className="inline-flex items-center gap-1 text-amber-300"><Bell className="w-3 h-3" /> {t("pos.appOrders", { n: appCount })}</span>}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {normal.map((o) => (
            <button key={o.id} onClick={() => setOpenId(o.id)} className={`rounded-2xl border p-3 text-left active:scale-95 transition-all ${o.source === "app" ? "border-amber-400/50 bg-amber-400/10" : "border-white/10 bg-white/5"}`}>
              <p className="font-extrabold flex items-center gap-1">{t("pos.table", { n: o.tableNumber || "—" })}{o.source === "app" && <span className="text-[9px] font-bold text-amber-300 bg-amber-400/20 px-1 rounded">{t("pos.newBadge")}</span>}</p>
              <p className="text-xs text-white/50 truncate">{o.memberName || t("pos.walkIn")}</p>
              {o.salesStaffName && <p className="text-[10px] text-white/40 truncate">{t("pos.salesLabel", { name: o.salesStaffName })}</p>}
              <p className="text-amber-300 font-bold mt-1">{rp(Number(o.total))}</p>
            </button>
          ))}
        </div>
        {normal.length === 0 && unpaid.length === 0 && <p className="text-center text-white/40 py-8 text-sm">{t("pos.noOpenTickets")}</p>}
        {unpaid.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 flex items-center gap-2 px-1 text-xs font-bold text-amber-200">{t("pos.acct.listTitle", { n: unpaid.length })} · {rp(unpaid.reduce((sum, o) => sum + Number(o.total), 0))}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {unpaid.map((o) => (
                <button key={o.id} onClick={() => setOpenId(o.id)} className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3 text-left active:scale-95 transition-all">
                  <p className="font-extrabold">{o.onAccountCustomer || o.memberName || o.orderNo}</p>
                  <p className="truncate text-xs text-white/50">{[o.onAccountPhone, o.onAccountDay ? t("pos.acct.sinceDay", { d: o.onAccountDay }) : "", o.tableNumber ? t("pos.table", { n: o.tableNumber }) : ""].filter(Boolean).join(" · ")}</p>
                  {o.onAccountNote && <p className="truncate text-[11px] text-white/40">{o.onAccountNote}</p>}
                  <p className="mt-1 font-bold text-amber-300">{rp(Number(o.total))}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const emptyBottle = () => ({ enabled: false, isOwn: false, type: "beer", name: "", quantity: 1, photoUrl: "", note: "" });
const isDrink = (category = "", name = "") => /drink|beverage|beer|lager|ale|wine|whisky|whiskey|spirit|vodka|gin|rum|tequila|cocktail|bottle/i.test(`${category} ${name}`);
const BUNDLE_PREFIX = /^\s*\d+\s*x\s*/i; // "12 x Bintang ..." is a bundle of the plain drink
const OTHER_DRINK = "__other__";
/** The drinks sold in the POS by plain name (bundle sizes dropped, each name once), sorted. */
const drinkNamesOf = (items: Array<{ name: string; packageKind?: string | null; isService?: boolean | null }>) => {
  const byKey = new Map<string, string>();
  for (const item of items) {
    if (item.packageKind || item.isService) continue;
    const name = item.name.replace(BUNDLE_PREFIX, "").trim();
    if (name && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  }
  return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
};
const bottleType = (category = "", name = "") => /whisky|whiskey|spirit|vodka|gin|rum/i.test(`${category} ${name}`) ? "whisky" : /wine/i.test(`${category} ${name}`) ? "wine" : /beer|lager|ale/i.test(`${category} ${name}`) ? "beer" : "other";
// onAddCorkage: puts a corkage service (a product marked as a service) on the bill being paid, once per bottle kept; the bill total changes before it is charged.
function KeepBottleCheckout({ value, onChange, hasMember, drinkOptions = [], onAddCorkage }: { value: any; onChange: (value: any) => void; hasMember: boolean; drinkOptions?: Array<{ name: string; category?: string; productId?: number | null; qty?: number }>; onAddCorkage?: (service: Product, quantity: number) => void }) {
  const { t } = useTranslation();
  const { data: allProducts = [] } = useProducts();
  const services = allProducts.filter((p) => p.isService && Number(p.salePrice ?? p.price) > 0);
  const [corkageId, setCorkageId] = useState("");
  const input = "w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
  // A bundle on the bill ("12 x HEINEKEN") is offered as the single beer inside it, with all its bottles counted: 2 bundles of 12 = 24 bottles that can be kept.
  const byId = new Map(allProducts.map((p) => [p.id, p]));
  const counted = new Map<string, { name: string; category?: string; bottles: number }>();
  for (const x of drinkOptions) {
    const product = x.productId ? byId.get(x.productId) : undefined;
    const base = product?.bundleItemId ? byId.get(product.bundleItemId) : undefined;
    const inBundle = product?.bundleItemId ? Math.max(1, Number(product.bundleQty) || 1) : 1; // bottles in one bundle (even when the single item itself is not in the POS list)
    const name = base?.name || (inBundle > 1 ? x.name.replace(/^\s*\d+\s*x\s*/i, "") : x.name);
    const bottles = Math.max(1, Number(x.qty) || 1) * inBundle;
    const known = counted.get(name);
    counted.set(name, { name, category: (base || product)?.category ?? x.category, bottles: (known?.bottles || 0) + bottles });
  }
  const unique = Array.from(counted.values());
  const chosen = value.isOwn ? undefined : unique.find((x) => x.name === value.name);
  const maxBottles = chosen?.bottles;
  const availableTypes = value.isOwn ? ["beer", "wine", "whisky", "other"] : Array.from(new Set(unique.map((x)=>bottleType(x.category,x.name))));
  const filtered = unique.filter((x)=>bottleType(x.category,x.name)===value.type);
  useEffect(() => {
    if (!value.enabled || availableTypes.length === 0 || availableTypes.includes(value.type)) return;
    onChange({ ...value, type: availableTypes[0], name: "", photoUrl: "" });
  }, [value.enabled, value.type, availableTypes.join("|")]);
  return <div className="mb-2 rounded-xl border border-white/10 bg-black/20 p-3">
    <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })}/><Wine className="h-4 w-4 text-amber-300"/> {t("pos.keep.checkbox")}</label>
    {value.enabled && <div className="mt-3 space-y-2">
      {!hasMember && <p className="rounded-lg bg-red-500/10 p-2 text-xs text-red-200">{t("pos.keep.needMember")}</p>}
      <div className="grid grid-cols-[1fr_80px] gap-2"><select className={input} value={value.type} onChange={(e)=>onChange({...value,type:e.target.value,name:"",photoUrl:""})}>{availableTypes.map((type)=><option key={type} value={type}>{t(`pos.bottleType.${type}`)}</option>)}</select><input className={input} type="number" min={1} max={maxBottles} value={value.quantity} onChange={(e)=>onChange({...value,quantity:Math.min(maxBottles || Infinity, Math.max(1, Number(e.target.value) || 1))})}/></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!value.isOwn} onChange={(e) => onChange({ ...value, isOwn: e.target.checked, name: "", photoUrl: "" })} /> {t("pos.ownBottle")}</label>
      {value.isOwn
        ? <input className={input} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder={t("pos.ownBottleName")} />
        :       <select className={input} value={value.name} onChange={(e)=>onChange({...value,name:e.target.value})}>
          <option value="">{t("pos.keep.selectFromOrder", { type: t(`pos.bottleType.${value.type}`) })}</option>
          {filtered.map((x)=><option key={x.name} value={x.name}>{x.name} ({t("pos.keep.onBill", { n: String(x.bottles) })})</option>)}
        </select>}
      {maxBottles ? <p className="text-[11px] text-amber-200/90">{t("pos.keep.maxNote", { n: String(maxBottles) })}</p> : null}
      <div className="rounded-xl border border-white/10 p-2.5">
        <p className="mb-1.5 text-xs text-white/50">🛎️ {t("pos.corkage.title")}</p>
        {services.length === 0 ? <p className="text-[11px] text-amber-200">{t("pos.corkage.noService")}</p> : (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select className={input} value={corkageId} onChange={(e) => setCorkageId(e.target.value)}>
              <option value="">{t("pos.corkage.none")}</option>
              {services.map((p) => <option key={p.id} value={p.id}>{p.name} · {rp(Number(p.salePrice ?? p.price))}</option>)}
            </select>
            {onAddCorkage && <button type="button" disabled={!corkageId} onClick={() => { const service = services.find((p) => String(p.id) === corkageId); if (service) { onAddCorkage(service, Math.max(1, Math.floor(Number(value.quantity) || 1))); setCorkageId(""); } }} className="rounded-xl bg-amber-400 px-3 text-xs font-bold text-black disabled:opacity-40">{t("pos.corkage.addToBill", { n: String(Math.max(1, Math.floor(Number(value.quantity) || 1))) })}</button>}
          </div>
        )}
        {!onAddCorkage && services.length > 0 && <p className="mt-1.5 text-[11px] text-white/40">{t("pos.corkage.pickAbove")}</p>}
      </div>
      {!value.isOwn && drinkOptions.length === 0 && <p className="text-xs text-amber-200">{t("pos.keep.addDrinkFirst")}</p>}
      {(value.type === "wine" || value.type === "whisky") && <div><p className="mb-1 text-xs text-white/50">{t("pos.keep.photoLevel")}</p><ImageUpload value={value.photoUrl} onChange={(photoUrl)=>onChange({...value,photoUrl})} label={t("pos.keep.uploadBottlePhoto")} /></div>}
      <input className={input} value={value.note} onChange={(e)=>onChange({...value,note:e.target.value})} placeholder={t("pos.noteOptional")}/>
    </div>}
  </div>;
}

function TicketDetail({ order, onBack }: { order: Order; onBack: () => void }) {
  useBringWorkAreaIntoView();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [pay, setPay] = useState<"cash" | "card" | "credits" | "split">("cash");
  const [creditBal, setCreditBal] = useState<number | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [split, setSplit] = useState<SplitForm>(EMPTY_SPLIT);
  const [receiptResult, setReceiptResult] = useState<any>(null);
  const { t } = useTranslation();
  const { data: products = [] } = useProducts();
  const productById = useMemo(() => new Map(products.map((p)=>[p.id,p])), [products]);
  const orderDrinks = (order.items || []).filter((item:any)=>!OFF_BILL.includes(item.status)).map((item:any)=>({ name:item.name, category:productById.get(item.productId)?.category || "", productId:item.productId, qty:item.qty })).filter((item:any)=>isDrink(item.category,item.name));
  const [code, setCode] = useState("");
  const { sales, setSales, commission, setCommission } = useSavedCommission(order.id, (order as any).salesStaffId);
  const [discount, setDiscount] = useState(Number((order as any).discount) || 0);
  const [discPct, setDiscPct] = useState("");
  const [discReason, setDiscReason] = useState((order as any).discountReason || "");
  const [orderMode, setOrderMode] = useState<"dine_in" | "take_away">((order.orderMode as any) || "dine_in");
  const [keepBottle, setKeepBottle] = useState(emptyBottle);
  const [topCash, setTopCash] = useState(""); // paid on top of the bill and kept as the member's RP credits
  const [topCredit, setTopCredit] = useState(""); // spending credit given with it (full-price items only)
  const topCashN = Math.max(0, Number(topCash) || 0);
  const topCreditN = Math.max(0, Number(topCredit) || 0);
  const hasTop = topCashN > 0 || topCreditN > 0;
  const { data: topUpPackages = [] } = useTopUpPackages();
  const [atCost, setAtCost] = useState(emptyAtCost);
  const { data: staffList = [] } = useStaff();
  const [useCredit, setUseCredit] = useState(false);
  const { data: posSettings } = usePosSettings();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] });
  const addItems = useMutation({
    mutationFn: (items: any[]) => postWithRetry(`/api/reborn/pos/orders/${order.id}/items`, { items }),
    onSuccess: () => { toast({ title: t("pos.addedToTicket") }); invalidate(); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const tagMember = useMutation({
    mutationFn: (picked?: string) => post(`/api/reborn/pos/orders/${order.id}/member`, { memberCode: picked ?? code }),
    onSuccess: (d) => { toast({ title: d.message }); setCode(""); invalidate(); },
    onError: (e: any) => toast({ title: t("pos.notFound"), description: e.message, variant: "destructive" }),
  });
  const payNow = useMutation({
    mutationFn: () => post(`/api/reborn/pos/orders/${order.id}/pay`, { paymentMethod: pay === "split" ? "cash" : pay, payments: pay === "split" ? splitPayments(split, payable) : undefined, paymentReference: paymentReference.trim() || undefined, cashReceived: pay === "cash" ? Number(cashReceived) : undefined, salesStaffId: sales || undefined, discount, orderMode, keepBottle, usePackageCredit: useCredit, topUp: hasTop ? { cash: topCashN, credit: topCreditN } : undefined, commission: commissionToSend(commission), staffPrice: atCostToSend(atCost), removeAppDiscount: removeAppDiscount || undefined }),
    onSuccess: async (d) => {
      if (pay === "cash") { const ok = await openCashDrawer(); if (!ok && drawerConfigured()) toast({ title: t("pos.drawerNotOpened"), description: t("pos.checkDrawerSetup") }); }
      if (d.receipt?.autoPrint && d.order) printReceipt(d.order, d.receipt || {});
      if (d.order?.id && !d.queued) void printClaimQrs(d.order.id, d.order.orderNo).then(() => printEggQr(d.order.id, d.order.orderNo, { auto: true }));
      publishScreen({ type: "thanks", total: payable });
      writeSavedCommission(order.id, null); toast({ title: t("pos.paid"), description: d.message }); setReceiptResult(d);
    },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const cancel = useMutation({
    mutationFn: () => post(`/api/reborn/pos/orders/${order.id}/cancel`),
    onSuccess: (d) => { toast({ title: d.message }); invalidate(); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); onBack(); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  // Accept / reject / served shows on the ticket the moment it is tapped (the button it was
  // tapped on is gone, so it cannot be tapped twice); the server's answer follows, and a
  // failed save puts the ticket back as it was.
  const commissionStaff = useMutation({
    mutationFn: (v: { id: number; staffId: string; percent?: number | null }) => post(`/api/reborn/pos/items/${v.id}/commission-staff`, { staffId: v.staffId, percent: v.percent }),
    // The pick shows at once (a slow line made it look unsaved, and an old answer could put the person back); a failed save restores it.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: OPEN_TICKETS, exact: true });
      const ticketsBefore = qc.getQueryData<any[]>(OPEN_TICKETS);
      qc.setQueryData<any[]>(OPEN_TICKETS, (list = []) => list.map((ticket: any) => ({ ...ticket, items: (ticket.items || []).map((line: any) => line.id !== v.id ? line : { ...line, commissionStaffId: v.staffId || null, commissionPercent: v.staffId && v.percent != null ? String(v.percent) : null }) })));
      return { ticketsBefore };
    },
    onError: (e: any, _v, context) => {
      if (context?.ticketsBefore) qc.setQueryData(OPEN_TICKETS, context.ticketsBefore);
      toast({ title: t("pos.failed"), description: e.message, variant: "destructive" });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: OPEN_TICKETS, exact: true }),
  });
  const itemStatus = useMutation({
    mutationFn: (v: { id: number; status: string; reason?: string }) => post(`/api/reborn/pos/items/${v.id}/status`, { status: v.status, reason: v.reason }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: OPEN_TICKETS, exact: true });
      const ticketsBefore = qc.getQueryData<Order[]>(OPEN_TICKETS);
      qc.setQueryData<Order[]>(OPEN_TICKETS, (tickets) => tickets?.map((ticket) => ticket.id !== order.id ? ticket : {
        ...ticket,
        items: (ticket.items || []).map((item: any) => item.id === v.id ? { ...item, status: v.status, rejectReason: v.reason ?? item.rejectReason } : item),
      }));
      return { ticketsBefore };
    },
    onSuccess: (d: any, v) => {
      toast({ title: d.message });
      // Accept by counter = print the item receipt now (2 copies, claim keeps it exactly once).
      if (shouldPrintOnItemStatus(v.status)) window.dispatchEvent(new Event(ACCEPT_PRINT_EVENT));
    },
    onError: (e: any, _v, context) => {
      if (context?.ticketsBefore) qc.setQueryData(OPEN_TICKETS, context.ticketsBefore);
      toast({ title: t("pos.failed"), description: e.message, variant: "destructive" });
    },
    onSettled: () => { invalidate(); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
  });
  // Print ONE item's receipt from its row: server claims it (+ free-drink lines) so auto-print
  // will not repeat it; an already-printed item prints marked REPRINT. Copies follow the
  // counter auto-print setting. A failed first print is handed back for auto-print retry.
  const [printingItemId, setPrintingItemId] = useState<number | null>(null);
  const printItem = async (it: any) => {
    setPrintingItemId(it.id);
    try {
      const d = await post(`/api/reborn/pos/items/${it.id}/print`);
      const ok = await printOrderCopies(d.order, 2, (_o, copy, total) => printKitchen({
        orderNo: d.order.orderNo, tableNumber: d.order.tableNumber || undefined, memberName: d.order.memberName || undefined,
        orderedByName: d.order.orderedByName || undefined, orderMode: d.order.orderMode || undefined,
        createdAt: d.order.addedAt || d.order.createdAt,
        items: d.order.items.map((item: any) => ({ ...item, price: 0, lineTotal: 0 })),
      } as any, t("pos.rc.newOrder"), { reprint: !!d.reprint, copy, copies: total, target: copy === 1 ? "counter" : "wifi" }));
      if (ok) toast({ title: t("pos.item.printed") });
      else {
        if (!d.reprint) await post("/api/reborn/kitchen/unclaim", { itemIds: d.itemIds }).catch(() => {});
        toast({ title: t("pos.item.printFailed", { e: lastPrintError() || "printer refused" }), variant: "destructive" });
      }
    } catch (e: any) { toast({ title: t("pos.item.printFailed", { e: shortPrintError(e) }), variant: "destructive" }); }
    finally { setPrintingItemId(null); }
  };
  const [ask, setAsk] = useState<{ kind: "remove" | "lose"; item: any } | null>(null);
  const [lineEdit, setLineEdit] = useState<any>(null);
  // Removing or losing a line shows at once (the bill and the total follow); the server's answer then confirms it, or the line comes back.
  const itemEdit = useMutation({
    mutationFn: (v: { id: number; op: string; body?: any }) => post(`/api/reborn/pos/items/${v.id}/${v.op}`, v.body || {}),
    onMutate: async (v) => {
      if (v.op !== "remove" && v.op !== "lose") return undefined;
      await qc.cancelQueries({ queryKey: OPEN_TICKETS });
      const ticketsBefore = qc.getQueryData<any[]>(OPEN_TICKETS);
      qc.setQueryData<any[]>(OPEN_TICKETS, (list = []) => list.map((ticket: any) => {
        if (!(ticket.items || []).some((item: any) => item.id === v.id)) return ticket;
        const items = (ticket.items || []).flatMap((item: any) => {
          if (item.id !== v.id) return [item];
          if (v.op === "lose") return [{ ...item, status: "lost", rejectReason: v.body?.reason || item.rejectReason }];
          return item.source === "app" ? [{ ...item, status: "rejected", rejectReason: v.body?.reason || "Removed by staff" }] : [];
        });
        const total = items.filter((item: any) => !OFF_BILL.includes(item.status)).reduce((sum: number, item: any) => sum + Number(item.lineTotal), 0);
        return { ...ticket, items, subtotal: String(total), total: String(total) };
      }));
      return { ticketsBefore };
    },
    onSuccess: (d: any) => { toast({ title: d.message }); invalidate(); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any, _v, context) => {
      if (context?.ticketsBefore) qc.setQueryData(OPEN_TICKETS, context.ticketsBefore);
      toast({ title: t("pos.failed"), description: e.message, variant: "destructive" });
    },
  });
  const renameTable = useMutation({
    mutationFn: (tableNumber: string) => post(`/api/reborn/pos/orders/${order.id}/table`, { tableNumber }),
    onSuccess: (d: any) => { toast({ title: d.message }); invalidate(); }, onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const setBillDiscount = useMutation({
    mutationFn: (v: { amount?: number; percent?: number; reason?: string }) => post(`/api/reborn/pos/orders/${order.id}/discount`, v),
    onSuccess: (d: any) => { toast({ title: d.message }); setDiscount(d.amount ?? 0); setDiscPct(""); invalidate(); }, onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const mergeInto = useMutation({
    mutationFn: (intoId: number) => post(`/api/reborn/pos/orders/${order.id}/merge`, { intoId }),
    onSuccess: (d: any) => { toast({ title: d.message }); invalidate(); onBack(); }, onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const { data: openTickets = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/orders"], queryFn: () => apiRequest("GET", "/api/reborn/pos/orders?status=open").then((r) => r.json()) });
  const subtotal = Number(order.subtotal ?? order.total);
  // The server's quote adds the member's perk and package credit (lib: server/memberPackages.ts).
  const [ratesVersion, setRatesVersion] = useState(0);
  const setBillRates = useMutation({
    mutationFn: (rates: { taxPercent: number; serviceFeePercent: number }) => post(`/api/reborn/pos/orders/${order.id}/rates`, rates),
    onSuccess: () => { setRatesVersion((n) => n + 1); invalidate(); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const [removeAppDiscount, setRemoveAppDiscount] = useState(!!order.appDiscountRemoved);
  const saveAppDiscount = useMutation({
    mutationFn: (removed: boolean) => post(`/api/reborn/pos/orders/${order.id}/app-discount`, { removed }),
    onSuccess: (d: any) => { setRemoveAppDiscount(!!d.removed); invalidate(); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  // Card-to-cash exchange (main admin): the cash we hand over is added to what the customer pays by card; it is not a sale.
  const isMainAdmin = useAdminRole() === "admin";
  const extraMoney = Number(order.extraMoney) || 0;
  const [extraInput, setExtraInput] = useState(extraMoney ? String(extraMoney) : "");
  const saveExtraMoney = useMutation({
    mutationFn: (amount: number) => post(`/api/reborn/pos/orders/${order.id}/extra-money`, { amount }),
    onSuccess: (d: any) => { setExtraInput(d.amount ? String(d.amount) : ""); if (d.amount) setPay("card"); invalidate(); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  useEffect(() => { if (extraMoney > 0) setPay("card"); }, [extraMoney]);
  const quote = useQuote({ ticketId: order.id, discount, usePackageCredit: useCredit, staffPrice: atCostToSend(atCost), removeAppDiscount: removeAppDiscount || undefined, v: `${order.total}:${(order.items || []).length}:${order.memberCode || ""}:${ratesVersion}` }, true);
  const due = quoteTotals(quote, billTotals(subtotal, discount, posSettings));
  const total = due.total;
  const payable = due.payable + extraMoney + topCashN;
  useMirrorBill({
    table: order.tableNumber || undefined,
    member: order.memberName || undefined,
    lines: (order.items || []).filter((item: any) => !OFF_BILL.includes(item.status)).map((item: any) => ({ name: item.name, qty: Number(item.qty), total: Number(item.lineTotal) })),
    subtotal, discount: Math.max(0, subtotal - due.taxable), serviceFee: due.serviceFee, tax: due.tax, total: payable,
  });
  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1 text-white/60 text-sm mb-3"><ChevronLeft className="w-4 h-4" /> {t("pos.allTables")}</button>
      <div id={WORK_AREA_ID} className={TWO_PANES + " scroll-mt-20"}>
        <div className={`order-2 lg:order-1 ${PANE_SCROLL}`}>
          <p className="text-xs text-white/40 px-1 mb-2">{t("pos.addItems")}</p>
          <ProductPicker label={t("pos.addToTicket")} busy={addItems.isPending} onCommit={(items) => addItems.mutateAsync(items)} />
        </div>
        <div className={`order-1 lg:order-2 ${PANE_SCROLL}`}>
          <div className="rounded-2xl border border-amber-400/30 bg-white/5 p-4 mb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xl font-extrabold flex items-center gap-2">{t("pos.table", { n: order.tableNumber || "—" })}
                  <button onClick={() => { const tn = prompt(t("pos.promptChangeTable"), order.tableNumber || ""); if (tn && tn.trim()) renameTable.mutate(tn.trim()); }} title={t("pos.changeTableTitle")} aria-label={t("pos.changeTableTitle")} className="text-white/40 hover:text-white text-xs">✏️</button>
                </p>
                <p className="text-xs text-white/50">{order.orderNo} · {order.memberName || t("pos.noMember")}</p>
              </div>
              <span className="text-xl font-extrabold text-amber-300">{rp(total)}</span>
            </div>
            {order.items && order.items.length > 0 && (
              <div className="mt-3 border-t border-white/10 pt-2 text-sm text-white/70 max-h-72 overflow-y-auto space-y-1.5">
                {order.items.map((it: any) => (
                  <div key={it.id} className={`${it.status === "rejected" ? "opacity-50" : ""}`}>
                    <div className="flex justify-between py-0.5">
                      <span className={it.status === "rejected" ? "line-through" : ""}>{it.qty}× {it.name}{it.addedByName && <span className="block text-[10px] font-normal text-white/40">{t("pos.item.by", { n: it.addedByName, time: it.addedAt ? new Date(it.addedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "" })}</span>}
                        {it.status === "pending" && <span className="ml-1 text-[10px] text-amber-300 bg-amber-400/20 px-1 rounded">{t("pos.newBadge")}</span>}
                        {it.status === "served" && <span className="ml-1 text-[10px] text-emerald-300">{t("pos.item.served")}{it.servedByName ? ` · ${it.servedByName}` : ""}</span>}
                        {it.status === "rejected" && <span className="ml-1 text-[10px] text-red-300">✕ {it.rejectReason}</span>}
                        {it.status === "lost" && <span className="ml-1 text-[10px] text-orange-300">⚠ {t("pos.item.lostTag")}: {it.rejectReason}</span>}
                      </span>
                      <span>{rp(Number(it.lineTotal))}</span>
                    </div>
                    {it.status === "pending" && (
                      <div className="flex gap-1.5 pb-1">
                        <button onClick={() => itemStatus.mutate({ id: it.id, status: "accepted" })} className="px-2 py-1 rounded-md text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">{t("pos.item.accept")}</button>
                        <button onClick={() => { const reason = prompt(t("pos.item.rejectPrompt"), t("pos.item.rejectDefault")) || t("pos.item.unavailable"); itemStatus.mutate({ id: it.id, status: "rejected", reason }); }} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-red-500/15 text-red-200 border border-red-400/40">{t("pos.item.reject")}</button>
                      </div>
                    )}
                    {!OFF_BILL.includes(it.status) && (
                      <div className="flex flex-wrap gap-1.5 pb-1">
                        {it.status === "ready" && <><span className="ml-1 text-[10px] text-pink-300">{t("pos.item.ready")}{it.readyByName ? ` · ${t("pos.item.by2", { n: it.readyByName })}` : ""}</span> <button onClick={() => itemStatus.mutate({ id: it.id, status: "served" })} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-500 text-black">{t("pos.item.collected")}</button></>}
                        {it.status === "accepted" && <button onClick={() => itemStatus.mutate({ id: it.id, status: "served" })} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-white/10 text-white/70">{t("pos.item.markServed")}</button>}
                        <button onClick={() => void printItem(it)} disabled={printingItemId === it.id} className="px-2 py-1 rounded-md text-[11px] font-bold bg-amber-400/20 text-amber-200 border border-amber-400/40 disabled:opacity-50">{t("pos.item.print")}</button>
                        <button onClick={() => setLineEdit(it)} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-white/10 text-white/60">{t("pos.line.edit")}</button>
                        <button onClick={() => { const tn = prompt(t("pos.item.movePrompt", { name: it.name }), ""); if (tn && tn.trim()) itemEdit.mutate({ id: it.id, op: "move", body: { tableNumber: tn.trim() } }); }} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-white/10 text-white/60">{t("pos.item.move")}</button>
                        <button onClick={() => setAsk({ kind: "remove", item: it })} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-red-500/15 text-red-200">{t("pos.item.remove")}</button>
                        {it.status !== "pending" && <button onClick={() => setAsk({ kind: "lose", item: it })} className="px-2 py-1 rounded-md text-[11px] font-semibold bg-orange-500/15 text-orange-200">{t("pos.item.lose")}</button>}
                      </div>
                    )}
                    {!OFF_BILL.includes(it.status) && (() => {
                      const product = products.find((p) => p.id === it.productId);
                      const eligible = eligibleStaffOf(product?.staffCommissionStaffIds);
                      const defaultPercent = product?.staffCommissionKind === "percent" ? Number(product.staffCommissionValue) || 0 : 0;
                      return <LineCommissionPick staffId={it.commissionStaffId || ""} percent={it.commissionPercent == null ? null : Number(it.commissionPercent)} defaultPercent={defaultPercent} people={staffList.filter((person) => canEarn(eligible, person.id))} onSave={(staffId, percent) => commissionStaff.mutate({ id: it.id, staffId, percent })} />;
                    })()}
                    {!OFF_BILL.includes(it.status) && it.qty > 1 && <LineCommissionSplit itemId={it.id} qty={it.qty} saved={it.commissionSplit} people={staffList} invalidateKey={OPEN_TICKETS} />}
                  </div>
                ))}
              </div>
            )}
            {!order.memberName && (
              <div className="flex gap-2 mt-3">
                <MemberSearchBox value={code} onChange={setCode} onPick={(m) => tagMember.mutate(m.code || m.card || m.email || m.id)} placeholder={t("pos.tagMember")} className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
                <button onClick={() => tagMember.mutate(undefined)} disabled={!code.trim() || tagMember.isPending} className="px-4 rounded-xl bg-white/10 disabled:opacity-50"><UserCheck className="w-4 h-4" /></button>
              </div>
            )}
          </div>
          {/* Merge this bill into another open table */}
          {openTickets.filter((tk: any) => tk.id !== order.id).length > 0 && (
            <div className="flex gap-2 mb-3">
              <select id={`merge-${order.id}`} className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm">
                <option value="">{t("pos.mergeInto")}</option>
                {openTickets.filter((tk: any) => tk.id !== order.id).map((tk: any) => <option key={tk.id} value={tk.id}>{t("pos.table", { n: tk.tableNumber || "—" })} ({rp(Number(tk.total))})</option>)}
              </select>
              <button onClick={() => { const el = document.getElementById(`merge-${order.id}`) as HTMLSelectElement; const into = Number(el?.value); if (into && confirm(t("pos.mergeConfirm"))) mergeInto.mutate(into); }} className="px-4 rounded-xl bg-white/10 text-sm font-semibold">{t("pos.merge")}</button>
            </div>
          )}
          <button onClick={() => void (async () => { const front = await printKitchen({ ...order }, undefined, { copy: 1, copies: 2, target: "counter" }); const frontErr = lastPrintError(); const kitchen = await printKitchen({ ...order }, undefined, { copy: 2, copies: 2, target: "wifi" }); const kitchenErr = lastPrintError(); toast(front && kitchen ? { title: "Kitchen ticket sent: front 1 + kitchen 1 — check paper" } : { title: `Kitchen ticket: front ${front ? "sent" : "FAILED"} · kitchen ${kitchen ? "sent" : "FAILED"}`, description: [front ? "" : `Front: ${frontErr || "no answer"}`, kitchen ? "" : `Kitchen: ${kitchenErr || "no answer"}`].filter(Boolean).join(" · "), variant: "destructive" }); })()} className="w-full py-2.5 rounded-xl bg-white/10 border border-white/10 text-sm font-semibold mb-3 flex items-center justify-center gap-2"><Printer className="w-4 h-4" /> {t("pos.printKitchen")} (front 1 + kitchen 1)</button>
          <div className="rounded-2xl border border-white/10 bg-[#160f2a] p-3">
            <p className="font-bold text-sm mb-2">{t("pos.takePayment", { amount: rp(total) })}</p>
            <div className="grid grid-cols-2 gap-2 mb-2">
              {(["dine_in", "take_away"] as const).map((m) => (
                <button key={m} onClick={() => setOrderMode(m)} className={`py-2 rounded-xl border font-semibold text-xs ${orderMode === m ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/60"}`}>{t(`pos.mode.${m}`)}</button>
              ))}
            </div>
            <CommissionPayer sales={sales} onSales={setSales} value={commission} onChange={setCommission} base={due.taxable} />
            {extraMoney <= 0 && pay !== "credits" && (
              <div className="rounded-xl border border-white/10 bg-black/20 p-2 mb-2">
                <p className="text-xs text-white/50 mb-1">{t("pos.topup.title")}{order.memberName ? <span className="text-amber-300"> · {order.memberName}</span> : ""}</p>
                {!order.memberId && (
                  <div className="mb-2 flex gap-2">
                    <MemberSearchBox value={code} onChange={setCode} onPick={(m) => tagMember.mutate(m.code || m.card || m.email || m.id)} placeholder={t("pos.topup.tagFirst")} className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
                    <button onClick={() => tagMember.mutate(undefined)} disabled={!code.trim() || tagMember.isPending} className="px-4 rounded-xl bg-white/10 disabled:opacity-50"><UserCheck className="w-4 h-4" /></button>
                  </div>
                )}
                {topUpPackages.map((item) => {
                  const isPicked = topCashN === item.paid && topCreditN === item.bonus;
                  return (
                    <button key={`${item.paid}+${item.bonus}`} type="button" aria-pressed={isPicked} disabled={!order.memberId} onClick={() => { setTopCash(isPicked ? "" : String(item.paid)); setTopCredit(isPicked ? "" : String(item.bonus)); }} className={`mb-2 w-full rounded-xl border px-3 py-2.5 text-left text-sm font-semibold disabled:opacity-40 ${isPicked ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/80"}`}>
                      🎁 {t("pos.rc.promoPackage", { paid: rp(item.paid), bonus: rp(item.bonus) })}
                    </button>
                  );
                })}
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-white/60">{t("pos.topup.cash")}<input type="number" min={0} value={topCash} disabled={!order.memberId} onChange={(e) => setTopCash(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
                  <label className="block text-xs text-white/60">{t("pos.topup.credit")}<input type="number" min={0} value={topCredit} disabled={!order.memberId} onChange={(e) => setTopCredit(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>
                </div>
                {hasTop && <p className="mt-1 text-[11px] font-bold text-emerald-300">{t("pos.topup.total", { n: rp(payable) })}</p>}
                <p className="mt-1 text-[10px] text-white/40">{t("pos.topup.hint")}</p>
              </div>
            )}
            <div className="rounded-xl border border-white/10 bg-black/20 p-2 mb-2">
              <p className="text-xs text-white/50 mb-1">{t("pos.discount")} {(order as any).discountReason ? <span className="text-amber-300">· {(order as any).discountReason}</span> : ""}</p>
              <div className="flex gap-2 mb-2">
                <input type="number" min={0} value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))} placeholder={t("pos.rpAmount")} className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
                <input type="number" min={0} max={100} value={discPct} onChange={(e) => setDiscPct(e.target.value)} placeholder="%" className="w-16 px-2 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
              </div>
              <input value={discReason} onChange={(e) => setDiscReason(e.target.value)} placeholder={t("pos.reasonOptional")} className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm mb-2" />
              <button onClick={() => setBillDiscount.mutate(discPct ? { percent: Number(discPct), reason: discReason } : { amount: discount, reason: discReason })} className="w-full py-2 rounded-xl bg-white/10 text-sm font-semibold">{t("pos.applyDiscount")}</button>
            </div>
            <div className="grid gap-2 mb-2" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
              {(["cash", "card", "credits", "split"] as const).map((m) => (
                <button key={m} onClick={() => setPay(m)} disabled={extraMoney > 0 && m !== "card"} className={`py-2.5 rounded-xl border font-semibold text-sm capitalize disabled:opacity-30 ${pay === m ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/60"}`}>{t(`pos.pay.${m}`)}</button>
              ))}
            </div>
            {isMainAdmin && (
              <div className="rounded-xl border border-white/10 bg-black/20 p-2 mb-2">
                <p className="text-xs text-white/50 mb-1">{t("pos.extra.title")}</p>
                <div className="flex gap-2">
                  <input type="number" min={0} value={extraInput} onChange={(e) => setExtraInput(e.target.value)} placeholder={t("pos.rpAmount")} className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
                  <button type="button" onClick={() => saveExtraMoney.mutate(Number(extraInput) || 0)} disabled={saveExtraMoney.isPending} className="px-4 rounded-xl bg-white/10 text-sm font-semibold">{t("pos.extra.save")}</button>
                </div>
                <p className="text-[11px] text-white/40 mt-1">{t("pos.extra.hint")}</p>
              </div>
            )}
            {extraMoney > 0 && <div className="mb-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-2 text-sm"><div className="flex justify-between"><span>{t("pos.extra.line")}</span><span>+ {rp(extraMoney)}</span></div><div className="flex justify-between font-bold"><span>{t("pos.extra.cardTotal")}</span><span>{rp(payable)}</span></div></div>}
            {payable > 0 && pay === "split" && <SplitPayBox due={payable} memberCode={order.memberCode} form={split} onChange={setSplit} onBalance={setCreditBal} />}
            <MemberWallet code={order.memberCode} quote={quote} useCredit={useCredit} onUseCredit={setUseCredit} ticketId={order.id} />
            <BillSummary due={due} settings={posSettings} onRates={(rates) => setBillRates.mutate(rates)} appRemoved={removeAppDiscount} onToggleApp={() => saveAppDiscount.mutate(!removeAppDiscount)} />
            {payable > 0 && pay === "credits" && <CreditsLine code={order.memberCode} total={payable} onBalance={setCreditBal} />}
            {payable > 0 && pay === "card" && <label className="mb-2 block text-xs text-white/60">{t("pos.cardRef")}<input value={paymentReference} onChange={(e)=>setPaymentReference(e.target.value)} placeholder={t("pos.cardRefRequired")} className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>}
            {payable > 0 && pay === "cash" && <div className="mb-2 grid grid-cols-2 gap-2"><label className="block text-xs text-white/60">{t("pos.cashReceived")}<input type="number" min={payable} value={cashReceived} onChange={(e)=>setCashReceived(e.target.value)} placeholder={String(payable)} className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label><div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3"><p className="text-[11px] text-white/50">{t("pos.change")}</p><p className="font-extrabold text-emerald-300">{rp(Math.max(0,Number(cashReceived||0)-payable))}</p></div></div>}
            <AtCostBox value={atCost} onChange={setAtCost} />
            {order.onAccount ? (
              <div className="mb-2 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm">
                <p className="font-bold text-amber-200">{t("pos.acct.banner", { who: order.onAccountCustomer || "—", d: order.onAccountDay || "" })}</p>
                <p className="text-[11px] text-white/50">{t("pos.acct.payHint")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => printOnAccountBill({ ...order, subtotal, discount: Math.max(0, subtotal - due.taxable), serviceFee: due.serviceFee, tax: due.tax, total: due.total, items: (order.items || []).filter((item: any) => !OFF_BILL.includes(item.status)) } as any, savedReceiptMeta(), { customer: order.onAccountCustomer || "", phone: order.onAccountPhone || "", day: order.onAccountDay || "" })} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("pos.acct.printAgain")}</button>
                  <button type="button" onClick={() => post(`/api/reborn/pos/orders/${order.id}/on-account/clear`).then((d) => { toast({ title: d.message }); invalidate(); onBack(); }).catch((e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }))} className="min-h-[40px] rounded-lg bg-white/5 px-3 text-xs text-white/60">{t("pos.acct.undo")}</button>
                </div>
              </div>
            ) : (
              <OnAccountBox order={order} onDone={onBack} printable={{ ...order, subtotal, discount: Math.max(0, subtotal - due.taxable), serviceFee: due.serviceFee, tax: due.tax, total: due.total, items: (order.items || []).filter((item: any) => !OFF_BILL.includes(item.status)) } as any} />
            )}
            <button onClick={() => void (async () => { const ok = await printBill({ ...order, subtotal, discount: Math.max(0, subtotal - due.taxable), serviceFee: due.serviceFee, tax: due.tax, total: due.total, packageCreditUsed: due.creditUse, extraMoney, items: (order.items || []).filter((item: any) => !OFF_BILL.includes(item.status)) } as any, savedReceiptMeta()); toast(ok ? { title: `Bill sent to front printer (${lastPrintDestination()}) — check paper` } : { title: "Bill FAILED at front printer", description: lastPrintError() || "printer refused the job", variant: "destructive" }); })()} className="w-full py-2.5 rounded-xl mb-2 text-sm font-semibold bg-white/10 border border-white/10">🧾 {t("pos.bill.print")}</button>
            <KeepBottleCheckout value={keepBottle} onChange={setKeepBottle} hasMember={!!order.memberName} drinkOptions={orderDrinks} onAddCorkage={(service, quantity) => addItems.mutate([{ productId: service.id, name: service.name, price: Number(service.salePrice ?? service.price), qty: quantity }])}/>
            <button onClick={() => payNow.mutate()} disabled={payNow.isPending || (total <= 0 && extraMoney <= 0 && topCashN <= 0) || (quote?.hasPackages && !order.memberCode) || (payable > 0 && ((pay === "cash" && Number(cashReceived) < payable) || (pay === "credits" && (creditBal === null || creditBal < payable)) || (pay === "split" && !isSplitReady(split, payable, creditBal)))) || (keepBottle.enabled && (!keepBottle.name || ((keepBottle.type === "wine" || keepBottle.type === "whisky") && !keepBottle.photoUrl)))} className="w-full py-3 rounded-xl font-bold text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{payable > 0 ? t("pos.chargeAmount", { amount: rp(payable), method: t(`pos.pay.${pay}`) }) : t("pos.pkg.payAllCredit", { amount: rp(total) })}</button>
            <button onClick={() => { if (confirm(t("pos.cancelConfirm"))) cancel.mutate(); }} disabled={cancel.isPending} className="w-full py-2.5 rounded-xl text-red-300 text-sm mt-2 border border-red-400/30 bg-red-500/10">{t("pos.cancelTicket")}</button>
          </div>
        </div>
      </div>
      {receiptResult && createPortal(<ReceiptPreview order={receiptResult.order} meta={receiptResult.receipt} bottle={receiptResult.bottle} onDone={()=>{setReceiptResult(null);invalidate();onBack();}} />, document.body)}
      {lineEdit && <LineEditDialog item={lineEdit} onCancel={() => setLineEdit(null)} onSave={(body) => { itemEdit.mutate({ id: lineEdit.id, op: "edit", body }); setLineEdit(null); }} />}
      {ask && <ReasonDialog
        title={t(ask.kind === "lose" ? "pos.item.loseTitle" : "pos.item.removeTitle", { name: ask.item.name })}
        hint={ask.kind === "lose" ? t("pos.item.loseHint") : undefined}
        confirmLabel={t(ask.kind === "lose" ? "pos.item.lose" : "pos.item.remove")}
        isDanger
        onCancel={() => setAsk(null)}
        staffOptions={ask.kind === "lose" ? staffList.map((person) => ({ id: person.id, name: person.name })) : undefined}
        needsPin={ask.kind === "remove"}
        onConfirm={(reason, chargeStaffId, pin) => { itemEdit.mutate({ id: ask.item.id, op: ask.kind, body: { reason, chargeStaffId, pin } }); setAsk(null); }} />}
    </div>
  );
}

// ── Quick sale ──────────────────────────────────────────────────────────────
function QuickSaleTab() {
  useBringWorkAreaIntoView();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [member, setMember] = useState<any>(null);
  const [pay, setPay] = useState<"cash" | "card" | "credits" | "split">("cash");
  const [paymentReference, setPaymentReference] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [split, setSplit] = useState<SplitForm>(EMPTY_SPLIT);
  const [receiptResult, setReceiptResult] = useState<any>(null);
  const [cartItems, setCartItems] = useState<any[]>([]);
  const { t } = useTranslation();
  const [sales, setSales] = useState("");
  const [discount, setDiscount] = useState(0);
  const [orderMode, setOrderMode] = useState<"dine_in" | "take_away">("dine_in");
  const [keepBottle, setKeepBottle] = useState(emptyBottle);
  const [useCredit, setUseCredit] = useState(false);
  const { data: posSettings } = usePosSettings();
  const [commission, setCommission] = useState(emptyCommission);
  const [atCost, setAtCost] = useState(emptyAtCost);
  const [quickCreditBal, setQuickCreditBal] = useState<number | null>(null);
  const [feeRates, setFeeRates] = useState<{ taxPercent: number; serviceFeePercent: number } | null>(null); // this sale's own tax / service fee, when the admin allows it
  const cartSubtotal = cartItems.reduce((sum,item)=>sum+Number(item.price)*Number(item.qty),0);
  const quote = useQuote({ items: cartItems.map((x) => ({ productId: x.id, price: Number(x.price), qty: x.qty })), memberCode: member?.code || "", discount, usePackageCredit: useCredit, staffPrice: atCostToSend(atCost), rates: feeRates || undefined }, cartItems.length > 0);
  const due = quoteTotals(cartItems.length ? quote : null, billTotals(cartSubtotal, discount, feeRates ? { ...posSettings, ...feeRates } : posSettings));
  const payable = due.payable;
  useMirrorBill(cartItems.length ? {
    member: member?.name || undefined,
    lines: cartItems.map((item: any) => ({ name: item.name, qty: Number(item.qty), total: Number(item.price) * Number(item.qty) })),
    subtotal: cartSubtotal, discount: Math.max(0, cartSubtotal - due.taxable), serviceFee: due.serviceFee, tax: due.tax, total: payable,
  } : null);
  const lookup = useMutation({
    mutationFn: (picked?: string) => apiRequest("GET", `/api/reborn/pos/member/${encodeURIComponent((picked ?? code).trim())}`).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }) => { if (ok) { setMember(d); toast({ title: t("pos.memberFound"), description: d.name }); } else toast({ title: t("pos.notFound"), description: d.message, variant: "destructive" }); },
  });
  const { isOffline } = useOfflineSales();
  const sell = useMutation({
    mutationFn: async (items: any[]) => {
      const outcome = await submitSale({ memberCode: member?.code || undefined, paymentMethod: pay === "split" ? "cash" : pay, payments: pay === "split" ? splitPayments(split, payable) : undefined, paymentReference: paymentReference.trim() || undefined, cashReceived: pay === "cash" ? Number(cashReceived) : undefined, salesStaffId: sales || undefined, discount, orderMode, keepBottle, items, usePackageCredit: useCredit, commission: commissionToSend(commission), staffPrice: atCostToSend(atCost), rates: feeRates || undefined }, { label: t("pos.offline.items", { n: items.length }), total: payable });
      if (!outcome.queued) return outcome.data;
      // Saved on this device: a receipt is made from the numbers on the screen (the server prices it again when it is sent).
      const cashIn = Number(cashReceived) || 0;
      const order = { id: 0, orderNo: `OFFLINE-${outcome.sale.offlineId.slice(0, 6).toUpperCase()}`, orderMode, subtotal: cartSubtotal, discount, serviceFee: due.serviceFee, tax: due.tax, total: due.total, paymentMethod: pay, paymentReference: paymentReference.trim() || undefined, cashReceived: cashIn, changeGiven: pay === "cash" ? Math.max(0, cashIn - due.total) : 0, paidAt: outcome.sale.at, ...commissionPreview(commission, due.taxable),
        items: items.flatMap((it: any) => [{ name: it.name, qty: it.qty, price: Number(it.price), lineTotal: Number(it.price) * Number(it.qty) },
          ...((it.freeChoices || []) as any[]).map((c) => ({ name: `${cartItems.find((x: any) => x.id === c.productId)?.name || "Free drink"} (free)`, qty: c.qty, price: 0, lineTotal: 0, isFree: true }))]) };
      return { queued: true, order, receipt: savedReceiptMeta(), message: t("pos.offline.savedToast") };
    },
    onSuccess: async (d) => {
      publishScreen({ type: "thanks", total: payable });
      if (pay === "cash") await openCashDrawer();
      if (d.receipt?.autoPrint && d.order) printReceipt(d.order, d.receipt || {});
      if (d.order?.id && !d.queued) void printClaimQrs(d.order.id, d.order.orderNo).then(() => printEggQr(d.order.id, d.order.orderNo, { auto: true }));
      toast({ title: t("pos.saleComplete"), description: d.message }); setReceiptResult(d); setMember(null); setCode(""); setDiscount(0); setUseCredit(false); setFeeRates(null); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/packages"] }); setPaymentReference(""); setCashReceived(""); setKeepBottle(emptyBottle()); setCommission(emptyCommission()); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] });
    },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div id={WORK_AREA_ID} className={TWO_PANES_QUICK + " scroll-mt-20"}>
      <div className={`order-2 lg:order-1 ${PANE_SCROLL}`}>
        <ProductPicker label={payable > 0 || !cartItems.length ? t("pos.chargeMethod", { method: t(`pos.pay.${pay}`) }) : t("pos.pkg.payAllCredit", { amount: rp(due.total) })} displayTotal={payable} busy={sell.isPending || (quote?.hasPackages && !member) || (payable > 0 && ((pay === "credits" && (!member || Number(member.credits || 0) < payable)) || (pay === "cash" && Number(cashReceived) < payable) || (pay === "split" && !isSplitReady(split, payable, quickCreditBal)))) || (keepBottle.enabled && (!keepBottle.name || ((keepBottle.type === "wine" || keepBottle.type === "whisky") && !keepBottle.photoUrl)))} onCartChange={setCartItems} onCommit={(items) => sell.mutate(items)} />
      </div>
      <div className={`order-1 lg:order-2 mb-3 lg:mb-0 space-y-3 ${PANE_SCROLL}`}>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
          {member ? (
            <div className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-emerald-400" />
              <div className="flex-1"><p className="font-semibold text-sm">{member.name}</p><p className="text-xs text-white/50">{member.code} · {t("pos.points", { n: member.loyaltyPoints })}</p></div>
              <button onClick={() => setMember(null)} aria-label={t("pos.removeMember")} className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <div className="flex gap-2">
              <MemberSearchBox value={code} onChange={setCode} onPick={(m) => lookup.mutate(m.code || m.card || m.email || m.id)} placeholder={t("pos.memberLookup")} className="px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm" />
              <button onClick={() => lookup.mutate(undefined)} aria-label={t("pos.findMember")} disabled={!code.trim() || lookup.isPending} className="px-4 rounded-xl bg-white/10 disabled:opacity-50"><Search className="w-4 h-4" /></button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(["dine_in", "take_away"] as const).map((m) => (
            <button key={m} onClick={() => setOrderMode(m)} className={`py-2 rounded-xl border font-semibold text-xs ${orderMode === m ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/60"}`}>{t(`pos.mode.${m}`)}</button>
          ))}
        </div>
        <CommissionPayer sales={sales} onSales={setSales} value={commission} onChange={setCommission} base={due.taxable} />
        <label className="text-xs text-white/50 block">{t("pos.discountRp")}<input type="number" min={0} value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))} className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" /></label>
        <MemberWallet code={member?.code} quote={cartItems.length ? quote : null} useCredit={useCredit} onUseCredit={setUseCredit} />
        {cartSubtotal>0&&<BillSummary due={due} settings={posSettings} onRates={setFeeRates} />}
        <AtCostBox value={atCost} onChange={setAtCost} />
        <KeepBottleCheckout value={keepBottle} onChange={setKeepBottle} hasMember={!!member} drinkOptions={cartItems.filter((x)=>isDrink(x.category,x.name)).map((x)=>({name:x.name,category:x.category,productId:x.id,qty:x.qty}))}/>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${isOffline ? 2 : 4}, minmax(0, 1fr))` }}>
          {(["cash", "card", "credits", "split"] as const).filter((m) => (m !== "credits" && m !== "split") || !isOffline).map((m) => (
            <button key={m} onClick={() => setPay(m)} className={`py-2.5 rounded-xl border font-semibold text-sm capitalize ${pay === m ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/60"}`}>{t(`pos.pay.${m}`)}</button>
          ))}
        </div>
        {payable > 0 && pay === "credits" && <CreditsLine code={member?.code} total={payable} onBalance={() => {}} />}
        {payable > 0 && pay === "split" && <SplitPayBox due={payable} memberCode={member?.code} form={split} onChange={setSplit} onBalance={setQuickCreditBal} />}
        {pay === "card" && <label className="block text-xs text-white/60">{t("pos.cardRef")}<input value={paymentReference} onChange={(e)=>setPaymentReference(e.target.value)} placeholder={t("pos.cardRefRequired")} className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label>}
        {pay === "cash" && <div className="grid grid-cols-2 gap-2"><label className="block text-xs text-white/60">{t("pos.cashReceived")}<input type="number" min={0} value={cashReceived} onChange={(e)=>setCashReceived(e.target.value)} placeholder={t("pos.required")} className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white" /></label><div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3"><p className="text-[11px] text-white/50">{t("pos.change")}</p><p className="font-extrabold text-emerald-300">{rp(Math.max(0,Number(cashReceived||0)-payable))}</p></div></div>}
        <p className="text-[11px] text-white/40 text-center">{t("pos.receiptNote")}</p>
      </div>
      {receiptResult && createPortal(<ReceiptPreview order={receiptResult.order} meta={receiptResult.receipt} bottle={receiptResult.bottle} onDone={()=>setReceiptResult(null)} />, document.body)}
    </div>
  );
}

const COLLECTED_METHODS = ["cash", "card", "credits", "package"] as const;
type CollectedMethod = (typeof COLLECTED_METHODS)[number];

// What each way of paying brought in; a split bill counts each part where it was paid.
function collectedByMethod(paid: any[]): Record<CollectedMethod, number> {
  const sum: Record<CollectedMethod, number> = { cash: 0, card: 0, credits: 0, package: 0 };
  for (const o of paid) {
    if (o.paymentMethod === "split") { for (const part of readSplit(o.paymentSplit)) sum[part.method] += part.amount; continue; }
    const method: CollectedMethod = o.paymentMethod in sum ? o.paymentMethod : "cash";
    sum[method] += Number(o.total);
  }
  return sum;
}

// ── Stock ─────────────────────────────────────────────────────────────────
// Today's paid bills with same-day refund (before the POS day is closed).
function SalesTodayTab({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { t, language } = useTranslation();
  const [day, setDay] = useState(() => businessDayOf(new Date()));
  const [wholeMonth, setWholeMonth] = useState(false); // any past day or month can be opened: the server sends only that day / month, not just the newest bills
  const scope = wholeMonth ? `month=${day.slice(0, 7)}` : `day=${day}`;
  const { data: orders = [], isLoading } = useQuery<Order[]>({ queryKey: ["/api/reborn/pos/orders", "paid", scope], queryFn: () => apiRequest("GET", `/api/reborn/pos/orders?status=paid&${scope}`).then((r) => r.json()) });
  const { data: refunded = [] } = useQuery<Order[]>({ queryKey: ["/api/reborn/pos/orders", "refunded", scope], queryFn: () => apiRequest("GET", `/api/reborn/pos/orders?status=refunded&${scope}`).then((r) => r.json()) });
  const [openBillId, setOpenBillId] = useState<number | null>(null);
  const isToday = (o: any) => { const billDay = businessDayOf(o.paidAt || o.createdAt || Date.now()); return wholeMonth ? billDay.slice(0, 7) === day.slice(0, 7) : billDay === day; };
  const paidToday = orders.filter(isToday);
  const refundedToday = refunded.filter(isToday);
  const all = [...paidToday, ...refundedToday].sort((a: any, b: any) => new Date(b.paidAt || b.createdAt).getTime() - new Date(a.paidAt || a.createdAt).getTime());
  const totalSales = paidToday.reduce((s, o) => s + Number(o.total), 0);
  const totalRefunded = refundedToday.reduce((s, o) => s + Number(o.total), 0);
  const totalCommission = paidToday.reduce((s, o: any) => s + Number(o.commissionAmount || 0) + Number(o.bringerAmount || 0), 0);
  const salesNoFeeTax = paidToday.reduce((s, o: any) => s + Number(o.subtotal ?? o.total) - Number(o.discount || 0), 0);
  const collected = collectedByMethod(paidToday);
  const refund = useMutation({
    mutationFn: (v: { id: number; reason: string }) => apiRequest("POST", `/api/reborn/pos/orders/${v.id}/refund`, { reason: v.reason }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { if (!ok) { toast({ title: t("pos.cannotRefund"), description: d.message, variant: "destructive" }); return; } toast({ title: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const doRefund = (o: any) => { const reason = prompt(t("pos.refundPrompt", { orderNo: o.orderNo, total: rp(Number(o.total)) }), t("pos.refundDefault")); if (reason && reason.trim()) refund.mutate({ id: o.id, reason: reason.trim() }); };
  return (
    <div className="max-w-2xl space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3"><p className="text-[11px] text-white/45">{t("pos.todaysSales")}</p><p className="text-lg font-extrabold text-emerald-300">{rp(totalSales)}</p></div>
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3"><p className="text-[11px] text-white/45">{t("pos.bills")}</p><p className="text-lg font-extrabold">{paidToday.length}</p></div>
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3"><p className="text-[11px] text-white/45">{t("pos.refunded")}</p><p className="text-lg font-extrabold text-red-300">{rp(totalRefunded)}</p></div>
      </div>
      <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
        <p className="text-[11px] text-white/45 mb-1.5">{t("pos.sales.collectedBy")}</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {COLLECTED_METHODS.filter((m) => m === "cash" || m === "card" || collected[m] > 0).map((m) => (
            <div key={m} className="flex justify-between gap-2 text-sm"><span className="text-white/70">{t(`pos.pay.${m}`)}</span><b>{rp(collected[m])}</b></div>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-white/60">{t("pos.sales.day")}<input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white" /></label>
      <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" checked={wholeMonth} onChange={(e) => setWholeMonth(e.target.checked)} />{t("pos.sales.wholeMonth")}</label>
      {totalCommission > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3"><p className="text-[11px] text-white/45">{t("pos.rc.commissionBase")}</p><p className="text-lg font-extrabold">{rp(salesNoFeeTax)}</p></div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3"><p className="text-[11px] text-white/45">{t("pos.rc.commission")}</p><p className="text-lg font-extrabold text-amber-300">{rp(totalCommission)}</p></div>
        </div>
      )}
      <p className="text-[11px] text-white/40">{t(isAdmin ? "pos.refundInfo" : "pos.refundAdminOnly")}</p>
      {isLoading && <p className="text-sm text-white/40">{t("pos.loading")}</p>}
      {!isLoading && all.length === 0 && <p className="text-sm text-white/40 py-8 text-center">{t("pos.noSalesToday")}</p>}
      {all.map((o: any) => {
        const isRef = o.status === "refunded";
        const items = (o.items || []).filter((it: any) => !OFF_BILL.includes(it.status));
        return (
          <div key={o.id} className={`rounded-2xl border p-3 ${isRef ? "border-red-400/30 bg-red-500/5" : "border-white/10 bg-white/5"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-sm">{o.orderNo}{o.tableNumber ? ` · ${t("pos.table", { n: o.tableNumber })}` : ""}{isRef && <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-200">{t("pos.refunded")}</span>}</p>
                <p className="text-[11px] text-white/45">{new Date(o.paidAt || o.createdAt).toLocaleTimeString(localeTag(language), { hour: "numeric", minute: "2-digit" })} · {tOr(t, `pos.pay.${o.paymentMethod || "cash"}`, o.paymentMethod || "cash")}{o.salesStaffName ? ` · ${o.salesStaffName}` : ""}{o.memberName ? ` · ${o.memberName}` : ""}</p>
                <p className="text-[11px] text-white/40 truncate">{items.map((it: any) => `${it.qty}× ${it.name}`).join(", ")}</p>
                <button type="button" onClick={() => setOpenBillId(openBillId === o.id ? null : o.id)} className="mt-1 min-h-0 p-0 text-left text-[11px] font-bold text-cyan-200">{openBillId === o.id ? "▲ " + t("pos.sales.hideDetails") : "▼ " + t("pos.sales.details")}</button>
                {Number(o.commissionAmount) > 0 && <p className="text-[11px] text-amber-200/80">💼 {t("pos.rc.commission")}{o.commissionLabel ? ` ${o.commissionLabel}` : ""}{o.commissionPayee ? ` · ${o.commissionPayee}` : ""}: {rp(Number(o.commissionAmount))} · {t("pos.rc.commissionBase")} {rp(Number(o.commissionBase ?? Number(o.subtotal ?? o.total) - Number(o.discount || 0)))}</p>}
                {Number(o.bringerAmount) > 0 && <p className="text-[11px] text-amber-200/80">🙋 {t("pos.rc.bringer", { p: Number(o.bringerPercent) })} · {o.bringerName}: {rp(Number(o.bringerAmount))}</p>}
                {o.referralPayee && <p className="text-[11px] text-emerald-200/80">🤝 {t("pos.rc.referral")} · {o.referralPayee}: {rp(Number(o.referralAmount))} ({t("pos.rc.referralBase", { pct: Number(o.referralPercent) || 0 })} {rp(Number(o.referralBase))}){o.referralNote ? ` · ${t("pos.rc.referralLeftOut", { items: o.referralNote })}` : ""}</p>}
              </div>
              <div className="text-right flex-shrink-0">
                <p className={`font-extrabold ${isRef ? "text-white/40 line-through" : ""}`}>{rp(Number(o.total))}</p>
                <button onClick={() => printReceipt(o, savedReceiptMeta(), { duplicate: true })} className="mt-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white/10 border border-white/15">🧾 {t("pos.sales.printDuplicate")}</button>
                {!isRef && <button onClick={async () => showClaimOutcome(toast, t, await printClaimQrs(o.id, o.orderNo))} className="mt-1 ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/20 text-emerald-100 border border-emerald-400/40">🎟 {t("pos.claim.btn")}</button>}
                {!isRef && <button onClick={async () => showEggOutcome(toast, t, await printEggQr(o.id, o.orderNo))} className="mt-1 ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-violet-500/20 text-violet-100 border border-violet-400/40">🥚 {t("pza.print.btn")}</button>}
                {isAdmin && !isRef && <button onClick={() => doRefund(o)} disabled={refund.isPending} className="mt-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/15 text-red-200 border border-red-400/40 disabled:opacity-50"><RotateCcw className="w-3 h-3" /> {t("pos.refund")}</button>}
              </div>
            </div>
            {openBillId === o.id && (
              <div className="mt-2 space-y-1 rounded-xl border border-white/10 bg-black/20 p-2 text-[11px]">
                {(o.items || []).map((it: any) => {
                  const isOff = OFF_BILL.includes(it.status);
                  return (
                    <div key={it.id} className={`flex justify-between gap-2 ${isOff ? "text-white/35 line-through" : "text-white/80"}`}>
                      <span className="min-w-0">{it.qty}× {it.name}<span className="block text-[10px] no-underline text-white/45">{t("pos.sales.keyedBy", { who: it.addedByName || t("pos.sales.keyedUnknown") })}{it.addedAt ? ` · ${new Date(it.addedAt).toLocaleTimeString(localeTag(language), { hour: "numeric", minute: "2-digit" })}` : ""}{isOff ? ` · ${t("pos.sales.removedLine")}` : ""}</span></span>
                      <span className="flex-shrink-0">{rp(Number(it.lineTotal))}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {isAdmin && !isRef && <ItemCommissionAdmin ticketId={o.id} />}
            {isRef && o.refundReason && <p className="text-[11px] text-red-300/80 mt-1">{t("pos.reasonLabel", { reason: o.refundReason })}</p>}
          </div>
        );
      })}
    </div>
  );
}

function StockTab() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [sel, setSel] = useState<number | null>(null);
  const [dir, setDir] = useState<"add" | "deduct">("add");
  const [qty, setQty] = useState(10);
  const [unitCost, setUnitCost] = useState(0);
  const [note, setNote] = useState("");
  const { t } = useTranslation();
  const { data: products = [] } = useQuery<Product[]>({ queryKey: ["/api/reborn/pos/stock"], queryFn: () => apiRequest("GET", "/api/reborn/pos/stock").then((r) => r.json()) });
  const [industry, setIndustry] = useState("");
  const industries = useMemo(() => Array.from(new Set(products.flatMap((p) => deptList(p.department)))).sort() as string[], [products]);
  const groups = useMemo(() => {
    const g: Record<string, Product[]> = {};
    for (const p of products) { if (industry && !deptHas(p.department, industry)) continue; (g[p.category || ""] ||= []).push(p); }
    return Object.entries(g);
  }, [products, industry]);
  const adjust = useMutation({
    mutationFn: () => post("/api/reborn/pos/stock-in", { productId: sel, qty: dir === "add" ? qty : -qty, unitCost: dir === "add" ? unitCost : 0, note: note || (dir === "deduct" ? "Manual deduct" : "Manual add") }),
    onSuccess: (d) => { toast({ title: t("pos.stockUpdated"), description: d.message }); setSel(null); setQty(10); setUnitCost(0); setNote(""); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/stock"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="space-y-4">
      {industries.length > 0 && <div className="flex items-center gap-2 flex-wrap"><span className="text-xs text-white/50">{t("pos.industry")}</span>{["", ...industries].map((d) => <button key={d || "all"} onClick={() => setIndustry(d)} className={`rounded-full px-3 py-1 text-xs ${industry === d ? "bg-amber-400 text-black font-bold" : "bg-white/5 text-white/60"}`}>{d || t("pos.all")}</button>)}</div>}
      {groups.map(([cat, items]) => (
        <div key={cat}>
          <p className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2 px-1">{cat || t("pos.other")}</p>
          {/* Columns always fit the screen; cards may shrink so long names truncate. */}
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))" }}>
            {items.map((p) => (
              <div key={p.id} className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-1 items-center gap-2 min-w-0">
                    {p.imageUrl && <ZoomableImage src={p.imageUrl} name={p.name} className="w-9 h-9 shrink-0 rounded-lg object-cover" />}
                    <div className="min-w-0"><p className="font-semibold text-sm truncate">{p.name}</p><p className={`text-xs ${p.stock <= 5 ? "text-red-400" : "text-white/50"}`}>{t("pos.stockCount", { n: p.stock })}{p.stock <= 5 ? t("pos.lowStock") : ""}</p></div>
                  </div>
                  <button onClick={() => { setSel(sel === p.id ? null : p.id); setDir("add"); }} title={t("pos.adjustStock")} aria-label={t("pos.adjustStock")} className="px-3 py-2 rounded-xl bg-white/10 text-sm font-semibold flex items-center gap-1 flex-shrink-0"><PackagePlus className="w-4 h-4" /></button>
                </div>
                {sel === p.id && (
                  <div className="mt-3">
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <button onClick={() => setDir("add")} className={`py-2 rounded-xl border text-sm font-semibold ${dir === "add" ? "border-emerald-400 bg-emerald-400/15 text-emerald-200" : "border-white/10 bg-black/30 text-white/60"}`}>{t("pos.add")}</button>
                      <button onClick={() => setDir("deduct")} className={`py-2 rounded-xl border text-sm font-semibold ${dir === "deduct" ? "border-red-400 bg-red-400/15 text-red-200" : "border-white/10 bg-black/30 text-white/60"}`}>{t("pos.deduct")}</button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className="text-[11px] text-white/50">{t("pos.quantity")}</label><input type="number" value={qty} onChange={(e) => setQty(Math.abs(Number(e.target.value)))} className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" /></div>
                      {dir === "add"
                        ? <div><label className="text-[11px] text-white/50">{t("pos.unitCost")}</label><input type="number" value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" /></div>
                        : <div><label className="text-[11px] text-white/50">{t("pos.reason")}</label><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("pos.wastage")} className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-sm" /></div>}
                      <button onClick={() => adjust.mutate()} disabled={adjust.isPending || qty === 0} className="col-span-2 py-2.5 rounded-xl font-bold text-black disabled:opacity-50" style={{ background: dir === "add" ? "linear-gradient(90deg,#c9a84c,#f0d787)" : "linear-gradient(90deg,#f87171,#fca5a5)" }}>{dir === "add" ? t("pos.addQtyCost", { n: qty, cost: rp(qty * unitCost) }) : t("pos.deductQty", { n: qty })}</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
      {products.length === 0 && <p className="text-center text-white/40 py-10 text-sm">{t("pos.noProductsStock")}</p>}
    </div>
  );
}

// ── Bottle keep ─────────────────────────────────────────────────────────────
function BottlesTab() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({ memberCode: "", type: "beer", name: "", quantity: 1, photoUrl: "", note: "" });
  const [isOtherDrink, setIsOtherDrink] = useState(false); // a drink that is not in the list: its name is typed
  const [isOwn, setIsOwn] = useState(false); // the customer brought the bottle: any name, and a corkage service can go on the bill
  const [corkage, setCorkage] = useState({ productId: "", tableNumber: "" });
  const [selectedMember, setSelectedMember] = useState<any>(null);
  const [q, setQ] = useState("");
  const { t } = useTranslation();
  const { data: products = [] } = useProducts();
  const { data: kept = [] } = useQuery<any[]>({
    queryKey: ["/api/reborn/pos/bottle-keeps", q],
    queryFn: () => apiRequest("GET", `/api/reborn/pos/bottle-keeps${q ? "?q=" + encodeURIComponent(q) : ""}`).then((r) => r.json()),
    refetchInterval: 20000,
  });
  const { data: memberMatches = [] } = useQuery<any[]>({
    queryKey: ["/api/reborn/pos/members", f.memberCode],
    queryFn: () => apiRequest("GET", `/api/reborn/pos/members?q=${encodeURIComponent(f.memberCode)}`).then((r) => r.json()),
    enabled: f.memberCode.trim().length >= 1 && !selectedMember,
  });
  const store = useMutation({
    mutationFn: () => post("/api/reborn/pos/bottle-keep", { ...f, isOwn, ...(corkage.productId ? { corkage: { productId: Number(corkage.productId), tableNumber: corkage.tableNumber } } : {}) }),
    onSuccess: (d) => { toast({ title: d.message }); if (d.bottle && !printBottleSlip(d.bottle, savedReceiptMeta())) toast({ title: t("pos.bk.noPrinter") }); setF({ memberCode: "", type: "beer", name: "", quantity: 1, photoUrl: "", note: "" }); setIsOtherDrink(false); setCorkage({ productId: "", tableNumber: "" }); setSelectedMember(null); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/bottle-keeps"] }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const collect = useMutation({
    mutationFn: (v: { id: number; quantity: number }) => post(`/api/reborn/pos/bottle-keeps/${v.id}/collect`, { quantity: v.quantity }),
    onSuccess: (d) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/bottle-keeps"] }); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const inp = "w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm";
  const services = products.filter((p: any) => p.isService && Number(p.price) > 0);
  const drinks = products.filter((p)=>isDrink(p.category,p.name));
  const drinkTypes = ["beer", "wine", "whisky", "other"]; // keyed in by hand: any kind of drink, with or without a product
  const drinksForType = drinks.filter((p)=>bottleType(p.category,p.name)===f.type);
  useEffect(()=>{ if(drinkTypes.length && !drinkTypes.includes(f.type)) setF((current)=>({...current,type:drinkTypes[0],name:"",photoUrl:""})); },[drinkTypes.join("|"),f.type]);
  return (
    <div className="lg:grid lg:grid-cols-[360px_1fr] lg:gap-6">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3 mb-4 lg:mb-0 h-fit">
        <p className="font-bold mb-2 text-sm flex items-center gap-2"><Wine className="w-4 h-4 text-amber-300" /> {t("pos.keepBottle")}</p>
        <div className="relative mb-2"><input value={f.memberCode} onChange={(e) => { setSelectedMember(null); setF({ ...f, memberCode: e.target.value }); }} placeholder={t("pos.bottleWho")} className={inp} />
          {!selectedMember && memberMatches.length > 0 && <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-white/15 bg-[#160f2a] p-1 shadow-2xl">{memberMatches.map((m)=><button key={m.id} type="button" onClick={()=>{setSelectedMember(m);setF({...f,memberCode:m.code||m.card||m.email})}} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-white/10"><b className="block text-sm">{m.name}</b><span className="text-xs text-white/50">{[m.username && `@${m.username}`, m.code||m.card||m.email].filter(Boolean).join(" · ")}</span></button>)}</div>}
        </div>
        {selectedMember && <div className="mb-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-2 text-sm text-emerald-200"><UserCheck className="mr-1 inline h-4 w-4"/> {selectedMember.name}</div>}
        <div className="grid grid-cols-2 gap-2 mb-2">
          <select value={f.type} onChange={(e) => { setIsOtherDrink(false); setF({ ...f, type: e.target.value, name: "", photoUrl: "" }); }} className={inp}>
            {drinkTypes.map((type)=><option key={type} value={type}>{t(`pos.bottleType.${type}`)}</option>)}
          </select>
          <input type="number" min={1} value={f.quantity} onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })} placeholder={t("pos.qtyShort")} className={inp} />
        </div>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={isOwn} onChange={(e) => { setIsOwn(e.target.checked); setF({ ...f, name: "", photoUrl: "" }); }} /> {t("pos.ownBottle")}</label>
        {(() => {
          const names = drinkNamesOf(drinksForType);
          const isTyped = isOwn || isOtherDrink || names.length === 0;
          return <>
            {!isOwn && names.length > 0 && <select value={isOtherDrink ? OTHER_DRINK : f.name} onChange={(e) => { if (e.target.value === OTHER_DRINK) { setIsOtherDrink(true); setF({ ...f, name: "" }); } else { setIsOtherDrink(false); setF({ ...f, name: e.target.value }); } }} className={inp + " mb-2"}>
              <option value="">{t("pos.bk.pickDrink")}</option>
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
              <option value={OTHER_DRINK}>✏️ {t("pos.bk.otherDrink")}</option>
            </select>}
            {isTyped && <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={isOwn ? t("pos.ownBottleName") : t("pos.bk.typeDrink")} className={inp + " mb-2"} />}
          </>;
        })()}
        {(
          <div className="mb-2 rounded-xl border border-white/10 p-2.5">
            <p className="text-xs text-white/50 mb-1.5">🛎️ {t("pos.corkage.title")}</p>
            <div className="grid grid-cols-2 gap-2">
              <select value={corkage.productId} onChange={(e) => setCorkage({ ...corkage, productId: e.target.value })} className={inp}>
                <option value="">{t("pos.corkage.none")}</option>
                {services.map((p: any) => <option key={p.id} value={p.id}>{p.name} · {rp(Number(p.salePrice ?? p.price))}</option>)}
              </select>
              <input value={corkage.tableNumber} onChange={(e) => setCorkage({ ...corkage, tableNumber: e.target.value })} placeholder={t("pos.corkage.table")} disabled={!corkage.productId} className={inp + " disabled:opacity-40"} />
            </div>
            <p className="text-[11px] text-white/40 mt-1.5">{services.length ? t("pos.corkage.hint") : t("pos.corkage.noService")}</p>
          </div>
        )}
        {(f.type === "wine" || f.type === "whisky") && (
          <div className="mb-2"><p className="text-xs text-white/50 mb-1">{t("pos.photoLevel")}</p><ImageUpload value={f.photoUrl} onChange={(v) => setF({ ...f, photoUrl: v })} label={t("pos.uploadPhoto")} /></div>
        )}
        <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t("pos.noteOptional")} className={inp + " mb-2"} />
        <button onClick={() => store.mutate()} disabled={store.isPending || !f.name.trim() || !f.memberCode.trim() || (!!corkage.productId && !corkage.tableNumber.trim()) || ((f.type === "wine" || f.type === "whisky") && !f.photoUrl)} className="w-full py-2.5 rounded-xl font-bold text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{t("pos.keepBottleBtn")}</button>
      </div>
      <div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pos.searchKept")} className={inp + " mb-3"} />
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))" }}>
          {kept.map((b) => (
            <div key={b.id} className={`min-w-0 flex items-center gap-3 rounded-2xl border p-3 ${b.expiringSoon ? "border-amber-400/40 bg-amber-400/5" : "border-white/10 bg-white/5"}`}>
              {b.photoUrl
                ? <img src={b.photoUrl} alt="" className="w-14 h-14 rounded-xl object-cover flex-shrink-0" />
                : <span className="w-14 h-14 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0"><Wine className="w-6 h-6 text-amber-300" /></span>}
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm truncate">{b.name} <span className="text-white/40">×{b.quantity}</span></p>
                <p className="text-xs text-white/50 truncate">{b.memberName} · {tOr(t, `pos.bottleType.${b.type}`, b.type)} · {b.slipNo}</p>
                <p className={`text-[11px] ${b.daysLeft <= 5 ? "text-amber-300" : "text-white/40"}`}>{t("pos.daysLeft", { n: b.daysLeft })}</p>
              </div>
              <div className="flex flex-shrink-0 flex-col gap-1">
                <button onClick={() => printBottleSlip(b, savedReceiptMeta())} className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-sm font-semibold">🧾 {t("pos.bk.print")}</button>
                <button onClick={() => collect.mutate({ id: b.id, quantity: 1 })} disabled={collect.isPending} className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-sm font-semibold">{t("pos.collect")}</button>
                {b.quantity > 1 && <button onClick={() => collect.mutate({ id: b.id, quantity: b.quantity })} disabled={collect.isPending} className="px-3 py-2 rounded-xl bg-emerald-500 text-black text-sm font-bold">{t("pos.collectAll", { n: b.quantity })}</button>}
              </div>
            </div>
          ))}
        </div>
        {kept.length === 0 && <p className="text-center text-white/40 py-10 text-sm">{t("pos.noBottles")}</p>}
      </div>
    </div>
  );
}

const EGG_OUTCOME_TEXT: Partial<Record<EggQrOutcome, string>> = { none: "pza.print.none", used: "pza.print.used", failed: "pza.print.failed" };
function showClaimOutcome(toast: (o: any) => void, t: (k: string) => string, outcome: ClaimQrOutcome) {
  if (outcome === "none") toast({ title: t("pos.claim.none") });
  else if (outcome === "failed") toast({ title: t("pos.claim.failed"), variant: "destructive" });
}
function showEggOutcome(toast: (o: any) => void, t: (k: string) => string, outcome: EggQrOutcome) {
  const key = EGG_OUTCOME_TEXT[outcome];
  if (key) toast({ title: t(key), variant: outcome === "failed" ? "destructive" : undefined });
}
function ReceiptPreview({ order, meta, bottle, onDone }: { order: any; meta: any; bottle?: any; onDone: () => void }) {
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const paidAt = new Date(order.paidAt || order.createdAt || Date.now()).toLocaleString(localeTag(language));
  const print = () => {
    if (!printReceipt(order, meta || {})) toast({ title: t("pos.receiptReady"), description: t("pos.receiptReadyDesc") });
  };
  const eggQr = async () => showEggOutcome(toast, t, await printEggQr(order.id, order.orderNo));
  return <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
    <div className="relative mx-auto my-4 w-full max-w-sm rounded-3xl border border-white/15 bg-[#f7f2e8] p-5 text-black shadow-2xl">
      <button onClick={onDone} aria-label={t("pos.closeReceipt")} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/10"><X className="h-5 w-5"/></button>
      <div className="text-center">
        {meta?.logoUrl && <img src={meta.logoUrl} alt="" className="mx-auto mb-2 max-h-16 max-w-32 object-contain" />}
        <h2 className="text-xl font-black">{meta?.clubName || "Reborn Wave Group"}</h2>
        <span className="mt-2 inline-block border-2 border-black px-3 py-1 text-xs font-black">{order.orderMode === "take_away" ? t("pos.rc.takeAway") : t("pos.rc.dineIn")}</span>
      </div>
      <div className="my-4 border-t border-dashed border-black/50" />
      <div className="space-y-1 text-sm">
        <div className="flex justify-between gap-4"><span>{t("pos.rc.order")}</span><b>{order.orderNo}</b></div>
        {order.tableNumber && <div className="flex justify-between gap-4"><span>{t("pos.rc.table")}</span><span>{order.tableNumber}</span></div>}
        {order.memberName && <div className="flex justify-between gap-4"><span>{t("pos.rc.member")}</span><span className="text-right">{order.memberName}</span></div>}
        {order.salesStaffName && <div className="flex justify-between gap-4"><span>{t("pos.rc.servedBy")}</span><span className="text-right">{order.salesStaffName}</span></div>}
        <div className="flex justify-between gap-4"><span>{t("pos.rc.date")}</span><span className="text-right">{paidAt}</span></div>
      </div>
      <div className="my-4 border-t border-dashed border-black/50" />
      <div className="space-y-2 text-sm">{(order.items || []).filter((x:any)=>!OFF_BILL.includes(x.status)).map((item:any)=><div key={item.id || `${item.name}-${item.qty}`} className="flex justify-between gap-3"><span>{item.qty}× {item.name}</span><span>{rp(Number(item.lineTotal ?? item.price * item.qty))}</span></div>)}</div>
      <div className="my-4 border-t border-dashed border-black/50" />
      <div className="space-y-1 text-sm">
        <div className="flex justify-between"><span>{t("pos.rc.subtotal")}</span><span>{rp(Number(order.subtotal ?? order.total))}</span></div>
        {Number(order.discount)>0 && <div className="flex justify-between gap-3"><span>{t("pos.discount")}{order.discountReason ? ` (${order.discountReason})` : ""}</span><span>- {rp(Number(order.discount))}</span></div>}
        {Number(order.serviceFee)>0 && <div className="flex justify-between"><span>{meta?.serviceFeePercent ? t("pos.serviceFeePct", { n: meta.serviceFeePercent }) : t("pos.serviceFee")}</span><span>{rp(Number(order.serviceFee))}</span></div>}
        {Number(order.tax)>0 && <div className="flex justify-between"><span>{t("pos.tax")}</span><span>{rp(Number(order.tax))}</span></div>}
        <div className="flex justify-between text-lg font-black"><span>{t("pos.rc.total")}</span><span>{rp(Number(order.total))}</span></div>
        {Number(order.packageCreditUsed)>0 && <><div className="flex justify-between"><span>{t("pos.rc.packageCredit")}</span><span>- {rp(Number(order.packageCreditUsed))}</span></div><div className="flex justify-between font-bold"><span>{t("pos.rc.toPay")}</span><span>{rp(Number(order.total) - Number(order.packageCreditUsed))}</span></div></>}
        <div className="flex justify-between"><span>{t("pos.rc.paid")}</span><b>{order.paymentMethod === "cash" || order.paymentMethod === "card" || order.paymentMethod === "credits" || order.paymentMethod === "package" || order.paymentMethod === "split" ? t(`pos.pay.${order.paymentMethod}`).toUpperCase() : String(order.paymentMethod || "").toUpperCase()}</b></div>
        {order.paymentReference && <div className="flex justify-between gap-3"><span>{t("pos.rc.cardRef")}</span><b className="text-right">{order.paymentReference}</b></div>}
        {order.paymentMethod === "split" && readSplit(order.paymentSplit).map((part) => <div key={part.method} className="flex justify-between"><span>{t(`pos.pay.${part.method}`)}</span><b>{rp(part.amount)}</b></div>)}
        {order.paymentMethod === "split" && Number(order.cashReceived) > 0 && <><div className="flex justify-between"><span>{t("pos.cashReceived")}</span><b>{rp(Number(order.cashReceived))}</b></div><div className="flex justify-between"><span>{t("pos.change")}</span><b>{rp(Number(order.changeGiven))}</b></div></>}
        {order.paymentMethod === "cash" && <><div className="flex justify-between"><span>{t("pos.cashReceived")}</span><b>{rp(Number(order.cashReceived))}</b></div><div className="flex justify-between"><span>{t("pos.change")}</span><b>{rp(Number(order.changeGiven))}</b></div></>}
      </div>
      <p className="mt-4 border-t border-dashed border-black/50 pt-4 text-center text-xs">{meta?.footer || t("pos.rc.thanks")}</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={print} className="flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 font-bold text-white"><Printer className="h-4 w-4"/> {t("pos.print")}</button>
        {order.id && <button onClick={async () => showClaimOutcome(toast, t, await printClaimQrs(order.id, order.orderNo))} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white">🎟 {t("pos.claim.btn")}</button>}
        {order.id && <button onClick={eggQr} className="flex items-center justify-center gap-2 rounded-xl bg-violet-500 px-4 py-3 font-bold text-white">🥚 {t("pza.print.btn")}</button>}
        {bottle?.slipNo && <button onClick={() => { if (!printBottleSlip(bottle, meta || {})) toast({ title: t("pos.bk.noPrinter") }); }} className="flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 font-bold text-black">🍾 {t("pos.bk.print")}</button>}
        <button onClick={onDone} className="rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white">{t("pos.done")}</button>
      </div>
    </div>
  </div>;
}

// ── Cash drawer setup ───────────────────────────────────────────────────────
function DrawerSetup({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [url, setUrl] = useState(getDrawerUrl());
  const [linked, setLinked] = useState(false);
  const { t } = useTranslation();
  const connect = async () => {
    const ok = await connectDrawerSerial();
    setLinked(ok);
    toast({ title: ok ? t("pos.drawer.linked") : t("pos.drawer.notLinked"), description: ok ? t("pos.drawer.linkedDesc") : t("pos.drawer.notLinkedDesc") });
  };
  const save = () => { setDrawerUrl(url.trim()); toast({ title: t("pos.drawer.saved") }); };
  const test = async () => { const ok = await openCashDrawer(); toast({ title: ok ? t("pos.drawer.kickSent") : t("pos.drawer.noResponse"), description: ok ? t("pos.drawer.shouldOpen") : t("pos.drawer.linkFirst") }); };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="relative w-full max-w-sm bg-[#160f2a] border border-white/10 rounded-3xl p-6" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label={t("pos.drawer.close")} className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/5 flex items-center justify-center"><X className="w-4 h-4" /></button>
        <h3 className="text-lg font-extrabold mb-1">{t("pos.cashDrawer")}</h3>
        <p className="text-sm text-white/60 mb-4">{t("pos.drawer.desc")}</p>
        {serialSupported() ? (
          <button onClick={connect} className="w-full py-3 rounded-xl font-bold text-black mb-3" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{linked ? t("pos.drawer.relink") : t("pos.drawer.link")}</button>
        ) : (
          <p className="text-xs text-amber-300/80 mb-3">{t("pos.drawer.noSerial")}</p>
        )}
        <label className="text-xs text-white/50 block mb-1">{t("pos.drawer.urlLabel")}</label>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.50:8000/kick" className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm mb-3" />
        <div className="flex gap-2">
          <button onClick={save} className="flex-1 py-2.5 rounded-xl bg-white/10 border border-white/10 text-sm font-semibold">{t("pos.drawer.saveUrl")}</button>
          <button onClick={test} className="flex-1 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-sm font-semibold">{t("pos.drawer.test")}</button>
        </div>
      </div>
    </div>
  );
}

// Paying with the member's RP credits: shows their balance (looked up by member
// code) and whether it covers the bill. Reports the balance to the parent.
function CreditsLine({ code, total, onBalance }: { code?: string | null; total: number; onBalance: (n: number | null) => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reborn/pos/member", code],
    queryFn: () => apiRequest("GET", `/api/reborn/pos/member/${encodeURIComponent(code || "")}`).then((r) => r.json()),
    enabled: !!code,
  });
  const bal = data?.credits !== undefined ? Number(data.credits) : null;
  useEffect(() => { onBalance(bal); }, [bal]);
  const rp = (n: any) => money(n);
  if (!code) return <p className="mb-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200">{t("pos.credits.needMember")}</p>;
  if (isLoading || bal === null) return <p className="mb-2 text-xs text-white/50">…</p>;
  const ok = bal >= total;
  return (
    <div className={`mb-2 rounded-xl border px-3 py-2 text-xs ${ok ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-100" : "border-red-400/40 bg-red-500/10 text-red-100"}`}>
      <div className="flex justify-between font-semibold"><span>{t("pos.credits.balance")}</span><b>{rp(bal)}</b></div>
      <div className="flex justify-between mt-0.5"><span>{ok ? t("pos.credits.after") : t("pos.credits.short")}</span><b>{ok ? rp(bal - total) : rp(total - bal)}</b></div>
    </div>
  );
}

// ── Packages (server/memberPackages.ts) ─────────────────────────────────────
// The bill as the server will charge it: the member's perk and package credit applied.
const QUOTE_STALE_MS = 3000; // the same bill is not asked for again within 3 s (a flaky connection used to loop here)
function useQuote(body: any, enabled: boolean) {
  return useQuery<any>({ queryKey: ["/api/reborn/pos/quote", JSON.stringify(body)], queryFn: () => post("/api/reborn/pos/quote", body), enabled, placeholderData: (prev: any) => prev, staleTime: QUOTE_STALE_MS, retry: false, refetchOnWindowFocus: false }).data;
}
// Bill numbers for the pay panel: the server quote when there is one, else the local estimate.
function quoteTotals(q: any, local: { taxable: number; serviceFee: number; tax: number; total: number }) {
  if (!q) return { ...local, perkAmount: 0, perkPercent: 0, appDiscount: 0, appPercent: 0, creditUse: 0, fullPriceUse: 0, payable: local.total };
  return { servicePercent: q.serviceFeePercent, taxPercent: q.taxPercent, taxable: q.subtotal - q.discount, serviceFee: q.serviceFee, tax: q.tax, total: q.total, perkAmount: q.perkAmount, perkPercent: q.perkPercent, appDiscount: q.appDiscount || 0, appPercent: q.appPercent || 0, creditUse: q.creditUse, fullPriceUse: q.fullPriceUse || 0, payable: q.due };
}
// The tax and service fee of this bill, changed by the cashier. Only offered when the admin switched it on (Admin › Accounting › Tax and service fee); 0 leaves that charge off.
function BillFeeEditor({ service, tax, onApply }: { service: number; tax: number; onApply: (rates: { taxPercent: number; serviceFeePercent: number }) => void }) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [serviceText, setServiceText] = useState(String(service));
  const [taxText, setTaxText] = useState(String(tax));
  if (!isOpen) return <button type="button" onClick={() => { setServiceText(String(service)); setTaxText(String(tax)); setIsOpen(true); }} className="min-h-0 p-0 text-left text-amber-200 underline">{t("pos.fee.change")}</button>;
  const apply = () => { onApply({ serviceFeePercent: Math.min(100, Math.max(0, Number(serviceText) || 0)), taxPercent: Math.min(100, Math.max(0, Number(taxText) || 0)) }); setIsOpen(false); };
  return (
    <div className="space-y-1.5 rounded-lg border border-amber-300/30 bg-black/30 p-2">
      <div className="flex items-center gap-2">
        <label className="flex-1 text-[11px] text-white/60">{t("pos.fee.service")}<input type="number" inputMode="decimal" min={0} max={100} step="0.1" value={serviceText} onChange={(e) => setServiceText(e.target.value)} className="mt-0.5 w-full min-w-0 rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white" /></label>
        <label className="flex-1 text-[11px] text-white/60">{t("pos.fee.tax")}<input type="number" inputMode="decimal" min={0} max={100} step="0.1" value={taxText} onChange={(e) => setTaxText(e.target.value)} className="mt-0.5 w-full min-w-0 rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-white" /></label>
      </div>
      <p className="text-[10px] text-white/40">{t("pos.fee.hint")}</p>
      <div className="flex gap-2">
        <button type="button" onClick={apply} className="min-h-[40px] rounded-lg bg-amber-300 px-4 text-xs font-bold text-black">{t("pos.fee.apply")}</button>
        <button type="button" onClick={() => { onApply({ serviceFeePercent: 0, taxPercent: 0 }); setIsOpen(false); }} className="min-h-[40px] rounded-lg bg-white/10 px-3 text-xs">{t("pos.fee.none")}</button>
        <button type="button" onClick={() => setIsOpen(false)} className="min-h-[40px] rounded-lg bg-white/5 px-3 text-xs text-white/60">{t("pos.fee.cancel")}</button>
      </div>
    </div>
  );
}
function BillSummary({ due, settings, onRates, appRemoved = false, onToggleApp }: { due: ReturnType<typeof quoteTotals>; settings: any; onRates?: (rates: { taxPercent: number; serviceFeePercent: number }) => void; appRemoved?: boolean; onToggleApp?: () => void }) {
  const { t } = useTranslation();
  const servicePercent = Number((due as any).servicePercent ?? settings?.serviceFeePercent) || 0;
  const taxPercent = Number((due as any).taxPercent ?? settings?.taxPercent) || 0;
  return (
    <div className="mb-2 space-y-1 rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
      {due.perkAmount > 0 && <div className="flex justify-between text-sky-200"><span>{t("pos.pkg.perkLine", { p: due.perkPercent })}</span><span>- {rp(due.perkAmount)}</span></div>}
      {due.appDiscount > 0 && <div className="flex items-center justify-between gap-2 text-sky-200"><span>{t("pos.appDiscLine", { p: due.appPercent })}{onToggleApp && <button type="button" onClick={onToggleApp} className="ml-2 min-h-0 p-0 text-[11px] text-amber-200 underline">{t("pos.appDisc.remove")}</button>}</span><span>- {rp(due.appDiscount)}</span></div>}
      {appRemoved && onToggleApp && <div className="flex items-center justify-between gap-2 text-amber-200"><span>{t("pos.appDisc.removed")}</span><button type="button" onClick={onToggleApp} className="min-h-0 p-0 text-[11px] underline">{t("pos.appDisc.restore")}</button></div>}
      <div className="flex justify-between"><span>{t("pos.subtotalAfterDiscount")}</span><span>{rp(due.taxable)}</span></div>
      <div className="flex justify-between"><span>{t("pos.serviceFeePct", { n: Number((due as any).servicePercent ?? settings?.serviceFeePercent) || 0 })}</span><span>{rp(due.serviceFee)}</span></div>
      <div className="flex justify-between"><span>{t("pos.taxPct", { n: Number((due as any).taxPercent ?? settings?.taxPercent) || 0 })}</span><span>{rp(due.tax)}</span></div>
      {settings?.canChangeFees && onRates && <BillFeeEditor service={servicePercent} tax={taxPercent} onApply={onRates} />}
      <div className="flex justify-between text-sm font-black text-amber-300"><span>{t("pos.total")}</span><span>{rp(due.total)}</span></div>
      {due.creditUse > 0 && <>
        <div className="flex justify-between text-sky-200"><span>{t("pos.rc.packageCredit")}</span><span>- {rp(due.creditUse)}</span></div>
        {due.fullPriceUse > 0 && <p className="text-[11px] text-amber-200">{t("pos.pkg.noDiscountPart", { n: rp(due.fullPriceUse) })}</p>}
        <div className="flex justify-between text-sm font-black text-emerald-300"><span>{t("pos.rc.toPay")}</span><span>{rp(due.payable)}</span></div>
      </>}
    </div>
  );
}
const fmtDay = (d: any, lang: string) => new Date(d).toLocaleDateString(localeTag(lang as any), { day: "numeric", month: "short", year: "numeric" });
// Taking one use of a package. A package of items ("6 beers") shows a choice of the beers; the chosen item goes on the open bill at RP 0
// and comes off its stock. Without an open bill (ticketId) such a package can't be used.
function UsePackageButton({ p, ticketId, onDone, tone }: { p: any; ticketId?: number; onDone: () => void; tone: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data: products = [] } = useProducts();
  const choices = (p.itemIds || []).map((id: number) => products.find((x) => x.id === id)).filter(Boolean) as Product[];
  const [pick, setPick] = useState<number | "">("");
  const chosen = pick || (choices.length === 1 ? choices[0].id : "");
  const use = useMutation({
    mutationFn: () => post(`/api/reborn/pos/packages/${p.id}/use`, { uses: 1, ticketId, productId: chosen || undefined }),
    onSuccess: (d) => { toast({ title: d.message }); onDone(); },
    onError: (e: any) => toast({ title: t("pos.failed"), description: e.message, variant: "destructive" }),
  });
  const isItems = (p.itemIds || []).length > 0;
  return (
    <span className="flex items-center gap-1.5 flex-shrink-0">
      {isItems && choices.length > 1 && (
        <select value={pick} onChange={(e) => setPick(e.target.value ? Number(e.target.value) : "")} aria-label={t("pos.pkg.chooseItem")} className="max-w-[9rem] rounded-lg bg-black/40 border border-white/15 px-2 py-1.5 text-[11px] text-white">
          <option value="">{t("pos.pkg.chooseItem")}</option>
          {choices.map((c) => <option key={c.id} value={c.id} disabled={!!c.soldOut}>{c.name}{c.soldOut ? " ✕" : ` · ${c.stock}`}</option>)}
        </select>
      )}
      <button onClick={() => (isItems && !ticketId ? toast({ title: t("pos.pkg.needBill"), variant: "destructive" }) : use.mutate())} disabled={use.isPending || (isItems && !chosen)} className={tone}>{isItems ? t("pos.pkg.useItem") : t("pos.pkg.use1")}</button>
    </span>
  );
}
// The member's perk, package credit and visit packages on the pay panel.
function MemberWallet({ code, quote, useCredit, onUseCredit, ticketId }: { code?: string | null; quote: any; useCredit: boolean; onUseCredit: (v: boolean) => void; ticketId?: number }) {
  const { t, language } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: w } = useQuery<any>({
    queryKey: ["/api/reborn/pos/member-packages", code],
    queryFn: () => apiRequest("GET", `/api/reborn/pos/member-packages?code=${encodeURIComponent(code || "")}`).then((r) => (r.ok ? r.json() : null)),
    enabled: !!code,
  });
  useEffect(() => { if (!w?.creditBalance && useCredit) onUseCredit(false); }, [w?.creditBalance]);
  if (!code) return quote?.hasPackages ? <p className="mb-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200">{t("pos.pkg.needMember")}</p> : null;
  if (!w) return null;
  const visits = (w.packages || []).filter((p: any) => p.kind === "uses");
  if (!w.perk && !(w.creditBalance > 0) && !visits.length) return null;
  return (
    <div className="mb-2 space-y-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 p-2.5 text-xs">
      <p className="font-semibold text-sky-200 flex items-center gap-1.5"><Gift className="w-3.5 h-3.5" /> {t("pos.pkg.wallet")}</p>
      {w.perk && <p>{t("pos.pkg.perk", { p: w.perk.percent })} · {w.perk.until ? t("pos.pkg.until", { d: fmtDay(w.perk.until, language) }) : t("pos.pkg.lifetime")}</p>}
      {w.creditBalance > 0 && (
        <label className="flex items-center gap-2 rounded-lg bg-black/20 px-2 py-1.5">
          <input type="checkbox" checked={useCredit} onChange={(e) => onUseCredit(e.target.checked)} />
          <span className="flex-1">{t("pos.pkg.useCredit", { n: rp(w.creditBalance) })}</span>
        </label>
      )}
      {useCredit && quote && quote.creditable < quote.total && <p className="text-white/50">{t("pos.pkg.someNotCredit")}</p>}
      {w.fullPriceCredit > 0 && <p className="text-white/60">{t("pos.pkg.fullPriceNote", { n: rp(w.fullPriceCredit) })}</p>}
      {visits.map((p: any) => (
        <div key={p.id} className="flex items-center gap-2 rounded-lg bg-black/20 px-2 py-1.5">
          <span className="flex-1 min-w-0 truncate">{p.name} · {t("pos.pkg.left", { n: p.usesLeft, total: p.usesTotal })}</span>
          <UsePackageButton p={p} ticketId={ticketId} onDone={() => { qc.invalidateQueries({ queryKey: ["/api/reborn/pos/member-packages"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/packages"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); }} tone="rounded-lg bg-sky-400/90 px-2.5 py-1 text-[11px] font-bold text-black disabled:opacity-50" />
        </div>
      ))}
    </div>
  );
}
// POS › Packages: every member's active packages; take a visit from here.
function PackagesTab() {
  const { t, language } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const { data: list = [] } = useQuery<any[]>({
    queryKey: ["/api/reborn/pos/packages", q],
    queryFn: () => apiRequest("GET", `/api/reborn/pos/packages${q ? "?q=" + encodeURIComponent(q) : ""}`).then((r) => r.json()),
    refetchInterval: 30000,
  });
  return (
    <div>
      <p className="text-xs text-white/50 mb-2">{t("pos.pkg.tabHint")}</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pos.pkg.search")} className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm mb-3" />
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))" }}>
        {list.map((p: any) => (
          <div key={p.id} className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-3">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-xl bg-sky-400/15 flex items-center justify-center flex-shrink-0 text-lg">{p.kind === "uses" ? "📦" : "💳"}</span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm truncate">{p.name}</p>
                <p className="text-xs text-white/50 truncate">{p.memberName || "—"}{p.memberCode ? ` · ${p.memberCode}` : ""}</p>
                <p className="text-xs text-sky-200 mt-0.5">{p.kind === "uses" ? t("pos.pkg.left", { n: p.usesLeft, total: p.usesTotal }) : t("pos.pkg.creditLeft", { n: rp(p.creditLeft), total: rp(p.creditTotal) })}</p>
                <p className="text-[11px] text-white/40">{p.expiresAt ? t("pos.pkg.expires", { d: fmtDay(p.expiresAt, language) }) : t("pos.pkg.noExpiry")}{p.kind === "credit" && p.perkPercent > 0 ? ` · ${t("pos.pkg.perkAfter", { p: p.perkPercent })}` : ""}</p>
              </div>
              {p.kind === "uses" && <UsePackageButton p={p} onDone={() => { qc.invalidateQueries({ queryKey: ["/api/reborn/pos/packages"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/member-packages"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); }} tone="px-3 py-2 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-sm font-semibold disabled:opacity-50" />}
            </div>
          </div>
        ))}
      </div>
      {list.length === 0 && <p className="text-center text-white/40 py-10 text-sm">{t("pos.pkg.none")}</p>}
    </div>
  );
}
