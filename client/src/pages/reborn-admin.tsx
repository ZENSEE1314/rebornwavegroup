import { EditKeptBottle } from "@/components/EditKeptBottle";
import { LateReasonBox } from "@/components/LateReasonBox";
import { CommissionEditor } from "@/components/CommissionEditor";
import { ServiceBonusBox, ServiceBonusCard, type BonusChange, MyServiceBonus } from "@/components/ServiceBonus";
import { MemberSearchBox, type MemberMatch } from "@/components/MemberSearchBox";
import { printBottleSlip } from "@/lib/receipt";
import { savedReceiptMeta } from "@/lib/offline-sales";
import { MenuImageMaker } from "@/components/MenuImageMaker";
import { useState, useEffect, useRef, lazy, Suspense, Fragment, useMemo } from "react";
import { createPortal } from "react-dom";
import { tData, useTranslation, translations, localeTag, translate, getCurrentLanguage } from "@/lib/i18n";
import { AttendanceRoster } from "@/components/AttendanceRoster";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { RebornLayout } from "@/components/RebornLayout";
import { useToast } from "@/hooks/use-toast";
import { Paperclip, Link2, Camera, RotateCcw, ToggleRight, Smartphone, Plus, Trash2, Copy, Check, X, Ticket, Receipt, Gift, Pill, Music2, Coins, Users as UsersIcon, Megaphone, ScrollText, Package, Calculator, Pencil, LayoutGrid, Disc3, HelpCircle, Settings as SettingsIcon, Send, ShoppingBag, Sparkles, Boxes, Contact, Download, Printer, MessageCircle, AlertTriangle, CalendarDays, Wine, Clock, LogIn, LogOut, CalendarClock, Plane, Star, QrCode, Gamepad2, RefreshCw, Languages, PawPrint, CalendarCheck, Lightbulb, ShieldCheck } from "lucide-react";
import { ImageUpload } from "@/components/ImageUpload";
import { PuzzleAdmin } from "@/components/PuzzleAdmin";
import { BuddyTableAdmin } from "@/components/BuddyTableAdmin";
import InventoryImport from "@/components/InventoryImport";
import SupplierReorderPanel from "@/components/SupplierReorderPanel";
import ReceiptScan from "@/components/ReceiptScan";
import AccountingFresh from "@/components/AccountingFresh";
import TickedPurchases from "@/components/TickedPurchases";
import DuplicatePurchases from "@/components/DuplicatePurchases";
import StockSuppliers from "@/components/StockSuppliers";
import { ItemBundles, CreditPackages, PieceRow } from "@/components/ItemBundles";
import { TopUpPackages } from "@/components/TopUpPackages";
import { HappyHourManager } from "@/components/HappyHourManager";
import { HappyHourList } from "@/components/HappyHourList";
import { StockOutReport } from "@/components/StockOutReport";
import { StockAdjust } from "@/components/StockAdjust";
import { VenueSyncCard } from "@/components/VenueSyncCard";
import ProductPicture from "@/components/ProductPicture";
import { MultiDateCalendar } from "@/components/MultiDateCalendar";
import { useAdminRole, useProductRights, useViewOnly } from "@/hooks/useAdminRole";
import { ReceiptPhotoViewer } from "@/components/ReceiptPhotoViewer";
import { DailyCommissionCard } from "@/components/DailyCommissionCard";
import { TeamSales } from "@/components/TeamSales";
import { DuplicateLines } from "@/components/DuplicateLines";
import { PRICE_POSTER_QUESTION } from "@shared/priceAsk";
import { SALE_REF, findDuplicates, groupByDay } from "@shared/accountingEntries";
import { matchesAccountQuery } from "@shared/accountSearch";
import { withFreeIdsPicked, isFreeDrinkChoice, freeDrinkCategories, freeIdsInCategory } from "@shared/freeDrinks";
import type { KeptBottleTotals } from "@shared/keptBottles";
import SortableTh from "@/components/SortableTh";
import { matchesSearch, sortRows, type SortState } from "@/lib/table-sort";
import { packBreakdown, unitPriceFromPack } from "@shared/packPricing";
import { TableQrSheet } from "@/components/TableQrs";
import { QrBigView } from "@/components/QrBigView";
import { isNativeApp, tablePngUrl } from "@/lib/qr-download";
import { qrSvg, wifiQrText, type WifiSecurity } from "@/lib/qr-download";
import { useTenantBrand } from "@/hooks/useTenantBrand";
import { StaffGuideButton } from "@/components/StaffGuideButton";
import { PasswordInput } from "@/components/PasswordInput";
import { SavedKeys } from "@/components/SavedKeys";
import { HappyDays } from "@/components/HappyDays";
import { eligibleStaffOf } from "@shared/itemCommission";
import { ResetNumbers } from "@/components/ResetNumbers";
import { CategoryInput } from "@/components/CategoryInput";
import { FreeStartKgold } from "@/components/FreeStartKgold";

const SecurityPanel = lazy(() => import("@/components/SecurityPanel"));
const LightsTvPanel = lazy(() => import("@/components/LightsTvPanel")); // Bluetooth + TV code is only fetched when the tab opens
import { useAuth } from "@/hooks/useAuth";
import { useModules, moduleEnabled, ADMIN_TAB_MODULE } from "@/lib/modules";
import ExpensesPanel from "@/components/ExpensesPanel";
import TaxFeesCard from "@/components/TaxFeesCard";
import AccountingReports, { PeriodBreakdown } from "@/components/AccountingReports";
import { CommissionList } from "@/components/CommissionList";
import { ItemCommissionAdmin } from "@/components/ItemCommissionAdmin";
import { LeaveRulesCard, PoliceMoneyCard } from "@/components/PayrollExtras";
import { DailyTargetCard, FixedCostsPanel } from "@/components/DailyTarget";
import { APP_FEATURES } from "@/lib/features";
import { QuestReview } from "@/components/QuestReview";
import { printClosingReport, printReceipt, printStockList } from "@/lib/receipt";
import { stockListOf } from "@shared/stockList";
import { itemsOfKind, kindTotals } from "@shared/closingKind";
import type { MenuKind } from "@shared/itemProfit";
import { money, moneySymbol, moneyStep, roundMoney, appMoney } from "@/lib/money";
import { AppSkinPicker } from "@/components/AppSkinPicker";
import { StaffContractPanel } from "@/components/StaffContractPanel";
import { CUSTOM_PALETTE, type AppColours } from "@shared/appSkins";
import { applyAppSkin } from "@/lib/appSkin";
import { computeContributions, type PayrollRules, type CpfRules } from "@shared/payrollRules";
import { countryOf } from "@shared/countries";
import { SongSystemTable, type SystemSong } from "@/components/SongSystemTable";
import { ADMIN_TABS, STAFF_TABS, MANAGER_TABS, OPT_IN_TABS, tabsForRole, visibleTabs, type AdminRole } from "@shared/adminTabs";

// Display text for a stored value (status, type…): its translation when a key exists, else the raw value.
const tv = (t: (k: string) => string, key: string, raw: any) => (translations[key] ? t(key) : String(raw ?? ""));
const tabKey = (tab: string) => "admin.tab." + tab.replace(/[^A-Za-z]/g, "");
// The admin-panel view this account gets (manager = staff account with company role manager).
// The tabs this account sees: its kind's tabs, narrowed by what the main admin ticked for this person.
function useMyTabs(role: AdminRole): string[] {
  const { user } = useAuth();
  const { data } = useQuery<{ tabs: string[] | null }>({ queryKey: ["/api/reborn/my-tabs"], queryFn: () => apiRequest("GET", "/api/reborn/my-tabs").then((r) => r.json()), enabled: !!user, staleTime: 60_000 });
  return visibleTabs(role, data?.tabs);
}


export default function RebornAdmin() {
  const { user } = useAuth();
  // BridgeX has its own accounts; another company's admin has no shortcut into it.
  const { isWhiteLabel } = useTenantBrand();
  const isFullAdmin = (user as any)?.role === "admin";
  const role = useAdminRole();
  const modules = useModules();
  const ALL_TABS = useMyTabs(role);
  const isViewOnly = useViewOnly();
  const TABS = ALL_TABS.filter((t) => moduleEnabled(modules, ADMIN_TAB_MODULE[t]));
  // ?tab=Errors (from an error alert) opens that tab.
  const [tab, setTab] = useState<string>(() => { try { return new URLSearchParams(window.location.search).get("tab") || "Overview"; } catch { return "Overview"; } });
  const [showBuddyAdmin, setShowBuddyAdmin] = useState(false); // Buddy Table admin lives inside Admin only (Zen 2026-12-29)
  const { t } = useTranslation();
  const go = (tb: string) => { if (tb === "POS") { window.location.href = "/pos"; return; } setTab(tb); };
  return (
    <RebornLayout active="/reborn-admin" title={t("admin.title")} wide>
      {isFullAdmin && !isWhiteLabel && <a href="/bridgex" className="mb-4 flex items-center justify-between rounded-2xl border border-cyan-400/25 bg-cyan-400/10 p-4 text-cyan-100"><span><b className="block">{t("admin.companySetup")}</b><span className="text-xs text-cyan-100/60">{t("admin.companySetupHint")}</span></span><span className="rounded-lg bg-cyan-300 px-3 py-2 text-xs font-bold text-slate-950">{t("admin.c.open")}</span></a>}
      {isViewOnly && <p role="status" className="mb-3 rounded-xl border border-sky-400/30 bg-sky-400/10 p-3 text-xs text-sky-100">{t("admin.viewOnly")}</p>}
      {/* Buddy Table 拼桌 admin: inside Admin only, never on the guest page. */}
      <button type="button" onClick={() => setShowBuddyAdmin(!showBuddyAdmin)} className="mb-4 flex w-full items-center justify-between rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-left text-amber-100"><span><b className="block">🍻 {t("hm.dash.buddyAdmin")}</b><span className="text-xs text-amber-100/60">{t("hm.dash.buddyAdminDesc")}</span></span><span className="rounded-lg bg-amber-300 px-3 py-2 text-xs font-bold text-slate-950">{showBuddyAdmin ? "▾" : t("admin.c.open")}</span></button>
      {showBuddyAdmin && <BuddyTableAdmin />}
      <div className="flex gap-1 p-1 rounded-2xl bg-white/5 border border-white/10 mb-5 overflow-x-auto">
        {TABS.map((tb) => (
          <button key={tb} onClick={() => go(tb)} className={`flex-1 min-w-[92px] py-2 px-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1.5 ${tab === tb ? "text-black" : "text-white/60"}`} style={tab === tb ? { background: "linear-gradient(90deg,#c9a84c,#f0d787)" } : undefined}>{TAB_ICON[tb]}{t(tabKey(tb))}</button>
        ))}
      </div>
      {tab === "Overview" && <Overview onGo={go} />}
      {tab === "Bookings" && <AdminBookings />}
      {tab === "Bottles" && <AdminBottles />}
      {tab === "Pet" && <div className="space-y-6"><PuzzleAdmin /><PetLook /><Codes /><Pills /></div>}
      {tab === "Sales" && (role === "admin" || role === "manager") && <DailySales />}
      {tab === "Sales" && <TeamSales />}
      {tab === "Prizes" && <Prizes />}
      {tab === "Redemptions" && <><QuestReview /><Redemptions /></>}
      {tab === "FAQ" && <Faq />}
      {tab === "QR" && <QrCodes />}
      {tab === "Songs" && <Songs />}
      {tab === "Requests" && <SongRequests />}
      {tab === "Gifts" && <GiftTypes />}
      {tab === "Features" && <AppFeatures />}
      {tab === "Security" && <Suspense fallback={null}><SecurityPanel /></Suspense>}
      {tab === "Lights" && <Suspense fallback={null}><LightsTvPanel /></Suspense>}
      {tab === "Settings" && <Settings />}
      {tab === "Users" && <Members />}
      {tab === "Top-ups" && <TopUps />}
      {tab === "Events" && <Events />}
      {tab === "Broadcast" && <Broadcast />}
      {tab === "Products" && <Products />}
      {tab === "Inventory" && <Inventory />}
      {tab === "Accounting" && <Accounting />}
      {tab === "Expenses" && <ExpensesPanel />}
      {tab === "Games" && <GamesAdmin />}
      {tab === "Payroll" && <Payroll />}
      {tab === "Staff" && <StaffHr isAdmin={isFullAdmin} />}
      {tab === "Leaderboard" && <StaffLeaderboard />}
      {tab === "Feedback" && <CompanyFeedback />}
      {tab === "CRM" && <Crm />}
      {tab === "Logs" && <Logs />}
      {tab === "Errors" && <ErrorWatch canClear={isFullAdmin} />}
    </RebornLayout>
  );
}

// Admin › App features: switch each member feature on or off (saved straight away).
function AppFeatures() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<{ disabled: string[] }>({ queryKey: ["/api/reborn/features"], queryFn: () => apiRequest("GET", "/api/reborn/features").then((r) => r.json()) });
  const off = new Set(data?.disabled || []);
  const save = useMutation({
    mutationFn: (disabled: string[]) => apiRequest("POST", "/api/reborn/admin/features", { disabled }).then((r) => r.json()),
    onMutate: (disabled) => { qc.setQueryData(["/api/reborn/features"], { disabled }); },
    onSuccess: (d: any) => { qc.setQueryData(["/api/reborn/features"], { disabled: d.disabled }); toast({ title: t("admin.feat.saved") }); },
    onError: (e: any) => { qc.invalidateQueries({ queryKey: ["/api/reborn/features"] }); toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }); },
  });
  const toggle = (key: string) => { const next = new Set(off); next.has(key) ? next.delete(key) : next.add(key); save.mutate(Array.from(next)); };
  const onCount = APP_FEATURES.length - APP_FEATURES.filter((f) => off.has(f.key)).length;
  return (
    <Card>
      <h3 className="font-bold mb-1 flex items-center gap-2"><ToggleRight className="w-4 h-4 text-amber-300" /> {t("admin.feat.title")}</h3>
      <p className="text-xs text-white/50 mb-1">{t("admin.feat.hint")}</p>
      <p className="text-xs text-amber-200/80 mb-3">{t("admin.feat.count", { n: onCount, total: APP_FEATURES.length })}</p>
      <div className="space-y-2">
        {APP_FEATURES.map((f) => {
          const on = !off.has(f.key);
          return (
            <button key={f.key} type="button" role="switch" aria-checked={on} onClick={() => toggle(f.key)} disabled={save.isPending}
              className={`w-full flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors ${on ? "border-emerald-400/40 bg-emerald-400/10" : "border-white/10 bg-black/30 opacity-70"}`}>
              <span className="text-2xl w-9 text-center shrink-0" aria-hidden>{f.icon}</span>
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-white truncate">{t(f.label)}</span>
                <span className="block text-[11px] text-white/45 truncate">{t(f.desc)}</span>
              </span>
              <span className={`shrink-0 text-[11px] font-black uppercase tracking-wide ${on ? "text-emerald-300" : "text-white/40"}`}>{on ? t("admin.feat.on") : t("admin.feat.off")}</span>
              <span className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${on ? "bg-emerald-400" : "bg-white/15"}`}>
                <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ left: on ? 22 : 2 }} />
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function Broadcast() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const blank = { subject: "", body: "", image: "", channels: { inapp: true, email: true, whatsapp: false } };
  const [f, setF] = useState(blank);
  const send = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/broadcast", f).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { if (!ok) { toast({ title: t("admin.c.failed"), description: d.message, variant: "destructive" }); return; } toast({ title: t("admin.bc.sent"), description: d.message }); setF(blank); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const chosen = f.channels.inapp || f.channels.email || f.channels.whatsapp;
  return (
    <Card>
      <h3 className="font-bold mb-1 flex items-center gap-2"><Megaphone className="w-4 h-4 text-amber-300" /> {t("admin.bc.title")}</h3>
      <p className="text-xs text-white/50 mb-3">{t("admin.bc.hint")}</p>
      <input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder={t("admin.bc.subject")} className={inp + " w-full mb-2"} />
      <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder={t("admin.bc.message")} rows={5} className={inp + " w-full mb-3"} />
      <div className="mb-3">
        <p className="text-[11px] text-white/45 mb-1.5">{t("admin.bc.image")}</p>
        <ImageUpload value={f.image} onChange={(image) => setF({ ...f, image })} output="jpeg" maxDim={1080} quality={0.85} label={t("admin.bc.addImage")} />
      </div>
      <p className="text-[11px] text-white/45 mb-1.5">{t("admin.bc.via")}</p>
      <div className="mb-2" style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 96px), 1fr))" }}>
        {([["inapp", "💬", t("admin.bc.chChat")], ["email", "✉️", t("admin.bc.chEmail")], ["whatsapp", "🟢", t("admin.bc.chWa")]] as const).map(([v, ic, l]) => {
          const on = f.channels[v];
          return (
            <button key={v} type="button" aria-pressed={on} onClick={() => setF({ ...f, channels: { ...f.channels, [v]: !on } })}
              className={`py-2.5 px-1.5 rounded-xl border text-[13px] leading-tight font-semibold inline-flex items-center justify-center gap-1 ${on ? "border-amber-400 bg-amber-400/15 text-amber-200" : "border-white/10 bg-black/30 text-white/50"}`}>
              <span aria-hidden className="text-xs">{on ? "✅" : ic}</span>{l}
            </button>
          );
        })}
      </div>
      {f.channels.whatsapp && <p className="text-[11px] text-emerald-300/80 mb-3">{t("admin.bc.waHint")}</p>}
      <button onClick={() => { if (confirm(t("admin.bc.confirm"))) send.mutate(); }} disabled={send.isPending || !chosen || !f.subject.trim() || !f.body.trim()} className={btn + " mt-1 disabled:opacity-50"}>{send.isPending ? t("admin.c.sending") : t("admin.bc.send")}</button>
    </Card>
  );
}

const TAB_ICON: Record<string, JSX.Element> = {
  QR: <QrCode className="w-4 h-4" />, Expenses: <Calculator className="w-4 h-4" />,
  Overview: <LayoutGrid className="w-4 h-4" />, Requests: <Music2 className="w-4 h-4" />, Redemptions: <Gift className="w-4 h-4" />,
  "Top-ups": <Coins className="w-4 h-4" />, Pet: <PawPrint className="w-4 h-4" />, Sales: <Coins className="w-4 h-4" />, POS: <Receipt className="w-4 h-4" />,
  Songs: <Music2 className="w-4 h-4" />, Events: <Megaphone className="w-4 h-4" />, Broadcast: <Send className="w-4 h-4" />,
  Users: <UsersIcon className="w-4 h-4" />, Products: <Package className="w-4 h-4" />, Accounting: <Calculator className="w-4 h-4" />,
  Prizes: <Disc3 className="w-4 h-4" />, Gifts: <Sparkles className="w-4 h-4" />, FAQ: <HelpCircle className="w-4 h-4" />,
  Features: <ToggleRight className="w-4 h-4" />, Settings: <SettingsIcon className="w-4 h-4" />, Logs: <ScrollText className="w-4 h-4" />, Errors: <AlertTriangle className="w-4 h-4" />,
  Inventory: <Boxes className="w-4 h-4" />, CRM: <Contact className="w-4 h-4" />, Bookings: <CalendarDays className="w-4 h-4" />, Bottles: <Wine className="w-4 h-4" />,
  Staff: <Clock className="w-4 h-4" />, Payroll: <Calculator className="w-4 h-4" />, Leaderboard: <Sparkles className="w-4 h-4" />, Feedback: <MessageCircle className="w-4 h-4" />, Games: <Gamepad2 className="w-4 h-4" />,
  Lights: <Lightbulb className="w-4 h-4" />, Security: <ShieldCheck className="w-4 h-4" />,
};

// Each admin section's colour for its tile.
const TAB_COLOR: Record<string, string> = {
  QR: "#f3b52f",
  Requests: "#a855f7", Redemptions: "#ec4899", "Top-ups": "#f59e0b", Pet: "#06b6d4", Sales: "#22c55e", POS: "#f59e0b", Songs: "#8b5cf6",
  Events: "#f97316", Broadcast: "#3b82f6", Users: "#22c55e", Products: "#14b8a6", Accounting: "#10b981", Prizes: "#eab308",
  Gifts: "#f472b6", FAQ: "#60a5fa", Settings: "#94a3b8", Logs: "#64748b", Errors: "#ef4444", Inventory: "#0ea5e9", CRM: "#6366f1",
  Bookings: "#f59e0b", Bottles: "#e11d48", Staff: "#84cc16", Payroll: "#059669", Leaderboard: "#facc15", Feedback: "#fb7185", Games: "#d946ef", Lights: "#fde047", Security: "#38bdf8",
};

function Overview({ onGo }: { onGo: (tab: string) => void }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const isFullAdmin = (user as any)?.role === "admin";
  const role = useAdminRole();
  const myTabs = useMyTabs(role);
  const { data: o } = useQuery<any>({ queryKey: ["/api/reborn/admin/overview"], queryFn: () => apiRequest("GET", "/api/reborn/admin/overview").then((r) => r.json()), refetchInterval: 15000 });
  const cards = [
    { tab: "Requests", label: t("admin.ov.songRequests"), count: o?.songRequests, hot: true },
    { tab: "Redemptions", label: t("admin.ov.redemptions"), count: o?.redemptions, hot: true },
    { tab: "Top-ups", label: t("admin.ov.topups"), count: o?.topups, hot: true },
    { tab: "Users", label: t("admin.ov.members"), count: o?.users, admin: true },
    { tab: "Products", label: t("admin.ov.products"), count: o?.products, admin: true },
    { tab: "Products", label: t("admin.ov.lowStock"), count: o?.lowStock, warn: true, admin: true },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
        {cards.filter((c) => !c.admin || isFullAdmin).map((c, i) => {
          const live = (c.hot || c.warn) && c.count > 0;
          const col = c.warn ? (c.count > 0 ? "#ef4444" : "#64748b") : TAB_COLOR[c.tab];
          return (
            <button key={i} onClick={() => onGo(c.tab)} className={`stat-tile ${live ? "stat-hot" : ""}`} style={{ ["--c" as any]: col }}>
              <span className="ic">{TAB_ICON[c.tab]}</span>
              <div className="flex items-start justify-between gap-1">
                <span className="num">{c.count ?? "—"}</span>
                {c.hot && c.count > 0 && <span className="text-[10px] font-black text-black bg-amber-300 px-1.5 py-0.5 rounded-full shadow-[0_0_10px_rgba(252,211,77,.6)]">{t("admin.ov.pending", { n: c.count })}</span>}
              </div>
              <p className="lbl">{c.label}</p>
            </button>
          );
        })}
      </div>
      <StaffGuideButton />
      <h2 className="arc-head">{t("admin.ov.openSection")}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {myTabs.filter((tb) => tb !== "Overview").map((tb, i) => (
          <button key={tb} onClick={() => onGo(tb)} className="feat-tile" style={{ ["--c" as any]: TAB_COLOR[tb] || "#c9a84c", ["--d" as any]: `${(i % 6) * 0.8}s` }}>
            <span className="feat-badge">{TAB_ICON[tb]}</span>
            <span className="feat-title">{t(tabKey(tb))}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Members() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "admin">("all");
  const [sort, setSort] = useState<"recent" | "tokens">("recent");
  const key = ["/api/reborn/admin/users", q, filter, sort];
  const { data, refetch } = useQuery<any>({ queryKey: key, queryFn: () => apiRequest("GET", `/api/reborn/admin/users?q=${encodeURIComponent(q)}&filter=${filter}&sort=${sort}`).then((r) => r.json()) });
  const users: any[] = data?.users || [];
  const summary = data?.summary;
  const { user } = useAuth();
  const isFullAdmin = (user as any)?.role === "admin";
  const { data: positions = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/staff-positions"], queryFn: () => apiRequest("GET", "/api/reborn/admin/staff-positions").then((r) => r.json()), enabled: isFullAdmin });
  const { data: tabAccess = {}, refetch: refetchAccess } = useQuery<Record<string, string[]>>({ queryKey: ["/api/reborn/admin/tab-access"], queryFn: () => apiRequest("GET", "/api/reborn/admin/tab-access").then((r) => r.json()), enabled: isFullAdmin });
  const save = useMutation({ mutationFn: (u: any) => apiRequest("POST", `/api/reborn/admin/users/${u.id}`, u).then((r) => r.json()), onSuccess: () => { toast({ title: t("admin.m.updated") }); refetch(); }, onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }) });
  const del = useMutation({ mutationFn: (id: string) => apiRequest("DELETE", `/api/reborn/admin/users/${id}`, {}).then((r) => r.json()), onSuccess: (d: any) => { toast({ title: d.message || t("admin.c.deleted") }); refetch(); }, onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }) });
  return (
    <div>
      {summary && (
        <div className="grid grid-cols-3 gap-2 mb-3">
          <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 text-center"><p className="text-[11px] text-white/50">{t("admin.m.users")}</p><p className="font-extrabold">{summary.totalUsers}</p></div>
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-2.5 text-center"><p className="text-[11px] text-white/50">{t("admin.m.totalTokens")}</p><p className="font-extrabold text-amber-300">{summary.totalTokens}</p></div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 text-center"><p className="text-[11px] text-white/50">{t("admin.m.totalPoints")}</p><p className="font-extrabold">{summary.totalPoints}</p></div>
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.m.search")} className={inp + " w-full mb-2"} />
      <div className="flex flex-wrap gap-2 mb-3">
        {(["all", "active", "admin"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${filter === f ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.m.filter." + f)}</button>)}
        <button onClick={() => setSort(sort === "tokens" ? "recent" : "tokens")} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${sort === "tokens" ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.m.sort", { s: sort === "tokens" ? t("admin.m.sortTokens") : t("admin.m.sortRecent") })}</button>
      </div>
      {!isFullAdmin && <p className="text-xs text-white/40 mb-3">{t("admin.m.onlyAdmins")}</p>}
      <div className="space-y-3">{users.map((u) => <MemberRow key={u.id} u={u} positions={positions} editable={isFullAdmin} tabs={tabAccess[u.id] ?? null} onTabsSaved={refetchAccess} onSave={save.mutate} onDelete={(id: string) => del.mutate(id)} />)}</div>
      {isFullAdmin && <ResetNumbers />}
    </div>
  );
}
// Deleting a person takes two taps in the page itself: the first asks, the second deletes.
function DeleteUserButton({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  const { t } = useTranslation();
  const [isAsking, setIsAsking] = useState(false);
  if (!isAsking) return <button type="button" onClick={() => setIsAsking(true)} aria-label={t("admin.c.delete")} title={t("admin.c.delete")} className="w-10 h-10 min-h-0 p-0 rounded-lg bg-white/5 border border-white/10 text-red-300 inline-flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" onClick={onConfirm} className="min-h-[40px] px-3 rounded-lg text-xs font-bold bg-red-500 text-white">{t("admin.prod.deleteSure", { name })}</button>
      <button type="button" onClick={() => setIsAsking(false)} aria-label={t("admin.c.close")} className="w-10 h-10 min-h-0 p-0 rounded-lg bg-white/5 border border-white/10 text-white/70 inline-flex items-center justify-center"><X className="w-4 h-4" /></button>
    </span>
  );
}

// The main admin ticks which buttons of the admin page one person can see. Only buttons that kind of account has can be ticked; Overview stays.
function TabAccessBox({ u, tabs, onSaved }: { u: any; tabs: string[] | null; onSaved: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const role: AdminRole = u.role === "staff" && u.member_role === "manager" ? "manager" : u.role === "staff" && u.staff_kind === "guard" ? "security" : (u.role as AdminRole);
  const all = [...tabsForRole(role), ...(role === "staff" ? OPT_IN_TABS : [])]; // Expenses is switched on per person for staff
  const [isOpen, setIsOpen] = useState(false);
  const [ticked, setTicked] = useState<string[]>(() => visibleTabs(role, tabs));
  const save = useMutation({
    mutationFn: (next: string[] | null) => apiRequest("PUT", `/api/reborn/admin/tab-access/${u.id}`, { tabs: next }).then((r) => r.json()),
    onSuccess: (d: { tabs: string[] | null }) => { toast({ title: t("admin.ta.saved") }); setTicked(visibleTabs(role, d.tabs)); onSaved(); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const flip = (tab: string) => setTicked((current) => (current.includes(tab) ? current.filter((x) => x !== tab) : [...current, tab]));
  return (
    <div className="mt-3 border-t border-white/10 pt-2">
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="min-h-0 p-0 text-left text-cyan-200" style={{ fontSize: 12, fontWeight: 600 }}>{t("admin.ta.title")}{tabs ? ` · ${t("admin.ta.limited", { n: String(tabs.length) })}` : ""} {isOpen ? "▲" : "▼"}</button>
      {isOpen && (
        <div className="mt-2 space-y-2">
          <p className="text-[11px] text-white/45">{t("admin.ta.hint")}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {all.map((tab) => (
              <label key={tab} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs ${ticked.includes(tab) ? "border-emerald-400/40 bg-emerald-400/10" : "border-white/10 bg-white/5 text-white/50"}`}>
                <input type="checkbox" checked={ticked.includes(tab) || tab === "Overview"} disabled={tab === "Overview"} onChange={() => flip(tab)} />{t(tabKey(tab))}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => save.mutate(null)} disabled={save.isPending || !tabs} className="min-h-[40px] px-3 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-white/70 disabled:opacity-40">{t("admin.ta.reset")}</button>
            <button type="button" onClick={() => save.mutate(ticked)} disabled={save.isPending} className="min-h-[40px] px-4 rounded-lg text-xs font-bold bg-amber-400 text-black disabled:opacity-40">{t("admin.c.save")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Main admin: the staff member's real name, when their account uses another one. It is what contacts, the schedule, payroll, contracts and payslips show.
function RealName({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const key = ["/api/reborn/admin/staff-real-names"];
  const { data: names = {} } = useQuery<Record<string, string>>({ queryKey: key, queryFn: () => apiRequest("GET", "/api/reborn/admin/staff-real-names").then((r) => r.json()) });
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? names[userId] ?? "";
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", `/api/reborn/admin/staff-real-name/${userId}`, { name: shown }).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message }); setDraft(null); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/payroll"] }); },
  });
  return (
    <label className="mt-3 block border-t border-white/10 pt-2 text-[11px] text-white/50">{t("admin.m.realName")}
      <span className="mt-1 flex gap-2">
        <input value={shown} maxLength={120} onChange={(e) => setDraft(e.target.value)} placeholder={t("admin.m.realNamePh")} className={inp + " min-w-0 flex-1"} />
        <button type="button" onClick={() => save.mutate()} disabled={save.isPending || draft === null} className="rounded-xl bg-amber-400 px-4 text-sm font-bold text-black disabled:opacity-40">{t("admin.set.save")}</button>
      </span>
      <span className="mt-1 block text-white/40">{t("admin.m.realNameHint")}</span>
    </label>
  );
}

// Main admin: tick whether this person is shown to members in Support › Rate staff (leave a shareholder out).
function RatingVisibility({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ["/api/reborn/admin/rating-hidden"];
  const { data: hidden = [] } = useQuery<string[]>({ queryKey: key, queryFn: () => apiRequest("GET", "/api/reborn/admin/rating-hidden").then((r) => r.json()) });
  const save = useMutation({
    mutationFn: (isHidden: boolean) => apiRequest("PUT", `/api/reborn/admin/rating-hidden/${userId}`, { hidden: isHidden }).then((r) => r.json()),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  return <label className="mt-3 flex items-center gap-2 border-t border-white/10 pt-2 text-xs text-white/70"><input type="checkbox" checked={!hidden.includes(userId)} disabled={save.isPending} onChange={(e) => save.mutate(!e.target.checked)} />{t("admin.m.showInRating")}</label>;
}

function MemberRow({ u, positions = [], editable, tabs = null, onTabsSaved, onSave, onDelete }: any) {
  const { user: me } = useAuth();
  const [e, setE] = useState(() => (u.partner ? { ...u, role: "partner" } : u.role === "staff" && u.member_role === "manager" ? { ...u, role: "manager" } : u.role === "staff" && u.staff_kind === "guard" ? { ...u, role: "security" } : u)); // manager shows as its own role
  const { t } = useTranslation();
  return (
    <Card>
      <p className="font-semibold text-sm">{u.firstName || u.username || t("admin.c.member")} <span className="text-white/40">· {u.email}</span></p>
      <p className="text-[11px] text-white/40 mb-2">{t("admin.c.idLabel", { id: u.id })}</p>
      {editable ? (
        <>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <label className="text-xs text-white/50">{t("admin.m.firstName")}<input value={e.firstName || ""} onChange={(x) => setE({ ...e, firstName: x.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50">{t("admin.m.lastName")}<input value={e.lastName || ""} onChange={(x) => setE({ ...e, lastName: x.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50 col-span-2">{t("admin.c.email")}<input value={e.email || ""} onChange={(x) => setE({ ...e, email: x.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50 col-span-2">{t("admin.m.username")}<input value={e.username || ""} onChange={(x) => setE({ ...e, username: x.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50 col-span-2">{t("admin.m.cardNo")}<input value={e.membershipCardNumber || ""} onChange={(x) => setE({ ...e, membershipCardNumber: x.target.value })} placeholder={t("admin.m.cardNoPh")} className={inp + " w-full"} /></label>
            <div className="col-span-2"><span className="text-xs text-white/50">{t("admin.m.resetPw")}</span><PasswordInput value={e.password || ""} onChange={(v) => setE({ ...e, password: v })} placeholder={t("admin.m.newPw")} className={inp + " w-full"} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-white/50">{t("admin.m.credits")}<input type="number" value={e.credits} onChange={(x) => setE({ ...e, credits: x.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50">{t("admin.m.points")}<input type="number" value={e.loyaltyPoints} onChange={(x) => setE({ ...e, loyaltyPoints: Number(x.target.value) })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50">{t("admin.m.tokens")}<input type="number" value={e.tokens} onChange={(x) => setE({ ...e, tokens: Number(x.target.value) })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50">KGOLD<input type="number" value={e.kgold} onChange={(x) => setE({ ...e, kgold: Number(x.target.value) })} className={inp + " w-full"} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <label className="text-xs text-white/50">{t("admin.m.role")}
              <select value={e.role === "staff" && e.member_role === "manager" ? "manager" : e.role || "user"} onChange={(x) => setE({ ...e, role: x.target.value, member_role: x.target.value })} className={inp + " ml-1"}>
                <option value="user">{t("admin.role.user")}</option><option value="staff">{t("admin.role.staffSub")}</option><option value="manager">{t("admin.role.managerSub")}</option><option value="security">{t("admin.role.securitySub")}</option><option value="partner">{t("admin.role.partnerSub")}</option><option value="admin">{t("admin.role.admin")}</option>
              </select>
            </label>
            {(e.role === "staff" || e.role === "manager" || e.role === "security" || e.role === "partner" || e.role === "admin") && <label className="text-xs text-white/50">{t("admin.m.position")}
              <select value={e.position_id || ""} onChange={(x) => setE({ ...e, positionId: x.target.value, position_id: x.target.value })} className={inp + " ml-1"}>
                <option value="">{t("admin.m.selectPosition")}</option>{positions.map((p:any) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {onDelete && <DeleteUserButton name={u.firstName || u.username || u.email || ""} onConfirm={() => onDelete(u.id)} />}
            <button onClick={() => onSave(e)} className={btn}>{t("admin.c.save")}</button>
          </div>
          {["admin", "staff"].includes(u.role) && <RealName userId={u.id} />}
          {["admin", "staff"].includes(u.role) && <RatingVisibility userId={u.id} />}
          {["admin", "staff"].includes(u.role) && u.id !== (me as any)?.id && <TabAccessBox key={`${u.id}-${u.role}-${u.member_role}`} u={u} tabs={tabs} onSaved={onTabsSaved} />}
        </>
      ) : (
        <p className="text-xs text-white/60">{t("admin.m.summaryLine", { credits: u.credits, points: u.loyaltyPoints, tokens: u.tokens, kgold: u.kgold })} · <b>{u.partner ? t("admin.role.partner") : u.role === "staff" && u.member_role === "manager" ? t("admin.role.manager") : u.role === "staff" && u.staff_kind === "guard" ? t("admin.role.security") : tv(t, "admin.role." + u.role, u.role)}</b></p>
      )}
    </Card>
  );
}

function TopUps() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/topups"], queryFn: () => apiRequest("GET", "/api/reborn/admin/topups").then((r) => r.json()), refetchInterval: 15000 });
  const act = useMutation({ mutationFn: ({ id, approve }: any) => apiRequest("POST", `/api/reborn/admin/topups/${id}`, { approve }), onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/topups"] }) });
  if (rows.length === 0) return <Empty text={t("admin.tu.empty")} />;
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <Card key={r.id}>
          <div className="flex items-center gap-3">
            <Coins className="w-5 h-5 text-amber-300" />
            <div className="flex-1 min-w-0"><p className="font-semibold text-sm">{moneySymbol()} {Number(r.amount).toLocaleString()}</p><p className="text-xs text-white/40 truncate">{r.paymentMethod} · {t("admin.c.userShort", { id: r.userId?.slice(0, 8) })} · {new Date(r.createdAt).toLocaleString(localeTag())}</p></div>
            <button onClick={() => act.mutate({ id: r.id, approve: true })} className={btnSave}><Check className="w-4 h-4" /> {t("admin.c.approve")}</button>
            <button onClick={() => act.mutate({ id: r.id, approve: false })} className={btnDel}><X className="w-4 h-4" /></button>
          </div>
        </Card>
      ))}
    </div>
  );
}

function Events() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/events"], queryFn: () => apiRequest("GET", "/api/reborn/admin/events").then((r) => r.json()) });
  const inv = () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/events"] });
  // "Post event" opens an empty form: nothing is published (or sent to members) until it is saved with a title. Old events stay as they are.
  const [draft, setDraft] = useState<any | null>(null);
  const add = useMutation({ mutationFn: (ev: any) => apiRequest("POST", "/api/reborn/admin/events", ev).then((r) => r.json()), onSuccess: () => { setDraft(null); inv(); } });
  const save = useMutation({ mutationFn: (ev: any) => apiRequest("PUT", `/api/reborn/admin/events/${ev.id}`, ev).then((r) => r.json()), onSuccess: inv });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/events/${id}`), onSuccess: inv });
  return (
    <div>
      <button onClick={() => setDraft({ title: "", body: "", startDate: "", endDate: "", imageUrl: "", active: true, showOnLogin: true })} disabled={!!draft} className={btn + " mb-4 disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.ev.post")}</button>
      <div className="space-y-3">{draft && <EventRow key="new" ev={draft} isNew onSave={add.mutate} onDelete={() => setDraft(null)} />}{rows.map((ev) => <EventRow key={ev.id} ev={ev} onSave={save.mutate} onDelete={del.mutate} />)}</div>
    </div>
  );
}
function EventRow({ ev, onSave, onDelete, isNew = false }: any) {
  const [e, setE] = useState(ev);
  const { t } = useTranslation();
  return (
    <Card>
      <input value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} placeholder={t("admin.ev.title")} className={inp + " w-full mb-2"} />
      <textarea value={e.body || ""} onChange={(x) => setE({ ...e, body: x.target.value })} placeholder={t("admin.ev.details")} rows={2} className={inp + " w-full mb-2"} />
      <div className="grid grid-cols-2 gap-2 mb-1">
        <label className="text-[11px] text-white/50">{t("admin.ev.startDate")}<input type="date" value={e.startDate || ""} onChange={(x) => setE({ ...e, startDate: x.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
        <label className="text-[11px] text-white/50">{t("admin.ev.endDate")}<input type="date" value={e.endDate || ""} min={e.startDate || undefined} onChange={(x) => setE({ ...e, endDate: x.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
      </div>
      <p className="text-[10px] text-white/35 mb-2">{t("admin.ev.dateHint")}</p>
      <div className="mb-2"><p className="text-xs text-white/50 mb-1">{t("admin.ev.image")}</p><ImageUpload value={e.imageUrl} onChange={(v) => setE({ ...e, imageUrl: v })} label={t("admin.c.uploadImage")} output="jpeg" maxDim={2000} quality={0.92} /></div>
      <p className="text-[10px] text-white/35 -mt-1 mb-2">{t("admin.ev.imageHint")}</p>
      <div className="flex items-center gap-3">
        <label className="text-xs text-white/50 flex items-center gap-1"><input type="checkbox" checked={e.active} onChange={(x) => setE({ ...e, active: x.target.checked })} /> {t("admin.c.active")}</label>
        <label className="text-xs text-white/50 flex items-center gap-1"><input type="checkbox" checked={e.showOnLogin} onChange={(x) => setE({ ...e, showOnLogin: x.target.checked })} /> {t("admin.ev.showLogin")}</label>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={() => onSave(e)} disabled={isNew && !String(e.title || "").trim()} className={btnSave + " flex-1 justify-center disabled:opacity-50"}><Check className="w-4 h-4" /> {isNew ? t("admin.ev.post") : t("admin.c.save")}</button>
        <button onClick={() => onDelete(ev.id)} className={btnDel}>{isNew ? <>{t("admin.c.cancel")}</> : <><Trash2 className="w-4 h-4" /> {t("admin.c.delete")}</>}</button>
      </div>
    </Card>
  );
}

// Accounting lines whose photo may be replaced (the server allows the same ones to be edited).
const PHOTO_REPLACEABLE_REFS = ["stock_movement", "receipt", "receipt_expense"];
const isPhotoReplaceable = (refType: string | null) => !refType || PHOTO_REPLACEABLE_REFS.includes(refType);

function Logs() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState<number | null>(null);
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/logs"], queryFn: () => apiRequest("GET", "/api/reborn/admin/logs").then((r) => r.json()), refetchInterval: 20000 });
  const undo = useMutation({
    mutationFn: (billId: string) => apiRequest("POST", `/api/reborn/admin/accounting/orders/${billId}/undo-refund`).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); setAsking(null); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/logs"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] }); },
    onError: (e: any) => { toast({ title: t("admin.log.undoFailed"), description: e.message, variant: "destructive" }); setAsking(null); },
  });
  if (rows.length === 0) return <Empty text={t("admin.log.empty")} />;
  // The newest entry of a bill decides: a refund that was already undone (or refunded again later) shows the button only on the latest refund.
  const latestOfBill = new Map<string, number>();
  for (const l of rows) if (l.targetType === "pos_order" && (l.action === "refund" || l.action === "undo_refund") && !latestOfBill.has(l.targetId)) latestOfBill.set(l.targetId, l.id);
  return (
    <div className="space-y-1.5">
      {rows.map((l) => {
        const canUndo = l.action === "refund" && l.targetType === "pos_order" && latestOfBill.get(l.targetId) === l.id;
        return (
          <div key={l.id} className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs">
            <div className="flex justify-between"><span className="font-semibold">{l.description}</span><span className="text-white/30">{new Date(l.createdAt).toLocaleString(localeTag())}</span></div>
            <span className="text-white/40">{l.action} · {l.entityType} · {t("admin.log.by")} <span className="text-amber-300/80">{l.adminName || l.adminUserId?.slice(0, 8)}</span></span>
            {canUndo && asking !== l.id && <button onClick={() => setAsking(l.id)} className="mt-2 flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200"><RotateCcw className="h-3 w-3" /> {t("admin.log.undoRefund")}</button>}
            {canUndo && asking === l.id && (
              <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-950/60 p-2">
                <p className="text-[11px] text-amber-100">{t("admin.log.undoSure")}</p>
                <div className="mt-2 flex gap-2">
                  <button disabled={undo.isPending} onClick={() => undo.mutate(l.targetId)} className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-black text-black disabled:opacity-50">{t("admin.log.undoYes")}</button>
                  <button onClick={() => setAsking(null)} className="rounded-lg border border-white/20 px-3 py-1.5 text-[11px] font-bold text-white/80">{t("admin.log.undoNo")}</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Admin › Errors: the error watcher (failed song requests, bookings, POS, orders, check-ins, WhatsApp).
const ERROR_AREAS = ["song", "booking", "pos", "order", "checkin", "whatsapp", "server"];
function ErrorWatch({ canClear }: { canClear: boolean }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [area, setArea] = useState("");
  const [days, setDays] = useState(7);
  const [open, setOpen] = useState<number | null>(null);
  const url = `/api/reborn/admin/errors?days=${days}${area ? `&area=${area}` : ""}`;
  const { data } = useQuery<any>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()), refetchInterval: 20000 });
  const rows: any[] = data?.rows || [];
  const counts = new Map<string, any>((data?.counts || []).map((c: any) => [c.area, c]));
  const total = Array.from(counts.values()).reduce((n, c: any) => n + c.n, 0);
  const clear = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/reborn/admin/errors${area ? `?area=${area}` : ""}`).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/admin/errors") }); },
  });
  const fixUrl = "/api/reborn/admin/errors/fix-request";
  const { data: fixRequest } = useQuery<{ requestedAt: string | null }>({ queryKey: [fixUrl], queryFn: () => apiRequest("GET", fixUrl).then((r) => r.json()), enabled: canClear });
  const askFix = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/errors/request-fix", { area }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: [fixUrl] }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap ${on ? "bg-red-500/20 border-red-400/60 text-red-100" : "bg-white/5 border-white/10 text-white/60"}`;
  return (
    <div>
      <h3 className="font-bold flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-red-400" /> {t("admin.err.title")}</h3>
      {canClear && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" disabled={askFix.isPending} onClick={() => askFix.mutate()} className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">🛠 {t("admin.err.fix")}</button>
          {fixRequest?.requestedAt && <span className="text-[11px] text-white/50">{t("admin.err.fixAt", { time: new Date(fixRequest.requestedAt).toLocaleString(localeTag(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}</span>}
        </div>
      )}
      <p className="text-xs text-white/50 mt-1 mb-3">{t("admin.err.hint")}</p>
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2">
        <button onClick={() => setArea("")} className={chip(!area)}>{t("admin.err.all")} · {total}</button>
        {ERROR_AREAS.map((a) => { const c = counts.get(a); return (
          <button key={a} onClick={() => setArea(a)} className={chip(area === a)}>{t(`admin.err.area.${a}`)} · {c?.n || 0}{c?.today ? <span className="ml-1 text-red-300">({t("admin.err.today", { n: c.today })})</span> : null}</button>
        ); })}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {[1, 7, 30].map((d) => <button key={d} onClick={() => setDays(d)} className={chip(days === d)}>{t("admin.err.days", { n: d })}</button>)}
        {canClear && rows.length > 0 && <button onClick={() => { if (confirm(t("admin.err.clearConfirm"))) clear.mutate(); }} className="ml-auto px-3 py-1.5 rounded-full text-xs font-semibold border border-white/10 text-white/60 inline-flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> {t("admin.err.clear")}</button>}
      </div>
      {rows.length === 0 ? <Empty text={t("admin.err.empty")} /> : (
        <div className="space-y-1.5">
          {rows.map((e) => (
            <button key={e.id} onClick={() => setOpen(open === e.id ? null : e.id)} className="block w-full text-left px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs">
              <div className="flex items-start gap-2">
                <span className={`shrink-0 px-1.5 py-0.5 rounded font-bold ${e.status >= 500 || e.status === 0 ? "bg-red-500/30 text-red-100" : "bg-amber-400/20 text-amber-100"}`}>{e.status || "NET"}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-white/90 break-words">{e.message}</span>
                  <span className="block text-white/40 break-all">{t(`admin.err.area.${e.area}`)} · {e.method} {e.path}{e.source === "client" ? ` · ${t("admin.err.network")}` : ""}</span>
                  {(e.userName || e.userId) && <span className="block text-amber-300/80">{t("admin.err.by", { name: e.userName || e.userId })}</span>}
                </span>
                <span className="shrink-0 text-white/30">{new Date(e.createdAt).toLocaleString(localeTag(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              {open === e.id && e.detail && <pre className="mt-2 p-2 rounded-lg bg-black/40 text-[10px] text-white/60 whitespace-pre-wrap break-all">{e.detail.startsWith("{") ? t("admin.err.sent", { body: e.detail }) : e.detail}</pre>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GiftTypes() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/gifttypes"], queryFn: () => apiRequest("GET", "/api/reborn/admin/gifttypes").then((r) => r.json()) });
  const inv = () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/gifttypes"] });
  const add = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/gifttypes", { name: t("admin.gift.newName"), emoji: "🎁", kgoldCost: 1000 }).then((r) => r.json()), onSuccess: () => { toast({ title: t("admin.gift.added") }); inv(); } });
  const save = useMutation({ mutationFn: (g: any) => apiRequest("PUT", `/api/reborn/admin/gifttypes/${g.id}`, g).then((r) => r.json()), onSuccess: () => { toast({ title: t("admin.gift.saved") }); inv(); }, onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }) });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/gifttypes/${id}`), onSuccess: () => { toast({ title: t("admin.gift.deleted") }); inv(); } });
  return (
    <div>
      <button onClick={() => add.mutate()} className={btn + " mb-4"}><Plus className="w-4 h-4" /> {t("admin.gift.add")}</button>
      <div className="space-y-3">{rows.map((g) => <GiftRow key={g.id} g={g} onSave={save.mutate} onDelete={del.mutate} />)}</div>
      <p className="text-xs text-white/40 mt-3">{t("admin.gift.hint")}</p>
    </div>
  );
}
// Game names are translated via admin.game.<key>.
const GAME_META: Record<string, { emoji: string }> = {
  rps: { emoji: "✊" },
  tap: { emoji: "⛏️" },
  cards: { emoji: "🃏" },
  poker3: { emoji: "🂡" },
  frog: { emoji: "🐸" },
  rlgl: { emoji: "🚦" },
  memory: { emoji: "🧠" },
  bridge: { emoji: "🌉" },
  draw: { emoji: "🎨" },
  dice: { emoji: "🎲" },
  wheel: { emoji: "🎡" },
  riding: { emoji: "👵" },
  timer: { emoji: "⏱️" },
  "789": { emoji: "🎯" },
  stack: { emoji: "🧱" },
  number: { emoji: "🔢" },
  inbetween: { emoji: "🎴" },
  updown: { emoji: "↕️" },
  uno: { emoji: "💥" },
  sixcup: { emoji: "🥤" },
};
const WDAYS = ["1", "2", "3", "4", "5", "6", "0"];
function GamesAdmin() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/games/config"], queryFn: () => apiRequest("GET", "/api/reborn/games/config").then((r) => r.json()) });
  const [cfg, setCfg] = useState<any>(null);
  const [catCfg, setCatCfg] = useState<any>(null);
  const cur = cfg || data?.config;
  const curCat = catCfg || data?.categories;
  const catOrder: string[] = data?.categoryOrder || [];
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/games/config", { config: cur, categories: curCat }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.games.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/games/config"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (!cur) return <Empty text={t("admin.c.loading")} />;
  const setGame = (k: string, patch: any) => setCfg({ ...cur, [k]: { ...cur[k], ...patch } });
  const toggleDay = (k: string, d: number) => {
    const days: number[] = cur[k]?.days || [];
    setGame(k, { days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] });
  };
  const toggleCatDay = (c: string, d: number) => {
    const base = curCat || {};
    const days: number[] = base[c]?.days || [];
    setCatCfg({ ...base, [c]: { days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] } });
  };
  return (
    <div className="space-y-3">
      <Card>
        <h3 className="font-bold text-sm flex items-center gap-2"><Gamepad2 className="w-4 h-4 text-amber-300" /> {t("admin.games.title")}</h3>
        <p className="text-[11px] text-white/50 mt-1">{t("admin.games.hint")}</p>
      </Card>
      {catOrder.length > 0 && (
        <Card>
          <p className="font-bold text-sm mb-1">{t("admin.games.catTitle")}</p>
          <p className="text-[11px] text-white/50 mb-3">{t("admin.games.catHint")}</p>
          {catOrder.map((c) => (
            <div key={c} className="py-2 border-b border-white/5 last:border-0">
              <p className="text-sm font-semibold mb-1.5">{tv(t, "admin.gcat." + c.toLowerCase().replace(/[^a-z0-9]/g, ""), c)}</p>
              <div className="flex flex-wrap gap-1.5">
                {WDAYS.map((d) => {
                  const on = ((curCat?.[c]?.days) || []).includes(Number(d));
                  return <button key={d} onClick={() => toggleCatDay(c, Number(d))} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${on ? "bg-amber-400 text-black" : "bg-white/5 text-white/50"}`}>{t("admin.wd." + d)}</button>;
                })}
              </div>
            </div>
          ))}
        </Card>
      )}
      {Object.keys(GAME_META).map((k) => (
        <Card key={k}>
          <div className="flex items-center justify-between mb-2">
            <p className="font-bold">{GAME_META[k].emoji} {t("admin.game." + k)}</p>
            <label className="flex items-center gap-2 text-sm text-white/70"><input type="checkbox" checked={cur[k]?.enabled !== false} onChange={(e) => setGame(k, { enabled: e.target.checked })} /> {cur[k]?.enabled !== false ? t("admin.c.on") : t("admin.c.off")}</label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {WDAYS.map((d) => {
              const on = (cur[k]?.days || []).includes(Number(d));
              return <button key={d} onClick={() => toggleDay(k, Number(d))} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${on ? "bg-amber-400 text-black" : "bg-white/5 text-white/50"}`}>{t("admin.wd." + d)}</button>;
            })}
          </div>
          {k === "number" && (
            <label className="mt-3 block text-xs text-white/50">{t("admin.games.guesses")} <span className="text-white/30">{t("admin.games.unlimited")}</span>
              <input type="number" inputMode="numeric" min={0} value={cur.number?.dailyLimit ?? 0} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setGame("number", { dailyLimit: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className={inp + " w-full mt-1"} />
            </label>
          )}
        </Card>
      ))}
      <button onClick={() => save.mutate()} className={btn}>{t("admin.games.save")}</button>
      <RankAdmin />
    </div>
  );
}
function RankAdmin() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/rank/config"], queryFn: () => apiRequest("GET", "/api/reborn/rank/config").then((r) => r.json()) });
  const [cfg, setCfg] = useState<any>(null);
  const cur = cfg || data;
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/rank/config", { seasonStarDrop: cur.seasonStarDrop, tiers: cur.tiers }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.rank.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/rank/config"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const newSeason = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/rank/new-season", {}).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: t("admin.rank.seasonStarted", { n: d.season }), description: t("admin.rank.dropped", { n: d.dropped }) }); qc.invalidateQueries({ queryKey: ["/api/reborn/rank/config"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (!cur) return null;
  const setTier = (i: number, patch: any) => setCfg({ ...cur, tiers: cur.tiers.map((t: any, j: number) => (j === i ? { ...t, ...patch } : t)) });
  const addTier = () => setCfg({ ...cur, tiers: [...cur.tiers, { name: t("admin.rank.newTier"), perDiv: 6 }] });
  const delTier = (i: number) => setCfg({ ...cur, tiers: cur.tiers.filter((_: any, j: number) => j !== i) });
  return (
    <>
      <Card>
        <h3 className="font-bold text-sm flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-300" /> {t("admin.rank.title")} <span className="text-white/40 text-xs">{t("admin.rank.season", { n: cur.season })}</span></h3>
        <p className="text-[11px] text-white/50 mt-1 mb-2">{t("admin.rank.hint")}</p>
        <Field label={t("admin.rank.drop")} value={cur.seasonStarDrop} onChange={(v: any) => setCfg({ ...cur, seasonStarDrop: Math.max(0, Number(v) || 0) })} />
        <p className="text-xs text-white/60 mb-1 mt-2">{t("admin.rank.tiers")}</p>
        <div className="space-y-2">
          {cur.tiers.map((tier: any, i: number) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-white/30 text-xs w-4 shrink-0">{i + 1}</span>
              <input value={tier.name} onChange={(e) => setTier(i, { name: e.target.value })} className={inp + " flex-1 min-w-0"} />
              <input type="number" value={tier.perDiv || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setTier(i, { perDiv: Math.max(1, Number(e.target.value) || 1) })} className={inp + " w-14 shrink-0"} title={t("admin.rank.perDiv")} />
              <button onClick={() => delTier(i)} className={btnSm + " shrink-0"}><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
        <button onClick={addTier} className="mt-2 text-xs text-amber-300 font-semibold">{t("admin.rank.addTier")}</button>
        <div className="mt-3 flex gap-2">
          <button onClick={() => save.mutate()} className={btn + " flex-1 justify-center"}>{t("admin.rank.saveLadder")}</button>
        </div>
      </Card>
      <Card>
        <h3 className="font-bold text-sm text-red-200">{t("admin.rank.newSeasonTitle")}</h3>
        <p className="text-[11px] text-white/50 mt-1 mb-2">{t("admin.rank.newSeasonHint", { n: cur.seasonStarDrop })}</p>
        <button onClick={() => { if (confirm(t("admin.rank.newSeasonConfirm", { n: cur.seasonStarDrop }))) newSeason.mutate(); }} disabled={newSeason.isPending} className={btnDel}>{t("admin.rank.newSeasonBtn")}</button>
      </Card>
    </>
  );
}
function GiftRow({ g, onSave, onDelete }: any) {
  const [e, setE] = useState(g);
  const { t } = useTranslation();
  return (
    <Card>
      <div className="flex gap-2 items-center mb-2">
        <input value={e.emoji || ""} onChange={(x) => setE({ ...e, emoji: x.target.value })} className={inp + " w-14 text-center"} />
        <input value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} placeholder={t("admin.gift.name")} className={inp + " flex-1"} />
      </div>
      <div className="mb-2"><p className="text-xs text-white/50 mb-1">{t("admin.gift.image")}</p><ImageUpload value={e.imageUrl} onChange={(v) => setE({ ...e, imageUrl: v })} label={t("admin.c.uploadImage")} /></div>
      <div className="flex flex-wrap gap-2 items-center">
        <label className="text-xs text-white/50">KGOLD<input type="number" inputMode="numeric" value={e.kgoldCost || ""} onFocus={(x) => x.currentTarget.select()} onChange={(x) => setE({ ...e, kgoldCost: Number(x.target.value) })} className={inp + " w-24 ml-1"} /></label>
        <select value={e.animation} onChange={(x) => setE({ ...e, animation: x.target.value })} className={inp}>{["pop", "float", "zoom", "rain", "car", "fireworks", "crown", "diamonds", "kiss", "thumbsup", "lion", "whale", "rocket", "rose", "heart", "drink", "cake", "teddy", "money", "gift", "castle", "love520", "ring", "jet", "forever"].map((a) => <option key={a} value={a}>{t("admin.anim." + a)}</option>)}</select>
        <label className="text-xs text-white/50 flex items-center gap-1"><input type="checkbox" checked={e.active} onChange={(x) => setE({ ...e, active: x.target.checked })} /> {t("admin.c.active")}</label>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={() => onSave(e)} className={btnSave + " flex-1 justify-center"}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
        <button onClick={() => onDelete(g.id)} className={btnDel}><Trash2 className="w-4 h-4" /> {t("admin.c.delete")}</button>
      </div>
    </Card>
  );
}

// Settings › Daily check-in (server/dailyCheckin.ts): on/off, reset on a missed day, and
// the reward for every day, every 7th day and day 30 (points, RP, tokens, KGOLD or a Prize).
function DailyCheckinSettings() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/daily-checkin"], queryFn: () => apiRequest("GET", "/api/reborn/admin/daily-checkin").then((r) => r.json()) });
  const { data: prizes = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/prizes"], queryFn: () => apiRequest("GET", "/api/reborn/admin/prizes").then((r) => r.json()) });
  const [e, setE] = useState<any>(null);
  const cur = e || data?.config;
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/daily-checkin", cur).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message }); setE(null); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/daily-checkin"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/daily-checkin"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  if (!cur) return null;
  const days: any[] = cur.days || [];
  const setDay = (i: number, patch: any) => setE({ ...cur, days: days.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  // Copy day 1's reward to every normal day (not the 7th days or day 30).
  const copyDay1 = () => setE({ ...cur, days: days.map((r, k) => ((k + 1) % 7 === 0 || k === 29 ? r : { ...days[0] })) });
  const dayBox = (r: any, i: number) => {
    const d = i + 1, kind = d === 30 ? "big" : d % 7 === 0 ? "week" : "";
    return (
      <div key={d} className={`rounded-xl border p-2 ${kind === "big" ? "border-amber-400/60 bg-amber-400/10" : kind === "week" ? "border-fuchsia-400/50 bg-fuchsia-500/10" : "border-white/10 bg-black/20"}`}>
        <p className="text-[11px] font-bold text-white/75 mb-1">{kind === "big" ? "👑 " : kind === "week" ? "🎁 " : ""}{t("admin.ci.dayN", { n: d })}</p>
        <select value={r?.type || "none"} onChange={(ev) => setDay(i, { type: ev.target.value })} className={inp + " w-full mb-1 !py-1.5 text-xs"}>
          {["none", "points", "rp", "tokens", "kgold", "prize"].map((x) => <option key={x} value={x}>{t(`admin.ci.type.${x}`)}</option>)}
        </select>
        {r?.type === "prize"
          ? <select value={r.prizeId || ""} onChange={(ev) => setDay(i, { prizeId: Number(ev.target.value) || null })} className={inp + " w-full !py-1.5 text-xs"}><option value="">{t("admin.ci.pickPrize")}</option>{prizes.map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          : r?.type && r.type !== "none" && <input type="number" inputMode="numeric" min={0} value={r.amount || ""} onFocus={(ev) => ev.currentTarget.select()} onChange={(ev) => setDay(i, { amount: Number(ev.target.value) })} placeholder={t("admin.ci.amount")} className={inp + " w-full !py-1.5 text-xs"} />}
      </div>
    );
  };
  return (
    <Card>
      <h3 className="font-bold mb-1 flex items-center gap-2"><CalendarCheck className="w-4 h-4 text-amber-300" /> {t("admin.ci.title")}</h3>
      <p className="text-xs text-white/50 mb-3">{t("admin.ci.hint")}</p>
      {data?.stats && <p className="text-xs text-white/60 mb-3">{t("admin.ci.stats", { today: data.stats.today, week: data.stats.week, members: data.stats.members })}</p>}
      <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={!!cur.enabled} onChange={(ev) => setE({ ...cur, enabled: ev.target.checked })} /> {t("admin.ci.enabled")}</label>
      <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={cur.autoClaim !== false} onChange={(ev) => setE({ ...cur, autoClaim: ev.target.checked })} /> {t("admin.ci.auto")} <span className="text-white/40 text-xs">{t("admin.ci.autoHint")}</span></label>
      <label className="mb-3 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={cur.resetOnMiss !== false} onChange={(ev) => setE({ ...cur, resetOnMiss: ev.target.checked })} /> {t("admin.ci.reset")} <span className="text-white/40 text-xs">{t("admin.ci.resetHint")}</span></label>
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-xs text-white/60">{t("admin.ci.daysHint")}</p>
        <button onClick={copyDay1} className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white/75">{t("admin.ci.copyDay1")}</button>
      </div>
      <div className="grid gap-2 mb-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(118px, 1fr))" }}>
        {days.map(dayBox)}
      </div>
      {prizes.length === 0 && <p className="text-[11px] text-white/40 mb-2">{t("admin.ci.noPrizes")}</p>}
      <button onClick={() => save.mutate()} disabled={!e || save.isPending} className={btn + " disabled:opacity-50"}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
    </Card>
  );
}

// App design for this company's member app (same choice as BridgeX › White label): the
// design (shape), a colour or the admin's own four colours, and the lettering. Shown live
// while choosing; leaving without saving puts the saved look back.
function CompanyBrandSettings() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/brand"], queryFn: () => apiRequest("GET", "/api/reborn/admin/brand").then((r) => r.json()) });
  const [edit, setEdit] = useState<{ logoUrl?: string; appIconUrl?: string }>({});
  const logo = edit.logoUrl ?? data?.logoUrl ?? "";
  const icon = edit.appIconUrl ?? data?.appIconUrl ?? "";
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/brand", { logoUrl: logo, appIconUrl: icon }).then((r) => r.json()),
    onSuccess: (r) => { toast({ title: r.message }); setEdit({}); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/brand"] }); qc.invalidateQueries({ queryKey: ["tenant-brand"] }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  if (!data) return null;
  return (
    <Card>
      <h3 className="font-bold mb-3">{t("admin.brand.title")}</h3>
      <p className="text-xs text-white/60 mb-1">{t("admin.brand.logo")}</p>
      <div className="mb-4"><ImageUpload value={logo} onChange={(v) => setEdit({ ...edit, logoUrl: v })} maxDim={512} label={t("admin.brand.upload")} /></div>
      <p className="text-xs text-white/60 mb-1">{t("admin.brand.icon")}</p>
      <div className="mb-4"><ImageUpload value={icon} onChange={(v) => setEdit({ ...edit, appIconUrl: v })} maxDim={192} label={t("admin.brand.upload")} /></div>
      <button onClick={() => save.mutate()} disabled={save.isPending || (edit.logoUrl === undefined && edit.appIconUrl === undefined)} className="px-4 py-2 rounded-xl bg-amber-400 text-black text-sm font-bold disabled:opacity-40">{t("admin.brand.save")}</button>
    </Card>
  );
}

function AppDesignSettings() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/app-skin"], queryFn: () => apiRequest("GET", "/api/reborn/admin/app-skin").then((r) => r.json()) });
  const [pick, setPick] = useState<string | null>(null);
  const [pickedPalette, setPickedPalette] = useState<string | null>(null);
  const [pickedColours, setPickedColours] = useState<AppColours | null>(null);
  const [pickedFont, setPickedFont] = useState<string | null>(null);
  const skin = pick || data?.skin || "";
  const palette = pickedPalette ?? data?.palette ?? "";
  const colours: AppColours | null = pickedColours ?? data?.colours ?? null;
  const font = pickedFont ?? data?.font ?? "";
  const isUnchanged = skin === data?.skin && palette === (data?.palette ?? "") && font === (data?.font ?? "")
    && (palette !== CUSTOM_PALETTE || JSON.stringify(colours) === JSON.stringify(data?.colours ?? null));
  const choiceKey = JSON.stringify([skin, palette, colours, font]);
  const [failedKey, setFailedKey] = useState("");
  const reset = () => { setPick(null); setPickedPalette(null); setPickedColours(null); setPickedFont(null); };
  // Live preview of the choice; the saved look comes back when this screen closes.
  useEffect(() => { if (data) applyAppSkin(skin, palette, { colours, font }); }, [data, skin, palette, JSON.stringify(colours), font]);
  useEffect(() => () => { const saved = qc.getQueryData<any>(["/api/reborn/admin/app-skin"]); if (saved) applyAppSkin(saved.skin, saved.palette, { colours: saved.colours, font: saved.font }); }, []);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/app-skin", { skin, palette, colours: palette === CUSTOM_PALETTE ? colours : null, font }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => {
      toast({ title: d.message });
      qc.setQueryData(["/api/reborn/admin/app-skin"], { skin: d.skin, palette: d.palette, colours: d.colours, font: d.font });
      applyAppSkin(d.skin, d.palette, { colours: d.colours, font: d.font });
      qc.invalidateQueries({ queryKey: ["tenant-brand"] });
    },
    onError: (e: any) => { setFailedKey(choiceKey); toast({ title: e.message, variant: "destructive" }); },
  });
  // A choice is saved by itself a moment after it is made (colour pickers fire many times while dragging),
  // so the admin never has to press Save. Failed save: the buttons below stay for a manual retry.
  useEffect(() => {
    if (!data || isUnchanged || save.isPending || failedKey === choiceKey) return;
    const timer = setTimeout(() => save.mutate(), 400);
    return () => clearTimeout(timer);
  }, [data, isUnchanged, save.isPending, choiceKey, failedKey]);
  if (!data) return null;
  return (
    <Card>
      <AppSkinPicker value={skin} onChange={setPick} palette={palette} onPaletteChange={setPickedPalette}
        colours={colours} onColoursChange={setPickedColours} font={font} onFontChange={setPickedFont} note={t("admin.set.skinNote")} />
      <div className="mt-3 flex gap-2">
        {!isUnchanged && <button onClick={reset} disabled={save.isPending} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-bold text-white/80 disabled:opacity-40">{t("admin.set.skinUndo")}</button>}
        <button onClick={() => save.mutate()} disabled={save.isPending || isUnchanged} className="flex-1 rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black disabled:opacity-40">{t("admin.set.skinSave")}</button>
      </div>
    </Card>
  );
}

function Settings() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/settings"], queryFn: () => apiRequest("GET", "/api/reborn/admin/settings").then((r) => r.json()) });
  const [e, setE] = useState<any>(null);
  const cur = e || data;
  const save = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/settings", cur).then((r) => r.json()), onSuccess: () => { toast({ title: t("admin.set.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/settings"] }); } });
  if (!cur) return <Empty text={t("admin.c.loading")} />;
  const set = (k: string, v: any) => setE({ ...cur, [k]: Number(v) });
  const setStr = (k: string, v: any) => setE({ ...cur, [k]: v });
  const loyalty = cur.loyalty || { pointsSpendRp: 1000, rewardsEnabled: true, tiers: [] };
  const setLoyalty = (patch: any) => setE({ ...cur, loyalty: { ...loyalty, ...patch } });
  const updateTier = (index: number, patch: any) => setLoyalty({ tiers: (loyalty.tiers || []).map((tier: any, i: number) => i === index ? { ...tier, ...patch } : tier) });
  return (
    <div className="space-y-4">
      <CompanyBrandSettings />
      <AppDesignSettings />
      <DailyCheckinSettings />
      <Card>
        <h3 className="font-bold mb-3 flex items-center gap-2"><Coins className="w-4 h-4 text-amber-300" /> {t("admin.set.kgold")}</h3>
        <Field label={t("admin.set.giftFee")} value={cur.giftFeePercent} onChange={(v: any) => set("giftFeePercent", v)} />
        <Field label={t("admin.set.kgoldPerRp")} value={cur.kgoldPerRp} onChange={(v: any) => set("kgoldPerRp", v)} />
        <Field label={t("admin.set.minBuy")} value={cur.minBuyKgold} onChange={(v: any) => set("minBuyKgold", v)} />
        <Field label={t("admin.set.minCashout")} value={cur.minCashoutRp} onChange={(v: any) => set("minCashoutRp", v)} />
      </Card>
      <GiftLevelSettings cur={cur} set={set} setStr={setStr} />
      <Card>
        <h3 className="font-bold mb-3 flex items-center gap-2"><Package className="w-4 h-4 text-amber-300" /> {t("admin.set.pos")}</h3>
        <Field label={t("admin.set.tax")} value={cur.taxPercent} onChange={(v: any) => set("taxPercent", v)} />
        <Field label={t("admin.set.serviceFee")} value={cur.serviceFeePercent} onChange={(v: any) => set("serviceFeePercent", v)} />
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.clubName")}</span><input value={cur.clubName || ""} onChange={(e) => setStr("clubName", e.target.value)} className={inp + " w-full"} /></label>
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.footer")}</span><input value={cur.receiptFooter || ""} onChange={(e) => setStr("receiptFooter", e.target.value)} className={inp + " w-full"} /></label>
        <label className="mb-3 flex items-center gap-2 rounded-xl border border-white/10 p-3 text-sm"><input type="checkbox" checked={cur.posAutoPrint === true} onChange={(e)=>setStr("posAutoPrint",e.target.checked)}/> {t("admin.set.autoPrint")}</label>
        <p className="text-xs text-white/60 mb-1">{t("admin.set.logo")}</p>
        <ImageUpload value={cur.receiptLogoUrl} onChange={(v) => setStr("receiptLogoUrl", v)} label={t("admin.set.uploadLogo")} />
      </Card>
      <Card>
        <h3 className="font-bold mb-3 flex items-center gap-2"><Package className="w-4 h-4 text-amber-300" /> {t("admin.set.ops")}</h3>
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.tz")} <span className="text-white/40">{t("admin.set.tzHint")}</span></span>
          <select value={cur.timezone || "Asia/Jakarta"} onChange={(e) => setStr("timezone", e.target.value)} className={inp + " w-full"}>
            {["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Singapore", "Asia/Kuala_Lumpur", "Asia/Bangkok", "Asia/Manila", "Asia/Ho_Chi_Minh", "Asia/Hong_Kong", "Asia/Shanghai", "Asia/Tokyo", "Asia/Dubai", "Australia/Sydney", "Europe/London", "America/New_York"].map((z) => <option key={z} value={z}>{t("admin.tz." + z.replace(/[^A-Za-z]/g, ""))}</option>)}
          </select>
        </label>
        <label className="mb-3 flex items-center gap-2 rounded-xl border border-white/10 p-3 text-sm"><input type="checkbox" checked={cur.appOrdersAutoAccept !== false} onChange={(e) => setStr("appOrdersAutoAccept", e.target.checked)} /> {t("admin.set.autoAccept")}</label>
        <div className="mb-3 rounded-xl border border-white/10 p-3 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={cur.appDiscountOn === true} onChange={(e) => setStr("appDiscountOn", e.target.checked)} /> {t("admin.set.appDisc")}</label>
          <Field label={t("admin.set.appDiscPct")} value={cur.appDiscountPercent} onChange={(v: any) => set("appDiscountPercent", v)} />
          <p className="-mt-2 text-[11px] text-white/40">{t("admin.set.appDiscHint")}</p>
        </div>
        <div className="mb-3 rounded-xl border border-white/10 p-3 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={cur.referralOn === true} onChange={(e) => setStr("referralOn", e.target.checked)} /> {t("admin.set.referral")}</label>
          <Field label={t("admin.set.referralPct")} value={cur.referralPercent} onChange={(v: any) => set("referralPercent", v)} />
          <Field label={t("admin.set.referralHold")} value={cur.referralHoldHours} onChange={(v: any) => set("referralHoldHours", v)} />
          <p className="-mt-2 text-[11px] text-white/40">{t("admin.set.referralHoldHint")}</p>
          <p className="-mt-2 text-[11px] text-white/40">{t("admin.set.referralHint")}</p>
        </div>
        <label className="mb-3 flex items-center gap-2 rounded-xl border border-white/10 p-3 text-sm"><input type="checkbox" checked={cur.allowNegativeStock === true} onChange={(e) => setStr("allowNegativeStock", e.target.checked)} /> {t("admin.set.negStock")}</label>
        <p className="-mt-2 mb-3 text-[11px] text-white/40">{t("admin.set.negStockHint")}</p>
        <Field label={t("admin.set.bottleDays")} value={cur.bottleExpiryDays} onChange={(v: any) => set("bottleExpiryDays", v)} />
        <Field label={t("admin.set.payrollDay")} value={cur.payrollDay} onChange={(v: any) => set("payrollDay", v)} />
        <Field label={t("admin.set.payrollStartDay")} value={cur.payrollStartDay} onChange={(v: any) => set("payrollStartDay", v)} />
        <Field label={t("admin.set.otRate")} value={cur.overtimeHourlyRate} onChange={(v: any) => set("overtimeHourlyRate", v)} />
      </Card>
      <Card>
        <h3 className="font-bold mb-1 flex items-center gap-2"><Star className="w-4 h-4 text-amber-300" /> {t("admin.loy.title")}</h3>
        <p className="mb-3 text-[11px] text-white/50">{t("admin.loy.hint")}</p>
        <Field label={t("admin.loy.spend")} value={loyalty.pointsSpendRp || 1000} onChange={(v:any)=>setLoyalty({pointsSpendRp:Math.max(1,Number(v)||1)})}/>
        <p className="-mt-2 mb-3 text-[11px] text-white/40">{t("admin.loy.spendHint")}</p>
        <label className="mb-1 flex items-center gap-2 rounded-xl border border-white/10 p-3 text-sm"><input type="checkbox" checked={loyalty.rewardsEnabled !== false} onChange={(e)=>setLoyalty({rewardsEnabled:e.target.checked})}/> {t("admin.loy.enable")}</label>
        <p className="mb-4 text-[11px] text-white/40">{t("admin.loy.enableHint")}</p>
        <div className="space-y-3">{(loyalty.tiers || []).map((tier:any,index:number)=><div key={index} className="rounded-xl border border-white/10 bg-black/20 p-3">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-amber-300">{t("admin.loy.tierN", { n: index + 1 })}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs text-white/60">{t("admin.loy.tierName")}</span><input className={inp+" w-full"} value={tier.name||""} placeholder={t("admin.loy.tierNamePh")} onChange={(e)=>updateTier(index,{name:e.target.value})}/></label>
            <label className="block"><span className="mb-1 block text-xs text-white/60">{t("admin.loy.minPoints")}</span><input className={inp+" w-full"} type="number" min="0" value={tier.minPoints||0} placeholder={t("admin.c.example", { v: 500 })} onChange={(e)=>updateTier(index,{minPoints:Math.max(0,Number(e.target.value)||0)})}/></label>
            <label className="block"><span className="mb-1 block text-xs text-white/60">{t("admin.loy.discount")}</span><input className={inp+" w-full"} type="number" min="0" max="100" value={tier.discountPercent||0} placeholder={t("admin.c.example", { v: 2 })} onChange={(e)=>updateTier(index,{discountPercent:Math.max(0,Math.min(100,Number(e.target.value)||0))})}/><span className="mt-1 block text-[10px] text-white/35">{t("admin.loy.discountHint")}</span></label>
            <label className="block"><span className="mb-1 block text-xs text-white/60">{t("admin.loy.gift")}</span><input className={inp+" w-full"} type="number" min="0" value={tier.freeRp||0} placeholder={t("admin.c.example", { v: 50000 })} onChange={(e)=>updateTier(index,{freeRp:Math.max(0,Number(e.target.value)||0)})}/><span className="mt-1 block text-[10px] text-white/35">{t("admin.loy.giftHint")}</span></label>
          </div>
          <label className="mt-3 block"><span className="mb-1 block text-xs text-white/60">{t("admin.loy.benefits")}</span><input className={inp+" w-full"} value={(tier.benefits||[]).join(", ")} placeholder={t("admin.loy.benefitsPh")} onChange={(e)=>updateTier(index,{benefits:e.target.value.split(",").map(x=>x.trim()).filter(Boolean)})}/><span className="mt-1 block text-[10px] text-white/35">{t("admin.loy.benefitsHint")}</span></label>
          <p className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-[11px] text-white/55"><b>{tier.name || t("admin.loy.tierN", { n: index + 1 })}</b>: {t("admin.loy.summary", { points: Number(tier.minPoints || 0).toLocaleString(), pct: Number(tier.discountPercent || 0) })} · {Number(tier.freeRp || 0) > 0 ? t("admin.loy.storeGift", { rp: Number(tier.freeRp).toLocaleString() }) : t("admin.loy.noStoreGift")}</p>
          <button className="mt-3 text-xs text-red-300" onClick={()=>setLoyalty({tiers:loyalty.tiers.filter((_:any,i:number)=>i!==index)})}>{t("admin.loy.removeTier")}</button>
        </div>)}</div>
        <button className="mt-3 text-sm font-semibold text-amber-300" onClick={()=>setLoyalty({tiers:[...(loyalty.tiers||[]),{name:t("admin.loy.tierN", { n: (loyalty.tiers||[]).length+1 }),minPoints:0,discountPercent:0,freeRp:0,benefits:[]}]})}>{t("admin.loy.addTier")}</button>
        <button onClick={()=>save.mutate()} disabled={save.isPending} className={btn+" mt-4 w-full justify-center"}>{save.isPending?t("admin.c.saving"):t("admin.loy.save")}</button>
      </Card>
      <Card>
        <h3 className="font-bold mb-1 flex items-center gap-2"><Calculator className="w-4 h-4 text-amber-300" /> {t("admin.area.title")}</h3>
        <p className="text-[11px] text-white/50 mb-3">{t("admin.area.hint")}</p>
        <BookingAreasEditor value={cur.bookingAreas} onChange={(v) => setStr("bookingAreas", v)} />
        <label className="mt-3 flex items-start gap-2 rounded-xl border border-white/10 p-3 text-sm"><input className="mt-1" type="checkbox" checked={cur.bookingTableDayLock === true} onChange={(e) => setStr("bookingTableDayLock", e.target.checked)} /><span>{t("admin.bk.dayLock")}<span className="block text-[11px] text-white/40">{t("admin.bk.dayLockHint")}</span></span></label>
        <label className="mt-2 flex items-start gap-2 rounded-xl border border-white/10 p-3 text-sm"><input className="mt-1" type="checkbox" checked={cur.bookingAskHours !== false} onChange={(e) => setStr("bookingAskHours", e.target.checked)} /><span>{t("admin.bk.askHours")}<span className="block text-[11px] text-white/40">{t("admin.bk.askHoursHint")}</span></span></label>
        <label className="mt-2 flex items-start gap-2 rounded-xl border border-white/10 p-3 text-sm"><input className="mt-1" type="checkbox" checked={cur.bookingAskSpecial !== false} onChange={(e) => setStr("bookingAskSpecial", e.target.checked)} /><span>{t("admin.bk.askSpecial")}<span className="block text-[11px] text-white/40">{t("admin.bk.askSpecialHint")}</span></span></label>
        <label className="mt-2 block rounded-xl border border-white/10 p-3 text-sm"><span>{t("admin.bk.lastTime")}</span>
          <span className="flex items-center gap-2 mt-1.5"><input type="time" value={cur.bookingLastTime || ""} onChange={(e) => setStr("bookingLastTime", e.target.value)} className={inp + " w-40"} style={{ colorScheme: "dark" }} />
            {cur.bookingLastTime && <button type="button" onClick={() => setStr("bookingLastTime", "")} className="text-xs text-white/50 underline">{t("admin.bk.lastTimeClear")}</button>}</span>
          <span className="block text-[11px] text-white/40 mt-1">{t("admin.bk.lastTimeHint")}</span></label>
        <label className="block mt-3"><span className="text-xs text-white/60 block mb-1">{t("admin.area.note")}</span><input value={cur.bookingNote || ""} onChange={(e) => setStr("bookingNote", e.target.value)} className={inp + " w-full"} /></label>
        <button onClick={()=>save.mutate()} disabled={save.isPending} className={btn+" mt-3 w-full justify-center"}>{save.isPending?t("admin.c.saving"):t("admin.area.save")}</button>
      </Card>
      <Card>
        <h3 className="font-bold mb-2 flex items-center gap-2"><Music2 className="w-4 h-4 text-amber-300"/> {t("admin.set.songOpts")}</h3>
        <label className="flex items-center gap-2 rounded-xl border border-white/10 p-3 text-sm"><input type="checkbox" checked={cur.songRequestModeEnabled !== false} onChange={(e)=>setStr("songRequestModeEnabled",e.target.checked)}/> {t("admin.set.songMode")}</label>
        <label className="block mt-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.songQueueOrder")}</span>
          <select value={cur.songQueueOrder || "fifo"} onChange={(e) => { setStr("songQueueOrder", e.target.value); if (e.target.value === "roundrobin") { setStr("songQueueMode", "table"); setStr("songsPerTurn", 2); } }} className={inp + " w-full"}>
            <option value="fifo">{t("admin.set.songQueueFifo")}</option><option value="roundrobin">{t("admin.set.songQueueRoundRobin")}</option>
          </select>
          <span className="block text-[11px] text-white/40 mt-1">{t("admin.set.songQueueOrderHint")}</span></label>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="block"><span className="text-xs text-white/60 block mb-1">{t("admin.set.songQueueBy")}</span>
            <select value={cur.songQueueMode || "user"} onChange={(e) => setStr("songQueueMode", e.target.value)} className={inp + " w-full"}>
              <option value="user">{t("admin.set.songQueueUser")}</option><option value="table">{t("admin.set.songQueueTable")}</option>
            </select></label>
          <label className="block"><span className="text-xs text-white/60 block mb-1">{t("admin.set.songsPerTurn")}</span>
            <select value={String(cur.songsPerTurn || 1)} onChange={(e) => setStr("songsPerTurn", Number(e.target.value))} className={inp + " w-full"}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{t("admin.set.songsN", { n })}</option>)}
            </select></label>
        </div>
        <label className="mt-3 block"><span className="text-xs text-white/60 block mb-1">{t("admin.set.songLookahead")}</span>
          <select value={String(cur.songLookahead || 0)} onChange={(e) => setStr("songLookahead", Number(e.target.value))} className={inp + " w-full"}>
            <option value={0}>{t("admin.set.songLookaheadOff")}</option>
            {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{t("admin.set.songLookaheadN", { n })}</option>)}
            <option value={30}>{t("admin.set.songLookaheadAll")}</option>
          </select></label>
        <p className="text-[11px] text-white/40 mt-1">{t("admin.set.songLookaheadHint")}</p>
        <p className="text-[11px] text-white/40 mt-2">{t("admin.set.songQueueHint")}</p>
        <button onClick={()=>save.mutate()} disabled={save.isPending} className={btn+" mt-3 w-full justify-center"}>{save.isPending?t("admin.c.saving"):t("admin.c.save")}</button>
      </Card>
      <Card>
        <h3 className="font-bold mb-1 flex items-center gap-2"><MessageCircle className="w-4 h-4 text-amber-300" /> {t("admin.set.reviews")}</h3>
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.address")}</span><textarea value={cur.businessAddress || ""} onChange={(e) => setStr("businessAddress", e.target.value)} placeholder={t("admin.set.addressPh")} className={inp + " min-h-20 w-full"} /></label>
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.mapLink")}</span><input value={cur.businessMapUrl || ""} onChange={(e) => setStr("businessMapUrl", e.target.value)} placeholder="https://maps.app.goo.gl/..." className={inp + " w-full"} /></label>
        <p className="mb-3 text-[11px] text-white/40">{t("admin.set.mapHint")}</p>
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.reviewLink")}</span><input value={cur.googleReviewUrl || ""} onChange={(e) => setStr("googleReviewUrl", e.target.value)} placeholder="https://g.page/r/..." className={inp + " w-full"} /></label>
        <label className="block"><span className="text-xs text-white/60 block mb-1">{t("admin.set.house")}</span><input value={cur.houseReferralUserId || ""} onChange={(e) => setStr("houseReferralUserId", e.target.value)} placeholder={t("admin.set.housePh")} className={inp + " w-full"} /></label>
        <p className="text-[11px] text-white/40 mt-1">{t("admin.set.houseHint")}</p>
      </Card>
      <Card>
        <h3 className="font-bold mb-1 flex items-center gap-2"><Smartphone className="w-4 h-4 text-amber-300" /> {t("admin.set.appTitle")}</h3>
        <p className="mb-3 text-[11px] text-white/40">{t("admin.set.appHint")}</p>
        <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.set.appAndroid")}</span><input value={cur.appAndroidUrl || ""} onChange={(e) => setStr("appAndroidUrl", e.target.value.trim())} placeholder="https://expo.dev/artifacts/eas/....apk" className={inp + " w-full"} /></label>
        <label className="block"><span className="text-xs text-white/60 block mb-1">{t("admin.set.appIos")}</span><input value={cur.appIosUrl || ""} onChange={(e) => setStr("appIosUrl", e.target.value.trim())} placeholder="https://apps.apple.com/..." className={inp + " w-full"} /></label>
      </Card>
      <Card>
        <h3 className="font-bold mb-1 flex items-center gap-2"><Disc3 className="w-4 h-4 text-amber-300" /> {t("admin.spin.title")}</h3>
        <p className="text-[11px] text-white/50 mb-3">{t("admin.spin.hint")}</p>
        <Field label={t("admin.spin.tokens")} value={cur.spinTokenCost} onChange={(v: any) => set("spinTokenCost", v)} />
        <Field label={t("admin.spin.pct")} value={cur.spinPoolPercent} onChange={(v: any) => set("spinPoolPercent", v)} />
        <Field label={t("admin.spin.bill")} value={cur.spinAssumedBill} onChange={(v: any) => set("spinAssumedBill", v)} />
        <Field label={t("admin.spin.min")} value={cur.spinPoolMin} onChange={(v: any) => set("spinPoolMin", v)} />
        <SpinPool />
      </Card>
      <Card>
        <h3 className="font-bold mb-1 flex items-center gap-2"><Coins className="w-4 h-4 text-red-300" /> {t("admin.sec.title")}</h3>
        <p className="text-[11px] text-white/50 mb-3">{t("admin.sec.hint")}</p>
        <label className="block"><span className="text-xs text-white/60 block mb-1">{t("admin.sec.pw")}</span>{cur.mainAdminPasswordSet && <p className="mb-1 text-[11px] text-emerald-300">{t("admin.sec.pwSet")}</p>}<PasswordInput value={cur.mainAdminPassword || ""} onChange={(v) => setStr("mainAdminPassword", v)} placeholder={t("admin.sec.pwPh")} className={inp + " w-full"} /></label>
        <FreeStartKgold />
        <ResetNumbers />
        <SavedKeys />
      </Card>
      <VenueSyncCard />
      <button onClick={() => save.mutate()} className={btn}>{t("admin.set.save")}</button>
    </div>
  );
}
// Admin › Settings › Gift levels: KGOLD needed per level (Gifter = sent, Star = received).
function levelPreview(base: number, growth: number, list: string) {
  const nums = String(list || "").split(/[\s,;]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const g = Math.min(10, Math.max(1, growth || 2));
  const at = [0, 0];
  for (let lv = 2; lv <= 50; lv++) at[lv] = Math.max(at[lv - 1] + 1, nums.length >= lv - 1 ? nums[lv - 2] : lv === 2 ? (base || 1000000) : Math.round(at[lv - 1] * g));
  return at;
}
// Settings › Gift levels: all 50 levels of Gifter (KGOLD sent) and Star (KGOLD received),
// each box the total KGOLD needed for that level. Editing a box saves the exact list
// (`giftLevel*List`, 49 numbers for Lv.2–50); "Fill from formula" rewrites every box
// from Lv.2 = base, then × growth each level.
function GiftLevelSettings({ cur, set, setStr }: any) {
  const { t } = useTranslation();
  const block = (p: "Sender" | "Receiver") => {
    const key = `giftLevel${p}List`;
    const at = levelPreview(Number(cur[`giftLevel${p}Base`]), Number(cur[`giftLevel${p}Growth`]), cur[key]);
    const typed = String(cur[key] || "").split(/[\s,;]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
    const shown = (lv: number) => (typed.length >= lv - 1 ? typed[lv - 2] : at[lv]); // what the admin typed, else the formula
    const setLv = (lv: number, v: string) => {
      const n = Math.round(Number(v));
      if (!(n > 0)) return; // an empty box keeps its value (type over it)
      const list = Array.from({ length: 49 }, (_, i) => shown(i + 2));
      list[lv - 2] = n;
      setStr(key, list.join(","));
    };
    const fillFormula = () => setStr(key, levelPreview(Number(cur[`giftLevel${p}Base`]), Number(cur[`giftLevel${p}Growth`]), "").slice(2).join(","));
    return (
      <div className="rounded-xl bg-black/20 border border-white/10 p-3 mb-3">
        <p className="font-bold text-sm mb-2">{p === "Sender" ? t("admin.lv.sender") : t("admin.lv.receiver")}</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end mb-3">
          <Field label={t("admin.lv.base")} value={cur[`giftLevel${p}Base`]} onChange={(v: any) => set(`giftLevel${p}Base`, v)} />
          <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{t("admin.lv.growth")}</span><input type="number" step="0.1" min="1" max="10" value={cur[`giftLevel${p}Growth`] ?? ""} onChange={(e) => set(`giftLevel${p}Growth`, e.target.value)} className={inp + " w-full"} /></label>
          <button type="button" onClick={fillFormula} className="mb-3 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white/80">{t("admin.lv.fill")}</button>
        </div>
        <p className="text-[11px] text-white/50 mb-2">{t("admin.lv.boxesHint")}</p>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))" }}>
          {Array.from({ length: 50 }, (_, i) => i + 1).map((lv) => {
            const v = lv === 1 ? 0 : shown(lv);
            const bad = lv > 2 && v <= shown(lv - 1);
            return (
              <label key={lv} className={`rounded-lg border px-2 py-1.5 ${bad ? "border-red-400/70 bg-red-500/10" : lv % 5 === 0 ? "border-amber-400/40 bg-amber-400/5" : "border-white/10 bg-white/[0.03]"}`}>
                <span className="block text-[10px] font-bold text-amber-200">Lv.{lv}</span>
                {lv === 1
                  ? <span className="block text-xs text-white/50 py-1">0</span>
                  : <input type="number" inputMode="numeric" min={1} value={v || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setLv(lv, e.target.value)} className="w-full bg-transparent text-xs text-white outline-none py-0.5" />}
              </label>
            );
          })}
        </div>
        {Array.from({ length: 48 }, (_, i) => i + 3).some((lv) => shown(lv) <= shown(lv - 1)) && <p className="mt-2 text-[11px] text-red-300">{t("admin.lv.mustRise")}</p>}
      </div>
    );
  };
  return (
    <Card>
      <h3 className="font-bold mb-1 flex items-center gap-2"><Sparkles className="w-4 h-4 text-fuchsia-300" /> {t("admin.lv.title")}</h3>
      <p className="text-xs text-white/50 mb-3">{t("admin.lv.hint")}</p>
      {block("Sender")}
      {block("Receiver")}
    </Card>
  );
}

function Field({ label, value, onChange }: any) {
  // Show blank instead of a lone 0 and select-on-focus, so typing a value
  // never leaves a leading zero (e.g. "05000").
  return <label className="block mb-3"><span className="text-xs text-white/60 block mb-1">{label}</span><input type="number" inputMode="numeric" value={value === 0 || value === undefined || value === null ? "" : value} onFocus={(e) => e.currentTarget.select()} onChange={(e) => onChange(e.target.value)} className={inp + " w-full"} /></label>;
}

function SpinPool() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/spin-pool"], queryFn: () => apiRequest("GET", "/api/reborn/admin/spin-pool").then((r) => r.json()) });
  const [amt, setAmt] = useState("");
  const adjust = useMutation({
    mutationFn: (body: any) => apiRequest("POST", "/api/reborn/admin/spin-pool", body).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.spin.updated") }); setAmt(""); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/spin-pool"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/accounting/summary"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="mt-2 rounded-xl bg-amber-500/10 border border-amber-400/30 p-3">
      <p className="text-xs text-white/50">{t("admin.spin.balance")}</p>
      <p className="text-xl font-extrabold text-amber-300">{money(data?.balance || 0)}</p>
      <div className="flex gap-2 mt-2">
        <input value={amt} onChange={(e) => setAmt(e.target.value)} type="number" placeholder={t("admin.spin.amount")} className={inp + " flex-1"} />
        <button onClick={() => adjust.mutate({ add: Number(amt) })} disabled={!amt || adjust.isPending} className={btnSave}>{t("admin.c.add")}</button>
        <button onClick={() => { if (confirm(t("admin.spin.setConfirm", { rp: Number(amt).toLocaleString() }))) adjust.mutate({ set: Number(amt) }); }} disabled={amt === "" || adjust.isPending} className="px-3 py-2 rounded-lg text-sm font-semibold bg-white/10 text-white/70">{t("admin.spin.set")}</button>
      </div>
      <p className="text-[11px] text-white/40 mt-1">{t("admin.spin.addSetHint")}</p>
    </div>
  );
}

const DEFAULT_AREAS = [
  { id: "l1-game", name: "Game House", level: "Level 1", image: "", tables: [] },
  { id: "l1-ktv", name: "KTV Lounge", level: "Level 1", image: "", tables: ["V1", "V2", "1", "2", "3", "4", "5", "T6", "T7", "T8", "T9"] },
  { id: "beauty", name: "Beauty Service", level: "Level 2 & 3", image: "", tables: [] },
  { id: "l2-ktv", name: "KTV Room", level: "Level 2", image: "", tables: ["Room 1", "Room 2", "Room 3", "Room 4"] },
  { id: "l3-vip", name: "VIP KTV Room", level: "Level 3", image: "", tables: ["VIP 1", "VIP 2", "VIP 3"] },
  { id: "l4-pet", name: "Pet Room", level: "Level 4", image: "", tables: [] },
  { id: "restaurant", name: "Restaurant", level: "Level 4 & 5", image: "", tables: [] },
];
const splitTableNames = (text: string): string[] => text.split(/[,\n]/).map((name) => name.trim()).filter(Boolean);

// Keeps what is being typed, so a comma at the end (the next name is still to come) is not swallowed on a phone keyboard.
function TableNamesInput({ tables, onChange, placeholder, className }: { tables: string[]; onChange: (tables: string[]) => void; placeholder: string; className: string }) {
  const [text, setText] = useState(tables.join(", "));
  useEffect(() => {
    if (splitTableNames(text).join("\n") !== tables.join("\n")) setText(tables.join(", "));
  }, [tables]);
  return <input value={text} onChange={(e) => { setText(e.target.value); onChange(splitTableNames(e.target.value)); }} placeholder={placeholder} className={className} />;
}

function BookingAreasEditor({ value, onChange }: { value?: string; onChange: (json: string) => void }) {
  const { t } = useTranslation();
  const parse = (): any[] => { try { const a = JSON.parse(value || ""); if (Array.isArray(a) && a.length) return a; } catch {} return DEFAULT_AREAS; };
  const [areas, setAreas] = useState<any[]>(parse);
  const push = (next: any[]) => { setAreas(next); onChange(JSON.stringify(next)); };
  const upd = (i: number, patch: any) => push(areas.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const add = () => push([...areas, { id: `area-${Date.now().toString(36)}`, name: t("admin.area.newArea"), level: t("admin.area.level1"), image: "", tables: [] }]);
  const remove = (i: number) => push(areas.filter((_, j) => j !== i));
  return (
    <div className="space-y-3">
      {areas.map((a, i) => (
        <div key={a.id || i} className={`rounded-xl border p-3 ${a.enabled === false ? "border-white/10 bg-black/40 opacity-60" : "border-white/10 bg-black/20"}`}>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <input value={a.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder={t("admin.area.name")} className={inp} />
            <input value={a.level} onChange={(e) => upd(i, { level: e.target.value })} placeholder={t("admin.area.level")} className={inp} />
          </div>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <label className="text-[11px] text-white/50">{t("admin.area.open")}<input type="time" value={a.open || ""} onChange={(e) => upd(i, { open: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
            <label className="text-[11px] text-white/50">{t("admin.area.close")}<input type="time" value={a.close || ""} onChange={(e) => upd(i, { close: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
          </div>
          <label className="text-[11px] text-white/50 block mb-2">{t("admin.area.lastBooking")}<input type="time" value={a.lastBooking || ""} onChange={(e) => upd(i, { lastBooking: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
          <p className="text-[10px] text-white/35 mb-2">{t("admin.area.defaultHint")}</p>
          <WeeklySchedule area={a} onChange={(schedule: any) => upd(i, { schedule })} />
          <label className="text-[11px] text-white/50 block mb-2 mt-2">{t("admin.area.how")}
            <select value={a.place === "customer" ? "customer" : "venue"} onChange={(e) => upd(i, e.target.value === "customer" ? { place: "customer", tables: [] } : { place: undefined })} className={inp + " w-full"}>
              <option value="venue">{t("admin.area.how.venue")}</option>
              <option value="customer">{t("admin.area.how.customer")}</option>
            </select>
          </label>
          {a.place === "customer"
            ? <p className="text-[10px] text-white/35 mb-2">{t("admin.area.how.customerHint")}</p>
            : <TableNamesInput tables={a.tables || []} onChange={(tables) => upd(i, { tables })} placeholder={t("admin.area.tables")} className={inp + " w-full mb-2"} />}
          <label className="text-[11px] text-white/50 block mb-2">{t("admin.area.maxPax")} {(a.tables || []).length ? t("admin.area.maxPaxTables") : t("admin.area.maxPaxWhole")}<input type="number" min={1} value={a.maxPax > 0 ? a.maxPax : ""} onChange={(e) => upd(i, { maxPax: Math.max(0, Number(e.target.value) || 0) })} placeholder={t("admin.area.noMaxPh")} className={inp + " w-full"} /></label>
          {(a.tables || []).length > 0 && (
            <div className="mb-2">
              <p className="text-[11px] text-white/50 mb-1">{t("admin.area.maxPerTable")}</p>
              <p className="text-[10px] text-white/35 mb-1.5">{t("admin.area.maxPerTableHint")}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(a.tables || []).map((tb: string) => (
                  <label key={tb} className="flex items-center gap-1.5 text-[11px] text-white/60 bg-black/20 rounded-lg px-2 py-1">
                    <span className="truncate flex-1">{tb}</span>
                    {(a.tableCaps || {})[tb] === -1
                      ? <span className="px-1.5 py-1 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">{t("admin.area.noMax")}</span>
                      : <input type="number" min={1} value={(a.tableCaps || {})[tb] > 0 ? a.tableCaps[tb] : ""} onChange={(e) => upd(i, { tableCaps: { ...(a.tableCaps || {}), [tb]: Math.max(0, Number(e.target.value) || 0) } })} placeholder={t("admin.area.max")} className="w-14 px-1.5 py-1 rounded bg-black/30 border border-white/10 text-white text-xs" />}
                    <button type="button" title={t("admin.area.noMax")} onClick={() => upd(i, { tableCaps: { ...(a.tableCaps || {}), [tb]: (a.tableCaps || {})[tb] === -1 ? 0 : -1 } })}
                      className={`px-1.5 py-1 rounded text-[10px] font-bold border ${(a.tableCaps || {})[tb] === -1 ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300" : "bg-white/5 border-white/10 text-white/50"}`}>∞</button>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <ImageUpload value={a.image} onChange={(v) => upd(i, { image: v })} label={t("admin.area.layout")} output="jpeg" maxDim={900} />
            <div className="flex items-center gap-2">
              <button onClick={() => upd(i, { enabled: a.enabled === false })} className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${a.enabled === false ? "bg-white/10 text-white/50" : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"}`}>{a.enabled === false ? t("admin.c.hidden") : t("admin.c.visible")}</button>
              <button onClick={() => remove(i)} className={btnDel}><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        </div>
      ))}
      <button onClick={add} className={btn + " w-full justify-center"}><Plus className="w-4 h-4" /> {t("admin.area.add")}</button>
    </div>
  );
}

function WeeklySchedule({ area, onChange }: { area: any; onChange: (s: any) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const sched = area.schedule || {};
  const setDay = (d: number, patch: any) => {
    const cur = sched[String(d)] || {};
    const next = { ...sched, [String(d)]: { ...cur, ...patch } };
    onChange(next);
  };
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-2 mb-1">
      <button onClick={() => setOpen((v) => !v)} className="w-full text-left text-[11px] text-white/60 flex items-center justify-between">
        <span>{t("admin.area.weekly")} {open ? "▲" : "▼"}</span>
        <span className="text-white/30">{open ? t("admin.area.tapHide") : t("admin.area.tapEdit")}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const cfg = sched[String(d)] || {};
            const enabled = cfg.enabled !== false;
            return (
              <div key={d} className="flex items-center gap-2">
                <button onClick={() => setDay(d, { enabled: !enabled })} className={`w-12 py-1 rounded text-[11px] font-bold ${enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-white/30 line-through"}`}>{t("admin.wd." + d)}</button>
                <input type="time" value={cfg.open || ""} disabled={!enabled} onChange={(e) => setDay(d, { open: e.target.value })} className={inp + " flex-1"} style={{ colorScheme: "dark" }} />
                <input type="time" value={cfg.close || ""} disabled={!enabled} onChange={(e) => setDay(d, { close: e.target.value })} className={inp + " flex-1"} style={{ colorScheme: "dark" }} />
              </div>
            );
          })}
          <p className="text-[10px] text-white/35">{t("admin.area.weeklyHint")}</p>
        </div>
      )}
    </div>
  );
}

function Songs() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { data: songs = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/songs", "all"], queryFn: () => apiRequest("GET", "/api/reborn/songs?all=1").then((r) => r.json()) });
  const inv = () => qc.invalidateQueries({ queryKey: ["/api/reborn/songs"] });
  const add = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/songs", { title: t("admin.song.newTitle"), isHit: true }).then((r) => r.json()), onSuccess: inv });
  const save = useMutation({ mutationFn: (s: any) => apiRequest("PUT", `/api/reborn/admin/songs/${s.id}`, s).then((r) => r.json()), onSuccess: inv });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/songs/${id}`), onSuccess: inv });
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(50);
  const needle = q.trim().toLowerCase();
  const list = needle ? songs.filter((s) => [s.title, s.titlePinyin, s.artist, s.artistPinyin].some((v) => String(v || "").toLowerCase().includes(needle))) : songs;
  return (
    <div>
      <button onClick={() => add.mutate()} className={btn + " mb-4"}><Plus className="w-4 h-4" /> {t("admin.song.add")}</button>
      <input value={q} onChange={(e) => { setQ(e.target.value); setShown(50); }} placeholder={t("admin.song.search", { n: songs.length })} className={inp + " w-full mb-3"} />
      <div className="space-y-3">{list.slice(0, shown).map((s) => <SongRow key={s.id} s={s} onSave={save.mutate} onDelete={del.mutate} />)}</div>
      {list.length > shown && <button onClick={() => setShown((n) => n + 50)} className="mt-3 w-full rounded-xl border border-white/10 bg-black/30 py-2.5 text-sm text-white/70">{t("vn.song.showMore", { n: list.length - shown })}</button>}
    </div>
  );
}
function SongRow({ s, onSave, onDelete }: any) {
  const [e, setE] = useState(s);
  const { t } = useTranslation();
  return (
    <Card>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <input value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} placeholder={t("admin.song.name")} className={inp} />
        <input value={e.titlePinyin || ""} onChange={(x) => setE({ ...e, titlePinyin: x.target.value })} placeholder={t("admin.song.pinyin")} className={inp} />
        <input value={e.artist || ""} onChange={(x) => setE({ ...e, artist: x.target.value })} placeholder={t("admin.song.singer")} className={inp} />
        <input value={e.artistPinyin || ""} onChange={(x) => setE({ ...e, artistPinyin: x.target.value })} placeholder={t("admin.song.singerPinyin")} className={inp} />
      </div>
      <input value={e.spotifyUrl || ""} onChange={(x) => setE({ ...e, spotifyUrl: x.target.value })} placeholder={t("admin.song.spotify")} className={inp + " w-full mb-2"} />
      <div className="mb-2"><p className="text-xs text-white/50 mb-1">{t("admin.song.photo")}</p><ImageUpload value={e.artistPhoto} onChange={(v) => setE({ ...e, artistPhoto: v })} shape="circle" label={t("admin.c.uploadPhoto")} /></div>
      <label className="text-xs text-white/50 flex items-center gap-1 mb-2"><input type="checkbox" checked={e.isHit} onChange={(x) => setE({ ...e, isHit: x.target.checked })} /> {t("admin.song.hit")}</label>
      <div className="flex gap-2">
        <button onClick={() => onSave(e)} className={btnSave + " flex-1 justify-center"}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
        <button onClick={() => onDelete(s.id)} className={btnDel}><Trash2 className="w-4 h-4" /> {t("admin.c.delete")}</button>
      </div>
    </Card>
  );
}

function SongRequests() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { toast } = useToast();
  const role = useAdminRole();
  const { data: qi } = useQuery<any>({ queryKey: ["/api/reborn/song-queue-info"], queryFn: () => apiRequest("GET", "/api/reborn/song-queue-info").then((r) => r.json()) });
  const { data: all = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/song-requests"], queryFn: () => apiRequest("GET", "/api/reborn/admin/song-requests").then((r) => r.json()), refetchInterval: 8000, refetchOnWindowFocus: true });
  const inv = () => { qc.invalidateQueries({ queryKey: ["/api/reborn/admin/song-requests"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); };
  const done = (d: any) => { toast({ title: d.message }); inv(); };
  const fail = (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" });
  const next = useMutation({ mutationFn: (skip: boolean) => apiRequest("POST", "/api/reborn/admin/song-queue/next", { skip }).then((r) => r.json()), onSuccess: done, onError: fail });
  const cancel = useMutation({ mutationFn: ({ id, note }: any) => apiRequest("POST", `/api/reborn/admin/song-requests/${id}/cancel`, { note }).then((r) => r.json()), onSuccess: done, onError: fail });
  const cancelGroup = useMutation({ mutationFn: (v: { table?: string; userId?: string }) => apiRequest("POST", "/api/reborn/admin/song-queue/cancel-group", v).then((r) => r.json()), onSuccess: done, onError: fail });
  const paused = !!qi?.paused;
  const pause = useMutation({ mutationFn: (p: boolean) => apiRequest("POST", "/api/reborn/admin/song-queue/pause", { paused: p }).then((r) => r.json()), onSuccess: (d: any) => { done(d); qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue-info"] }); }, onError: fail });
  const playNext = useMutation({ mutationFn: (id: number) => apiRequest("POST", `/api/reborn/admin/song-requests/${id}/play-next`, {}).then((r) => r.json()), onSuccess: done, onError: fail });
  const { data: onSystem } = useQuery<{ online: boolean; songs: SystemSong[]; bridges?: Array<{ host: string; version: string }>; bridgeCount?: number }>({ queryKey: ["/api/reborn/admin/karaoke/box-playlist"], queryFn: () => apiRequest("GET", "/api/reborn/admin/karaoke/box-playlist").then((r) => r.json()), refetchInterval: 8000 });
  // Remote buttons for the song system (volume, mute, pause, the singer's voice): the venue program presses them on the box.
  // Analog is a set-state with a command id and a 3 s lock, like the member button: a blind flip double-sent flipped back.
  const voiceOn = (all as any[]).find((r) => r.status === "playing")?.vocal === "original";
  const voiceLock = useRef(0);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const control = useMutation({
    mutationFn: (action: string) => apiRequest("POST", "/api/reborn/admin/karaoke/control", action === "voice" ? { action, vocal: voiceOn ? "karaoke" : "original", commandId: Math.random().toString(36).slice(2) + Date.now().toString(36) } : { action }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { toast({ title: t("admin.req.ctlSent") }); qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/song-requests"] }); },
    onError: fail,
  });
  const tapControl = (action: string) => {
    if (action === "voice") {
      if (voiceBusy || Date.now() - voiceLock.current < 3000) return;
      voiceLock.current = Date.now(); setVoiceBusy(true); window.setTimeout(() => setVoiceBusy(false), 3000);
    }
    control.mutate(action);
  };
  // Songs ordered on the song system itself: move one up or take it off (the venue program presses Pro2 / Del1 on the box).
  const boxSong = useMutation({
    mutationFn: (v: { action: "next" | "remove"; id: string }) => apiRequest("POST", "/api/reborn/admin/karaoke/box-song", v).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { toast({ title: t("admin.req.ctlSent") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/karaoke/box-playlist"] }); },
    onError: fail,
  });
  const boxOrder = useMutation({
    mutationFn: (ids: string[]) => apiRequest("POST", "/api/reborn/admin/karaoke/box-order", { ids }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.req.ctlSent") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/karaoke/box-playlist"] }); },
    onError: fail,
  });
  // The two switches + one box per table (and one for the song system).
  const { data: board } = useQuery<any>({ queryKey: ["/api/reborn/song-queue"], queryFn: () => apiRequest("GET", "/api/reborn/song-queue").then((r) => r.json()), refetchInterval: 8000 });
  const tablesOn = board?.tablesOn !== false;
  const systemOn = board?.systemOn !== false;
  const switchSongs = useMutation({
    mutationFn: (v: { tables?: boolean; system?: boolean }) => apiRequest("POST", "/api/reborn/admin/song-queue/switches", v).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/reborn/song-queue"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/song-requests"] }); },
    onError: fail,
  });
  const { data: venueTables } = useQuery<{ tables: Array<{ label: string; area: string }> }>({ queryKey: ["/api/reborn/admin/song-tables"], queryFn: () => apiRequest("GET", "/api/reborn/admin/song-tables").then((r) => r.json()), staleTime: 60000 });
  // Every table of the venue first (empty ones too), then any other table label that has songs.
  const byTable = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const x of venueTables?.tables || []) groups.set(x.label, []);
    for (const r of all) { const key = r.table || t("admin.req.noTable"); groups.set(key, [...(groups.get(key) || []), r]); }
    return Array.from(groups.entries());
  }, [all, venueTables, t]);
  const handOrdered = (onSystem?.songs || []).filter((x) => !x.app); // the app's songs are in their table's box
  const voiceTag = (r: any) => (r.vocal === "original" ? `🎤 ${t("vn.song.vocalOriginal")}` : `🎶 ${t("vn.song.vocalKaraoke")}`);
  const playing = all.find((r) => r.playing);
  const rows = all.filter((r) => !r.playing);
  const nameOf = (r: any) => r.requester?.name || r.requester?.username || t("admin.req.unknownUser");
  return (
    <div className="space-y-2">
      <Card>
        <p className="text-[11px] font-bold tracking-wider text-fuchsia-200/80 uppercase">🎤 {t("admin.req.nowPlaying")}{paused && <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] text-black">⏸ {t("admin.req.paused")}</span>}</p>
        {playing ? (<>
          <p className="text-lg font-black mt-1">{playing.title}{playing.artist ? <span className="text-sm font-normal text-white/50"> · {playing.artist}</span> : null}</p>
          <p className="text-xs text-amber-200/90">{playing.table ? `${t("admin.req.table", { t: playing.table })} · ` : ""}{nameOf(playing)}{playing.requester?.phone ? ` · ${playing.requester.phone}` : ""}</p>
        </>) : <p className="text-sm text-white/55 mt-1">{t("admin.req.nothingPlaying")}</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={() => next.mutate(false)} disabled={next.isPending || paused || (!playing && !rows.length)} className={btnSave}>▶ {playing ? t("admin.req.next") : t("admin.req.start")}</button>
          {playing && <button onClick={() => next.mutate(true)} disabled={next.isPending} className={btnDel}>⏭ {t("admin.req.skip")}</button>}
          {playing && <button onClick={() => control.mutate("repeat")} disabled={control.isPending} className="px-3 py-2 rounded-lg text-sm font-semibold bg-white/10 text-white">{t("admin.req.ctlRepeat")}</button>}
          {<button onClick={() => pause.mutate(!paused)} disabled={pause.isPending} className="px-3 py-2 rounded-lg text-sm font-semibold bg-amber-400/15 text-amber-200">{paused ? `▶ ${t("admin.req.resume")}` : `⏸ ${t("admin.req.pause")}`}</button>}
          {playing && <button onClick={() => cancel.mutate({ id: playing.id })} className="px-3 py-2 rounded-lg text-sm font-semibold bg-white/10 text-white/70">{t("admin.req.stop")}</button>}
        </div>
        <p className="text-[11px] text-white/45 mt-2">{paused ? t("admin.req.pausedNote") : t("admin.req.autoNote")}</p>
      </Card>
      <Card>
        {(onSystem?.bridgeCount ?? 0) > 1 && <p className="mb-2 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-200">⚠️ {onSystem!.bridgeCount} song bridges running ({(onSystem!.bridges || []).map((b) => b.host || "unknown PC").join(", ")}) — two copies order every song twice and press Analog twice. Close the old bridge start file / box app, keep only the POS one.</p>}
        {(onSystem?.bridgeCount ?? 0) === 1 && <p className="mb-2 text-[11px] text-white/45">🎤 1 song bridge: {(onSystem!.bridges || [])[0]?.host || "venue PC"} v{(onSystem!.bridges || [])[0]?.version || "?"}</p>}
        <p className="text-sm font-bold">🎛️ {t("admin.req.onSystem")} <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${onSystem?.online ? "bg-emerald-400 text-black" : "bg-white/15 text-white/60"}`}>{onSystem?.online ? t("admin.req.systemOnline") : t("admin.req.systemOffline")}</span></p>
        {onSystem?.songs?.length
          ? <SongSystemTable songs={onSystem.songs} isBusy={control.isPending || boxSong.isPending || boxOrder.isPending} onControl={tapControl} onOrder={(ids) => boxOrder.mutate(ids)} onRemove={(id) => boxSong.mutate({ action: "remove", id })} />
          : <p className="mt-1 text-xs text-white/45">{t("admin.req.onSystemEmpty")}</p>}
      </Card>
      <Card>
        <p className="text-sm font-bold">🎚️ {t("admin.req.controls")}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([["voice", "admin.req.ctlVoice"], ["repeat", "admin.req.ctlRepeat"], ["skip", "admin.req.skip"], ["pause", "admin.req.ctlPause"], ["mute", "admin.req.ctlMute"], ["musicUp", "admin.req.ctlMusicUp"], ["musicDown", "admin.req.ctlMusicDown"], ["micUp", "admin.req.ctlMicUp"], ["micDown", "admin.req.ctlMicDown"], ["toneDown", "admin.req.ctlToneDown"], ["toneNormal", "admin.req.ctlToneNormal"], ["toneUp", "admin.req.ctlToneUp"]] as const).map(([action, label]) => (
            <button key={action} onClick={() => tapControl(action)} disabled={control.isPending || (action === "voice" && voiceBusy)} aria-pressed={action === "voice" ? voiceOn : undefined} className={`rounded-xl px-3 py-3 text-sm font-bold disabled:opacity-50 ${action === "voice" && voiceOn ? "bg-amber-400 text-black" : "bg-white/10"}`}>{t(label)}{action === "voice" ? ` · ${voiceOn ? "ON" : "OFF"}` : ""}</button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-white/45">{t("admin.req.ctlNote")}</p>
      </Card>
      <Card>
        <p className="text-sm font-bold">🔀 {t("admin.req.switches")}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([["tables", tablesOn, "admin.req.tableSongs"], ["system", systemOn, "admin.req.systemSongs"]] as const).map(([key, on, label]) => (
            <button key={key} type="button" aria-pressed={on} disabled={switchSongs.isPending} onClick={() => switchSongs.mutate(key === "tables" ? { tables: !on } : { system: !on })} className={`rounded-xl px-3 py-3 text-sm font-bold ${on ? "bg-emerald-400 text-black" : "bg-white/10 text-white/60"}`}>{t(label)}: {on ? t("admin.req.on") : t("admin.req.off")}</button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-white/45">{t("admin.req.switchesNote", { n: board?.perTurn ?? qi?.perTurn ?? 1 })}</p>
      </Card>
      <Card>
        <p className="text-sm font-bold">🪑 {t("admin.req.byTable")}</p>
        <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          <div className={`rounded-xl border p-2 ${systemOn ? "border-fuchsia-400/40 bg-fuchsia-500/10" : "border-white/10 bg-white/5 opacity-50"}`}>
            <p className="flex items-center justify-between text-xs font-bold text-fuchsia-200"><span>🎤 {t("admin.req.songSystem")}</span><span>{systemOn ? (handOrdered.length || 0) : t("admin.req.off")}</span></p>
            <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-[11px] text-white/80">{systemOn && handOrdered.length ? handOrdered.map((x, i) => <p key={`${x.id}-${i}`} className="truncate">{i + 1}. {x.title}</p>) : <p className="text-white/40">{t("admin.req.onSystemEmpty")}</p>}</div>
          </div>
          {byTable.map(([table, list]) => (
            <div key={table} className={`rounded-xl border p-2 ${tablesOn ? "border-amber-400/30 bg-amber-400/10" : "border-white/10 bg-white/5 opacity-50"}`}>
              <p className="flex items-center justify-between text-xs font-bold text-amber-200"><span className="truncate">{t("admin.req.table", { t: table })}</span><span>{list.length}</span></p>
              <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-[11px] text-white/80">{list.length ? list.map((r) => <p key={r.id} className="truncate">{r.playing ? "🎤" : `${r.position ?? "?"}.`} {r.title}</p>) : <p className="text-white/40">{t("admin.req.tableEmpty")}</p>}</div>
              {list.length > 0 && table !== t("admin.req.noTable") && <button type="button" onClick={() => cancelGroup.mutate({ table })} className="mt-1 text-[10px] text-white/50 underline">{t("admin.req.cancelTable", { t: table })}</button>}
            </div>
          ))}
        </div>
      </Card>
      <p className="text-xs text-white/50 px-1">{qi?.mode === "table" ? t("admin.req.fairNoteTable", { n: qi?.perTurn ?? 1 }) : t("admin.req.fairNoteUser", { n: qi?.perTurn ?? 1 })}</p>
      {rows.length === 0 ? <Empty text={t("admin.req.empty")} /> : (
        <Card>
          <p className="text-sm font-bold">📱 {t("admin.req.appQueue")}</p>
          <table className="mt-2 w-full table-fixed text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase text-white/45"><th className="w-9 px-2 py-1">#</th><th className="px-2 py-1">{t("admin.req.colSong")}</th><th className="w-[11.5rem] px-2 py-1">{t("admin.req.colChange")}</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-white/10 align-top">
                  <td className="px-2 py-2 font-black text-amber-300">{r.position ?? "?"}</td>
                  <td className="break-words px-2 py-2">
                    <p className="font-semibold">{r.title}<span className="font-normal text-white/50"> · {r.artist || "—"}</span></p>
                    <p className="text-[11px] text-white/45">{r.bumpedAt && <b className="text-emerald-300">⬆ {t("admin.req.playNextTag")} · </b>}{voiceTag(r)} · {r.performanceMode === "singer" ? t("admin.req.bySinger") : t("admin.req.self")} · {t("admin.req.round", { n: (r.round ?? 0) + 1 })}</p>
                    <p className="text-[11px] text-amber-200/90">{r.table ? <b className="text-cyan-300">{t("admin.req.table", { t: r.table })} · </b> : null}{nameOf(r)}{r.requester?.phone ? ` · ${r.requester.phone}` : ""}</p>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap gap-1">
                      {r.position !== 1 && <button onClick={() => playNext.mutate(r.id)} disabled={playNext.isPending} className="min-h-11 rounded-lg bg-emerald-400/15 px-2.5 py-1.5 text-xs font-bold text-emerald-200">⬆ {t("admin.req.playNext")}</button>}
                      <button onClick={() => cancel.mutate({ id: r.id })} className="min-h-11 rounded-lg bg-red-500/80 px-2.5 py-1.5 text-xs font-bold text-white">{t("admin.req.cancel")}</button>
                      {r.table
                        ? <button onClick={() => cancelGroup.mutate({ table: r.table })} className="min-h-11 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white/70">{t("admin.req.cancelTable", { t: r.table })}</button>
                        : <button onClick={() => cancelGroup.mutate({ userId: r.userId })} className="min-h-11 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white/70">{t("admin.req.cancelMember")}</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {role === "admin" && <KaraokeBridge />}
    </div>
  );
}
// Admin › Requests › Karaoke system: token for the bridge program at the club + song-list import.
function KaraokeBridge() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [token, setToken] = useState("");
  const [text, setText] = useState("");
  const [boxCode, setBoxCode] = useState("");
  const { data: k } = useQuery<any>({ queryKey: ["/api/reborn/admin/karaoke"], queryFn: () => apiRequest("GET", "/api/reborn/admin/karaoke").then((r) => r.json()), refetchInterval: 30000 });
  const mk = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/karaoke/token", {}).then((r) => r.json()), onSuccess: (d: any) => { setToken(d.token); toast({ title: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/karaoke"] }); } });
  const imp = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/karaoke/import", { text }).then((r) => r.json()), onSuccess: (d: any) => { toast({ title: d.message }); setText(""); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/karaoke"] }); } });
  const pairBox = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/karaoke/pair", { code: boxCode }).then((r) => r.json()), onSuccess: (d: any) => { toast({ title: d.message }); setBoxCode(""); }, onError: (e: any) => toast({ title: String(e?.message || e).replace(/^\d+:\s*/, ""), variant: "destructive" }) });
  const base = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <Card>
      <p className="font-bold flex items-center gap-2"><Disc3 className="w-4 h-4 text-fuchsia-300" /> {t("admin.kar.title")}</p>
      <p className="text-xs text-white/50 mt-1">{t("admin.kar.hint")}</p>
      <p className="text-xs mt-2">{k?.online ? <b className="text-emerald-300">● {t("admin.kar.online")}</b> : <span className="text-white/50">○ {k?.lastSeen ? t("admin.kar.lastSeen", { at: new Date(k.lastSeen).toLocaleString(localeTag()) }) : t("admin.kar.never")}</span>} · {t("admin.kar.linked", { n: k?.linkedSongs ?? 0 })}</p>
      <a href="/api/reborn/admin/karaoke/setup-file" download className={btn + " mt-3 mr-2 inline-flex items-center gap-1.5 no-underline"}>⬇ {t("admin.kar.setupFile")}</a>
      <a href="/api/reborn/admin/karaoke/setup-file?legacy=1" download className={btn + " mt-3 mr-2 inline-flex items-center gap-1.5 no-underline"}>⬇ {t("admin.kar.setupFileWin7")}</a>
      <p className="text-[11px] text-white/50 mt-2">{t("admin.kar.setupHint")}</p>
      <div className="mt-4 p-3 rounded-lg bg-black/30">
        <p className="text-xs font-bold">{t("admin.kar.boxTitle")}</p>
        <p className="text-[11px] text-white/50 mt-1">{t("admin.kar.boxHint")}</p>
        <div className="flex gap-2 mt-2">
          <input value={boxCode} onChange={(e) => setBoxCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder={t("admin.kar.boxCode")} className={inp + " w-40 font-mono tracking-widest"} />
          <button onClick={() => pairBox.mutate()} disabled={boxCode.length !== 6 || pairBox.isPending} className={btn}>{t("admin.kar.boxLink")}</button>
        </div>
      </div>
      <button onClick={() => { if (!k?.hasToken || confirm(t("admin.kar.newTokenConfirm"))) mk.mutate(); }} className={btn + " mt-3"}>{k?.hasToken ? t("admin.kar.newToken") : t("admin.kar.makeToken")}</button>
      {token && <div className="mt-2 p-2 rounded-lg bg-black/40 text-[11px] font-mono break-all text-amber-200">{token}<p className="text-white/45 font-sans mt-1">{t("admin.kar.copyOnce")}</p></div>}
      <pre className="mt-3 p-2 rounded-lg bg-black/40 text-[10px] text-white/60 whitespace-pre-wrap break-all">{`GET  ${base}/api/karaoke/queue
POST ${base}/api/karaoke/next   {"finishedId": <id>, "skip": false}
POST ${base}/api/karaoke/songs  [{"code":"10234","title":"…","artist":"…"}]
Header: X-Karaoke-Token: <token>`}</pre>
      <p className="text-xs text-white/60 mt-3">{t("admin.kar.importHint")}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={"10234, 七里香, 周杰伦\n10235, Separuh Aku, Noah"} className={inp + " w-full mt-1 font-mono text-xs"} />
      <button onClick={() => imp.mutate()} disabled={!text.trim() || imp.isPending} className={btn + " mt-2"}>{t("admin.kar.import")}</button>
    </Card>
  );
}

function useCrud(key: string) {
  const qc = useQueryClient();
  return { qc, invalidate: () => qc.invalidateQueries({ queryKey: [key] }) };
}

function Codes() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const { qc } = useCrud("/api/reborn/admin/codes");
  const [count, setCount] = useState(5);
  const [gender, setGender] = useState("male");
  const { data: codes = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/codes"], queryFn: () => apiRequest("GET", "/api/reborn/admin/codes").then((r) => r.json()) });
  const gen = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/codes", { count, gender }).then((r) => r.json()),
    onSuccess: (d) => { toast({ title: t("admin.code.generated", { n: d.codes.length }) }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/codes"] }); },
  });
  return (
    <div>
      <Card>
        <h3 className="font-bold mb-3 flex items-center gap-2"><Ticket className="w-4 h-4 text-amber-300" /> {t("admin.code.title")}</h3>
        <div className="flex flex-wrap gap-2 items-center">
          <input type="number" min={1} max={200} value={count} onChange={(e) => setCount(Number(e.target.value))} className={inp + " w-20"} />
          <select value={gender} onChange={(e) => setGender(e.target.value)} className={inp}><option value="male">{t("admin.code.male")}</option><option value="female">{t("admin.code.female")}</option></select>
          <button onClick={() => gen.mutate()} className={btn}><Plus className="w-4 h-4" /> {t("admin.code.generate")}</button>
        </div>
      </Card>
      <div className="mt-4 space-y-1">
        {codes.map((c) => (
          <div key={c.id} className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm">
            <span className="font-mono font-bold tracking-wider">{c.code}</span>
            <span className="text-xs text-white/50">{tv(t, "admin.code.g." + c.petGender, c.petGender)} · {c.used ? t("admin.code.used") : t("admin.code.unused")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Prizes() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: prizes = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/prizes"], queryFn: () => apiRequest("GET", "/api/reborn/admin/prizes").then((r) => r.json()) });
  const inv = () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/prizes"] });
  const add = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/prizes", { label: t("admin.prize.newLabel"), prizeType: "item", weight: 10 }).then((r) => r.json()), onSuccess: inv });
  const save = useMutation({ mutationFn: (p: any) => apiRequest("PUT", `/api/reborn/admin/prizes/${p.id}`, p).then((r) => r.json()), onSuccess: () => { toast({ title: t("admin.c.saved") }); inv(); } });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/prizes/${id}`), onSuccess: inv });
  const totalWeight = prizes.reduce((s, p) => s + (p.active ? Number(p.weight) || 0 : 0), 0) || 1;
  const [award, setAward] = useState({ username: "", prizeId: 0 });
  const giveAward = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/prizes/award", award).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { toast({ title: ok ? d.message : t("admin.c.failed"), description: ok ? undefined : d.message, variant: ok ? undefined : "destructive" }); if (ok) setAward({ username: "", prizeId: 0 }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div>
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><Disc3 className="w-4 h-4 text-amber-300" /> {t("admin.prize.giveTitle")}</p>
        <p className="text-[11px] text-white/50 mb-2">{t("admin.prize.giveHint")}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <UserPicker value={award.username} onChange={(code) => setAward({ ...award, username: code })} placeholder={t("admin.prize.searchMember")} />
          <select value={award.prizeId} onChange={(e) => setAward({ ...award, prizeId: Number(e.target.value) })} className={inp}>
            <option value={0}>{t("admin.prize.choose")}</option>
            {prizes.map((p) => <option key={p.id} value={p.id}>{tData(p.label)}</option>)}
          </select>
        </div>
        <button onClick={() => giveAward.mutate()} disabled={!award.username.trim() || !award.prizeId || giveAward.isPending} className={btn + " disabled:opacity-50"}><Gift className="w-4 h-4" /> {t("admin.prize.give")}</button>
      </Card>
      <button onClick={() => add.mutate()} className={btn + " my-4"}><Plus className="w-4 h-4" /> {t("admin.prize.add")}</button>
      <div className="space-y-3">
        {prizes.map((p) => <PrizeRow key={p.id} p={p} totalWeight={totalWeight} onSave={save.mutate} onDelete={del.mutate} />)}
      </div>
      <p className="text-xs text-white/40 mt-3">{t("admin.prize.hint")}</p>
      <LuckyPrizes />
    </div>
  );
}
// The second wheel (Spin › Lucky): the admin gives members spins and sets the prizes (nothing, 5–20% off, a free beer, a free bucket ...).
function LuckyPrizes() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ["/api/reborn/admin/lucky-prizes"];
  const { data: prizes = [] } = useQuery<any[]>({ queryKey: key, queryFn: () => apiRequest("GET", "/api/reborn/admin/lucky-prizes").then((r) => r.json()) });
  const inv = () => qc.invalidateQueries({ queryKey: key });
  const add = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/lucky-prizes", { label: t("admin.prize.newLabel"), prizeType: "item", weight: 10 }).then((r) => r.json()), onSuccess: inv });
  const save = useMutation({ mutationFn: (p: any) => apiRequest("PUT", `/api/reborn/admin/lucky-prizes/${p.id}`, p).then((r) => r.json()), onSuccess: () => { toast({ title: t("admin.c.saved") }); inv(); } });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/lucky-prizes/${id}`), onSuccess: inv });
  const totalWeight = prizes.reduce((sum, p) => sum + (p.active ? Number(p.weight) || 0 : 0), 0) || 1;
  const [give, setGive] = useState({ username: "", spins: 1 });
  const giveSpins = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/lucky-spin/give", give).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { toast({ title: ok ? d.message : t("admin.c.failed"), description: ok ? undefined : d.message, variant: ok ? undefined : "destructive" }); if (ok) setGive({ username: "", spins: 1 }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="mt-8">
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><Disc3 className="w-4 h-4 text-pink-300" /> {t("admin.lucky.title")}</p>
        <p className="text-[11px] text-white/50 mb-2">{t("admin.lucky.hint")}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <UserPicker value={give.username} onChange={(code) => setGive({ ...give, username: code })} placeholder={t("admin.prize.searchMember")} />
          <label className="text-xs text-white/50">{t("admin.lucky.spins")}<input type="number" min={1} max={100} value={give.spins} onChange={(x) => setGive({ ...give, spins: Number(x.target.value) })} className={inp + " w-20 ml-2"} /></label>
        </div>
        <button onClick={() => giveSpins.mutate()} disabled={!give.username.trim() || give.spins < 1 || giveSpins.isPending} className={btn + " disabled:opacity-50"}><Gift className="w-4 h-4" /> {t("admin.lucky.give")}</button>
      </Card>
      <button onClick={() => add.mutate()} className={btn + " my-4"}><Plus className="w-4 h-4" /> {t("admin.prize.add")}</button>
      <div className="space-y-3">
        {prizes.map((p) => <PrizeRow key={p.id} p={p} totalWeight={totalWeight} onSave={save.mutate} onDelete={del.mutate} />)}
      </div>
    </div>
  );
}
function PrizeRow({ p, totalWeight, onSave, onDelete }: any) {
  const [e, setE] = useState(p);
  const { t } = useTranslation();
  const pct = e.active ? Math.round(((Number(e.weight) || 0) / totalWeight) * 100) : 0;
  return (
    <Card>
      <div className="flex flex-wrap gap-2 items-center">
        <input value={e.label} onChange={(x) => setE({ ...e, label: x.target.value })} className={inp + " flex-1 min-w-[140px]"} />
        <input type="color" value={e.colorHex || "#c9a84c"} onChange={(x) => setE({ ...e, colorHex: x.target.value })} className="w-9 h-9 rounded bg-transparent border border-white/10" />
      </div>
      <div className="flex flex-wrap gap-2 items-center mt-2">
        <select value={e.prizeType} onChange={(x) => setE({ ...e, prizeType: x.target.value })} className={inp}>
          {["item", "voucher_percent", "voucher_amount", "pill", "free_spin", "nothing"].map((pt) => <option key={pt} value={pt}>{t("admin.ptype." + pt)}</option>)}
        </select>
        <label className="text-xs text-white/50" title={t("admin.prize.valueTip")}>{t("admin.prize.value")}<input type="number" inputMode="numeric" value={e.value || ""} onFocus={(x) => x.currentTarget.select()} onChange={(x) => setE({ ...e, value: Number(x.target.value) })} className={inp + " w-20 ml-1"} /></label>
        {e.prizeType === "voucher_percent"
          ? <span className="text-[11px] text-white/40" title={t("admin.prize.autoTip")}>{t("admin.prize.autoCost", { n: e.value || 0 })}</span>
          : <label className="text-xs text-white/50" title={t("admin.prize.costTip")}>{t("admin.prize.cost")}<input type="number" inputMode="numeric" value={e.costRp || ""} onFocus={(x) => x.currentTarget.select()} onChange={(x) => setE({ ...e, costRp: Number(x.target.value) })} className={inp + " w-24 ml-1"} /></label>}
        <label className="text-xs text-white/50">{t("admin.prize.winRate")}<input type="number" inputMode="numeric" value={e.weight || ""} onFocus={(x) => x.currentTarget.select()} onChange={(x) => setE({ ...e, weight: Number(x.target.value) })} className={inp + " w-16 ml-1"} /></label>
        <span className="text-xs font-bold text-amber-300" title={t("admin.prize.chanceTip")}>≈{pct}%</span>
        <label className="text-xs text-white/50 flex items-center gap-1"><input type="checkbox" checked={e.active} onChange={(x) => setE({ ...e, active: x.target.checked })} /> {t("admin.c.active")}</label>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={() => onSave(e)} className={btnSave + " flex-1 justify-center"}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
        <button onClick={() => onDelete(p.id)} className={btnDel}><Trash2 className="w-4 h-4" /> {t("admin.c.delete")}</button>
      </div>
    </Card>
  );
}

function Redemptions() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/redemptions"], queryFn: () => apiRequest("GET", "/api/reborn/admin/redemptions").then((r) => r.json()) });
  const act = useMutation({
    mutationFn: ({ id, approve, source }: any) => apiRequest("POST", `/api/reborn/admin/redemptions/${id}`, { approve, source }).then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || t("admin.c.failed")); return d; }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/reborn/admin/redemptions"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/overview"] }); },
    onError: (e: any) => { toast({ title: e.message || t("admin.c.failed"), variant: "destructive" }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/redemptions"] }); },
  });
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows.filter((r) => `${r.prizeLabel || ""} ${r.memberName || ""}`.toLowerCase().includes(needle)) : rows;
  return (
    <div className="space-y-2">
      <Card>
        <p className="font-bold text-sm flex items-center gap-2"><Gift className="w-4 h-4 text-amber-300" /> {t("admin.ov.redemptions")}{rows.length > 0 && <span className="rounded-full bg-rose-500/20 text-rose-200 px-2 py-0.5 text-[11px] font-bold">{rows.length}</span>}</p>
        <p className="text-[11px] text-white/50 mt-1">{t("admin.red.hint")}</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.red.search")} className={inp + " mt-3 w-full"} />
      </Card>
      {shown.length === 0 && <Empty text={t("admin.red.empty")} />}
      {shown.map((r) => (
        <Card key={r.key || `${r.source || "spin"}-${r.id}`}>
          <div className="flex items-center gap-3">
            <Gift className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm flex items-center gap-2 flex-wrap">{tData(r.prizeLabel)}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.source === "puzzle" ? "bg-violet-500/25 text-violet-200" : "bg-amber-400/20 text-amber-200"}`}>{r.source === "puzzle" ? t("admin.red.sourcePuzzle") : t("admin.red.sourceSpin")}</span>
              </p>
              <p className="text-xs text-white/40">{r.memberName || t("admin.c.member")} · {new Date(r.createdAt).toLocaleString(localeTag())}</p>
            </div>
            <button onClick={() => act.mutate({ id: r.id, approve: true, source: r.source })} disabled={act.isPending} className={btnSave}><Check className="w-4 h-4" /> {t("admin.c.approve")}</button>
            <button onClick={() => act.mutate({ id: r.id, approve: false, source: r.source })} disabled={act.isPending} className={btnDel}><X className="w-4 h-4" /></button>
          </div>
        </Card>
      ))}
    </div>
  );
}

// The company's own pet: what it is called everywhere in the app, and its pictures.
function PetLook() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const SETTINGS = "/api/reborn/admin/settings";
  const { data } = useQuery<any>({ queryKey: [SETTINGS], queryFn: () => apiRequest("GET", SETTINGS).then((r) => r.json()) });
  const [look, setLook] = useState({ petName: "", petImageUrl: "", petEggImageUrl: "" });
  useEffect(() => {
    if (data) setLook({ petName: data.petName || "", petImageUrl: data.petImageUrl || "", petEggImageUrl: data.petEggImageUrl || "" });
  }, [data?.petName, data?.petImageUrl, data?.petEggImageUrl]);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", SETTINGS, look).then((r) => r.json()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [SETTINGS] });
      qc.invalidateQueries({ queryKey: ["/api/reborn/pet-brand"] });
      toast({ title: t("admin.c.saved") });
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="rounded-2xl border bg-white/5 border-white/10 p-4">
      <p className="text-sm font-bold flex items-center gap-2"><PawPrint className="w-4 h-4 text-amber-300" /> {t("admin.petlook.title")}</p>
      <p className="text-[11px] text-white/50 mt-1">{t("admin.petlook.hint")}</p>
      <label className="mt-3 block text-[11px] text-white/60">{t("admin.petlook.name")}
        <input className={inp + " mt-1 w-full"} maxLength={24} value={look.petName} onChange={(e) => setLook({ ...look, petName: e.target.value })} />
      </label>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <ImageUpload value={look.petImageUrl} onChange={(v) => setLook({ ...look, petImageUrl: v })} label={t("admin.petlook.picture")} />
          {look.petImageUrl && <button onClick={() => setLook({ ...look, petImageUrl: "" })} className="mt-2 text-xs text-white/60 underline">{t("admin.petlook.useBuiltIn")}</button>}
        </div>
        <div>
          <ImageUpload value={look.petEggImageUrl} onChange={(v) => setLook({ ...look, petEggImageUrl: v })} label={t("admin.petlook.egg")} />
          {look.petEggImageUrl && <button onClick={() => setLook({ ...look, petEggImageUrl: "" })} className="mt-2 text-xs text-white/60 underline">{t("admin.petlook.useBuiltIn")}</button>}
        </div>
      </div>
      <p className="text-[11px] text-white/40 mt-3">{t("admin.petlook.clothesNote")}</p>
      <button onClick={() => save.mutate()} disabled={save.isPending} className={btnSave + " mt-3 disabled:opacity-60"}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
    </div>
  );
}

function Pills() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const [member, setMember] = useState<MemberMatch | null>(null);
  const userId = member ? member.id : typed;
  const grant = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/grant-pill", { userId: userId.trim() }).then((r) => r.json()),
    onSuccess: (d) => { toast({ title: d.message }); setTyped(""); setMember(null); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <Card>
      <h3 className="font-bold mb-2 flex items-center gap-2"><Pill className="w-4 h-4 text-rose-400" /> {t("admin.pill.title")}</h3>
      <p className="text-sm text-white/60 mb-3">{t("admin.pill.hint")}</p>
      <div className="flex gap-2">
        <MemberSearchBox value={member ? member.name : typed} onChange={(text) => { setMember(null); setTyped(text); }} onPick={setMember} picked={!!member} placeholder={t("admin.pill.userId")} className={inp} />
        <button onClick={() => grant.mutate()} disabled={!userId.trim()} className={btn}>{t("admin.pill.grant")}</button>
      </div>
    </Card>
  );
}

// The QR codes staff reach for most, in one place: the code on each table (guests scan it to
// check in at that table) and the staff check-in code (staff scan it to clock in).
// The venue Wi-Fi as a QR: a phone camera offers to join the network. A QR holds one thing only, so this is a separate code from the table QR (the table card can carry both).
function WifiQrCard({ onShow, onReady }: { onShow: (wifi: { svg: string; name: string }) => void; onReady: (wifi: { svg: string; name: string } | null) => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const SETTINGS = "/api/reborn/admin/settings";
  const { data, isError } = useQuery<any>({ queryKey: [SETTINGS], queryFn: () => apiRequest("GET", SETTINGS).then((r) => { if (!r.ok) throw new Error("no access"); return r.json(); }), retry: false });
  const [f, setF] = useState({ wifiName: "", wifiPassword: "", wifiSecurity: "WPA" as WifiSecurity });
  const [svg, setSvg] = useState("");
  useEffect(() => { if (data) setF({ wifiName: data.wifiName || "", wifiPassword: data.wifiPassword || "", wifiSecurity: data.wifiSecurity || "WPA" }); }, [data?.wifiName, data?.wifiPassword, data?.wifiSecurity]);
  useEffect(() => {
    if (!f.wifiName.trim()) { setSvg(""); onReady(null); return; }
    let isCurrent = true;
    qrSvg(wifiQrText(f.wifiName.trim(), f.wifiPassword, f.wifiSecurity)).then((made) => { if (isCurrent) { setSvg(made); onReady({ svg: made, name: f.wifiName.trim() }); } }).catch(() => { if (isCurrent) { setSvg(""); onReady(null); } });
    return () => { isCurrent = false; };
  }, [f.wifiName, f.wifiPassword, f.wifiSecurity]);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", SETTINGS, { ...f, wifiName: f.wifiName.trim() }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.c.saved") }); qc.invalidateQueries({ queryKey: [SETTINGS] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (isError) return null; // managers cannot read the settings: the Wi-Fi code is the main admin's
  return (
    <Card>
      <p className="font-bold mb-1 flex items-center gap-2 text-sm"><QrCode className="w-4 h-4 text-amber-300" /> {t("admin.wifi.title")}</p>
      <p className="text-[11px] text-white/40 mb-3">{t("admin.wifi.hint")}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <input value={f.wifiName} onChange={(e) => setF({ ...f, wifiName: e.target.value })} placeholder={t("admin.wifi.name")} className={inp + " w-full"} />
        <input value={f.wifiPassword} onChange={(e) => setF({ ...f, wifiPassword: e.target.value })} placeholder={t("admin.wifi.password")} disabled={f.wifiSecurity === "nopass"} className={inp + " w-full disabled:opacity-40"} />
        <select value={f.wifiSecurity} onChange={(e) => setF({ ...f, wifiSecurity: e.target.value as WifiSecurity })} className={inp + " w-full"}>
          <option value="WPA">{t("admin.wifi.wpa")}</option><option value="WEP">WEP</option><option value="nopass">{t("admin.wifi.open")}</option>
        </select>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={() => save.mutate()} disabled={!f.wifiName.trim() || save.isPending} className={btn + " disabled:opacity-50"}>{t("admin.c.save")}</button>
        {svg && <button type="button" onClick={() => onShow({ svg, name: f.wifiName.trim() })} className="rounded-xl bg-white p-1.5" aria-label={t("admin.wifi.show")}><span className="block h-24 w-24 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} /></button>}
        {svg && <p className="min-w-0 flex-1 text-[11px] text-white/50">{t("admin.wifi.tapBig")}</p>}
      </div>
    </Card>
  );
}

// The QR printed at the bottom of every customer receipt: the venue Wi-Fi, the Google review link, a link of your own, or none.
function ReceiptQrCard() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const SETTINGS = "/api/reborn/admin/settings";
  const { data, isError } = useQuery<any>({ queryKey: [SETTINGS], queryFn: () => apiRequest("GET", SETTINGS).then((r) => { if (!r.ok) throw new Error("no access"); return r.json(); }), retry: false });
  const [f, setF] = useState({ receiptQrKind: "none", receiptQrLink: "", receiptQrCaption: "" });
  useEffect(() => { if (data) setF({ receiptQrKind: data.receiptQrKind || "none", receiptQrLink: data.receiptQrLink || "", receiptQrCaption: data.receiptQrCaption || "" }); }, [data?.receiptQrKind, data?.receiptQrLink, data?.receiptQrCaption]);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", SETTINGS, f).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.c.saved") }); qc.invalidateQueries({ queryKey: [SETTINGS] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (isError) return null;
  const needsWifi = f.receiptQrKind === "wifi" && !data?.wifiName;
  const needsReview = f.receiptQrKind === "review" && !data?.googleReviewUrl;
  return (
    <Card>
      <p className="font-bold mb-1 flex items-center gap-2 text-sm"><Printer className="w-4 h-4 text-amber-300" /> {t("admin.rqr.title")}</p>
      <p className="text-[11px] text-white/40 mb-3">{t("admin.rqr.hint")}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <select value={f.receiptQrKind} onChange={(e) => setF({ ...f, receiptQrKind: e.target.value })} className={inp + " w-full"}>
          <option value="none">{t("admin.rqr.none")}</option><option value="wifi">{t("admin.rqr.wifi")}</option><option value="review">{t("admin.rqr.review")}</option><option value="link">{t("admin.rqr.link")}</option>
        </select>
        <input value={f.receiptQrCaption} onChange={(e) => setF({ ...f, receiptQrCaption: e.target.value })} maxLength={60} placeholder={t("admin.rqr.caption")} className={inp + " w-full"} />
        {f.receiptQrKind === "link" && <input value={f.receiptQrLink} onChange={(e) => setF({ ...f, receiptQrLink: e.target.value })} placeholder="https://" className={inp + " w-full sm:col-span-2"} />}
      </div>
      {needsWifi && <p className="mt-2 text-[11px] text-amber-200">{t("admin.rqr.needWifi")}</p>}
      {needsReview && <p className="mt-2 text-[11px] text-amber-200">{t("admin.rqr.needReview")}</p>}
      <button onClick={() => save.mutate()} disabled={save.isPending} className={btn + " mt-3"}>{t("admin.c.save")}</button>
    </Card>
  );
}

function QrCodes() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  // A QR opened large to read from afar or to save as a picture (a table, the staff code or the Wi-Fi).
  const [big, setBig] = useState<{ title: string; subtitle?: string; svg: string; fileName: string; pngUrl?: string; combined?: { label: string; parts: { svg: string; label: string }[]; fileName: string } } | null>(null);
  const [wifi, setWifi] = useState<{ svg: string; name: string } | null>(null);
  const TABLES = "/api/reborn/admin/venue/tables";
  // null = sheet closed; {} = every table; { only } = just those numbers (the one-by-one Print button)
  const [sheet, setSheet] = useState<{ only?: string[]; autoPrint?: boolean } | null>(null);
  const [newLabels, setNewLabels] = useState("");
  const { data: tables = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/venue/tables"], queryFn: () => apiRequest("GET", "/api/reborn/admin/venue/tables").then((r) => r.json()) });
  const { data: attendCode } = useQuery<any>({ queryKey: ["/api/reborn/admin/attendance/code"], queryFn: () => apiRequest("GET", "/api/reborn/admin/attendance/code").then((r) => r.json()) });
  const staffQrUrl = `/api/reborn/admin/attendance/qr?v=${encodeURIComponent(attendCode?.code || "")}`;
  const addTables = useMutation({
    mutationFn: () => apiRequest("POST", TABLES, { labels: newLabels }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { setNewLabels(""); qc.invalidateQueries({ queryKey: [TABLES] }); toast({ title: t("admin.qr.added", { n: d.added.length }), description: d.skipped ? t("admin.qr.skipped", { n: d.skipped }) : undefined }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const removeTable = useMutation({
    mutationFn: (label: string) => apiRequest("DELETE", `${TABLES}/${encodeURIComponent(label)}`, {}).then((r) => r.json()),
    onSuccess: () => qc.invalidateQueries({ queryKey: [TABLES] }),
  });
  return (
    <div className="space-y-3">
      <Card>
        <p className="font-bold mb-1 flex items-center gap-2 text-sm"><QrCode className="w-4 h-4 text-amber-300" /> {t("admin.qr.tables")}</p>
        <p className="text-[11px] text-white/40 mb-3">{t("admin.qr.tablesHint")}</p>
        <div className="mb-3 flex gap-2">
          <input value={newLabels} onChange={(e) => setNewLabels(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newLabels.trim()) addTables.mutate(); }} placeholder={t("admin.qr.addPlaceholder")} className={inp + " min-w-0 flex-1"} />
          <button onClick={() => addTables.mutate()} disabled={!newLabels.trim() || addTables.isPending} className={btn + " shrink-0 disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.qr.add")}</button>
        </div>
        {tables.length === 0 ? <p className="text-sm text-white/50">{t("vn.kos.noTables")}</p> : (
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
            {tables.map((table) => (
              <div key={table.label} className="rounded-xl bg-white p-2 text-center text-black">
                <button type="button" onClick={() => setBig({
                  title: t("vn.kos.tableN", { t: table.label }), subtitle: table.area || "", svg: table.svg, fileName: `table-${table.label}`, pngUrl: tablePngUrl(table.label),
                  ...(wifi ? { combined: { label: t("admin.qr.downloadWithWifi"), fileName: `table-${table.label}-wifi`, parts: [{ svg: wifi.svg, label: t("admin.qr.stepWifi", { n: wifi.name }) }, { svg: table.svg, label: t("admin.qr.stepTable", { t: table.label }) }] } } : {}),
                })} aria-label={t("admin.qr.showBig")} className="block min-h-0 w-full p-0"><span className="block w-full aspect-square [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: table.svg }} /></button>
                <p className="mt-1 text-sm font-black">{t("vn.kos.tableN", { t: table.label })}</p>
                <p className="truncate text-[10px] text-black/60">{table.area || "\u00a0"}</p>
                <div className="mt-1 flex gap-1">
                  <a href={tablePngUrl(table.label)} download className="flex min-h-[36px] flex-1 items-center justify-center rounded-lg bg-black px-2 text-[11px] font-bold text-white">PNG</a>
                  {!isNativeApp() && <button onClick={() => setSheet({ only: [table.label], autoPrint: true })} aria-label={t("admin.qr.print")} className="flex min-h-[36px] w-9 items-center justify-center rounded-lg bg-black/10 p-0"><Printer className="h-3.5 w-3.5" /></button>}
                  {table.extra && <button onClick={() => { if (confirm(t("admin.qr.removeConfirm", { t: table.label }))) removeTable.mutate(table.label); }} aria-label={t("admin.c.delete")} className="flex min-h-[36px] w-9 items-center justify-center rounded-lg bg-red-100 text-red-700"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
              </div>
            ))}
          </div>
        )}
        <button onClick={() => setSheet({})} disabled={tables.length === 0} className={btn + " mt-3 w-full justify-center disabled:opacity-50"}><Printer className="w-4 h-4" /> {t("admin.qr.printTables")}</button>
      </Card>
      <Card>
        <p className="font-bold mb-1 flex items-center gap-2 text-sm"><QrCode className="w-4 h-4 text-amber-300" /> {t("admin.hr.qrTitle")}</p>
        <p className="text-[11px] text-white/40 mb-3">{t("admin.hr.qrHint")}</p>
        <div className="flex flex-col items-center gap-3">
          <div className="bg-white rounded-2xl p-3 w-56 max-w-full"><img src={staffQrUrl} alt={t("admin.hr.qrTitle")} className="w-full aspect-square" /></div>
          <button onClick={async () => { const text = await (await fetch(staffQrUrl, { credentials: "include" })).text(); const svg = text.includes("<svg") ? text.slice(text.indexOf("<svg")) : ""; if (svg) setBig({ title: t("admin.hr.qrTitle"), svg, fileName: "staff-checkin" }); else window.open(staffQrUrl, "_blank"); }} className={btn + " w-full justify-center"}>{t("admin.qr.showBig")}</button>
          <button onClick={() => window.open(staffQrUrl, "_blank")} className={btn + " w-full justify-center"}><Printer className="w-4 h-4" /> {t("admin.hr.openPrint")}</button>
          <p className="text-[11px] text-white/40">{t("admin.qr.newStaffCode")}</p>
        </div>
      </Card>
      <ReceiptQrCard />
      <WifiQrCard onReady={setWifi} onShow={(w) => { setBig({ title: t("admin.wifi.cardTitle", { n: w.name }), subtitle: t("admin.wifi.cardSub"), svg: w.svg, fileName: `wifi-${w.name}` }); }} />
      {sheet && <TableQrSheet onClose={() => setSheet(null)} only={sheet.only} autoPrint={sheet.autoPrint} />}
      {big && <QrBigView title={big.title} subtitle={big.subtitle} svg={big.svg} fileName={big.fileName} pngUrl={big.pngUrl} combined={big.combined} onClose={() => setBig(null)} />}
    </div>
  );
}

function Faq() {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { data: items = [], isLoading } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/faq"], queryFn: () => apiRequest("GET", "/api/reborn/admin/faq").then((r) => r.json()) });
  const inv = () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/faq"] });
  const add = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/faq", { question: t("admin.faq.newQ"), answer: t("admin.faq.answer"), keywords: "" }).then((r) => r.json()), onSuccess: inv });
  const save = useMutation({ mutationFn: (f: any) => apiRequest("PUT", `/api/reborn/admin/faq/${f.id}`, f).then((r) => r.json()), onSuccess: inv });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/faq/${id}`), onSuccess: inv });
  // Questions members asked that nobody answered yet come first.
  const unanswered = (f: any) => !String(f.answer || "").trim() && !(f.files || []).length;
  const poster = items.find((f) => f.question === PRICE_POSTER_QUESTION); // shown in its own box, not in the list
  const questions = items.filter((f) => f !== poster);
  const sorted = [...questions].sort((a, b) => Number(unanswered(b)) - Number(unanswered(a)));
  const waiting = questions.filter(unanswered).length;
  return (
    <div>
      <PricePoster item={poster} isLoading={isLoading} onReady={inv} />
      <button onClick={() => add.mutate()} className={btn + " mb-4"}><Plus className="w-4 h-4" /> {t("admin.faq.add")}</button>
      {waiting > 0 && <p className="mb-3 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-200">{t("admin.faq.waiting", { n: waiting })}</p>}
      <div className="space-y-3">{sorted.map((f) => <FaqRow key={f.id} f={f} onSave={save.mutate} onDelete={del.mutate} />)}</div>
      <p className="text-xs text-white/40 mt-3">{t("admin.faq.hint")}</p>
    </div>
  );
}
// The pictures the chat bot sends when someone asks how much. Created switched off, so it is not announced or listed to members.
function PricePoster({ item, isLoading, onReady }: { item: any; isLoading: boolean; onReady: () => void }) {
  const { t } = useTranslation();
  const create = useMutation({ mutationFn: () => apiRequest("POST", "/api/reborn/admin/faq", { question: PRICE_POSTER_QUESTION, answer: "", keywords: "", active: false }), onSuccess: onReady });
  return (
    <div className="mb-4">
      <Card>
        <p className="text-sm font-bold">💰 {t("admin.faq.poster")}</p>
        <p className="mb-2 text-xs text-white/50">{t("admin.faq.posterHint")}</p>
        {item
          ? <FaqFiles faqId={item.id} files={item.files || []} />
          : <button type="button" disabled={isLoading || create.isPending} onClick={() => create.mutate()} className={btn}><Plus className="w-4 h-4" /> {t("admin.faq.posterStart")}</button>}
      </Card>
    </div>
  );
}
function FaqRow({ f, onSave, onDelete }: any) {
  const [e, setE] = useState(f);
  const { t } = useTranslation();
  const { toast } = useToast();
  // Fill the Chinese + Bahasa boxes from the English question/answer.
  const translateAll = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/translate", { texts: [e.question || "", e.answer || ""] }).then((r) => r.json()),
    onSuccess: (d: any) => {
      setE((cur: any) => ({ ...cur, i18n: { ...(cur.i18n || {}), zh: { question: d.zh[0], answer: d.zh[1] }, id: { question: d.id[0], answer: d.id[1] } } }));
      toast({ title: t("admin.faq.translated") });
    },
    onError: (err: any) => toast({ title: t("admin.c.failed"), description: String(err.message || "").replace(/^\d+:\s*/, ""), variant: "destructive" }),
  });
  const hasOther = ["zh", "id"].some((l) => e.i18n?.[l]?.question || e.i18n?.[l]?.answer);
  const waiting = !String(f.answer || "").trim() && !(f.files || []).length;
  return (
    <Card>
      {waiting && <p className="mb-2 rounded-md bg-red-500/15 px-2 py-1 text-xs font-bold text-red-200">{t("admin.faq.needsAnswer")}</p>}
      <input value={e.question} onChange={(x) => setE({ ...e, question: x.target.value })} placeholder={t("admin.faq.question")} className={inp + " w-full mb-2"} />
      <textarea value={e.answer} onChange={(x) => setE({ ...e, answer: x.target.value })} placeholder={t("admin.faq.answer")} rows={2} className={inp + " w-full mb-2"} />
      <button type="button" disabled={translateAll.isPending || !(e.question || e.answer)}
        onClick={() => { if (!hasOther || confirm(t("admin.faq.overwrite"))) translateAll.mutate(); }}
        className="mb-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-sm font-bold text-sky-100 hover:bg-sky-500/25 disabled:opacity-50">
        <Languages className="w-4 h-4" /> {translateAll.isPending ? t("admin.faq.translating") : t("admin.faq.translate")}
      </button>
      {(["zh", "id"] as const).map((l) => (
        <div key={l} className="mb-2 rounded-lg border border-white/10 p-2">
          <p className="mb-1 text-[11px] font-semibold text-white/50">{t(l === "zh" ? "admin.faq.inZh" : "admin.faq.inId")}</p>
          <input value={e.i18n?.[l]?.question || ""} onChange={(x) => setE({ ...e, i18n: { ...(e.i18n || {}), [l]: { ...(e.i18n?.[l] || {}), question: x.target.value } } })} placeholder={t("admin.faq.question")} className={inp + " w-full mb-1"} />
          <textarea value={e.i18n?.[l]?.answer || ""} onChange={(x) => setE({ ...e, i18n: { ...(e.i18n || {}), [l]: { ...(e.i18n?.[l] || {}), answer: x.target.value } } })} placeholder={t("admin.faq.answer")} rows={2} className={inp + " w-full"} />
        </div>
      ))}
      <input value={e.keywords || ""} onChange={(x) => setE({ ...e, keywords: x.target.value })} placeholder={t("admin.faq.keywords")} className={inp + " w-full mb-2"} />
      <FaqFiles faqId={f.id} files={f.files || []} />
      <div className="flex gap-2">
        <button onClick={() => onSave(e)} className={btnSave + " flex-1 justify-center"}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
        <button onClick={() => onDelete(f.id)} className={btnDel + " justify-center"}><Trash2 className="w-4 h-4" /> {t("admin.c.delete")}</button>
      </div>
    </Card>
  );
}

// Pictures and files sent with an FAQ answer (a menu, a price list, the app's apk ...): saved as soon as they are picked, not with the Save button.
const FAQ_FILE_MAX_MB = 20;
const readAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("read"));
  reader.readAsDataURL(file);
});
const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
function FaqFiles({ faqId, files }: { faqId: number; files: Array<{ id: number; name: string; size: number; isImage: boolean; isLink: boolean; href: string }> }) {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { toast } = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/faq"] });
  const fail = (err: any) => toast({ title: t("admin.c.failed"), description: String(err.message || "").replace(/^\d+:\s*/, ""), variant: "destructive" });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > FAQ_FILE_MAX_MB * 1024 * 1024) throw new Error(t("admin.faq.tooBig", { mb: FAQ_FILE_MAX_MB }));
      return apiRequest("POST", `/api/reborn/admin/faq/${faqId}/files`, { name: file.name, mime: file.type, data: await readAsDataUrl(file) }).then((r) => r.json());
    },
    onSuccess: refresh, onError: fail,
  });
  const addLink = useMutation({
    mutationFn: () => apiRequest("POST", `/api/reborn/admin/faq/${faqId}/files`, { name: linkName, url: linkUrl }).then((r) => r.json()),
    onSuccess: () => { setLinkName(""); setLinkUrl(""); refresh(); }, onError: fail,
  });
  const remove = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/faq/files/${id}`), onSuccess: refresh, onError: fail });
  return (
    <div className="mb-2 rounded-lg border border-white/10 p-2">
      <p className="mb-1 text-[11px] font-semibold text-white/50">{t("admin.faq.files")}</p>
      {files.map((file) => (
        <div key={file.id} className="mb-1 flex items-center gap-2 rounded-md bg-black/20 px-2 py-1 text-xs">
          {file.isImage ? <img src={file.href} alt={file.name} className="h-9 w-9 shrink-0 rounded object-cover" /> : <Paperclip className="h-4 w-4 shrink-0 text-white/50" />}
          <a href={file.href} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sky-200">{file.name}</a>
          <span className="shrink-0 text-white/40">{file.isLink ? t("admin.faq.link") : sizeText(file.size)}</span>
          <button type="button" aria-label={t("admin.c.delete")} disabled={remove.isPending} onClick={() => remove.mutate(file.id)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-red-500/15 p-0 text-red-200"><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      <input ref={picker} type="file" className="hidden" onChange={(x) => { const file = x.target.files?.[0]; if (file) upload.mutate(file); x.target.value = ""; }} />
      <button type="button" disabled={upload.isPending} onClick={() => picker.current?.click()} className="mb-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-sm font-bold text-amber-100 disabled:opacity-50">
        <Paperclip className="h-4 w-4" /> {upload.isPending ? t("admin.faq.uploading") : t("admin.faq.attach")}
      </button>
      <div className="flex flex-wrap gap-2">
        <input value={linkName} onChange={(x) => setLinkName(x.target.value)} placeholder={t("admin.faq.linkName")} className={inp + " min-w-[8rem] flex-1"} />
        <input value={linkUrl} onChange={(x) => setLinkUrl(x.target.value)} placeholder="https://" className={inp + " min-w-[10rem] flex-[2]"} />
        <button type="button" disabled={addLink.isPending || !linkUrl.trim()} onClick={() => addLink.mutate()} className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"><Link2 className="h-4 w-4" /> {t("admin.faq.addLink")}</button>
      </div>
      <p className="mt-1 text-[11px] text-white/40">{t("admin.faq.filesHint", { mb: FAQ_FILE_MAX_MB })}</p>
    </div>
  );
}

// value for <input type="datetime-local">: the current local date and time, to the minute
const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const inp = "min-w-0 max-w-full px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60";
const btn = "inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold text-black text-sm bg-amber-400 hover:bg-amber-300";
const btnSm = "inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10";
const btnSave = "inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-bold bg-emerald-500 text-black hover:bg-emerald-400";
const btnDel = "inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold text-red-200 bg-red-500/15 border border-red-400/40 hover:bg-red-500/25";
function Card({ children }: any) { return <div className="rounded-2xl bg-white/5 border border-white/10 p-4">{children}</div>; }
function Empty({ text }: any) { return <div className="text-center py-12 text-white/40">{text}</div>; }

// Type-ahead member picker — type a name/username and pick from a dropdown of
// real users. `value` is the chosen code (referral/username/email); onChange
// receives the code, onPick gives the full row (id + name).
function UserPicker({ value, onChange, onPick, placeholder }: { value: string; onChange: (code: string) => void; onPick?: (u: any) => void; placeholder?: string }) {
  const [q, setQ] = useState(value || "");
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState("");
  const { t: tr } = useTranslation();
  useEffect(() => { setQ(value || ""); }, [value]);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 200); return () => clearTimeout(t); }, [q]);
  const { data: results = [] } = useQuery<any[]>({
    queryKey: ["/api/reborn/admin/user-search", debounced],
    queryFn: () => apiRequest("GET", `/api/reborn/admin/user-search?q=${encodeURIComponent(debounced)}`).then((r) => r.json()),
    enabled: open && debounced.trim().length >= 1,
  });
  return (
    <div className="relative">
      <input
        value={q}
        onChange={(e) => { setQ(e.target.value); onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder || tr("admin.up.placeholder")}
        className={inp + " w-full"}
      />
      {open && results.length > 0 && (
        <div className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-xl bg-[#0a1e26] border border-white/15 shadow-xl">
          {results.map((u) => (
            <button key={u.id} type="button" onMouseDown={(e) => { e.preventDefault(); setQ(u.code); onChange(u.code); onPick?.(u); setOpen(false); }}
              className="w-full text-left px-3 py-2.5 hover:bg-white/10 border-b border-white/5 last:border-0">
              <p className="text-sm text-white font-semibold truncate">{u.name}</p>
              <p className="text-[11px] text-white/40 truncate">{[u.username && "@" + u.username, u.email, u.code].filter(Boolean).join(" · ")}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── HR: attendance, schedule, leave ──────────────────────────────────
const HR_STATUS: Record<string, string> = {
  pending: "bg-yellow-500/20 text-yellow-300", approved: "bg-emerald-500/20 text-emerald-300", rejected: "bg-red-500/20 text-red-300",
};
const timeStr = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString(localeTag(), { hour: "numeric", minute: "2-digit" }) : "—";

function StaffLeaderboard() {
  const { t } = useTranslation();
  const [industry,setIndustry]=useState("");
  const { data: industries=[] }=useQuery<string[]>({queryKey:["/api/reborn/industries"],queryFn:()=>apiRequest("GET","/api/reborn/industries").then(r=>r.json())});
  const { data: rows=[] }=useQuery<any[]>({queryKey:["/api/reborn/staff/leaderboard",industry],queryFn:()=>apiRequest("GET",`/api/reborn/staff/leaderboard${industry?`?industry=${encodeURIComponent(industry)}`:""}`).then(r=>r.json()),refetchInterval:5000});
  return <div className="space-y-3">
    {industries.length>0&&<div className="flex items-center gap-2 flex-wrap"><span className="text-xs text-white/50">{t("admin.c.industry")}</span>{["",...industries].map((d)=><button key={d||"all"} onClick={()=>setIndustry(d)} className={`rounded-full px-3 py-1 text-xs ${industry===d?"bg-amber-400 text-black font-bold":"bg-white/5 text-white/60"}`}>{d?indLabel(d):t("admin.lb.allSales")}</button>)}</div>}
    {rows.length===0&&<Empty text={t("admin.lb.empty")}/>}{rows.map((r:any)=><Card key={r.user_id}><div className={`flex items-center justify-between ${r.redFlag?"text-red-300":""}`}><div><b>#{r.rank} · {r.name}</b><p className="text-xs text-white/45">{r.position||t("admin.c.staff")}</p></div><div className="text-right"><b>{Number(r.review_count)>0?`⭐ ${Number(r.rating).toFixed(1)}`:"⭐ –"}</b><p className="text-xs text-white/45">{moneySymbol()} {Number(r.weekly_sales).toLocaleString()}{industry?` · ${indLabel(industry)}`:""} · {t("admin.lb.reviews", { n: r.review_count })}</p></div></div>{r.redFlag&&<p className="mt-2 text-xs text-red-300">{t("admin.lb.redFlag")}</p>}</Card>)}</div>;
}
function CompanyFeedback() {
  const { t } = useTranslation();
  const { data: rows=[] }=useQuery<any[]>({queryKey:["/api/reborn/staff/feedback"],queryFn:()=>apiRequest("GET","/api/reborn/staff/feedback").then(r=>r.json()),refetchInterval:5000});
  return <div className="space-y-3"><a href="/staff-feedback" className={btn+" w-full justify-center"}>{t("admin.fb.open")}</a>{rows.length===0&&<Empty text={t("admin.fb.empty")}/>}{rows.map((f:any)=><Card key={f.id}><div className="flex justify-between gap-3"><b className="capitalize">{t("admin.fb.category", { c: tv(t, "admin.fb.cat." + f.category, f.category) })}</b><span className="text-xs text-white/35">{new Date(f.created_at).toLocaleString(localeTag())}</span></div><p className="mt-2 text-sm text-white/75">{f.message}</p><p className="mt-2 text-xs text-white/40">{f.user_name||t("admin.c.customer")}{f.staff_name?` → ${f.staff_name}`:""}{f.rating?` · ${t("admin.fb.stars", { n: f.rating })}`:""}</p></Card>)}</div>;
}

// Manager › Daily sales: the venue day's sales total and every salesperson's target
// (the day is closed from the POS: "Close POS day").
function DailySales() {
  const { t } = useTranslation();
  const [day, setDay] = useState("");
  const url = `/api/reborn/manager/daily-sales${day ? `?day=${day}` : ""}`;
  const { data: d } = useQuery<any>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((r) => r.json()), refetchInterval: 30000 });
  const tot = d?.report?.totals || {};
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-extrabold flex items-center gap-2"><Coins className="w-5 h-5 text-emerald-300" /> {t("admin.sales.title")}</h3>
          <input type="date" value={day || d?.day || ""} onChange={(e) => setDay(e.target.value)} className={inp} />
        </div>
        <p className="text-xs text-white/50 mt-1">{t("admin.sales.hint")}</p>
        <p className="mt-3 text-3xl font-black text-emerald-300">{money(tot.revenue)}</p>
        <p className="text-xs text-white/60">{t("admin.sales.bills", { n: d?.report?.ticketCount || 0 })}{d?.closed ? ` · ✓ ${t("admin.sales.closed")}` : ""}</p>
        <div className="flex gap-2 mt-3 text-center">
          {[["cash", tot.cash], ["card", tot.card], ["credits", tot.credits], ...(Number(tot.packageCredit) > 0 ? [["packageCredit", tot.packageCredit]] : [])].map(([k, v]) => (
            <div key={k as string} className="flex-1 min-w-0 rounded-xl bg-black/30 border border-white/10 p-2"><p className="text-[11px] text-white/50">{t(`admin.sales.${k}`)}</p><p className="text-sm font-bold">{money(v)}</p></div>
          ))}
        </div>
        <p className="text-[11px] text-white/45 mt-2">{t("admin.sales.breakdown", { discount: money(tot.discount), service: money(tot.serviceFee), tax: money(tot.tax) })}</p>
      </Card>
      <DailyTargetCard day={day || d?.day || ""} />
      {(d?.report?.items || []).length > 0 && <Card>
        <p className="font-bold text-sm mb-2">{t("admin.sales.topItems")}</p>
        <div className="space-y-1">{d.report.items.slice(0, 10).map((it: any) => (
          <div key={it.name} className="flex justify-between text-xs"><span className="text-white/75 truncate">{it.quantity} × {it.name}</span><span className="text-amber-200 font-semibold">{money(it.sales)}</span></div>
        ))}</div>
      </Card>}
      <Card>
        <div className="flex items-center justify-between"><p className="font-bold text-sm">{t("admin.sales.targets", { month: d?.month || "" })}</p><p className="text-xs text-white/60">{t("admin.sales.monthTotal", { total: money(d?.monthTotal) })}</p></div>
        {d?.period && <p className="mt-0.5 flex justify-between gap-2 text-[11px] text-white/45"><span>{d.period.from} → {periodEndOf(d.period.to)}</span><span className="text-emerald-300">{t("admin.sales.commissionTotal", { total: money(d?.commissionTotal) })}</span></p>}
        {(d?.targets || []).length === 0 ? <p className="text-xs text-white/40 mt-2">{t("admin.sales.noTargets")}</p> : (
          <div className="space-y-2.5 mt-3">{d.targets.map((r: any) => <StaffTargetRow key={r.userId} r={r} />)}</div>
        )}
      </Card>
    </div>
  );
}
// The last day of a period whose `to` is the first day after it.
const periodEndOf = (to: string) => new Date(Date.parse(`${to}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
function TargetBar({ r, money }: { r: any; money: (v: any) => string }) {
  const { t } = useTranslation();
  const pct = r.percent ?? 0;
  const col = r.target <= 0 ? "#64748b" : pct >= 100 ? "#22c55e" : pct >= 60 ? "#f59e0b" : "#ef4444";
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="font-semibold text-white/85">{r.name}</span><span className="text-white/60">{money(r.sales)}{r.target > 0 ? ` / ${money(r.target)} · ${pct}%` : ` · ${t("admin.target.none")}`}</span></div>
      <div className="h-2 rounded-full bg-white/10 mt-1 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, r.target > 0 ? pct : 0)}%`, background: col }} /></div>
      <p className="text-[10px] text-white/40 mt-0.5">{t("admin.target.todayBills", { today: money(r.today), n: r.tickets })}</p>
      {r.tierCommission !== undefined && <p className="text-[11px] font-semibold text-emerald-300 mt-0.5">{t("admin.target.commissionMonth", { amount: money(r.tierCommission) })}</p>}
    </div>
  );
}
// One person's month: sales vs target, what is left, the bills credited to her and her commission.
function TargetDetail({ r }: { r: any }) {
  const { t } = useTranslation();
  const c = r.commission;
  return (
    <>
      <TargetBar r={{ ...r, name: t("admin.target.thisMonth") }} money={money} />
      {r.period && r.period.startDay > 1 && <p className="mt-1 text-[11px] text-white/45">{t("admin.target.period", { from: r.period.from, to: periodEndOf(r.period.to) })}</p>}
      {r.daily && (
        <div className="mt-3 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-2.5 text-xs">
          <p className="flex justify-between gap-2 font-bold text-emerald-200"><span>{t("dcm.today", { sales: money(r.daily.sales), pct: r.daily.percent })}</span><span>{money(r.daily.amount)}</span></p>
          <p className="mt-1 text-white/60">{r.daily.next ? t("dcm.next", { more: money(Math.max(1, r.daily.next.above + 1 - r.daily.sales)), pct: r.daily.next.percent }) : t("dcm.top")}</p>
        </div>
      )}
      {r.target > 0 && r.sales < r.target && <p className="text-xs text-amber-200/80 mt-2">{t("admin.target.left", { left: money(r.target - r.sales) })}</p>}
      {r.target > 0 && r.sales >= r.target && <p className="text-xs text-emerald-300 mt-2">🎉 {t("admin.target.hit")}</p>}
      {c && (
        <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-2.5 text-xs">
          <p className="flex justify-between gap-2 font-bold text-white"><span>{t("admin.target.commission")}</span><span className="text-emerald-300">{money(c.total)}</span></p>
          {c.tierCommission > 0 && <p className="mt-1 flex justify-between gap-2 text-white/55"><span>{t("admin.target.commissionTier", { n: c.tierDays })}</span><span>{money(c.tierCommission)}</span></p>}
          {c.ratePercent > 0 && <p className="mt-1 flex justify-between gap-2 text-white/55"><span>{t("admin.target.commissionRate", { p: c.ratePercent })}</span><span>{money(c.salesCommission)}</span></p>}
          <p className="mt-1 flex justify-between gap-2 text-white/55"><span>{t("admin.target.commissionItems")}</span><span>{money(c.itemCommission - (c.bringerCommission || 0))}</span></p>
          {c.bringerCommission > 0 && <p className="mt-1 flex justify-between gap-2 text-white/55"><span>{t("admin.target.commissionBringer")}</span><span>{money(c.bringerCommission)}</span></p>}
          {c.itemCommissionPaid > 0 && <p className="mt-1 text-white/40">{t("admin.target.commissionPaid", { paid: money(c.itemCommissionPaid) })}</p>}
        </div>
      )}
      {r.bonus && <MyServiceBonus bonus={r.bonus} />}
      <p className="mt-3 text-xs font-bold text-white/70">{t("admin.target.bills", { n: r.tickets })}</p>
      {(r.bills || []).length === 0 && <p className="mt-1 text-xs text-white/40">{t("admin.target.noBills")}</p>}
      <ul className="mt-1.5 max-h-72 space-y-1.5 overflow-y-auto">
        {(r.bills || []).map((b: any) => (
          <li key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-2.5 py-2 text-xs">
            <span className="min-w-0"><b className="block truncate text-white">{b.orderNo}{b.tableNumber ? ` · ${b.tableNumber}` : ""}{b.memberName ? ` · ${b.memberName}` : ""}</b><span className="text-[11px] text-white/40">{new Date(b.paidAt).toLocaleString(localeTag())}</span></span>
            <span className="shrink-0 font-bold text-emerald-300">{money(b.total)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
// Staff › My target: my sales this month (credited on POS bills) vs the target the admin set.
function MyTarget() {
  const { t } = useTranslation();
  const { data: r } = useQuery<any>({ queryKey: ["/api/reborn/staff/my-target"], queryFn: () => apiRequest("GET", "/api/reborn/staff/my-target").then((x) => x.json()), refetchInterval: 60000 });
  if (!r) return null;
  return (
    <Card>
      <p className="font-bold text-sm mb-2 flex items-center gap-2"><Star className="w-4 h-4 text-amber-300" /> {t("admin.target.mine", { month: r.month })}</p>
      <TargetDetail r={r} />
      <a href="/reborn-admin?tab=Bookings" onClick={(e) => { e.preventDefault(); window.location.href = "/reborn-admin?tab=Bookings"; }} className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-amber-300"><CalendarDays className="w-3.5 h-3.5" /> {t("admin.target.bookForCustomer")}</a>
    </Card>
  );
}
// Daily sales: a salesperson's row opens her month (bills + commission) right under it.
function StaffTargetRow({ r }: { r: any }) {
  const [isOpen, setIsOpen] = useState(false);
  const url = `/api/reborn/manager/staff-target/${r.userId}`;
  const { data } = useQuery<any>({ queryKey: [url], queryFn: () => apiRequest("GET", url).then((x) => x.json()), enabled: isOpen });
  return (
    <div>
      <button type="button" onClick={() => setIsOpen(!isOpen)} aria-expanded={isOpen} className="block w-full text-left"><TargetBar r={r} money={money} /></button>
      {isOpen && <div className="mt-2 rounded-xl border border-white/10 bg-white/5 p-2.5">{data ? <TargetDetail r={data} /> : null}</div>}
    </div>
  );
}

function StaffHr({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation();
  const isManager = useAdminRole() === "manager";
  const [view, setView] = useState<"me" | "manage">(isAdmin ? "manage" : "me");
  return (
    <div className="space-y-3">
      {(isAdmin || isManager) && (
        <div className="flex gap-2">
          <button onClick={() => setView("manage")} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${view === "manage" ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.hr.manage")}</button>
          <button onClick={() => setView("me")} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${view === "me" ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.hr.mine")}</button>
        </div>
      )}
      <DailyCommissionCard />
      {view === "me" ? <><MyTarget /><MyHr /></> : isAdmin ? <ManageHr /> : <ScheduleCards />}
    </div>
  );
}

// Live camera QR scanner overlay — reads the workplace attendance QR and returns its code.
// A check-in left open longer than this is a forgotten one (the server uses the same 20 hours).
const OPEN_SHIFT_MAX_MS = 20 * 3_600_000;
function QrScanOverlay({ onDetect, onClose }: { onDetect: (code: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let scanner: any; let cancelled = false;
    (async () => {
      try {
        const QrScanner = (await import("qr-scanner")).default;
        if (!videoRef.current || cancelled) return;
        scanner = new QrScanner(videoRef.current, (result: any) => {
          const data = typeof result === "string" ? result : result?.data;
          if (!data) return;
          let code = data;
          try { code = new URL(data).searchParams.get("c") || data; } catch { /* raw code, not a URL */ }
          try { scanner?.stop(); } catch {}
          onDetect(code);
        }, { returnDetailedScanResult: true, highlightScanRegion: true, preferredCamera: "environment" });
        await scanner.start();
      } catch (e: any) { setErr(e?.message || translate("admin.qr.camErr")); }
    })();
    return () => { cancelled = true; try { scanner?.stop(); scanner?.destroy(); } catch {} };
  }, []);
  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4">
      <video ref={videoRef} className="w-full max-w-sm rounded-2xl aspect-square object-cover bg-black" muted playsInline />
      <p className="text-white/70 text-sm mt-3 text-center">{t("admin.qr.point")}</p>
      {err && <p className="text-red-400 text-sm mt-2 text-center max-w-sm">{err}</p>}
      <button onClick={onClose} className="mt-4 px-6 py-2.5 rounded-xl font-bold bg-white/10 text-white">{t("admin.c.cancel")}</button>
    </div>
  );
}

function MyHr() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [scan, setScan] = useState<"" | "in" | "out">(""); // which scan the camera is open for
  const { data: att = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/staff/my-attendance"], queryFn: () => apiRequest("GET", "/api/reborn/staff/my-attendance").then((r) => r.json()) });
  const { data: shifts = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/staff/my-shifts"], queryFn: () => apiRequest("GET", "/api/reborn/staff/my-shifts").then((r) => r.json()) });
  const { data: leave = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/staff/my-leave"], queryFn: () => apiRequest("GET", "/api/reborn/staff/my-leave").then((r) => r.json()) });
  const today = new Date().toISOString().slice(0, 10);
  // A shift can run past midnight: the open check-in is the latest one still open, not today's row.
  const openToday = att.find((a) => !a.checkOutAt && Date.now() - new Date(a.checkInAt).getTime() < OPEN_SHIFT_MAX_MS);
  const [late, setLate] = useState<{ id: number; minutes: number } | null>(null);
  const doAct = useMutation({
    mutationFn: (v: { path: string; body?: any }) => apiRequest("POST", v.path, v.body || {}).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { if (!ok) { toast({ title: t("admin.c.failed"), description: d.message, variant: "destructive" }); return; } if (d?.action === "in" && d?.record?.lateMinutes > 0 && !d.record.lateReason) setLate({ id: d.record.id, minutes: d.record.lateMinutes }); toast({ title: d?.action === "out" ? t("admin.hr.checkedOutDone") : d?.action === "in" ? t("admin.hr.checkedInDone") : t("admin.c.done") }); qc.invalidateQueries({ queryKey: ["/api/reborn/staff/my-attendance"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const [lv, setLv] = useState<any>({ type: "leave", startDate: today, endDate: today, reason: "", attachmentUrl: "" });
  const applyLeave = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/staff/leave", lv).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { if (!ok) { toast({ title: t("admin.c.failed"), description: d.message, variant: "destructive" }); return; } toast({ title: t("admin.hr.leaveRequested") }); setLv({ type: "leave", startDate: today, endDate: today, reason: "", attachmentUrl: "" }); qc.invalidateQueries({ queryKey: ["/api/reborn/staff/my-leave"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="space-y-3">
      <Card>
        <h3 className="font-bold mb-2 flex items-center gap-2 text-sm"><Clock className="w-4 h-4 text-amber-300" /> {t("admin.hr.attendance")}</h3>
        {openToday ? (
          <div className="space-y-2">
            <p className="text-[11px] text-white/50">{t("admin.hr.checkedInSince", { time: timeStr(openToday.checkInAt) })}{openToday.onBreak ? t("admin.hr.onBreak") : ""}</p>
            <div className="grid grid-cols-2 gap-2">
              {openToday.onBreak
                ? <button onClick={() => doAct.mutate({ path: "/api/reborn/staff/break", body: { start: false } })} disabled={doAct.isPending} className="py-2.5 rounded-xl text-sm font-bold bg-amber-400 text-black">{t("admin.hr.backFromBreak")}</button>
                : <button onClick={() => doAct.mutate({ path: "/api/reborn/staff/break", body: { start: true } })} disabled={doAct.isPending} className="py-2.5 rounded-xl text-sm font-bold bg-white/5 border border-white/10 text-white/80">{t("admin.hr.break")}</button>}
              <button onClick={() => setScan("out")} disabled={doAct.isPending || openToday.onBreak} className="py-2.5 rounded-xl text-sm font-bold bg-red-400 text-black disabled:opacity-50 inline-flex items-center justify-center gap-1"><QrCode className="w-4 h-4" /> {t("admin.hr.scanQrOut")}</button>
            </div>
            {openToday.onBreak && <p className="text-[11px] text-amber-300/80">{t("admin.hr.endBreakFirst")}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <button onClick={() => setScan("in")} disabled={doAct.isPending} className="w-full justify-center inline-flex items-center gap-2 py-2.5 rounded-xl text-sm font-bold bg-amber-400 text-black disabled:opacity-50"><QrCode className="w-4 h-4" /> {t("admin.hr.scanQr")}</button>
            <p className="text-[11px] text-white/50 text-center">{t("admin.hr.scanOnly")}</p>
          </div>
        )}
      </Card>
      {late && <LateReasonBox attendanceId={late.id} minutes={late.minutes} onDone={() => { setLate(null); qc.invalidateQueries({ queryKey: ["/api/reborn/staff/my-attendance"] }); }} />}
      {scan && <QrScanOverlay onClose={() => setScan("")} onDetect={(code) => { const intent = scan; setScan(""); doAct.mutate({ path: "/api/reborn/staff/attend-scan", body: { code, intent } }); }} />}
      <Card>
        <p className="font-bold mb-2 text-sm">{t("admin.hr.recent")}</p>
        {att.length === 0 && <p className="text-xs text-white/40">{t("admin.hr.noRecords")}</p>}
        {att.slice(0, 14).map((a) => (
          <div key={a.id} className="flex items-center justify-between text-sm py-1.5 border-b border-white/5 last:border-0">
            <span className="text-white/70">{a.workDate}</span>
            <span className="text-white/50 text-xs">{timeStr(a.checkInAt)} – {timeStr(a.checkOutAt)}{a.overtimeSeconds > 0 ? ` · ${t("admin.hr.ot", { h: (a.overtimeSeconds / 3600).toFixed(1) })}` : ""}</span>
            <span className={`text-[11px] px-2 py-0.5 rounded-full ${HR_STATUS[a.status] || HR_STATUS.approved}`}>{tv(t, "admin.st." + a.status, a.status)}</span>
          </div>
        ))}
      </Card>
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><CalendarClock className="w-4 h-4 text-amber-300" /> {t("admin.hr.myShifts")}</p>
        {shifts.filter((s) => s.shiftDate >= today).length === 0 && <p className="text-xs text-white/40">{t("admin.hr.noShifts")}</p>}
        {shifts.filter((s) => s.shiftDate >= today).slice(0, 20).map((s) => (
          <div key={s.id} className="flex items-center justify-between text-sm py-1.5 border-b border-white/5 last:border-0">
            <span className="text-white/70">{s.shiftDate}{s.role ? ` · ${s.role}` : ""}</span>
            <span className="text-amber-300 text-xs font-semibold">{s.startTime}–{s.endTime}</span>
          </div>
        ))}
      </Card>
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><Plane className="w-4 h-4 text-amber-300" /> {t("admin.hr.applyLeave")}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <select value={lv.type} onChange={(e) => setLv({ ...lv, type: e.target.value })} className={inp}><option value="leave">{t("admin.hr.leave")}</option><option value="mc">{t("admin.hr.mcLong")}</option></select>
          <div />
          <label className="text-xs text-white/50">{t("admin.hr.from")}<input type="date" value={lv.startDate} onChange={(e) => setLv({ ...lv, startDate: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
          <label className="text-xs text-white/50">{t("admin.hr.to")}<input type="date" value={lv.endDate} onChange={(e) => setLv({ ...lv, endDate: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
        </div>
        <textarea value={lv.reason} onChange={(e) => setLv({ ...lv, reason: e.target.value })} placeholder={t("admin.hr.reasonReq")} rows={2} className={inp + " w-full mb-2"} />
        {lv.type === "mc" && <div className="mb-2"><p className="text-[11px] text-white/50 mb-1">{t("admin.hr.mcDoc")}</p><ImageUpload value={lv.attachmentUrl} onChange={(v: any) => setLv({ ...lv, attachmentUrl: v })} label={t("admin.hr.uploadMc")} output="jpeg" maxDim={1200} /></div>}
        <button onClick={() => applyLeave.mutate()} disabled={!lv.reason.trim() || applyLeave.isPending} className={btn + " disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.hr.submit")}</button>
      </Card>
      <Card>
        <p className="font-bold mb-2 text-sm">{t("admin.hr.myLeave")}</p>
        {leave.length === 0 && <p className="text-xs text-white/40">{t("admin.hr.noneYet")}</p>}
        {leave.map((l) => (
          <div key={l.id} className="py-1.5 border-b border-white/5 last:border-0">
            <div className="flex items-center justify-between text-sm">
              <span className="text-white/70">{l.type === "mc" ? t("admin.hr.mc") : t("admin.hr.leave")} · {l.startDate}{l.endDate !== l.startDate ? `→${l.endDate}` : ""}</span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full ${HR_STATUS[l.status]}`}>{tv(t, "admin.st." + l.status, l.status)}{l.status === "approved" ? (l.paid ? ` · ${t("admin.hr.paidLc")}` : ` · ${t("admin.hr.unpaidLc")}`) : ""}</span>
            </div>
            {l.decisionNote && <p className="text-[11px] text-white/40 mt-0.5">{t("admin.hr.note", { note: l.decisionNote })}</p>}
          </div>
        ))}
      </Card>
    </div>
  );
}

// Admin › Staff › Schedule (main admin and managers): tick the days on a calendar, pick the people and the hours, and every tick becomes a shift.
// One shift on the schedule: its date and hours can be changed (the worker is told), or it can be removed.
function ShiftRow({ shift, onChanged, onDelete }: { shift: any; onChanged: () => void; onDelete: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [f, setF] = useState({ shiftDate: shift.shiftDate, startTime: shift.startTime, endTime: shift.endTime });
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/reborn/admin/shifts/${shift.id}`, f).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: () => { toast({ title: t("admin.hr.shiftChanged") }); setIsEditing(false); onChanged(); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (isEditing) return (
    <div className="space-y-2 border-b border-white/5 py-2 last:border-0">
      <p className="text-sm text-white/80">{shift.staffName}</p>
      <div className="grid grid-cols-3 gap-2">
        <input type="date" value={f.shiftDate} onChange={(e) => setF({ ...f, shiftDate: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} />
        <input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} />
        <input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} />
      </div>
      <div className="flex gap-2">
        <button onClick={() => save.mutate()} disabled={save.isPending} className={btnSave}><Check className="w-4 h-4" /> {t("admin.c.save")}</button>
        <button onClick={() => { setF({ shiftDate: shift.shiftDate, startTime: shift.startTime, endTime: shift.endTime }); setIsEditing(false); }} className={btnSm}><X className="w-4 h-4" /></button>
      </div>
    </div>
  );
  return (
    <div className="flex items-center justify-between text-sm py-1.5 border-b border-white/5 last:border-0 gap-2">
      <div className="min-w-0"><p className="truncate text-white/80">{shift.staffName}</p><p className="text-[11px] text-white/40">{shift.shiftDate}</p></div>
      <span className="text-amber-300 text-xs font-semibold flex-shrink-0">{shift.startTime}–{shift.endTime}</span>
      <button onClick={() => setIsEditing(true)} aria-label={t("admin.c.edit")} title={t("admin.c.edit")} className={btnSm + " flex-shrink-0"}><Pencil className="w-4 h-4" /></button>
      <button onClick={() => { if (confirm(t("admin.hr.removeShift"))) onDelete(); }} className={btnSm + " flex-shrink-0"}><Trash2 className="w-4 h-4" /></button>
    </div>
  );
}

function ScheduleCards() {
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data: staff = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/staff-list"], queryFn: () => apiRequest("GET", "/api/reborn/admin/staff-list").then((r) => r.json()) });
  const [workers, setWorkers] = useState<string[]>([]);
  const [dates, setDates] = useState<string[]>([]);
  const [hours, setHours] = useState({ startTime: "18:00", endTime: "02:00" }); // the hours a newly ticked day starts with
  const [dayHours, setDayHours] = useState<Record<string, { startTime: string; endTime: string }>>({});
  const hoursOf = (date: string) => dayHours[date] || hours;
  const [schedFrom, setSchedFrom] = useState(today);
  const listKey = ["/api/reborn/admin/shifts", schedFrom];
  const { data: shifts = [] } = useQuery<any[]>({ queryKey: listKey, queryFn: () => apiRequest("GET", `/api/reborn/admin/shifts?from=${schedFrom}&to=2999-12-31`).then((r) => r.json()) });
  const addShifts = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/shifts", { userIds: workers, days: dates.map((date) => ({ date, ...hoursOf(date) })) }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => {
      if (!ok) { toast({ title: t("admin.c.failed"), description: d.message, variant: "destructive" }); return; }
      toast({ title: t("admin.hr.shiftsAdded", { n: d.added }), description: d.skipped ? t("admin.hr.shiftsSkipped", { n: d.skipped }) : undefined });
      setDates([]); setDayHours({});
      qc.invalidateQueries({ queryKey: listKey });
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const delShift = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/shifts/${id}`, {}).then((r) => r.json()),
    onSuccess: () => qc.invalidateQueries({ queryKey: listKey }),
  });
  const flipWorker = (id: string) => setWorkers((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  return (
    <>
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><CalendarClock className="w-4 h-4 text-amber-300" /> {t("admin.hr.addShiftTitle")}</p>
        <p className="text-[11px] text-white/45 mb-1">{t("admin.hr.pickWorkers")}</p>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {staff.map((s) => (
            <button key={s.id} type="button" onClick={() => flipWorker(s.id)} aria-pressed={workers.includes(s.id)} className={`min-h-0 rounded-full px-3 py-1.5 text-xs font-semibold ${workers.includes(s.id) ? "bg-amber-400 text-black" : "bg-white/5 text-white/70"}`}>{workers.includes(s.id) ? "✓ " : ""}{s.name}</button>
          ))}
        </div>
        <p className="text-[11px] text-white/45 mb-1">{t("admin.hr.tickDays")}</p>
        <MultiDateCalendar value={dates} onChange={setDates} minDate={today} />
        <p className="mt-3 text-[11px] text-white/45">{t("admin.hr.defaultHours")}</p>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <label className="text-xs text-white/50">{t("admin.hr.start")}<input type="time" value={hours.startTime} onChange={(e) => setHours({ ...hours, startTime: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
          <label className="text-xs text-white/50">{t("admin.hr.end")}<input type="time" value={hours.endTime} onChange={(e) => setHours({ ...hours, endTime: e.target.value })} className={inp + " w-full"} style={{ colorScheme: "dark" }} /></label>
        </div>
        {dates.length > 0 && (
          <div className="mb-3 space-y-1.5">
            <p className="text-[11px] text-white/45">{t("admin.hr.eachDayHours")}</p>
            {dates.map((date) => (
              <div key={date} className="grid items-center gap-2" style={{ gridTemplateColumns: "1fr auto auto" }}>
                <span className="text-sm text-white/80">{new Date(`${date}T00:00:00Z`).toLocaleDateString(localeTag(language), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</span>
                <input type="time" aria-label={t("admin.hr.start")} value={hoursOf(date).startTime} onChange={(e) => setDayHours({ ...dayHours, [date]: { ...hoursOf(date), startTime: e.target.value } })} className={inp + " w-28"} style={{ colorScheme: "dark" }} />
                <input type="time" aria-label={t("admin.hr.end")} value={hoursOf(date).endTime} onChange={(e) => setDayHours({ ...dayHours, [date]: { ...hoursOf(date), endTime: e.target.value } })} className={inp + " w-28"} style={{ colorScheme: "dark" }} />
              </div>
            ))}
            {Object.keys(dayHours).length > 0 && <button type="button" onClick={() => setDayHours({})} className="min-h-0 p-0 text-xs text-cyan-200">{t("admin.hr.sameHoursAll")}</button>}
          </div>
        )}
        <button onClick={() => addShifts.mutate()} disabled={!workers.length || !dates.length || addShifts.isPending} className={btn + " disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.hr.addShiftsN", { n: workers.length * dates.length })}</button>
      </Card>
      <Card>
        <div className="flex items-center justify-between mb-2">
          <p className="font-bold text-sm">{t("admin.hr.schedule")}</p>
          <label className="text-xs text-white/50 flex items-center gap-1">{t("admin.hr.fromLc")} <input type="date" value={schedFrom} onChange={(e) => setSchedFrom(e.target.value)} className={inp + " w-36"} style={{ colorScheme: "dark" }} /></label>
        </div>
        {shifts.length === 0 && <p className="text-xs text-white/40">{t("admin.hr.noShiftsRange")}</p>}
        {shifts.map((s) => <ShiftRow key={s.id} shift={s} onChanged={() => qc.invalidateQueries({ queryKey: listKey })} onDelete={() => delShift.mutate(s.id)} />)}
      </Card>
    </>
  );
}

function ManageHr() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: attendance = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/attendance"], queryFn: () => apiRequest("GET", "/api/reborn/admin/attendance").then((r) => r.json()) });
  const { data: leave = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/leave", "pending"], queryFn: () => apiRequest("GET", "/api/reborn/admin/leave?status=pending").then((r) => r.json()) });
  const delPhoto = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/attendance/${id}/photo`, {}).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.hr.photoDeleted") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/attendance"] }); },
  });
  const decideLeave = useMutation({
    mutationFn: (v: any) => apiRequest("POST", `/api/reborn/admin/leave/${v.id}/decide`, v).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.c.updated") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/leave", "pending"] }); },
  });
  const { data: attendCode } = useQuery<any>({ queryKey: ["/api/reborn/admin/attendance/code"], queryFn: () => apiRequest("GET", "/api/reborn/admin/attendance/code").then((r) => r.json()) });
  const rotateCode = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/attendance/rotate", {}).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.hr.qrNew"), description: t("admin.hr.qrNewDesc") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/attendance/code"] }); },
  });
  return (
    <div className="space-y-3">
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><QrCode className="w-4 h-4 text-amber-300" /> {t("admin.hr.qrTitle")}</p>
        <p className="text-[11px] text-white/40 mb-3">{t("admin.hr.qrHint")}</p>
        <div className="flex flex-col items-center gap-3">
          <div className="bg-white rounded-2xl p-3 w-44"><img src={`/api/reborn/admin/attendance/qr?v=${encodeURIComponent(attendCode?.code || "")}`} alt={t("admin.hr.qrTitle")} className="w-full aspect-square" /></div>
          <div className="flex gap-2 w-full">
            <button onClick={() => window.open(`/api/reborn/admin/attendance/qr?v=${encodeURIComponent(attendCode?.code || "")}`, "_blank")} className={btnSm + " flex-1 justify-center"}>{t("admin.hr.openPrint")}</button>
            <button onClick={() => { if (confirm(t("admin.hr.qrConfirm"))) rotateCode.mutate(); }} disabled={rotateCode.isPending} className={btnSm + " flex-1 justify-center disabled:opacity-50"}><RefreshCw className="w-4 h-4" /> {t("admin.hr.newQr")}</button>
          </div>
        </div>
      </Card>
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><Clock className="w-4 h-4 text-amber-300" /> {t("admin.hr.attendance")}</p>
        <AttendanceRoster />
        <p className="text-[11px] text-white/40 mb-2">{t("admin.hr.attHint")}</p>
        <p className="text-xs font-bold text-white/60 mb-1">{t("admin.roster.photos")}</p>
        {attendance.length === 0 && <p className="text-xs text-white/40">{t("admin.hr.noCheckins")}</p>}
        {attendance.slice(0, 60).map((a) => (
          <div key={a.id} className="flex items-center gap-2 text-sm py-2 border-b border-white/5 last:border-0">
            {a.checkInPhoto
              ? <a href={a.checkInPhoto} target="_blank" rel="noreferrer"><img src={a.checkInPhoto} alt={t("admin.hr.checkInAlt")} className="w-11 h-11 rounded-lg object-cover border border-white/10 flex-shrink-0" /></a>
              : <span className="w-11 h-11 rounded-lg bg-white/5 flex-shrink-0 flex items-center justify-center text-[9px] text-white/30">{t("admin.hr.noPhoto")}</span>}
            <div className="min-w-0 flex-1">
              <p className="truncate text-white/80">{a.staffName}{a.onBreak ? " ☕" : ""}</p>
              <p className="text-[11px] text-white/40">{a.workDate} · {timeStr(a.checkInAt)}–{timeStr(a.checkOutAt)}{a.overtimeSeconds > 0 ? ` · ${t("admin.hr.ot", { h: (a.overtimeSeconds / 3600).toFixed(1) })}` : ""}{a.breakSeconds > 0 ? ` · ${t("admin.hr.breakMin", { m: Math.round(a.breakSeconds / 60) })}` : ""}</p>
              {a.lateMinutes > 0 && <p className={`text-[11px] ${a.lateReason ? "text-amber-200/80" : "text-red-300"}`}>{a.lateReason ? t("admin.hr.lateWhy", { m: a.lateMinutes, why: a.lateReason }) : t("admin.hr.lateNoWhy", { m: a.lateMinutes })}</p>}
            </div>
            {a.checkInPhoto && <button onClick={() => { if (confirm(t("admin.hr.delPhotoConfirm"))) delPhoto.mutate(a.id); }} className={btnSm + " flex-shrink-0"} title={t("admin.hr.delPhoto")}><Trash2 className="w-4 h-4" /></button>}
          </div>
        ))}
      </Card>
      <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><Plane className="w-4 h-4 text-amber-300" /> {t("admin.hr.toApprove")}</p>
        {leave.length === 0 && <p className="text-xs text-white/40">{t("admin.hr.nothingPending")}</p>}
        {leave.map((l) => (
          <div key={l.id} className="py-2 border-b border-white/5 last:border-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm text-white/80">{l.staffName}</span>
              <span className="text-[11px] text-white/40">{l.type === "mc" ? t("admin.hr.mc") : t("admin.hr.leave")} · {l.startDate}{l.endDate !== l.startDate ? `→${l.endDate}` : ""}</span>
              {l.attachmentUrl && <a href={l.attachmentUrl} target="_blank" rel="noreferrer" className="text-[11px] text-amber-300 underline">{t("admin.hr.doc")}</a>}
            </div>
            <p className="text-xs text-white/50 mb-2">{l.reason}</p>
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => decideLeave.mutate({ id: l.id, approve: true, paid: true })} className={btnSave}><Check className="w-4 h-4" /> {t("admin.hr.paid")}</button>
              <button onClick={() => decideLeave.mutate({ id: l.id, approve: true, paid: false })} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-bold bg-amber-400 text-black hover:bg-amber-300"><Check className="w-4 h-4" /> {t("admin.hr.unpaid")}</button>
              <button onClick={() => { const note = prompt(t("admin.hr.rejectPrompt"), "") ?? undefined; decideLeave.mutate({ id: l.id, approve: false, note }); }} className={btnDel}><X className="w-4 h-4" /> {t("admin.c.reject")}</button>
            </div>
          </div>
        ))}
      </Card>
      <ScheduleCards />
    </div>
  );
}

const INDUSTRY_LABELS: Record<string, string> = { restaurant: "Restaurant", bar: "Bar", nightclub: "Nightclub", ktv: "KTV", foodcourt: "Food Court", beauty: "Beauty/Spa", retail: "Retail", grocery: "Grocery", hotel: "Hotel", gym: "Gym", pet: "Pet", workshop: "Workshop", repair: "Repair", laundry: "Laundry", rental: "Rental", education: "Education" };
// A product's department holds one or more industries as a comma-separated list (e.g. "KTV,Bar,Restaurant").
const deptList = (d?: string | null): string[] => (d || "").split(",").map((s) => s.trim()).filter(Boolean);
const deptHas = (d: string | null | undefined, ind: string): boolean => deptList(d).includes(ind);
// The industries this company offers — set by its BridgeX admin, nothing else is listed.
function useCompanyIndustries(): string[] {
  const { data } = useQuery<string[]>({ queryKey: ["/api/reborn/industries"], queryFn: () => apiRequest("GET", "/api/reborn/industries").then((r) => r.json()), staleTime: 5 * 60_000 });
  return data ?? [];
}
// Industry values are stored in English (e.g. "Food Court"); show them in the current language.
const indLabel = (v: string): string => { const k = Object.keys(INDUSTRY_LABELS).find((x) => INDUSTRY_LABELS[x] === v); return k ? translate("admin.ind." + k) : v; };
const deptLabel = (d?: string | null): string => deptList(d).map(indLabel).join(" · ");

function IndustryPicker({ value, options, onChange, isCompact = false }: { value: string; options: string[]; onChange: (v: string) => void; isCompact?: boolean }) {
  const { t } = useTranslation();
  const sel = new Set(deptList(value));
  const toggle = (o: string) => { const s = new Set(sel); s.has(o) ? s.delete(o) : s.add(o); onChange(Array.from(s).join(",")); };
  return (
    <div className={isCompact ? "grid grid-cols-3 gap-1" : "mt-1 flex flex-wrap gap-1.5"}>
      {options.length === 0 && <span className="text-xs text-white/30">{t("admin.prod.noIndustries")}</span>}
      {options.map((o) => <button type="button" key={o} onClick={() => toggle(o)} className={`${isCompact ? "px-1 py-1 text-[10px] leading-tight truncate" : "px-2.5 py-1 text-xs"} rounded-lg font-medium border ${sel.has(o) ? "bg-amber-400 text-black border-amber-400" : "bg-white/5 text-white/60 border-white/10"}`}>{indLabel(o)}</button>)}
    </div>
  );
}

// Package settings of a POS product (server/memberPackages.ts): a normal product (that
// can or can't be paid with package credit), a visits package or a prepaid credit package.
const parseIds = (v: any): number[] => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a.map(Number) : []; } catch { return []; } };
const pkgOf = (p: any) => ({ freeDrinkQty: p?.freeDrinkQty || 0, freeDrinkItemIds: parseIds(p?.freeDrinkItemIds), bundleItemId: p?.bundleItemId || "", bundleQty: p?.bundleQty || "", packageItemIds: parseIds(p?.packageItemIds), packageKind: p?.packageKind || "", packageUses: p?.packageUses || "", packageCredit: p?.packageCredit ? Number(p.packageCredit) : "", packageValidDays: p?.packageValidDays || "", perkPercent: p?.perkPercent ? Number(p.perkPercent) : "", perkDays: p?.perkDays || "", creditOk: p?.creditOk !== false });
// Short label of a product's package setting (shown next to its name in the lists).
function pkgTag(p: any, t: (k: string, v?: any) => string) {
  if (p.bundleItemId) return t("admin.ib.together", { n: p.bundleQty || 0 });
  if (p.packageKind === "uses") return t("admin.pkg.tagUses", { n: p.packageUses || 1 });
  if (p.packageKind === "credit") return t("admin.pkg.tagCredit", { n: Number(p.packageCredit || 0).toLocaleString() });
  return p.creditOk === false ? t("admin.pkg.tagNoCredit") : "";
}

function Products() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const modules = useModules();
  const { canEdit } = useProductRights();
  const { data: products = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/products"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
  const [n, setN] = useState<any>({ name: "", category: "General", department: "", price: 0, unitsPerPack: 0, packPrice: 0, cost: 0, stock: 0, imageUrl: "", supplierName: "", supplierAddress: "", supplierPhone: "", posVisible: true, ...pkgOf(null) });
  const [industry, setIndustry] = useState("");
  const [mode, setMode] = useState<"new" | "restock">("new");
  const [rs, setRs] = useState<any>({ productId: "", supplier: "", qty: 1, unitCost: 0, receivedAt: nowLocal() });
  const industries = useCompanyIndustries();
  const industryOptions = industries;
  const [query, setQuery] = useState("");
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkIds, setBulkIds] = useState<number[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkCfg, setBulkCfg] = useState<any>({ freeDrinkQty: 4, freeDrinkItemIds: [] });
  const listable = products.filter((p) => !p.bundleItemId); // bundles live in the POS (made on the inventory item), not in this list
  const byIndustry = industry ? listable.filter((p) => deptHas(p.department, industry)) : listable;
  const shown = byIndustry.filter((p) => matchesSearch(`${p.name} ${p.category} ${p.supplierName || ""} ${p.supplierPhone || ""}`, query));
  const bulkEligible = shown.filter((p) => !p.packageKind);
  const bulkCategories = Array.from(new Set(bulkEligible.map((p) => p.category).filter(Boolean)));
  const toggleBulk = (id: number) => setBulkIds((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  // From one product's edit form: jump to the bulk flow with it ticked, so the
  // same free-drinks setting goes on many drinks at once, not 1 by 1.
  const startBulkFree = (productId?: number) => {
    setBulkMode(true);
    if (productId) {
      setBulkIds((ids) => Array.from(new Set([...ids, productId])));
      const src = products.find((p) => p.id === productId);
      if (src?.freeDrinkQty > 0) setBulkCfg({ freeDrinkQty: src.freeDrinkQty, freeDrinkItemIds: parseIds(src.freeDrinkItemIds) });
    }
    setTimeout(() => document.getElementById("free-drinks-bulk")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const addBulk = (ids: number[]) => setBulkIds((cur) => Array.from(new Set([...cur, ...ids])));
  const bulkApply = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/pos/products/free-drinks-bulk", { productIds: bulkIds, freeDrinkQty: bulkCfg.freeDrinkQty, freeDrinkItemIds: bulkCfg.freeDrinkItemIds }).then((r) => r.json()),
    onSuccess: (r: any) => { toast({ title: t("admin.free.bulkDoneToast", { n: r.updated }) }); setBulkIds([]); setBulkOpen(false); setBulkMode(false); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const create = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/pos/products", n).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.prod.added") }); setN({ name: "", category: "General", department: n.department, price: 0, unitsPerPack: 0, packPrice: 0, cost: 0, stock: 0, imageUrl: "", supplierName: "", supplierAddress: "", supplierPhone: "", posVisible: true, ...pkgOf(null) }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const restock = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/pos/stock-in", { productId: Number(rs.productId), qty: Number(rs.qty), unitCost: rs.unitCost ? Number(rs.unitCost) : undefined, supplier: rs.supplier || undefined, receivedAt: rs.receivedAt ? new Date(rs.receivedAt).toISOString() : undefined }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.prod.batchAdded") }); setRs({ productId: "", supplier: "", qty: 1, unitCost: 0, receivedAt: nowLocal() }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/inventory"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="space-y-3">
      <Card>
        <div className="mb-3 flex gap-2">
          <button onClick={() => setMode("new")} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${mode === "new" ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.prod.new")}</button>
          <button onClick={() => setMode("restock")} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${mode === "restock" ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.prod.restockTab")}</button>
        </div>
        {mode === "new" ? <>
        <label className="text-xs text-white/50 block mb-2">{t("admin.prod.name")}<input value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} placeholder={t("admin.c.eg", { v: "Heineken" })} className={inp + " w-full"} /></label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <label className="text-xs text-white/50">{t("admin.prod.category")}<CategoryInput value={n.category} onChange={(category) => setN({ ...n, category })} placeholder={t("admin.prod.categoryPh")} className={inp + " w-full"} /></label>
          <div className="text-xs text-white/50 sm:col-span-2">{t("admin.prod.industries")} <span className="text-white/30">{t("admin.prod.industriesHint")}</span><IndustryPicker value={n.department} options={industryOptions} onChange={(v) => setN({ ...n, department: v })} /></div>
          <label className="text-xs text-white/50">{t("admin.prod.stockQty")}<input type="number" inputMode="numeric" value={n.stock || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setN({ ...n, stock: Number(e.target.value) })} className={inp + " w-full"} /></label>
          <label className="text-xs text-white/50">{t("admin.prod.sellPrice")}<input type="number" inputMode="numeric" value={n.price || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setN({ ...n, price: Number(e.target.value) })} className={inp + " w-full"} /></label>
          <label className="text-xs text-white/50">{t("admin.prod.unitCost")}<input type="number" inputMode="numeric" value={n.cost || ""} disabled={unitPriceFromPack(n.packPrice, n.unitsPerPack) !== null} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setN({ ...n, cost: Number(e.target.value) })} className={inp + " w-full"} /></label>
          <PackFields value={n} onChange={(next) => setN({ ...n, ...next })} />
        </div>
        <div className="mb-2 grid grid-cols-1 sm:grid-cols-2 gap-2"><input value={n.supplierName} onChange={(e)=>setN({...n,supplierName:e.target.value})} placeholder={t("admin.prod.supName")} className={inp}/><input value={n.supplierPhone} onChange={(e)=>setN({...n,supplierPhone:e.target.value})} placeholder={t("admin.prod.supPhone")} className={inp}/><input value={n.supplierAddress} onChange={(e)=>setN({...n,supplierAddress:e.target.value})} placeholder={t("admin.prod.supAddr")} className={inp+" sm:col-span-2"}/></div>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={!!n.isService} onChange={(e) => setN({ ...n, isService: e.target.checked })} /> 🛎️ {t("admin.svc.label")} <span className="text-white/40 text-xs">{t("admin.svc.hint")}</span></label>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={n.posVisible !== false} onChange={(e) => setN({ ...n, posVisible: e.target.checked })} /> {t("admin.prod.sellable")} <span className="text-white/40 text-xs">{t("admin.prod.sellableHint")}</span></label>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={n.salesCommissionOk !== false} onChange={(e) => setN({ ...n, salesCommissionOk: e.target.checked })} /> {t("admin.prod.salesCommissionOk")} <span className="text-white/40 text-xs">{t("admin.prod.salesCommissionOkHint")}</span></label>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={n.referralOk !== false} onChange={(e) => setN({ ...n, referralOk: e.target.checked })} /> {t("admin.prod.referralOk")} <span className="text-white/40 text-xs">{t("admin.prod.referralOkHint")}</span></label>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={!!n.claimQr} onChange={(e) => setN({ ...n, claimQr: e.target.checked })} /> 🎟 {t("admin.prod.claimQr")} <span className="text-white/40 text-xs">{t("admin.prod.claimQrHint")}</span></label>
        <FreeDrinkFields value={n} onChange={setN} onBulkFree={canEdit ? () => startBulkFree() : undefined} />
        <div className="mb-3"><p className="text-xs text-white/50 mb-1">{t("admin.prod.photo")}</p><ImageUpload value={n.imageUrl} onChange={(v) => setN({ ...n, imageUrl: v })} label={t("admin.c.uploadPhoto")} /></div>
        <button onClick={() => create.mutate()} disabled={!n.name.trim() || create.isPending} className={btn + " disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.c.add")}</button>
        </> : <>
        <p className="text-xs text-white/50 mb-2">{t("admin.prod.restockHint")}</p>
        <label className="text-xs text-white/50 block mb-2">{t("admin.prod.item")}<select value={rs.productId} onChange={(e) => setRs({ ...rs, productId: e.target.value })} className={inp + " w-full"}><option value="">{t("admin.prod.selectItem")}</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.department ? ` · ${deptLabel(p.department)}` : ""} ({t("admin.prod.stockN", { n: p.stock })})</option>)}</select></label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
          <label className="text-xs text-white/50">{t("admin.prod.supplier")}<input value={rs.supplier} onChange={(e) => setRs({ ...rs, supplier: e.target.value })} placeholder={t("admin.prod.supNameShort")} className={inp + " w-full"} /></label>
          <label className="text-xs text-white/50">{t("admin.prod.qty")}<input type="number" inputMode="numeric" value={rs.qty || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setRs({ ...rs, qty: Number(e.target.value) })} className={inp + " w-full"} /></label>
          <label className="text-xs text-white/50">{t("admin.prod.unitCost")}<input type="number" inputMode="numeric" value={rs.unitCost || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setRs({ ...rs, unitCost: Number(e.target.value) })} className={inp + " w-full"} /></label>
          <label className="text-xs text-white/50 col-span-full">{t("admin.prod.receivedAt")}<input type="datetime-local" value={rs.receivedAt} max={nowLocal()} onChange={(e) => setRs({ ...rs, receivedAt: e.target.value })} className={inp + " w-full"} /></label>
        </div>
        <button onClick={() => restock.mutate()} disabled={!rs.productId || !Number(rs.qty) || restock.isPending} className={btn + " disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.prod.addBatch")}</button>
        </>}
      </Card>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("admin.search.ph")} className={inp + " w-full"} />
      {canEdit && <InventoryImport industries={industries} onMessage={(text, isError) => toast({ title: text, variant: isError ? "destructive" : undefined })} onDone={() => { qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/inventory"] }); }} />}
      {industries.length > 0 && <div className="flex items-center gap-2 flex-wrap"><span className="text-xs text-white/50">{t("admin.c.industry")}</span>{["", ...industries].map((d) => <button key={d || "all"} onClick={() => setIndustry(d)} className={`rounded-full px-3 py-1 text-xs ${industry === d ? "bg-amber-400 text-black font-bold" : "bg-white/5 text-white/60"}`}>{d ? indLabel(d) : t("admin.c.all")}</button>)}</div>}
      {canEdit && <Card>
        <div id="free-drinks-bulk" className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { setBulkMode(!bulkMode); if (bulkMode) { setBulkIds([]); setBulkOpen(false); } }} className="min-h-[40px] rounded-full bg-emerald-400 px-4 text-sm font-bold text-black">{bulkMode ? t("admin.free.bulkDone") : t("admin.free.bulkSelect")}</button>
          {bulkMode && <span className="text-sm font-bold text-emerald-300">{t("admin.free.bulkSelected", { n: bulkIds.length })}</span>}
        </div>
        {bulkMode && <>
          <p className="mt-1.5 text-xs text-white/50">{t("admin.free.bulkHint")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={bulkIds.length === 0} onClick={() => setBulkIds([])} className="min-h-[36px] rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 disabled:opacity-35">{t("admin.free.clearAll")}</button>
          </div>
          {bulkCategories.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-white/50">{t("admin.free.bulkCategory")}</span>
            {bulkCategories.map((c) => { const inCat = bulkEligible.filter((p) => p.category === c); return <button type="button" key={c} onClick={() => addBulk(inCat.map((p) => p.id))} className="min-h-[36px] rounded-full bg-white/5 px-3 text-xs text-white/75 border border-white/10">{c} ({inCat.length})</button>; })}
          </div>}
          <button type="button" disabled={bulkIds.length === 0} onClick={() => setBulkOpen(!bulkOpen)} className="mt-3 min-h-[44px] w-full rounded-xl bg-amber-400 px-4 text-sm font-bold text-black disabled:opacity-40">{t("admin.free.bulkSet", { n: bulkIds.length })}</button>
          {bulkOpen && bulkIds.length > 0 && <div className="mt-3">
            <label className="mb-2 block text-xs text-white/50">{t("admin.free.bulkCopyFrom")}
              <select value="" onChange={(e) => { const src = products.find((p) => p.id === Number(e.target.value)); if (src) setBulkCfg({ freeDrinkQty: src.freeDrinkQty || 0, freeDrinkItemIds: parseIds(src.freeDrinkItemIds) }); }} className={inp + " mt-1 w-full"}>
                <option value="">{t("admin.free.bulkCopyPick")}</option>
                {products.filter((p) => p.freeDrinkQty > 0).map((p) => <option key={p.id} value={p.id}>{p.name} (🎁 +{p.freeDrinkQty})</option>)}
              </select>
            </label>
            <FreeDrinkFields value={bulkCfg} onChange={setBulkCfg} />
            <p className="text-xs font-semibold text-emerald-200">{t("admin.free.bulkSummary", { n: bulkIds.length, qty: bulkCfg.freeDrinkQty || 0, choices: (bulkCfg.freeDrinkItemIds || []).length })}</p>
            <button type="button" disabled={bulkApply.isPending || ((bulkCfg.freeDrinkQty || 0) > 0 && !(bulkCfg.freeDrinkItemIds || []).length)}
              onClick={() => { if (confirm(t("admin.free.bulkConfirm", { n: bulkIds.length, qty: bulkCfg.freeDrinkQty || 0, choices: (bulkCfg.freeDrinkItemIds || []).length }))) bulkApply.mutate(); }}
              className="mt-2 min-h-[44px] w-full rounded-xl bg-emerald-400 px-4 text-sm font-bold text-black disabled:opacity-40">{t("admin.free.bulkApply", { n: bulkIds.length })}</button>
          </div>}
        </>}
      </Card>}
      {/* Desktop: editable spreadsheet view */}
      {shown.length > 0 && <div className="hidden lg:block"><ProductsTable products={shown} industryOptions={industryOptions} bulkMode={bulkMode} bulkIds={bulkIds} onToggleBulk={toggleBulk} /></div>}
      {/* Mobile / tablet: card view */}
      <div className="lg:hidden space-y-3">{shown.map((p) => <ProductRow key={p.id} p={p} bulkMode={bulkMode} bulkSelected={bulkIds.includes(p.id)} onToggleBulk={toggleBulk} onBulkFree={canEdit ? () => startBulkFree(p.id) : undefined} />)}</div>
      {shown.length === 0 && <Empty text={t("admin.prod.emptyInd")} />}
    </div>
  );
}

// Shared spreadsheet cell input styling.
const cell = "w-full bg-transparent border border-transparent rounded px-1.5 py-1 text-sm outline-none hover:border-white/15 focus:border-amber-400/60 focus:bg-black/20";
// Price and cost: always a visible box, wide enough for big rupiah amounts.
const numCell = "w-28 min-w-[7rem] text-right tabular-nums font-semibold rounded-lg bg-black/30 border border-white/15 px-2.5 py-2 text-sm outline-none hover:border-white/30 focus:border-amber-400/70";

const productSortValue = (p: any, key: string): string | number | boolean => ({
  name: p.name || "", category: p.category || "", department: deptLabel(p.department), pack: Number(p.unitsPerPack) || 0, price: Number(p.price) || 0, cost: Number(p.cost) || 0,
  stock: Number(p.stock) || 0, supplier: p.supplierName || "", phone: p.supplierPhone || "", pos: p.posVisible !== false, active: p.active !== false,
} as Record<string, string | number | boolean>)[key];

function ProductsTable({ products, industryOptions, bulkMode = false, bulkIds = [], onToggleBulk }: { products: any[]; industryOptions: string[]; bulkMode?: boolean; bulkIds?: number[]; onToggleBulk?: (id: number) => void }) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<SortState>(null);
  const sorted = sortRows(products, sort, productSortValue);
  return (
    <Card>
      <div className="overflow-auto -mx-3 sm:mx-0 max-h-[calc(100vh-9rem)]">
        <table className="w-full min-w-[1420px] text-sm border-collapse">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-white/40 border-b border-white/10">
              {bulkMode && <th className="sticky top-0 z-10 bg-[#16102b] py-2 px-2 font-semibold text-center">🎁</th>}
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold min-w-[200px]" sortKey="name" sort={sort} onSort={setSort}>{t("admin.prod.item")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold min-w-[110px]" sortKey="category" sort={sort} onSort={setSort}>{t("admin.prod.category")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold min-w-[230px]" sortKey="department" sort={sort} onSort={setSort}>{t("admin.prod.industries")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="pack" sort={sort} onSort={setSort}>{t("admin.pack.col")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right" sortKey="price" sort={sort} onSort={setSort}>{t("admin.prod.sellRp")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right" sortKey="cost" sort={sort} onSort={setSort}>{t("admin.prod.costRp")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right" sortKey="stock" sort={sort} onSort={setSort}>{t("admin.prod.stock")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="supplier" sort={sort} onSort={setSort}>{t("admin.prod.supplier")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="phone" sort={sort} onSort={setSort}>{t("admin.prod.supplierPhone")}</SortableTh>
              <th className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center" title={t("admin.svc.hint")}>{t("admin.svc.col")}</th>
              <th className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center" title={t("admin.prod.salesCommissionOkHint")}>{t("admin.prod.salesCommissionCol")}</th>
              <th className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center" title={t("admin.prod.referralOkHint")}>{t("admin.prod.referralCol")}</th>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center" sortKey="pos" sort={sort} onSort={setSort}>{t("admin.prod.pos")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center" sortKey="active" sort={sort} onSort={setSort}>{t("admin.prod.activeCol")}</SortableTh>
              <th className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right"></th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => <ProductTableRow key={p.id} p={p} industryOptions={industryOptions} bulkMode={bulkMode} bulkSelected={bulkIds.includes(p.id)} onToggleBulk={onToggleBulk} />)}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-white/40 mt-2">{t("admin.prod.tableHint")}</p>
    </Card>
  );
}

// Another supplier for the same item: makes a copy (no supplier, no stock) so only the supplier's name, number and price are typed.
function DuplicateProductButton({ p }: { p: any }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const copy = useMutation({
    mutationFn: () => apiRequest("POST", `/api/reborn/admin/pos/products/${p.id}/duplicate`, {}).then((r) => r.json()),
    onSuccess: (row: any) => {
      toast({ title: t("admin.dup.done") });
      qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] });
      qc.invalidateQueries({ queryKey: ["/api/reborn/admin/inventory"] });
      window.setTimeout(() => document.getElementById(`product-${row.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 900);
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  return <button type="button" onClick={() => copy.mutate()} disabled={copy.isPending} aria-label={t("admin.dup.btn")} title={t("admin.dup.btn")} className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-cyan-200 inline-flex items-center justify-center disabled:opacity-40"><Copy className="w-4 h-4" /></button>;
}

// Deleting an item takes two taps (no browser pop-up): the first asks, the second deletes. An item that was sold before
// is archived instead of erased (gone from every list, past bills keep it).
function DeleteProductButton({ p }: { p: any }) {
  const { canDelete } = useProductRights();
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [isAsking, setIsAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/reborn/admin/pos/products/${p.id}`).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/inventory"] }); },
    onError: (e: any) => { setIsAsking(false); toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }); },
  });
  if (!canDelete) return null;
  if (!isAsking) return <button type="button" onClick={() => setIsAsking(true)} aria-label={t("admin.c.delete")} title={t("admin.c.delete")} className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-red-300 inline-flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>;
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-red-500 text-white disabled:opacity-50">{t("admin.prod.deleteSure", { name: p.name })}</button>
      <button type="button" onClick={() => setIsAsking(false)} aria-label={t("admin.c.close")} className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-white/70 inline-flex items-center justify-center"><X className="w-4 h-4" /></button>
    </span>
  );
}

// "24 in a pack" + the price of a pack → the price of one unit is filled in by itself.
function PackFields({ value, onChange, isCompact = false }: { value: { unitsPerPack: number; packPrice: number }; onChange: (next: { unitsPerPack: number; packPrice: number; cost?: number }) => void; isCompact?: boolean }) {
  const { t } = useTranslation();
  const set = (patch: Partial<{ unitsPerPack: number; packPrice: number }>) => {
    const next = { unitsPerPack: value.unitsPerPack, packPrice: value.packPrice, ...patch };
    const unit = unitPriceFromPack(next.packPrice, next.unitsPerPack);
    onChange(unit === null ? next : { ...next, cost: unit });
  };
  const unit = unitPriceFromPack(value.packPrice, value.unitsPerPack);
  const field = "rounded-lg bg-black/30 border border-white/15 px-2 py-1.5 text-sm text-right tabular-nums";
  return (
    <div className={isCompact ? "flex items-center gap-1" : "rounded-xl border border-white/10 p-2 sm:col-span-2 grid grid-cols-2 gap-2"}>
      <label className="text-xs text-white/50">{!isCompact && t("admin.pack.units")}<input type="number" inputMode="numeric" min={0} value={value.unitsPerPack || ""} placeholder={isCompact ? t("admin.pack.unitsShort") : "24"} onFocus={(e) => e.currentTarget.select()} onChange={(e) => set({ unitsPerPack: Number(e.target.value) })} className={`${field} ${isCompact ? "w-16" : "w-full"}`} /></label>
      <label className="text-xs text-white/50">{!isCompact && t("admin.pack.price")}<input type="number" inputMode="numeric" min={0} value={value.packPrice || ""} placeholder={isCompact ? t("admin.pack.priceShort") : ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => set({ packPrice: Number(e.target.value) })} className={`${field} ${isCompact ? "w-24" : "w-full"}`} /></label>
      {!isCompact && unit !== null && <p className="col-span-2 text-xs text-emerald-300">{t("admin.pack.unitAuto", { units: String(value.unitsPerPack), price: String(unit) })}</p>}
    </div>
  );
}

function ProductTableRow({ p, industryOptions, bulkMode = false, bulkSelected = false, onToggleBulk }: { p: any; industryOptions: string[]; bulkMode?: boolean; bulkSelected?: boolean; onToggleBulk?: (id: number) => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const base = { name: p.name || "", isService: !!p.isService, category: p.category || "", department: p.department || "", price: Number(p.price) || 0, unitsPerPack: p.unitsPerPack || 0, packPrice: Number(p.packPrice) || 0, cost: Number(p.cost) || 0, active: p.active !== false, posVisible: p.posVisible !== false, salesCommissionOk: p.salesCommissionOk !== false, referralOk: p.referralOk !== false, recommended: !!p.recommended, supplierName: p.supplierName || "", supplierPhone: p.supplierPhone || "" };
  const [f, setF] = useState(base);
  const dirty = JSON.stringify(f) !== JSON.stringify(base);
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/reborn/admin/pos/products/${p.id}`, f).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.c.saved") }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <tr id={`product-${p.id}`} className={`border-b border-white/5 align-middle hover:bg-white/[0.03] ${dirty ? "bg-amber-400/5" : ""} ${bulkSelected ? "bg-emerald-400/10" : ""}`}>
      {bulkMode && <td className="px-2 py-1 text-center"><input type="checkbox" className="h-5 w-5" checked={bulkSelected} disabled={!!p.packageKind} onChange={() => onToggleBulk?.(p.id)} aria-label={p.name} /></td>}
      <td className="px-2 py-1"><div className="flex items-center gap-2"><ProductPicture id={p.id} name={p.name} imageUrl={p.imageUrl} sizeClass="w-9 h-9" roundedClass="rounded-lg" /><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={cell + " min-w-[120px] font-medium"} /></div></td>
      <td className="px-2 py-1"><CategoryInput value={f.category} onChange={(category) => setF({ ...f, category })} className={cell + " min-w-[90px]"} /></td>
      <td className="px-2 py-1"><IndustryPicker isCompact value={f.department} options={industryOptions} onChange={(v) => setF({ ...f, department: v })} /></td>
      <td className="px-2 py-1"><PackFields isCompact value={f} onChange={(next) => setF({ ...f, ...next })} /></td>
      <td className="px-2 py-1"><input type="number" inputMode="numeric" value={f.price || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} className={numCell} /></td>
      <td className="px-2 py-1"><input type="number" inputMode="numeric" value={f.cost || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setF({ ...f, cost: Number(e.target.value) })} disabled={unitPriceFromPack(f.packPrice, f.unitsPerPack) !== null} className={numCell + " disabled:opacity-60"} /></td>
      <td className={`px-2 py-1 text-right font-semibold tabular-nums ${p.stock <= (p.lowStock ?? 0) ? "text-red-300" : "text-white/70"}`}>{p.stock}</td>
      <td className="px-2 py-1"><input value={f.supplierName} onChange={(e) => setF({ ...f, supplierName: e.target.value })} placeholder="—" className={cell + " min-w-[110px]"} /></td>
      <td className="px-2 py-1"><input value={f.supplierPhone} inputMode="tel" onChange={(e) => setF({ ...f, supplierPhone: e.target.value })} placeholder={t("admin.ro.noPhone")} className={cell + " min-w-[120px] " + (f.supplierName && !f.supplierPhone ? "border-red-400/40" : "")} /></td>
      <td className="px-2 py-1 text-center"><input type="checkbox" checked={f.isService} onChange={(e) => setF({ ...f, isService: e.target.checked })} /></td>
      <td className="px-2 py-1 text-center"><input type="checkbox" checked={f.salesCommissionOk} onChange={(e) => setF({ ...f, salesCommissionOk: e.target.checked })} aria-label={t("admin.prod.salesCommissionOk")} /></td>
      <td className="px-2 py-1 text-center"><input type="checkbox" checked={f.referralOk} onChange={(e) => setF({ ...f, referralOk: e.target.checked })} aria-label={t("admin.prod.referralOk")} /></td>
      <td className="px-2 py-1 text-center"><input type="checkbox" checked={f.posVisible} onChange={(e) => setF({ ...f, posVisible: e.target.checked })} /></td>
      <td className="px-2 py-1 text-center"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /></td>
      <td className="px-2 py-1 text-right whitespace-nowrap"><span className="inline-flex items-center gap-1"><DuplicateProductButton p={p} /><DeleteProductButton p={p} /><button onClick={() => save.mutate()} disabled={!dirty || save.isPending} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${dirty ? "bg-amber-400 text-black" : "bg-white/5 text-white/30"} disabled:opacity-50`}><Check className="w-3.5 h-3.5" /> {t("admin.c.save")}</button></span></td>
    </tr>
  );
}

// Free drinks with this item: how many per unit, and which drinks guests may
// choose from (mixing allowed). E.g. a hard-liquor bottle → 4 soft drinks.
function FreeDrinkFields({ value, onChange, selfId, onBulkFree }: { value: any; onChange: (v: any) => void; selfId?: number; onBulkFree?: () => void }) {
  const { t } = useTranslation();
  const { data: products = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/products"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const picked: number[] = Array.isArray(value.freeDrinkItemIds) ? value.freeDrinkItemIds : parseIds(value.freeDrinkItemIds);
  const qty = Number(value.freeDrinkQty) || 0;
  const toggle = (id: number) => onChange({ ...value, freeDrinkItemIds: picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id] });
  // Drinks only: food (Buffalo Wings), services, packages and bundles are not
  // free-drink choices. Already-picked non-drinks stay visible so they can be unticked.
  const choices = products.filter((x) => isFreeDrinkChoice(x, selfId));
  const categories = freeDrinkCategories(choices);
  const inCategory = category ? choices.filter((x) => freeIdsInCategory(choices, category).includes(x.id)) : choices;
  const matching = inCategory.filter((x) => matchesSearch(`${x.name} ${x.category || ""}`, query));
  // Picked drinks stay visible even when the search/category filters them out.
  const shown = products.filter((x) => picked.includes(x.id) || matching.includes(x));
  const pickedNames = products.filter((x) => picked.includes(x.id)).map((x) => x.name);
  const selectIds = (ids: number[]) => onChange({ ...value, freeDrinkItemIds: withFreeIdsPicked(picked, ids) });
  const btn = "min-h-[36px] rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 disabled:opacity-35";
  return (
    <div className="mb-2 rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-sm">🎁 {t("admin.free.title")}</span>
        <label className="text-xs text-white/50">{t("admin.free.qty")}
          <input type="number" inputMode="numeric" min={0} max={50} value={qty || ""} placeholder="0" onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onChange({ ...value, freeDrinkQty: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })} className={inp + " ml-1 w-20"} />
        </label>
      </div>
      {qty > 0 && (
        <>
          <p className="mt-2 text-xs text-white/60">{t("admin.free.chooseFrom")}</p>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("admin.free.searchPh")} className={inp + " mt-1 w-full"} />
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setCategory("")} className={`min-h-[36px] rounded-full px-3 text-xs border ${!category ? "bg-amber-400 font-bold text-black border-amber-400" : "bg-white/5 text-white/70 border-white/10"}`}>{t("admin.c.all")}</button>
            {categories.map((c) => (
              <button type="button" key={c.category} onClick={() => setCategory(category === c.category ? "" : c.category)}
                className={`min-h-[36px] rounded-full px-3 text-xs border ${category === c.category ? "bg-amber-400 font-bold text-black border-amber-400" : "bg-white/5 text-white/70 border-white/10"}`}>{c.category} ({c.ids.length})</button>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {category ? (
              <button type="button" className={btn} disabled={inCategory.length === 0 || inCategory.every((x) => picked.includes(x.id))}
                onClick={() => selectIds(freeIdsInCategory(choices, category))}>{t("admin.free.selectAllInCategory", { category, n: inCategory.length })}</button>
            ) : (
              <button type="button" className={btn} disabled={matching.length === 0 || matching.every((x) => picked.includes(x.id))}
                onClick={() => selectIds(matching.map((x) => x.id))}>{t("admin.free.selectAllShown", { n: matching.length })}</button>
            )}
            <button type="button" className={btn} disabled={picked.length === 0}
              onClick={() => onChange({ ...value, freeDrinkItemIds: [] })}>{t("admin.free.clearAll")}</button>
            <span className="text-xs font-bold text-emerald-300">{t("admin.free.selectedCount", { n: picked.length })}</span>
          </div>
          {pickedNames.length > 0 && <p className="mt-1 max-h-16 overflow-y-auto break-words text-[11px] text-white/50">{t("admin.free.selectedList", { names: pickedNames.join(", ") })}</p>}
          <div className="mt-1.5 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
            {shown.map((x) => (
              <button type="button" key={x.id} onClick={() => toggle(x.id)} aria-pressed={picked.includes(x.id)}
                className={`min-h-[36px] rounded-full px-3 text-xs ${picked.includes(x.id) ? "bg-emerald-400 font-bold text-black" : "bg-white/5 text-white/70"}`}>
                {picked.includes(x.id) ? "✓ " : ""}{x.name}
              </button>
            ))}
          </div>
          {picked.length === 0 && <p className="mt-1 text-[11px] font-semibold text-red-300">{t("admin.free.nonePicked")}</p>}
        </>
      )}
      <p className="mt-1.5 text-[11px] text-white/40">{t("admin.free.hint")}</p>
      {onBulkFree && <button type="button" onClick={onBulkFree} className="mt-2 min-h-[40px] w-full rounded-xl bg-emerald-400 px-3 text-xs font-bold text-black">{t("admin.free.applyMultiple")}</button>}
    </div>
  );
}

// What an inventory item may be sold as: ⭐ recommended, and whether member package credit can pay for it.
function SellOptions({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  const { t } = useTranslation();
  const box = "mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm";
  return (
    <>
      <label className={box}><input type="checkbox" checked={!!value.recommended} onChange={(e) => onChange({ ...value, recommended: e.target.checked })} /> ⭐ {t("admin.prod.recommend")} <span className="text-white/40 text-xs">{t("admin.prod.recommendHint")}</span></label>
      <label className={box}><input type="checkbox" checked={!!value.noExpenseCost} onChange={(e) => onChange({ ...value, noExpenseCost: e.target.checked })} /> 🍳 {t("admin.prod.noExpenseCost")} <span className="text-white/40 text-xs">{t("admin.prod.noExpenseCostHint")}</span></label>
      <label className={box}><input type="checkbox" checked={!!value.noDiscount} onChange={(e) => onChange({ ...value, noDiscount: e.target.checked })} /> 🚫 {t("admin.prod.noDiscount")} <span className="text-white/40 text-xs">{t("admin.prod.noDiscountHint")}</span></label>
      <label className={box}><input type="checkbox" checked={value.appDiscountOk !== false} onChange={(e) => onChange({ ...value, appDiscountOk: e.target.checked })} /> {t("admin.prod.appDiscountOk")} <span className="text-white/40 text-xs">{t("admin.prod.appDiscountOkHint")}</span></label>
      <label className={box}><input type="checkbox" checked={value.creditOk !== false} onChange={(e) => onChange({ ...value, creditOk: e.target.checked })} /> {t("admin.pkg.creditOk")} <span className="text-white/40 text-xs">{t("admin.pkg.creditOkHint")}</span></label>
      <div className={box + " flex-wrap"}>
        <span className="font-semibold">🍸 {t("admin.sc.defaultPct")}</span>
        <input type="number" inputMode="decimal" min={0} max={100} value={value.staffCommissionKind === "percent" ? value.staffCommissionValue || "" : ""} placeholder="0" onFocus={(e) => e.currentTarget.select()} onChange={(e) => { const pct = Math.min(100, Math.max(0, Number(e.target.value) || 0)); onChange({ ...value, staffCommissionKind: pct > 0 ? "percent" : "", staffCommissionValue: pct }); }} aria-label={t("admin.sc.defaultPct")} className={inp + " w-24"} />
        <p className="w-full text-[11px] text-white/40">{t("admin.sc.defaultHint")}</p>
      </div>
      <div className={box + " flex-wrap"}>
        <span className="font-semibold">🍹 {t("admin.happy.title")}</span>
        <label className="text-xs text-white/50">{t("admin.happy.from")}<input type="time" value={value.happyStart || ""} onChange={(e) => onChange({ ...value, happyStart: e.target.value })} className={inp + " ml-1"} /></label>
        <label className="text-xs text-white/50">{t("admin.happy.to")}<input type="time" value={value.happyEnd || ""} onChange={(e) => onChange({ ...value, happyEnd: e.target.value })} className={inp + " ml-1"} /></label>
        <label className="text-xs text-white/50">{t("admin.happy.price")}<input type="number" inputMode="numeric" value={value.happyPrice ?? ""} onFocus={(e) => e.currentTarget.select()} placeholder={t("admin.happy.samePrice")} onChange={(e) => onChange({ ...value, happyPrice: e.target.value })} className={inp + " ml-1 w-32"} /></label>
        <span className="flex w-full flex-wrap items-center gap-1.5 text-xs text-white/60">{t("admin.hh.deal")}
          <input type="number" inputMode="numeric" min={0} max={10} value={value.happyBuyQty || ""} placeholder="0" aria-label={t("admin.hh.dealBuy")} onChange={(e) => onChange({ ...value, happyBuyQty: Number(e.target.value) || 0 })} className={inp + " w-16"} />
          {t("admin.hh.dealGet")}
          <input type="number" inputMode="numeric" min={0} max={10} value={value.happyFreeQty || ""} placeholder="0" aria-label={t("admin.hh.dealFree")} onChange={(e) => onChange({ ...value, happyFreeQty: Number(e.target.value) || 0 })} className={inp + " w-16"} />
          {t("admin.hh.dealFree")}
        </span>
        <HappyDays value={value.happyDays} onChange={(days) => onChange({ ...value, happyDays: days })} />
        <label className="flex items-center gap-2 text-xs text-white/70 w-full"><input type="checkbox" checked={!!value.happyOnly} onChange={(e) => onChange({ ...value, happyOnly: e.target.checked })} /> {t("admin.happy.only")}</label>
        <p className="w-full text-[11px] text-white/40">{t("admin.happy.hint")}</p>
      </div>
    </>
  );
}

function ProductRow({ p, inventory = false, bulkMode = false, bulkSelected = false, onToggleBulk, onBulkFree }: { p: any; inventory?: boolean; bulkMode?: boolean; bulkSelected?: boolean; onToggleBulk?: (id: number) => void; onBulkFree?: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const modules = useModules();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<any>({ name: p.name, isService: !!p.isService, happyPrice: p.happyPrice ?? "", happyStart: p.happyStart || "", happyEnd: p.happyEnd || "", happyDays: p.happyDays || "", staffCommissionKind: p.staffCommissionKind || "", staffCommissionStaffIds: eligibleStaffOf(p.staffCommissionStaffIds), staffCommissionValue: Number(p.staffCommissionValue) || 0, happyOnly: !!p.happyOnly, happyBuyQty: p.happyBuyQty || 0, happyFreeQty: p.happyFreeQty || 0, referralOk: p.referralOk !== false, salesCommissionOk: p.salesCommissionOk !== false, appDiscountOk: p.appDiscountOk !== false, noDiscount: !!p.noDiscount, claimQr: !!p.claimQr, noExpenseCost: !!p.noExpenseCost, category: p.category, department: p.department || "", price: Number(p.price), unitsPerPack: p.unitsPerPack || 0, packPrice: Number(p.packPrice) || 0, cost: Number(p.cost), active: p.active, posVisible: p.posVisible !== false, recommended: !!p.recommended, imageUrl: p.imageUrl || "", supplierName: p.supplierName || "", supplierAddress: p.supplierAddress || "", supplierPhone: p.supplierPhone || "", ...pkgOf(p) });
  const industryOptions = useCompanyIndustries();
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/reborn/admin/pos/products/${p.id}`, f).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.c.saved") }); setEdit(false); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <Card>
      {!edit ? (
        <div>
        <div className="flex items-start gap-3">
          {bulkMode && <label className="flex min-h-[48px] min-w-[40px] items-center justify-center"><input type="checkbox" className="h-6 w-6" checked={bulkSelected} disabled={!!p.packageKind} onChange={() => onToggleBulk?.(p.id)} aria-label={p.name} /></label>}
          <ProductPicture id={p.id} name={p.name} imageUrl={p.imageUrl} sizeClass="w-14 h-14" roundedClass="rounded-xl" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold break-words leading-snug">{p.name} {!p.active && <span className="text-xs text-red-400">{t("admin.prod.hiddenTag")}</span>} {p.posVisible === false && <span className="text-xs text-amber-400">{t("admin.prod.notInPosTag")}</span>} {pkgTag(p, t) && <span className="text-xs text-sky-300">{pkgTag(p, t)}</span>} {p.freeDrinkQty > 0 && <span className="text-xs text-emerald-300">🎁 +{p.freeDrinkQty}</span>}</p>
            <p className="text-xs text-white/50 break-words">{p.category}{p.department ? ` · ${deptLabel(p.department)}` : ""} · {moneySymbol()} {Number(p.price).toLocaleString()} · {t("admin.prod.stockN", { n: p.stock })}</p>
            {p.supplierName && <p className="mt-1 text-[11px] text-white/40 break-words">{t("admin.prod.supplierLbl")} {p.supplierName}{p.supplierPhone ? ` · ${p.supplierPhone}` : ""}</p>}
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
          <DuplicateProductButton p={p} />
          <DeleteProductButton p={p} />
          <button onClick={() => setEdit(true)} className="flex-shrink-0 inline-flex items-center gap-1 px-4 py-2 rounded-lg text-xs font-bold bg-amber-400/90 text-black hover:bg-amber-300"><Pencil className="w-3.5 h-3.5" /> {t("admin.c.edit")}</button>
        </div>
        </div>
      ) : (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <b className="min-w-0 truncate text-sm">{p.name}</b>
            <div className="flex shrink-0 gap-2">
              <button onClick={() => setEdit(false)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/80">{t("admin.c.cancel")}</button>
              <button onClick={() => save.mutate()} disabled={save.isPending} className="rounded-lg bg-amber-400 px-4 py-1.5 text-xs font-bold text-black disabled:opacity-50">{save.isPending ? t("admin.c.saving") : t("admin.c.save")}</button>
            </div>
          </div>
          <label className="text-xs text-white/50">{t("admin.c.name")}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-full mb-2"} /></label>
          <div className="text-xs text-white/50 mb-2">{t("admin.prod.industries")} <span className="text-white/30">{t("admin.prod.tickAll")}</span><IndustryPicker value={f.department} options={industryOptions} onChange={(v) => setF({ ...f, department: v })} /></div>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <label className="text-xs text-white/50">{t("admin.prod.category")}<CategoryInput value={f.category} onChange={(category) => setF({ ...f, category })} className={inp + " w-full"} /></label>
            <label className="flex items-center gap-2 text-sm text-white/70 mt-4"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t("admin.prod.activeCol")}</label>
            <label className="text-xs text-white/50">{t("admin.prod.sellPrice")}<input type="number" inputMode="numeric" value={f.price || ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} className={inp + " w-full"} /></label>
            <label className="text-xs text-white/50">{t("admin.prod.unitCost")}<input type="number" inputMode="numeric" value={f.cost || ""} disabled={unitPriceFromPack(f.packPrice, f.unitsPerPack) !== null} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setF({ ...f, cost: Number(e.target.value) })} className={inp + " w-full"} /></label>
            <PackFields value={f} onChange={(next) => setF({ ...f, ...next })} />
          </div>
          <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={!!f.isService} onChange={(e) => setF({ ...f, isService: e.target.checked })} /> 🛎️ {t("admin.svc.label")} <span className="text-white/40 text-xs">{t("admin.svc.hint")}</span></label>
          <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={f.posVisible} onChange={(e) => setF({ ...f, posVisible: e.target.checked })} /> {t("admin.prod.sellable")} <span className="text-white/40 text-xs">{t("admin.prod.sellableHintLong")}</span></label>
          <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={f.salesCommissionOk !== false} onChange={(e) => setF({ ...f, salesCommissionOk: e.target.checked })} /> {t("admin.prod.salesCommissionOk")} <span className="text-white/40 text-xs">{t("admin.prod.salesCommissionOkHint")}</span></label>
          <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={f.referralOk !== false} onChange={(e) => setF({ ...f, referralOk: e.target.checked })} /> {t("admin.prod.referralOk")} <span className="text-white/40 text-xs">{t("admin.prod.referralOkHint")}</span></label>
        <label className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 p-2.5 text-sm"><input type="checkbox" checked={!!f.claimQr} onChange={(e) => setF({ ...f, claimQr: e.target.checked })} /> 🎟 {t("admin.prod.claimQr")} <span className="text-white/40 text-xs">{t("admin.prod.claimQrHint")}</span></label>
          {!p.packageKind && <FreeDrinkFields value={f} onChange={setF} selfId={p.id} onBulkFree={onBulkFree ? () => { setEdit(false); onBulkFree(); } : undefined} />}
          {inventory && !p.packageKind && !p.bundleItemId && <SellOptions value={f} onChange={setF} />}
          <div className="mb-2 grid grid-cols-1 sm:grid-cols-2 gap-2"><input value={f.supplierName} onChange={(e)=>setF({...f,supplierName:e.target.value})} placeholder={t("admin.prod.supName")} className={inp}/><input value={f.supplierPhone} onChange={(e)=>setF({...f,supplierPhone:e.target.value})} placeholder={t("admin.prod.supPhone")} className={inp}/><input value={f.supplierAddress} onChange={(e)=>setF({...f,supplierAddress:e.target.value})} placeholder={t("admin.prod.supAddr")} className={inp+" sm:col-span-2"}/></div>
          <div className="mb-2"><p className="text-xs text-white/50 mb-1">{t("admin.prod.photo")}</p><ImageUpload value={f.imageUrl} onChange={(v) => setF({ ...f, imageUrl: v })} label={t("admin.c.uploadPhoto")} /></div>
          {/* The form is long (sell options, happy hour, commission): Save and Cancel stay on screen above the bottom menu. */}
          <div className="sticky bottom-20 z-10 mt-2 flex gap-2 justify-end rounded-xl border border-white/10 bg-[#14101f]/95 p-2">
            <button onClick={() => setEdit(false)} className="rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold text-white/80">{t("admin.c.cancel")}</button>
            <button onClick={() => save.mutate()} disabled={save.isPending} className="rounded-lg bg-amber-400 px-5 py-2 text-sm font-bold text-black disabled:opacity-50">{save.isPending ? t("admin.c.saving") : t("admin.c.save")}</button>
          </div>
          <p className="text-[11px] text-white/40 mt-1">{t("admin.prod.adjustHint")}</p>
        </div>
      )}
      {!edit && <StockSuppliers p={p} />}
      {inventory && !edit && !p.bundleItemId && !p.packageKind && <StockAdjust p={p} />}
      {inventory && !edit && !p.bundleItemId && !p.packageKind && <ItemBundles p={p} />}
    </Card>
  );
}

// Ledger category label ("income:topup" → translated), or undefined when unknown.
const catLabel = (k: string): string | undefined => { const key = "admin.cat." + k.replace(":", "."); return translations[key] ? translate(key) : undefined; };

// One item, a few suppliers, each with the price it last charged: "Budi RP 450,000 · Nanda RP 460,000" (names only when a price is not known).
function supplierLine(it: { suppliers?: string[]; supplierPrices?: { supplier: string; unitCost: number | null }[] }): string {
  const priced = it.supplierPrices?.length ? it.supplierPrices : (it.suppliers || []).map((supplier) => ({ supplier, unitCost: null }));
  return priced.map((s) => (s.unitCost ? `${s.supplier} ${money(s.unitCost)}` : s.supplier)).join(" · ");
}

// The sections of Admin › Accounting: one thing at a time instead of one very long page.
const ACCOUNTING_VIEWS = ["overview", "entries", "add", "bills", "setup"] as const;
type AccountingView = (typeof ACCOUNTING_VIEWS)[number];

function Accounting() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [view, setView] = useState<AccountingView>("overview");
  const [days, setDays] = useState(30);
  // "Pick dates": a chosen first and last day (both included) instead of the last 7 / 30 / 90 days.
  const [pickDates, setPickDates] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const dateRange = pickDates && dateFrom && dateTo ? { from: dateFrom <= dateTo ? dateFrom : dateTo, to: dateFrom <= dateTo ? dateTo : dateFrom } : null;
  const [rate, setRate] = useState(10);
  const { data: sum } = useQuery<any>({ queryKey: ["/api/reborn/admin/accounting/summary", days], queryFn: () => apiRequest("GET", `/api/reborn/admin/accounting/summary?days=${days}`).then((r) => r.json()) });
  const { data: commission } = useQuery<any>({ queryKey: ["/api/reborn/admin/accounting/commission", days, rate], queryFn: () => apiRequest("GET", `/api/reborn/admin/accounting/commission?days=${days}&rate=${rate}`).then((r) => r.json()) });
  const [lf, setLf] = useState({ kind: "", category: "", from: "", to: "", q: "" });
  const ledgerQuery = new URLSearchParams({ limit: "1000", ...(lf.kind && { kind: lf.kind }), ...(lf.category && { category: lf.category }), ...(lf.from && { from: lf.from }), ...(lf.to && { to: lf.to }) }).toString();
  const { data: ledger = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/accounting/ledger", ledgerQuery], queryFn: () => apiRequest("GET", `/api/reborn/admin/accounting/ledger?${ledgerQuery}`).then((r) => r.json()) });
  const industryQuery = dateRange ? `from=${dateRange.from}&to=${dateRange.to}` : `days=${days}`;
  const { data: byIndustry = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/accounting/by-industry", industryQuery], queryFn: () => apiRequest("GET", `/api/reborn/admin/accounting/by-industry?${industryQuery}`).then((r) => r.json()) });
  const [e, setE] = useState<any>({ kind: "expense", category: "other", amount: 0, note: "", photoUrl: "" });
  const normalLedger = ledger.filter((entry) => entry.refType !== "pos_closing" && matchesAccountQuery([entry.note, entry.category, entry.amount, entry.itemNames], lf.q));
  const ledgerCategories = lf.kind === "income" ? ["product_sale", "service", "other"] : lf.kind === "expense" ? ["purchase", "salary", "commission", "rental", "utilities", "loss", "spin_prize", "other"] : ["product_sale", "service", "purchase", "salary", "commission", "rental", "utilities", "loss", "spin_prize", "other"];
  const [ledgerPhoto, setLedgerPhoto] = useState<{ id: number; url: string; canReplace: boolean } | null>(null);
  const showLedgerPhoto = async (id: number, canReplace: boolean) => {
    const r = await apiRequest("GET", `/api/reborn/admin/accounting/ledger/${id}/photo`);
    const url = (await r.json()).photoUrl;
    if (url) setLedgerPhoto({ id, url, canReplace });
  };
  const ledgerTotal = normalLedger.reduce((sum, l) => sum + (l.kind === "income" ? 1 : -1) * Number(l.amount), 0);
  // Entries are laid out by the date of the item (the day typed on the bill or the delivery), one block per day; the POS bills of a day fold into one line.
  const dayGroups = groupByDay(normalLedger);
  const duplicateGroups = findDuplicates(normalLedger);
  const [openSales, setOpenSales] = useState<Record<string, boolean>>({});
  const isSaleLine = (l: { refType: string | null }) => l.refType === SALE_REF;
  const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(localeTag(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const addEntry = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/accounting/entry", e).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.acc.entryAdded") }); setE({ kind: "expense", category: "other", amount: 0, note: "", photoUrl: "" }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/accounting/summary"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/accounting/ledger"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const [editingLedger, setEditingLedger] = useState<{ id: number; amount: string; note: string } | null>(null);
  const refreshLedger = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/reborn/admin/accounting") });
  const ledgerFailed = (x: any) => toast({ title: t("admin.c.failed"), description: String(x.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" });
  const saveLedger = useMutation({
    mutationFn: (v: { id: number; amount: number; note: string }) => apiRequest("PATCH", `/api/reborn/admin/accounting/ledger/${v.id}`, { amount: v.amount, note: v.note }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("ar.edited") }); setEditingLedger(null); refreshLedger(); },
    onError: ledgerFailed,
  });
  const replaceLedgerPhoto = useMutation({
    mutationFn: (v: { id: number; photoUrl: string }) => apiRequest("PATCH", `/api/reborn/admin/accounting/ledger/${v.id}`, { photoUrl: v.photoUrl }).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return v; }),
    onSuccess: (v) => { toast({ title: t("ar.photoReplaced") }); setLedgerPhoto((old) => (old ? { ...old, url: v.photoUrl } : old)); refreshLedger(); },
    onError: ledgerFailed,
  });
  const deleteLedger = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/reborn/admin/accounting/ledger/${id}`).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.acc.entryDeleted") }); refreshLedger(); },
    onError: ledgerFailed,
  });
  const payCommission = useMutation({
    mutationFn: (v: { staffName: string; amount: number }) => apiRequest("POST", "/api/reborn/admin/accounting/commission/pay", v).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: t("admin.acc.commissionPaid"), description: d.message }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/accounting/summary"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/accounting/ledger"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const exportCsv = () => {
    const rows = [[t("admin.hr.date"), t("admin.acc.type"), t("admin.prod.category"), t("admin.acc.amount"), t("admin.acc.note")], ...normalLedger.map((l) => [
      new Date(l.createdAt).toISOString(), tv(t, "admin.acc." + l.kind, l.kind), catLabel(l.kind + ":" + l.category) || l.category, String(roundMoney(l.amount)), (l.note || "").replace(/"/g, "'"),
    ])];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `accounting-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {[7, 30, 90].map((d) => <button key={d} onClick={() => { setDays(d); setPickDates(false); }} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${!pickDates && days === d ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.acc.days", { n: d })}</button>)}
        <button onClick={() => setPickDates(true)} aria-pressed={pickDates} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${pickDates ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>📅 {t("admin.acc.pickDates")}</button>
        <button onClick={exportCsv} className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-white/70 inline-flex items-center gap-1.5"><Download className="w-3.5 h-3.5" /> {t("admin.c.exportCsv")}</button>
      </div>
      {pickDates && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] text-white/60">{t("admin.acc.dateFrom")}<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="mt-1 block min-h-[44px] rounded-lg bg-white/10 border border-white/15 px-3 text-sm text-white" /></label>
          <label className="text-[11px] text-white/60">{t("admin.acc.dateTo")}<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="mt-1 block min-h-[44px] rounded-lg bg-white/10 border border-white/15 px-3 text-sm text-white" /></label>
          {!dateRange && <p className="text-[11px] text-amber-200/80 pb-3">{t("admin.acc.pickBoth")}</p>}
        </div>
      )}
      <div role="tablist" aria-label={t("acx.sections")} className="flex gap-1.5 overflow-x-auto pb-1">
        {ACCOUNTING_VIEWS.map((name) => <button key={name} type="button" role="tab" aria-selected={view === name} onClick={() => setView(name)} className={`min-h-[44px] shrink-0 rounded-xl px-4 text-xs font-bold ${view === name ? "bg-amber-400 text-black" : "bg-white/5 text-white/70"}`}>{t(`acx.view.${name}`)}</button>)}
      </div>
      {view === "overview" && <PeriodBreakdown days={days} range={dateRange} waiting={pickDates && !dateRange} />}
      {view === "overview" && <AccountingReports />}
      {view === "add" && <ExpensesPanel startWith="other" />}
      {view === "setup" && <TaxFeesCard />}
      {view === "setup" && <FixedCostsPanel />}
      {view === "setup" && <TickedPurchases />}
      {view === "setup" && <DuplicatePurchases />}
      {view === "setup" && <AccountingFresh />}
      {view === "overview" && byIndustry.length > 0 && <Card>
        <p className="font-bold mb-2 flex items-center gap-2"><Calculator className="w-4 h-4 text-amber-300" /> {dateRange ? t("admin.acc.byIndustryDates", { from: dateRange.from, to: dateRange.to }) : t("admin.acc.byIndustry", { n: days })}</p>
        <div className="space-y-1.5">{byIndustry.map((r) => (
          <div key={r.industry} className="flex items-center justify-between text-sm"><span className="text-white/80">{indLabel(r.industry)}</span><span className="text-white/50">{t("admin.acc.orders", { n: r.orders })} · <b className="text-amber-200">{money(r.revenue)}</b></span></div>
        ))}</div>
        <p className="mt-2 text-[11px] text-white/40">{t("admin.acc.industryHint")}</p>
      </Card>}
      {view === "bills" && commission?.staff && (
        <Card>
          <div className="flex items-center justify-between mb-2">
            <p className="font-bold text-sm">{t("admin.acc.byStaff")}</p>
            <label className="text-xs text-white/50 flex items-center gap-1">{t("admin.acc.rate")} <input type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} className={inp + " w-14"} />%</label>
          </div>
          {commission.staff.length === 0 && <p className="text-xs text-white/40">{t("admin.acc.noSales")}</p>}
          {commission.staff.map((s: any) => (
            <div key={s.name} className="flex items-center justify-between text-sm py-1.5 border-b border-white/5 last:border-0 gap-2">
              <span className="text-white/70 min-w-0 truncate">{s.name === "Unassigned" ? t("admin.acc.unassigned") : s.name} <span className="text-white/30">· {t("admin.acc.sales", { n: s.tickets })} · {money(s.sales)}</span></span>
              <span className="flex items-center gap-2 flex-shrink-0">
                <span className="text-emerald-300 font-semibold">{money(s.commission)}</span>
                {s.name !== "Unassigned" && s.commission > 0 && (
                  <button onClick={() => { if (confirm(t("admin.acc.payConfirm", { rp: s.commission.toLocaleString(), name: s.name }))) payCommission.mutate({ staffName: s.name, amount: s.commission }); }} disabled={payCommission.isPending} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/90 text-black text-xs font-bold">{t("admin.acc.payRp")}</button>
                )}
              </span>
            </div>
          ))}
          <p className="text-[11px] text-white/40 mt-2">{t("admin.acc.commissionHint")}</p>
        </Card>
      )}
      {view === "bills" && <CommissionList days={days} />}
      {view === "add" && <ReceiptScan />}
      {view === "bills" && <DailyClosings days={days} />}
      {view === "bills" && <AccountingOrders days={days} />}
      {view === "add" && <Card>
        <p className="font-bold mb-2 flex items-center gap-2 text-sm"><Calculator className="w-4 h-4 text-amber-300" /> {t("admin.acc.manual")}</p>
        <div className="grid grid-cols-2 gap-2 mb-2">
          <select value={e.kind} onChange={(x) => setE({ ...e, kind: x.target.value })} className={inp}><option value="expense">{t("admin.acc.expenseT")}</option><option value="income">{t("admin.acc.incomeT")}</option></select>
          <select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })} className={inp}>
            {e.kind === "expense"
              ? <><option value="salary">{t("admin.cat.expense.salary")}</option><option value="rental">{t("admin.cat.expense.rental")}</option><option value="utilities">{t("admin.cat.expense.utilities")}</option><option value="purchase">{t("admin.acc.stockPurchase")}</option><option value="other">{t("admin.acc.other")}</option></>
              : <><option value="service">{t("admin.acc.service")}</option><option value="other">{t("admin.acc.other")}</option></>}
          </select>
          <input type="number" value={e.amount} onChange={(x) => setE({ ...e, amount: Number(x.target.value) })} placeholder={t("admin.acc.amount")} className={inp} />
          <input value={e.note} onChange={(x) => setE({ ...e, note: x.target.value })} placeholder={t("admin.acc.notePh")} className={inp} />
        </div>
        <p className="text-[11px] text-white/50 mb-1">{t("admin.acc.snapHint")}</p>
        <div className="mb-3"><ImageUpload value={e.photoUrl} onChange={(v: any) => setE({ ...e, photoUrl: v })} label={t("admin.acc.snap")} output="jpeg" maxDim={1200} /></div>
        <button onClick={() => addEntry.mutate()} disabled={e.amount <= 0 || addEntry.isPending} className={btn + " disabled:opacity-50"}><Plus className="w-4 h-4" /> {t("admin.acc.addEntry")}</button>
      </Card>}
      {view === "entries" && <>
      <DuplicateLines groups={duplicateGroups} isRemoving={deleteLedger.isPending} onRemove={(l) => window.confirm(t("admin.acc.deleteAsk", { what: `${l.note || l.category} ${money(Number(l.amount))}` })) && deleteLedger.mutate(l.id)} />
      <p className="text-xs text-white/40 px-1">{t("admin.acc.recent")}</p>
      <Card>
        <div className="grid grid-cols-2 gap-2">
          <select value={lf.kind} onChange={(x) => setLf({ ...lf, kind: x.target.value, category: "" })} aria-label={t("admin.acc.type")} className={inp}><option value="">{t("admin.acc.filterAllTypes")}</option><option value="income">{t("admin.acc.incomeT")}</option><option value="expense">{t("admin.acc.expenseT")}</option></select>
          <select value={lf.category} onChange={(x) => setLf({ ...lf, category: x.target.value })} aria-label={t("admin.prod.category")} className={inp}><option value="">{t("admin.acc.filterAllCats")}</option>{ledgerCategories.map((c) => <option key={c} value={c}>{catLabel((lf.kind || (c === "product_sale" || c === "service" ? "income" : "expense")) + ":" + c) || c}</option>)}</select>
          <label className="text-[11px] text-white/50">{t("admin.acc.filterFrom")}<input type="date" value={lf.from} onChange={(x) => setLf({ ...lf, from: x.target.value })} className={inp + " mt-0.5"} /></label>
          <label className="text-[11px] text-white/50">{t("admin.acc.filterTo")}<input type="date" value={lf.to} onChange={(x) => setLf({ ...lf, to: x.target.value })} className={inp + " mt-0.5"} /></label>
        </div>
        <input value={lf.q} onChange={(x) => setLf({ ...lf, q: x.target.value })} placeholder={t("admin.acc.filterSearch")} aria-label={t("admin.acc.filterSearch")} className={inp + " mt-2"} />
        <div className="mt-2 flex items-center justify-between text-xs text-white/50">
          <span>{t("admin.acc.filterCount", { n: normalLedger.length })} · <b className={ledgerTotal >= 0 ? "text-emerald-300" : "text-red-300"}>{ledgerTotal >= 0 ? "+" : "−"}{money(Math.abs(ledgerTotal))}</b></span>
          {(lf.kind || lf.category || lf.from || lf.to || lf.q) && <button onClick={() => setLf({ kind: "", category: "", from: "", to: "", q: "" })} className="text-amber-300 font-semibold">{t("admin.acc.filterClear")}</button>}
        </div>
      </Card>
      {dayGroups.map((g) => (
        <section key={g.day} className="space-y-1.5">
          <header className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs">
            <b className="text-white">{dayLabel(g.day)}</b>
            <span className="text-white/60">{t("acx.in")} <b className="text-emerald-300">{money(g.income)}</b> · {t("acx.out")} <b className="text-red-300">{money(g.expense)}</b></span>
          </header>
          {g.lines.some(isSaleLine) && (
            <button type="button" onClick={() => setOpenSales({ ...openSales, [g.day]: !openSales[g.day] })} aria-expanded={!!openSales[g.day]} className="flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-left text-sm"><span>{openSales[g.day] ? "▾" : "▸"} {t("acx.sales", { n: g.lines.filter(isSaleLine).length })}</span><b className="text-emerald-300">+{money(g.lines.filter(isSaleLine).reduce((sum, l) => sum + Number(l.amount), 0))}</b></button>
          )}
          {g.lines.filter((l) => openSales[g.day] || !isSaleLine(l)).map((l) => (
        <div key={l.id} className="flex flex-wrap items-center justify-between rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-sm gap-2">
          <div className="min-w-0 flex items-center gap-2">
            {l.photoUrl ? <button type="button" onClick={() => setLedgerPhoto({ id: l.id, url: l.photoUrl, canReplace: isPhotoReplaceable(l.refType) })} className="min-h-0 flex-shrink-0 p-0"><img src={l.photoUrl} alt={t("admin.acc.invoice")} className="w-9 h-9 rounded object-cover border border-white/10" /></button> : l.hasPhoto && <button onClick={() => showLedgerPhoto(l.id, isPhotoReplaceable(l.refType))} aria-label={t("admin.acc.invoice")} className="w-9 h-9 rounded bg-white/10 border border-white/10 flex-shrink-0 flex items-center justify-center"><Camera className="h-4 w-4 text-white/70" /></button>}
            <div className="min-w-0"><p className="truncate">{l.note || catLabel(l.kind + ":" + l.category) || l.category}</p><p className="text-[11px] text-white/40">{new Date(l.createdAt).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" })}</p></div>
          </div>
          <span className={l.kind === "income" ? "text-emerald-300 font-semibold flex-shrink-0" : "text-red-300 font-semibold flex-shrink-0"}>{l.kind === "income" ? "+" : "−"}{money(Number(l.amount))}</span>
          {!l.refType && (
            <span className="flex flex-shrink-0 gap-3 text-xs">
              <button type="button" onClick={() => setEditingLedger({ id: l.id, amount: String(Number(l.amount)), note: l.note || "" })} className="min-h-0 p-0 text-sky-300 underline">{t("admin.c.edit")}</button>
              <button type="button" disabled={deleteLedger.isPending} onClick={() => { if (window.confirm(t("admin.acc.deleteAsk", { what: `${l.note || l.category} ${money(Number(l.amount))}` }))) deleteLedger.mutate(l.id); }} className="min-h-0 p-0 text-red-300 underline">{t("admin.c.delete")}</button>
            </span>
          )}
          {editingLedger && editingLedger.id === l.id && (
            <div className="basis-full space-y-2 rounded-lg border border-amber-400/40 bg-amber-400/5 p-2">
              <label className="block text-[10px] text-white/50">{t("admin.acc.amount")}<input type="number" inputMode="decimal" min={0} value={editingLedger.amount} onChange={(e) => setEditingLedger((cur) => cur && { ...cur, amount: e.target.value })} className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm" /></label>
              <label className="block text-[10px] text-white/50">{t("admin.acc.note")}<input value={editingLedger.note} onChange={(e) => setEditingLedger((cur) => cur && { ...cur, note: e.target.value })} className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm" /></label>
              <div className="flex gap-2">
                <button type="button" disabled={saveLedger.isPending || !(Number(editingLedger.amount) > 0)} onClick={() => saveLedger.mutate({ id: l.id, amount: Number(editingLedger.amount), note: editingLedger.note })} className="min-h-[40px] rounded-lg bg-amber-400 px-4 text-xs font-bold text-black disabled:opacity-40">{t("admin.c.save")}</button>
                <button type="button" onClick={() => setEditingLedger(null)} className="min-h-[40px] rounded-lg bg-white/10 px-4 text-xs">{t("admin.c.cancel")}</button>
              </div>
            </div>
          )}
        </div>
      ))}
        </section>
      ))}
      {normalLedger.length === 0 && <Empty text={t("admin.acc.noTx")} />}
      </>}
      {ledgerPhoto && <ReceiptPhotoViewer src={ledgerPhoto.url} name={t("admin.acc.invoice")} onClose={() => setLedgerPhoto(null)} onReplace={ledgerPhoto.canReplace ? (url) => replaceLedgerPhoto.mutate({ id: ledgerPhoto.id, photoUrl: url }) : undefined} />}
    </div>
  );
}

function DailyClosings({days}:{days:number}) {
  const { t } = useTranslation();
  const [selected,setSelected]=useState<any>(null);
  const [printKind,setPrintKind]=useState<"food"|"drink"|"">("");
  const {data:bills=[]}=useQuery<any[]>({queryKey:["/api/reborn/admin/accounting/closing-bills",selected?.day],enabled:!!selected?.day,queryFn:()=>apiRequest("GET",`/api/reborn/admin/accounting/closing-bills?day=${selected.day}`).then(r=>r.json())});
  const shownItems=itemsOfKind(selected?.items||[],printKind);
  const kindSum=kindTotals(shownItems);
  const billAmount=(b:any)=>printKind==="food"?b.food:printKind==="drink"?b.drink:b.total;
  const shownBills=bills.filter((b:any)=>billAmount(b)>0);
  const methodLabel=(m:string)=>m==="cash"?t("ex.pm.cash"):m==="card"?t("ex.pm.card"):m==="credits"?t("pos.pay.credits"):m==="split"?t("pos.pay.split"):"";
  const {data:reports=[]}=useQuery<any[]>({queryKey:["/api/reborn/admin/accounting/closings",days],queryFn:()=>apiRequest("GET",`/api/reborn/admin/accounting/closings?days=${days}`).then(r=>r.json())});
  return <Card><p className="mb-2 flex items-center gap-2 text-sm font-bold"><Receipt className="h-4 w-4 text-amber-300"/>{t("admin.dc.title")}</p>{reports.map(r=><button key={r.id} onClick={()=>setSelected(r)} className="mb-2 flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/20 p-3 text-left"><span><b className="block">{r.day}</b><span className="text-[11px] text-white/40">{t("admin.dc.paidOrders", { n: r.ticketCount })} · {t("admin.dc.cost", { v: money(r.totals?.cost) })}</span></span><span className="text-right"><b className="block text-emerald-300">{money(r.totals?.revenue)}</b><span className="text-[11px] text-white/40">{t("admin.dc.profit", { v: money(r.totals?.profit) })}</span></span></button>)}{reports.length===0&&<p className="text-xs text-white/40">{t("admin.dc.empty")}</p>}{selected&&createPortal(<div className="fixed inset-0 z-[90] overflow-y-auto bg-black/85 p-4 text-white backdrop-blur-sm"><div className="relative mx-auto my-4 max-w-md rounded-3xl border border-white/15 bg-[#160f2a] p-5"><button onClick={()=>setSelected(null)} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><X className="h-5 w-5"/></button><h3 className="pr-10 text-xl font-black">{t("admin.dc.receipt")}</h3><p className="text-sm text-white/50">{selected.day} · {t("admin.dc.paidOrders", { n: selected.ticketCount })}</p><div className="my-4 max-h-60 space-y-2 overflow-y-auto border-y border-white/10 py-3">{shownItems.map((item:any)=><div key={item.name} className="flex justify-between gap-3 text-sm"><span>{item.quantity}× {item.name}</span><span>{money(item.sales)}</span></div>)}</div>{printKind&&<div className="space-y-1 text-sm"><div className="flex justify-between text-lg font-black text-amber-300"><span>{t("admin.dc.itemSales")}</span><span>{money(kindSum.sales)}</span></div>{printKind==="drink"&&<><div className="flex justify-between"><span>{t("admin.dc.productCost")}</span><span>- {money(kindSum.cost)}</span></div><div className="flex justify-between text-lg font-black text-emerald-300"><span>{t("admin.dc.grossProfit")}</span><span>{money(kindSum.profit)}</span></div></>}</div>}{!printKind&&<div className="space-y-1 text-sm"><div className="flex justify-between"><span>{t("admin.dc.gross")}</span><span>{money(selected.totals?.subtotal)}</span></div><div className="flex justify-between"><span>{t("admin.dc.discounts")}</span><span>- {money(selected.totals?.discount)}</span></div><div className="flex justify-between"><span>{t("admin.dc.serviceFee")}</span><span>{money(selected.totals?.serviceFee)}</span></div><div className="flex justify-between"><span>{t("admin.dc.tax")}</span><span>{money(selected.totals?.tax)}</span></div><div className="flex justify-between text-lg font-black text-amber-300"><span>{t("admin.dc.totalRevenue")}</span><span>{money(selected.totals?.revenue)}</span></div><div className="flex justify-between text-white/60"><span>{t("admin.dc.cashCard")}</span><span>{money(selected.totals?.cash)} / {money(selected.totals?.card)}</span></div>{Number(selected.totals?.credits) > 0 && <div className="flex justify-between text-white/60"><span>{t("pos.pay.credits")}</span><span>{money(selected.totals?.credits)}</span></div>}<div className="mt-2 flex justify-between border-t border-white/10 pt-2"><span>{t("admin.dc.productCost")}</span><span>- {money(selected.totals?.cost)}</span></div><div className="flex justify-between text-lg font-black text-emerald-300"><span>{t("admin.dc.grossProfit")}</span><span>{money(selected.totals?.profit)}</span></div></div>}<p className="mt-4 text-sm font-bold">{t("admin.dc.bills")}</p><div className="mt-1 max-h-48 space-y-1 overflow-y-auto border-y border-white/10 py-2">{shownBills.map((b:any)=><div key={b.id} className="flex justify-between gap-3 text-xs"><span>{b.receiptSeq?`#${String(b.receiptSeq).padStart(3,"0")} · `:""}{b.table?`${t("admin.dc.table",{n:b.table})} · `:""}{b.member||b.orderNo}{methodLabel(b.method)?` · ${methodLabel(b.method)}`:""}</span><span className="whitespace-nowrap">{money(billAmount(b))}</span></div>)}{shownBills.length===0&&<p className="text-xs text-white/40">{t("admin.dc.noBills")}</p>}</div><div className="mt-5 flex gap-2" role="group" aria-label={t("admin.dc.print")}>{([["",t("admin.dc.printAll")],["food",t("admin.dc.printFood")],["drink",t("admin.dc.printDrinks")]] as const).map(([k,label])=><button key={k||"all"} onClick={()=>setPrintKind(k)} aria-pressed={printKind===k} className={`flex-1 rounded-full px-3 py-2 text-xs ${printKind===k?"bg-amber-400 text-black font-bold":"bg-white/5 text-white/60"}`}>{label}</button>)}</div><button onClick={()=>printClosingReport(selected,{clubName:"Reborn Wave Group"},printKind)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-300 py-3 font-bold text-black"><Printer className="h-4 w-4"/>{t("admin.dc.print")}</button></div></div>,document.body)}</Card>;
}

function AccountingOrders({ days }: { days: number }) {
  const { t } = useTranslation();
  const { toast } = useToast(); const qc=useQueryClient(); const [selected,setSelected]=useState<any>(null); const [editing,setEditing]=useState(false); const [reason,setReason]=useState("");
  const {data:orders=[]}=useQuery<any[]>({queryKey:["/api/reborn/admin/accounting/orders",days],queryFn:()=>apiRequest("GET",`/api/reborn/admin/accounting/orders?days=${days}`).then(r=>r.json())});
  const refresh=()=>{qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting/orders"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting/summary"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting/ledger"]});};
  const refund=useMutation({mutationFn:(o:any)=>apiRequest("POST",`/api/reborn/admin/accounting/orders/${o.id}/refund`,{reason}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});setSelected(d.order);setReason("");refresh()},onError:(e:any)=>toast({title:t("admin.ao.refundFailed"),description:e.message,variant:"destructive"})});
  const save=useMutation({mutationFn:(o:any)=>apiRequest("POST",`/api/reborn/admin/accounting/orders/${o.id}/edit`,{...o,reason,items:o.items.map((x:any)=>({id:x.id,qty:Number(x.qty),price:Number(x.price)})),discount:Number(o.discount),tax:Number(o.tax),commission:{label:o.commissionLabel||"",payee:o.commissionPayee||"",kind:o.commissionKind||"amount",value:o.commissionValue??(Number(o.commissionAmount)||0)},cashReceived:o.paymentMethod==="cash"?Number(o.cashReceived):undefined}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});setSelected(d.order);setEditing(false);setReason("");refresh()},onError:(e:any)=>toast({title:t("admin.ao.editFailed"),description:e.message,variant:"destructive"})});
  const [industry,setIndustry]=useState("");
  const industries=useCompanyIndustries();
  const {data:salesStaff=[]}=useQuery<{id:string;name:string}[]>({queryKey:["/api/reborn/pos/staff"],enabled:!!selected});
  const salesNameOf=(o:any)=>salesStaff.find((s)=>s.id===o.salesStaffId)?.name||o.salesStaffName||t("admin.ao.noSalesPerson");
  const shown=industry?orders.filter((o:any)=>(o.items||[]).some((it:any)=>deptHas(it.department,industry))):orders;
  const taxRate=(o:any)=>{const taxable=Number(o.subtotal)-Number(o.discount);return taxable>0&&Number(o.tax)>0?Number((Number(o.tax)/taxable*100).toFixed(2)):0};
  const serviceRate=(o:any)=>{const taxable=Number(o.subtotal)-Number(o.discount);return taxable>0&&Number(o.serviceFee)>0?Number((Number(o.serviceFee)/taxable*100).toFixed(2)):0};
  return <Card><p className="mb-2 font-bold text-sm flex items-center gap-2"><Ticket className="h-4 w-4 text-amber-300"/>{t("admin.ao.title")}</p>{industries.length>0&&<div className="mb-2 flex items-center gap-2 flex-wrap"><span className="text-xs text-white/50">{t("admin.c.industry")}</span>{["",...industries].map((d)=><button key={d||"all"} onClick={()=>setIndustry(d)} className={`rounded-full px-3 py-1 text-xs ${industry===d?"bg-amber-400 text-black font-bold":"bg-white/5 text-white/60"}`}>{d?indLabel(d):t("admin.c.all")}</button>)}</div>}<div className="max-h-80 space-y-2 overflow-y-auto">{shown.map((o)=><button key={o.id} onClick={()=>{setSelected(structuredClone(o));setEditing(false);setReason("")}} className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-left"><span className="min-w-0"><b className="block truncate">{o.orderNo} · {o.memberName||t("admin.ao.walkIn")}</b><span className="text-[11px] text-white/40">{new Date(o.paidAt).toLocaleString(localeTag())} · {tv(t,"admin.pay."+o.paymentMethod,String(o.paymentMethod).toUpperCase())}</span></span><span className={o.status==="refunded"?"font-bold text-red-300":"font-bold text-emerald-300"}>{o.status==="refunded"?t("admin.ao.refundedTag"):""}{money(o.total)}</span></button>)}</div>{shown.length===0&&<p className="text-xs text-white/40">{t("admin.ao.empty")}</p>}
  {selected&&createPortal(<div className="fixed inset-0 z-[80] overflow-y-auto bg-black/80 p-3 text-white backdrop-blur-sm"><div className="relative mx-auto my-4 max-w-lg rounded-3xl border border-white/15 bg-[#160f2a] p-5"><button onClick={()=>setSelected(null)} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><X className="h-5 w-5"/></button><h3 className="pr-10 text-lg font-extrabold">{t("admin.ao.receiptTitle", { no: selected.orderNo })}</h3><p className="text-xs text-white/50">{selected.memberName||t("admin.ao.walkIn")} · {new Date(selected.paidAt).toLocaleString(localeTag())}</p>{editing?<label className="mt-2 block text-xs text-white/50">{t("admin.ao.salesPerson")}<select value={selected.salesStaffId||""} onChange={e=>setSelected({...selected,salesStaffId:e.target.value||null})} className={inp+" w-full"}><option value="">{t("admin.ao.noSalesPerson")}</option>{!salesStaff.some((s)=>s.id===selected.salesStaffId)&&selected.salesStaffId&&<option value={selected.salesStaffId}>{selected.salesStaffName||selected.salesStaffId}</option>}{salesStaff.map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:<p className="mt-1 text-xs text-white/50">{t("admin.ao.salesPerson")}: <b className="text-white/80">{salesNameOf(selected)}</b></p>}<div className="my-4 space-y-2">{selected.items.filter((x:any)=>x.status!=="rejected").map((x:any,i:number)=><div key={x.id} className="grid grid-cols-[1fr_70px_110px] items-center gap-2 rounded-xl bg-white/5 p-2"><span className="truncate text-sm">{x.name}</span>{editing?<><input type="number" min={1} value={x.qty} onChange={e=>{const items=[...selected.items];items[i]={...x,qty:Number(e.target.value)};setSelected({...selected,items})}} className={inp}/><input type="number" min={0} value={x.price} onChange={e=>{const items=[...selected.items];items[i]={...x,price:Number(e.target.value)};setSelected({...selected,items})}} className={inp}/></>:<><span className="text-sm">×{x.qty}</span><span className="text-right text-sm">{money(x.lineTotal)}</span></>}</div>)}</div>{editing&&<div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/5 p-2"><p className="col-span-2 text-xs font-bold">{t("admin.ao.commission")}</p><input value={selected.commissionLabel||""} onChange={e=>setSelected({...selected,commissionLabel:e.target.value})} placeholder={t("admin.ao.commissionLabel")} className={inp}/><input value={selected.commissionPayee||""} onChange={e=>setSelected({...selected,commissionPayee:e.target.value})} placeholder={t("admin.ao.commissionPayee")} className={inp}/><select value={selected.commissionKind||"amount"} onChange={e=>setSelected({...selected,commissionKind:e.target.value})} className={inp}><option value="amount">{t("admin.ao.commissionAmount")}</option><option value="percent">%</option></select><input type="number" min={0} value={selected.commissionValue??(Number(selected.commissionAmount)||0)} onChange={e=>setSelected({...selected,commissionValue:Number(e.target.value)})} className={inp}/><p className="col-span-2 text-[10px] text-white/40">{t("admin.ao.commissionBase",{base:money(Math.max(0,selected.items.filter((x:any)=>x.status!=="rejected").reduce((sum:number,x:any)=>sum+Number(x.qty)*Number(x.price),0)-Number(selected.discount||0)))})}</p></div>}{editing&&<div className="grid grid-cols-2 gap-2"><label className="text-xs text-white/50">{t("admin.ao.discount")}<input type="number" value={selected.discount} onChange={e=>setSelected({...selected,discount:Number(e.target.value)})} className={inp+" w-full"}/></label><label className="text-xs text-white/50">{t("admin.dc.serviceFee")}<input type="number" value={selected.serviceFee||0} onChange={e=>setSelected({...selected,serviceFee:Number(e.target.value)})} className={inp+" w-full"}/></label><label className="text-xs text-white/50">{t("admin.dc.tax")}<input type="number" value={selected.tax} onChange={e=>setSelected({...selected,tax:Number(e.target.value)})} className={inp+" w-full"}/></label><select value={selected.paymentMethod} onChange={e=>setSelected({...selected,paymentMethod:e.target.value})} className={inp}><option value="cash">{t("admin.pay.cash")}</option><option value="card">{t("admin.pay.card")}</option></select>{selected.paymentMethod==="card"?<input value={selected.paymentReference||""} onChange={e=>setSelected({...selected,paymentReference:e.target.value})} placeholder={t("admin.ao.cardRef")} className={inp}/>:<input type="number" value={selected.cashReceived||""} onChange={e=>setSelected({...selected,cashReceived:e.target.value})} placeholder={t("admin.ao.cashReceived")} className={inp}/>}</div>}<div className="my-4 border-t border-white/10 pt-3 text-sm"><div className="flex justify-between"><span>{t("admin.ao.subtotal")}</span><span>{money(selected.subtotal)}</span></div><div className="flex justify-between"><span>{t("admin.ao.discount")}</span><span>- {money(selected.discount)}</span></div><div className="flex justify-between"><span>{t("admin.dc.serviceFee")}{serviceRate(selected)>0?` (${serviceRate(selected)}%)`:""}</span><span>{money(selected.serviceFee)}</span></div><div className="flex justify-between"><span>{t("admin.dc.tax")}{taxRate(selected)>0?` (${taxRate(selected)}%)`:""}</span><span>{money(selected.tax)}</span></div><div className="flex justify-between text-lg font-black"><span>{t("admin.ao.total")}</span><span>{money(selected.total)}</span></div>{selected.paymentMethod==="cash"&&<><div className="flex justify-between"><span>{t("admin.ao.cashReceived")}</span><span>{money(selected.cashReceived)}</span></div><div className="flex justify-between"><span>{t("admin.ao.change")}</span><span>{money(selected.changeGiven)}</span></div></>}</div>{selected.status==="paid"&&<div className="mb-3"><p className="text-[11px] text-white/40">{t("admin.ao.salesHint")}</p><ItemCommissionAdmin key={selected.id} ticketId={selected.id}/></div>}{(editing||selected.status==="paid")&&<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder={t("admin.ao.reason")} rows={2} className={inp+" mb-3 w-full"}/>}<div className="grid grid-cols-2 gap-2"><button onClick={()=>printReceipt(selected,{clubName:"Reborn Wave Group",serviceFeePercent:serviceRate(selected),taxPercent:taxRate(selected)})} className="rounded-xl bg-white/10 px-3 py-2.5 text-sm font-bold"><Printer className="mr-1 inline h-4 w-4"/>{t("admin.ao.print")}</button>{selected.status==="paid"&&!editing&&<button onClick={()=>setEditing(true)} className="rounded-xl bg-amber-400 px-3 py-2.5 text-sm font-bold text-black">{t("admin.ao.editBill")}</button>}{editing&&<button onClick={()=>save.mutate(selected)} disabled={!reason.trim()||save.isPending} className="rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-bold text-black disabled:opacity-40">{t("admin.ao.saveBill")}</button>}{selected.status==="paid"&&!editing&&<button onClick={()=>refund.mutate(selected)} disabled={!reason.trim()||refund.isPending} className="col-span-2 rounded-xl bg-red-500/20 px-3 py-2.5 text-sm font-bold text-red-200 disabled:opacity-40">{t("admin.ao.refund")}</button>}</div>{selected.refundReason&&<p className="mt-3 rounded-xl bg-red-500/10 p-3 text-xs text-red-200">{t("admin.ao.refundReason", { r: selected.refundReason })}</p>}</div></div>,document.body)}</Card>;
}

function Payroll() {
  const { t } = useTranslation();
  const {toast}=useToast();const qc=useQueryClient();const [picked,setPicked]=useState("");const [showResigned,setShowResigned]=useState(false);
  const {data}=useQuery<any>({queryKey:["/api/reborn/admin/payroll",picked,showResigned],queryFn:()=>apiRequest("GET",`/api/reborn/admin/payroll?month=${picked}${showResigned?"&resigned=1":""}`).then(r=>r.json())});const month=picked||data?.month||"";
  const save=useMutation({mutationFn:(s:any)=>apiRequest("POST","/api/reborn/admin/payroll/profile",{userId:s.user_id,payType:s.pay_type,employmentType:s.employment_type,baseSalary:Number(s.base_salary),hourlyRate:Number(s.hourly_rate),commissionRate:Number(s.commission_rate),salesTarget:Number(s.sales_target),birthDate:s.birth_date||null,residency:s.residency||"citizen",statutoryOn:s.statutory_on!==false,deposit:Number(s.deposit)||0,depositNote:s.deposit_note||"",staffKind:s.staff_kind||"staff",shiftStart:s.shift_start||null,shiftEnd:s.shift_end||null,needsAttendance:s.needs_attendance!==false,positionId:s.position_id??null,...(s.bank_dirty?{bankName:s.bank_name||"",bankAccountNumber:s.bank_account_number||"",bankAccountHolder:s.bank_account_holder||""}:{})}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:()=>{toast({title:t("admin.pr.saved")});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})},onError:(e:any)=>toast({title:String(e.message||"").replace(/^\d{3}:\s*/,""),variant:"destructive"})});
  const afterAdvance=(d:any)=>{toast({title:d?.message||t("admin.pr.saved")});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})};
  const advanceFail=(e:any)=>toast({title:String(e.message||"").replace(/^\d{3}:\s*/,""),variant:"destructive"});
  const giveAdvance=useMutation({mutationFn:(a:any)=>apiRequest("POST","/api/reborn/admin/payroll/advance",a).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:afterAdvance,onError:advanceFail});
  const voidAdvance=useMutation({mutationFn:(id:number)=>apiRequest("POST",`/api/reborn/admin/payroll/advance/${id}/void`,{}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:afterAdvance,onError:advanceFail});
  const undoPay=useMutation({mutationFn:(s:any)=>apiRequest("POST","/api/reborn/admin/payroll/undo",{userId:s.user_id,name:s.name,month}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})},onError:(e:any)=>toast({title:String(e.message||"").replace(/^\d{3}:\s*/,""),variant:"destructive"})});
  const payBonus=useMutation({mutationFn:(s:any)=>apiRequest("POST","/api/reborn/admin/payroll/bonus/pay",{userId:s.user_id,name:s.name,month,amount:Number(s.bonus?.amount)||0}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})},onError:(e:any)=>toast({title:String(e.message||"").replace(/^\d{3}:\s*/,""),variant:"destructive"})});
  const resign=useMutation({mutationFn:(s:any)=>apiRequest("POST","/api/reborn/admin/payroll/resign",{userId:s.user_id,resigned:s.status!=="resigned"}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/staff-list"]})},onError:(e:any)=>toast({title:e.message,variant:"destructive"})});
  const afterCommissionChange=(d:any)=>{toast({title:d.message});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting"]})};
  const removeCommission=useMutation({mutationFn:(ids:number[])=>apiRequest("POST","/api/reborn/admin/payroll/commission/remove",{ids}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:afterCommissionChange,onError:(e:any)=>toast({title:e.message,variant:"destructive"})});
  const noCommission=useMutation({mutationFn:(s:any)=>apiRequest("POST","/api/reborn/admin/payroll/no-commission",{userId:s.user_id,off:!s.no_commission}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:afterCommissionChange,onError:(e:any)=>toast({title:e.message,variant:"destructive"})});
  const waiveCharge=useMutation({mutationFn:(id:number)=>apiRequest("POST",`/api/reborn/admin/staff-charges/${id}/waive`,{}).then(r=>r.json()),onSuccess:()=>qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})});
  const pay=useMutation({mutationFn:(s:any)=>apiRequest("POST","/api/reborn/admin/payroll/pay",{userId:s.user_id,name:s.name,month,amount:s.total,basic:s.basic,commission:s.salesCommission,salesPart:roundMoney(Number(s.sales)*Number(s.commission_rate)/100),itemPart:Number(s.itemCommission)||0,tierPart:Number(s.tierCommission)||0,overtime:s.overtimePay,bonus:0,deduction:Number(s.deduction)||0,deductionNote:s.deduction_note||"",chargeIds:s.chargeIds||[],advanceIds:s.advanceIds||[]}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});qc.invalidateQueries({queryKey:["/api/reborn/admin/accounting"]});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})},onError:(e:any)=>toast({title:t("admin.pr.cannot"),description:e.message,variant:"destructive"})});
  const changeBonus=useMutation({mutationFn:(change:BonusChange)=>apiRequest("PUT","/api/reborn/admin/payroll/bonus",{...change,month}).then(r=>r.json()),onSuccess:()=>qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]}),onError:(e:any)=>toast({title:e.message,variant:"destructive"})});
  const rules:PayrollRules|undefined=data?.rules;
  const {data:positions=[]}=useQuery<any[]>({queryKey:["/api/reborn/admin/staff-positions"],queryFn:()=>apiRequest("GET","/api/reborn/admin/staff-positions").then(r=>r.json())});
  const lastMonthStart=new Date(new Date().getFullYear(),new Date().getMonth()-1,1);const lastMonth=`${lastMonthStart.getFullYear()}-${String(lastMonthStart.getMonth()+1).padStart(2,"0")}`;
  return <div className="space-y-3"><Card><div className="flex items-center justify-between gap-3"><div><h3 className="font-extrabold">{t("admin.pr.title")}</h3><p className="text-xs text-white/50">{t("admin.pr.hint")}</p><p className="text-[11px] text-emerald-200/80">{t("admin.pr.payHint")}</p><button type="button" aria-pressed={showResigned} onClick={()=>setShowResigned(!showResigned)} className={`mt-1 rounded-lg px-2 py-1 text-[11px] font-bold ${showResigned?"bg-amber-400 text-black":"bg-white/10 text-white/70"}`}>{t("admin.pr.showResigned")}</button>{data?.from&&<p className="text-[11px] text-amber-200/80">{t("admin.pr.period",{from:data.from,to:periodEndOf(data.to)})}</p>}</div><div className="flex flex-col items-end gap-1"><input type="month" value={month} onChange={e=>setPicked(e.target.value)} className={inp} style={{colorScheme:"dark"}}/><button type="button" aria-pressed={month===lastMonth} onClick={()=>setPicked(lastMonth)} className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-black">{t("admin.pr.lastMonth",{m:lastMonth})}</button></div></div></Card><LeaveRulesCard rules={data?.leaveRules}/>{data?.bonusPool&&<ServiceBonusCard pool={data.bonusPool}/>}<PoliceMoneyCard month={month}/>{rules&&<StatutoryRules key={JSON.stringify(rules)} initial={rules} country={data?.country}/>}{(data?.staff||[]).map((initial:any)=><PayrollRow key={`${initial.user_id}${month}${initial.status}${initial.no_commission}${(initial.commissionLines||[]).length}${JSON.stringify(initial.bonus)}${JSON.stringify(initial.bonusPaid)}${JSON.stringify(initial.advances)}${JSON.stringify(initial.commissionEdit)}${initial.has_payslip}`} onBonus={(change:BonusChange)=>changeBonus.mutate(change)} initial={initial} rules={rules} month={month} positions={positions} onResign={(s:any)=>resign.mutate(s)} onRemoveCommission={(ids:number[])=>removeCommission.mutate(ids)} onNoCommission={(s:any)=>noCommission.mutate(s)} onSave={(s:any)=>save.mutate(s)} onPay={(s:any)=>pay.mutate(s)} period={{from:data?.from,to:data?.to}} onUndo={(s:any)=>undoPay.mutate(s)} onPayBonus={(s:any)=>payBonus.mutate(s)} onGiveAdvance={(a:any)=>giveAdvance.mutate(a)} onVoidAdvance={(id:number)=>voidAdvance.mutate(id)} onWaiveCharge={(id:number)=>waiveCharge.mutate(id)}/>)}<Card><p className="mb-2 font-bold text-sm">{t("admin.pr.refTitle")}</p>{(data?.referrals||[]).map((r:any)=><div key={r.introducer_id} className="flex justify-between border-b border-white/5 py-2 text-sm"><span>{r.name}<span className="block text-[11px] text-white/40">{t("admin.pr.refLine", { n: r.referrals, v: money(r.referred_sales) })}</span></span><b className="text-amber-300">{money(r.commission)}</b></div>)}{!(data?.referrals||[]).length&&<p className="text-xs text-white/40">{t("admin.pr.noRef")}</p>}<p className="mt-2 text-[11px] text-white/40">{t("admin.pr.recordedHint")}</p></Card></div>;
}
// Name of a contribution line: built-in codes are translated, custom ones keep the admin's name.
function lineName(t:any,l:{code:string;label?:string}){return l.label||(translations[`admin.pr.line.${l.code}`]?t(`admin.pr.line.${l.code}`):l.code);}
// The company's statutory contribution rates (CPF / BPJS / EPF…): start from the country's, every number editable.
function StatutoryRules({initial,country}:{initial:PayrollRules;country?:string}){
  const { t } = useTranslation();const {toast}=useToast();const qc=useQueryClient();
  const [r,setR]=useState<PayrollRules>(initial);const [open,setOpen]=useState(false);
  const saveRules=useMutation({mutationFn:(body:any)=>apiRequest("POST","/api/reborn/admin/payroll/rules",body).then(async x=>{const d=await x.json();if(!x.ok)throw new Error(d.message);return d}),onSuccess:(d:any)=>{toast({title:d.message});qc.invalidateQueries({queryKey:["/api/reborn/admin/payroll"]})},onError:(e:any)=>toast({title:e.message,variant:"destructive"})});
  const n=(v:any)=>v===""?"":Number(v);
  const setLine=(i:number,patch:any)=>setR({...r,lines:r.lines.map((l,k)=>k===i?{...l,...patch}:l)});
  const cpf=r.cpf;const setCpf=(patch:any)=>setR({...r,cpf:{...(cpf as CpfRules),...patch}});
  const cell=inp+" w-full";
  const summary=r.scheme==="cpf"?t("admin.pr.st.cpfSummary"):r.lines.length?r.lines.map(l=>lineName(t,l)).join(" · "):t("admin.pr.st.none");
  return <Card><button onClick={()=>setOpen(!open)} className="flex w-full items-center justify-between gap-2 text-left"><div><p className="font-bold text-sm">{t("admin.pr.st.title")}</p><p className="text-xs text-white/50">{t("admin.pr.st.country",{c:countryOf(country||r.country).name[getCurrentLanguage()]})} · {summary}</p></div><span className="text-white/50">{open?"▲":"▼"}</span></button>
  {open&&<div className="mt-3 space-y-3">
    <p className="rounded-xl bg-amber-400/10 p-2 text-[11px] text-amber-200">{t("admin.pr.st.check")}</p>
    {r.scheme==="cpf"&&cpf&&<>
      <label className="block text-[11px] text-white/50">{t("admin.pr.st.owCeiling")}<input type="number" min={0} value={cpf.owCeiling} onChange={e=>setCpf({owCeiling:n(e.target.value)})} className={cell}/></label>
      <div><p className="mb-1 text-xs font-bold">{t("admin.pr.st.bands")}</p><div className="grid grid-cols-3 gap-1 text-[11px] text-white/50"><span>{t("admin.pr.st.ageBelow")}</span><span>{t("admin.pr.st.er")}</span><span>{t("admin.pr.st.ee")}</span></div>
        {cpf.bands.map((b,i)=><div key={i} className="mt-1 grid grid-cols-3 gap-1"><input type="number" value={b.below>=999?"":b.below} placeholder={t("admin.pr.st.anyAge")} onChange={e=>setCpf({bands:cpf.bands.map((x,k)=>k===i?{...x,below:e.target.value===""?999:Number(e.target.value)}:x)})} className={cell}/><input type="number" step="0.1" value={b.er} onChange={e=>setCpf({bands:cpf.bands.map((x,k)=>k===i?{...x,er:n(e.target.value)}:x)})} className={cell}/><input type="number" step="0.1" value={b.ee} onChange={e=>setCpf({bands:cpf.bands.map((x,k)=>k===i?{...x,ee:n(e.target.value)}:x)})} className={cell}/></div>)}</div>
      {(["pr1","pr2"] as const).map(k=><div key={k}><p className="mb-1 text-xs font-bold">{t(`admin.pr.res.${k}`)}</p><div className="grid grid-cols-2 gap-1"><label className="text-[11px] text-white/50">{t("admin.pr.st.er")}<input type="number" step="0.1" value={cpf[k].er} onChange={e=>setCpf({[k]:{...cpf[k],er:n(e.target.value)}})} className={cell}/></label><label className="text-[11px] text-white/50">{t("admin.pr.st.ee")}<input type="number" step="0.1" value={cpf[k].ee} onChange={e=>setCpf({[k]:{...cpf[k],ee:n(e.target.value)}})} className={cell}/></label></div></div>)}
      <div><p className="mb-1 text-xs font-bold">{t("admin.pr.line.sdl")}</p><div className="grid grid-cols-3 gap-1"><label className="text-[11px] text-white/50">%<input type="number" step="0.01" value={cpf.sdlPct} onChange={e=>setCpf({sdlPct:n(e.target.value)})} className={cell}/></label><label className="text-[11px] text-white/50">{t("admin.pr.st.min")}<input type="number" step="0.01" value={cpf.sdlMin} onChange={e=>setCpf({sdlMin:n(e.target.value)})} className={cell}/></label><label className="text-[11px] text-white/50">{t("admin.pr.st.max")}<input type="number" step="0.01" value={cpf.sdlMax} onChange={e=>setCpf({sdlMax:n(e.target.value)})} className={cell}/></label></div></div>
    </>}
    {r.scheme==="lines"&&<div className="space-y-2">{r.lines.map((l,i)=><div key={i} className="rounded-xl bg-white/5 p-2"><div className="flex items-center gap-2"><input value={l.label??(translations[`admin.pr.line.${l.code}`]?t(`admin.pr.line.${l.code}`):l.code)} onChange={e=>setLine(i,{label:e.target.value})} className={cell}/><button onClick={()=>setR({...r,lines:r.lines.filter((_,k)=>k!==i)})} className="rounded-lg bg-red-500/15 px-2 py-1 text-xs text-red-300">✕</button></div><div className="mt-1 grid grid-cols-3 gap-1"><label className="text-[11px] text-white/50">{t("admin.pr.st.er")}<input type="number" step="0.01" value={l.er} onChange={e=>setLine(i,{er:n(e.target.value)})} className={cell}/></label><label className="text-[11px] text-white/50">{t("admin.pr.st.ee")}<input type="number" step="0.01" value={l.ee} onChange={e=>setLine(i,{ee:n(e.target.value)})} className={cell}/></label><label className="text-[11px] text-white/50">{t("admin.pr.st.cap")}<input type="number" min={0} value={l.cap??""} placeholder={t("admin.pr.st.noCap")} onChange={e=>setLine(i,{cap:e.target.value===""?null:Number(e.target.value)})} className={cell}/></label></div>{l.threshold!=null&&<div className="mt-1 grid grid-cols-2 gap-1"><label className="text-[11px] text-white/50">{t("admin.pr.st.threshold")}<input type="number" min={0} value={l.threshold??""} onChange={e=>setLine(i,{threshold:e.target.value===""?null:Number(e.target.value)})} className={cell}/></label><label className="text-[11px] text-white/50">{t("admin.pr.st.erAbove")}<input type="number" step="0.01" value={l.erAbove??""} onChange={e=>setLine(i,{erAbove:e.target.value===""?null:Number(e.target.value)})} className={cell}/></label></div>}</div>)}
      <button onClick={()=>setR({...r,lines:[...r.lines,{code:`custom-${Date.now()}`,label:t("admin.pr.st.newLine"),er:0,ee:0}]})} className="w-full rounded-xl border border-dashed border-white/20 py-2 text-xs text-white/70">+ {t("admin.pr.st.addLine")}</button></div>}
    <div className="grid grid-cols-2 gap-2"><button onClick={()=>{if(confirm(t("admin.pr.st.resetConfirm")))saveRules.mutate({reset:true})}} className="rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("admin.pr.st.reset")}</button><button onClick={()=>saveRules.mutate({rules:r})} className="rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black">{t("admin.set.save")}</button></div>
  </div>}</Card>;
}
// The payslip of this month once the pay is recorded (a PDF, the same one the staff member gets).
function PayslipLink({userId,name,month,has}:{userId:string;name:string;month:string;has:boolean}){
  const { t } = useTranslation();const {toast}=useToast();
  const open=async()=>{try{const r=await apiRequest("GET",`/api/reborn/admin/payslips/${userId}/${month}/pdf`);if(!r.ok)throw new Error((await r.json()).message);const url=URL.createObjectURL(await r.blob());const a=document.createElement("a");a.href=url;a.download=`payslip-${name.replace(/\W+/g,"_")}-${month}.pdf`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}catch(e:any){toast({title:String(e.message||"").replace(/^\d{3}:\s*/,""),variant:"destructive"});}};
  return has?<button onClick={open} className="mt-2 w-full rounded-xl bg-white/10 py-2 text-xs font-bold">{t("admin.pay.payslip")}</button>:<p className="mt-2 text-[11px] text-white/40">{t("admin.pay.payslipNone")}</p>;
}
function PayrollRow({onUndo,period,onBonus,onPayBonus,onGiveAdvance,onVoidAdvance,initial,rules,month,positions,onResign,onRemoveCommission,onNoCommission,onSave,onPay,onWaiveCharge}:any){const { t, language } = useTranslation();const[s,setS]=useState(initial);const[adv,setAdv]=useState({amount:"",note:""});const advances=(s.advances||[]) as any[];const advanceOwed=roundMoney(advances.reduce((n:number,x:any)=>n+Number(x.amount),0));const posName=(positions||[]).find((p:any)=>String(p.id)===String(s.position_id))?.name||s.position_name;const basic=roundMoney(s.pay_type==="hourly"?Number(s.hourly_rate)*Number(s.hours):Number(s.base_salary));const itemCommission=Number(s.itemCommission)||0;const tierCommission=Number(s.tierCommission)||0;const workedCommission=roundMoney(Number(s.sales)*Number(s.commission_rate)/100+itemCommission+tierCommission);const commission=s.commissionEdit?Number(s.commissionEdit.amount):workedCommission;const overtimePay=roundMoney(Number(s.ot_hours||0)*Number(s.otRate||0));const total=roundMoney(basic+commission+overtimePay);const v={...s,basic,salesCommission:commission,overtimePay,total};const deduction=Math.max(0,Number(s.deduction)||0);
  const c=rules?computeContributions(rules,total,{birthDate:s.birth_date,residency:s.residency,statutoryOn:s.statutory_on!==false},month,appMoney().decimals):null;
  // Every "paid" button first says which month and which days are being paid, so the wrong month is noticed before it is recorded.
  const dayText=(iso:string)=>new Date(`${iso}T12:00:00Z`).toLocaleDateString(localeTag(language),{day:"numeric",month:"short",year:"numeric"});
  const lastDay=period?.to?new Date(Date.parse(`${period.to}T00:00:00Z`)-86_400_000).toISOString().slice(0,10):"";
  const periodText=period?.from&&lastDay?t("admin.pr.payPeriodAsk",{month:new Date(`${month}-01T12:00:00Z`).toLocaleDateString(localeTag(language),{month:"long",year:"numeric"}),from:dayText(period.from),to:dayText(lastDay)})+(lastDay>=new Date().toISOString().slice(0,10)?"\n"+t("admin.pr.payNotEnded"):"")+"\n\n":"";
  const payNow=()=>{if(confirm(periodText+t("admin.pr.confirm2", { v: money(total), net: money(Math.max(0,(c?.net??total)-deduction)), er: money(c?.employer??0), name: s.name })))onPay(v)};
  return <Card><div className="mb-3 flex items-start justify-between gap-2"><div><b>{s.name}</b>{s.nickname&&s.nickname!==s.name&&<span className="ml-1 text-xs font-semibold text-sky-300">@{s.nickname}</span>}{s.status==="resigned"&&<span className="ml-2 rounded-md bg-red-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-red-300">{t("admin.pr.resignedTag")}</span>}{s.no_commission&&<span className="ml-2 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">{t("admin.pr.noComTag")}</span>}{posName&&<span className="ml-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-white/70">{posName}</span>}{s.staff_kind==="guard"&&<p className="text-xs font-semibold text-sky-300">🛡 {t("admin.pr.guardLine",{from:s.shift_start||"--:--",to:s.shift_end||"--:--",att:s.needs_attendance===false?t("admin.pr.guardNoAtt"):""})}</p>}<p className={`text-xs text-white/40 ${s.staff_kind==="guard"?"hidden":""}`}>{t("admin.pr.hours", { h: Number(s.hours).toFixed(1) })}{Number(s.ot_hours)>0?` · ${t("admin.pr.ot", { h: Number(s.ot_hours).toFixed(1) })}`:""} · {t("admin.pr.salesN", { n: s.tickets })} · {money(s.sales)}</p></div><span className={`rounded-lg px-2 py-1 text-[11px] font-bold ${Number(s.sales_target)>0&&Number(s.sales)>=Number(s.sales_target)?"bg-emerald-500/20 text-emerald-300":"bg-white/5 text-white/50"}`}>{Number(s.sales_target)>0?t("admin.pr.target", { n: Math.round(Number(s.sales)/Number(s.sales_target)*100) }):t("admin.pr.noTarget")}</span></div>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><label className="text-[11px] text-white/50">{t("admin.pr.payType")}<select value={s.pay_type||"salary"} onChange={e=>setS({...s,pay_type:e.target.value})} className={inp+" w-full"}><option value="salary">{t("admin.pr.monthly")}</option><option value="hourly">{t("admin.pr.hourly")}</option></select></label><label className="text-[11px] text-white/50">{t("admin.pr.basicSalary")}<input type="number" step={moneyStep()} value={s.base_salary||0} onChange={e=>setS({...s,base_salary:e.target.value})} className={inp+" w-full"}/></label><label className="text-[11px] text-white/50">{t("admin.pr.hourlyRate")}<input type="number" step={moneyStep()} value={s.hourly_rate||0} onChange={e=>setS({...s,hourly_rate:e.target.value})} className={inp+" w-full"}/></label><label className="text-[11px] text-white/50">{t("admin.pr.salesTarget")}<input type="number" value={s.sales_target||0} onChange={e=>setS({...s,sales_target:e.target.value})} className={inp+" w-full"}/></label><label className="text-[11px] text-white/50">{t("admin.pr.commissionPct")}<input type="number" min={0} value={s.commission_rate||0} onChange={e=>setS({...s,commission_rate:e.target.value})} className={inp+" w-full"}/></label>
    <label className="text-[11px] text-white/50">{t("admin.pr.birthDate")}<input type="date" value={s.birth_date||""} onChange={e=>setS({...s,birth_date:e.target.value})} className={inp+" w-full"} style={{colorScheme:"dark"}}/></label>
    {rules?.scheme==="cpf"&&<label className="text-[11px] text-white/50">{t("admin.pr.residency")}<select value={s.residency||"citizen"} onChange={e=>setS({...s,residency:e.target.value})} className={inp+" w-full"}>{["citizen","pr1","pr2","foreigner"].map(k=><option key={k} value={k}>{t(`admin.pr.res.${k}`)}</option>)}</select></label>}
    <label className="text-[11px] text-white/50">{t("admin.pr.position")}<select value={s.position_id??""} onChange={e=>setS({...s,position_id:e.target.value?Number(e.target.value):null})} className={inp+" w-full"}><option value="">{t("admin.m.selectPosition")}</option>{(positions||[]).map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="flex items-end gap-2 pb-2 text-[11px] text-white/70"><input type="checkbox" checked={s.statutory_on!==false} onChange={e=>setS({...s,statutory_on:e.target.checked})}/>{t("admin.pr.statutoryOn")}</label>
    <label className="text-[11px] text-white/50">{t("admin.pr.kind")}<select value={s.staff_kind||"staff"} onChange={e=>setS({...s,staff_kind:e.target.value,needs_attendance:e.target.value==="guard"?false:true})} className={inp+" w-full"}><option value="staff">{t("admin.pr.kind.staff")}</option><option value="guard">{t("admin.pr.kind.guard")}</option></select></label>
    {s.staff_kind==="guard"&&<><label className="text-[11px] text-white/50">{t("admin.pr.shiftFrom")}<input type="time" value={s.shift_start||""} onChange={e=>setS({...s,shift_start:e.target.value})} className={inp+" w-full"} style={{colorScheme:"dark"}}/></label><label className="text-[11px] text-white/50">{t("admin.pr.shiftTo")}<input type="time" value={s.shift_end||""} onChange={e=>setS({...s,shift_end:e.target.value})} className={inp+" w-full"} style={{colorScheme:"dark"}}/></label><label className="flex items-end gap-2 pb-2 text-[11px] text-white/70"><input type="checkbox" checked={s.needs_attendance!==false} onChange={e=>setS({...s,needs_attendance:e.target.checked})}/>{t("admin.pr.needsAttendance")}</label></>}
    <label className="text-[11px] text-white/50">{t("admin.pr.deposit")}<input type="number" min={0} step={moneyStep()} value={s.deposit||0} onChange={e=>setS({...s,deposit:e.target.value})} className={inp+" w-full"}/></label>
    <label className="col-span-2 text-[11px] text-white/50">{t("admin.pr.depositNote")}<input value={s.deposit_note||""} maxLength={300} placeholder={t("admin.pr.depositNotePh")} onChange={e=>setS({...s,deposit_note:e.target.value})} className={inp+" w-full"}/></label>
    <label className="text-[11px] text-white/50">{t("admin.pr.bankName")}<input value={s.bank_name||""} maxLength={60} onChange={e=>setS({...s,bank_name:e.target.value,bank_dirty:true})} className={inp+" w-full"}/></label>
    <label className="text-[11px] text-white/50">{t("admin.pr.bankNo")}<input value={s.bank_account_number||""} maxLength={42} inputMode="text" onChange={e=>setS({...s,bank_account_number:e.target.value,bank_dirty:true})} className={inp+" w-full"}/></label>
    <label className="col-span-2 text-[11px] text-white/50">{t("admin.pr.bankHolder")}<input value={s.bank_account_holder||""} maxLength={80} onChange={e=>setS({...s,bank_account_holder:e.target.value,bank_dirty:true})} className={inp+" w-full"}/>{s.bank_updated_at&&!s.bank_dirty&&<span className="mt-1 block text-[10px] text-white/40">{t("admin.pr.bankUpdated",{d:new Date(s.bank_updated_at).toLocaleDateString(localeTag(language))})}</span>}</label>
    <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-2"><span className={`text-[11px] ${s.has_payslip?"font-bold text-emerald-300":"text-white/60"}`}>{s.has_payslip?t("admin.pr.paidDone",{month}):t("admin.pr.paidHint")}<b className="mt-0.5 block text-sm text-amber-200">{t("admin.pr.toPay",{v:money(Math.max(0,(c?.net??total)-deduction))})}</b><span className="block text-[10px] text-white/45">{t("admin.pr.toPayParts",{basic:money(basic),com:money(commission),ot:money(overtimePay),ded:money(deduction)})}</span></span><button type="button" onClick={payNow} disabled={total<=0} className="rounded-xl bg-emerald-500 px-5 py-2 text-sm font-bold text-black disabled:opacity-40">{t("admin.pr.paid")}</button></div></div>
  <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs"><span className="rounded-xl bg-white/5 p-2">{t("admin.pr.basic")}<br/><b>{money(basic)}</b></span><span className="rounded-xl bg-white/5 p-2">{t("admin.pr.commission")}<br/><b>{money(commission)}</b>{itemCommission>0&&<span className="block text-[10px] text-pink-200">{t("admin.pr.itemCommission",{amount:money(itemCommission),n:Number(s.itemCommissionCount)||0})}</span>}{tierCommission>0&&<span className="block text-[10px] text-sky-200">{t("admin.pr.tierCommission",{amount:money(tierCommission),n:(s.tierDays||[]).length})}</span>}</span><span className="rounded-xl bg-white/5 p-2">{t("admin.pr.overtime")}<br/><b>{money(overtimePay)}</b></span><span className="rounded-xl bg-amber-400/10 p-2 text-amber-200">{t("admin.pr.gross")}<br/><b>{money(total)}</b></span></div>
  <details open className="mt-2 rounded-xl border border-white/10 bg-black/20 p-2 text-xs"><summary className="cursor-pointer font-bold text-white/70">{t("admin.pr.comMade")} · {money(commission)}</summary><div className="mt-2 space-y-1"><div className="flex justify-between gap-2"><span>{t("admin.pr.comSales",{pct:Number(s.commission_rate)||0,sales:money(Number(s.sales)||0)})}</span><b>{money(roundMoney(Number(s.sales)*Number(s.commission_rate)/100))}</b></div><div className="flex justify-between gap-2"><span>{t("admin.pr.comItems",{n:Number(s.itemCommissionCount)||0})}</span><b>{money(itemCommission)}</b></div><div className="flex justify-between gap-2"><span>{t("admin.pr.comTiers",{n:(s.tierDays||[]).length})}</span><b>{money(tierCommission)}</b></div>{(s.tierDays||[]).map((d:any)=><div key={d.day} className="flex justify-between gap-2 pl-3 text-[11px] text-white/50"><span>{d.day} · {money(d.sales)} · {d.percent}%</span><span>{money(d.amount)}</span></div>)}<div className="flex justify-between gap-2 border-t border-white/10 pt-1 font-bold text-amber-200"><span>{t("admin.pr.comTotal")}</span><b>{money(commission)}</b></div><CommissionEditor userId={s.user_id} name={s.name} month={month} worked={workedCommission} edit={s.commissionEdit||null}/>{(s.commissionLines||[]).length>0&&<div className="mt-2 border-t border-white/10 pt-2"><p className="mb-1 font-bold text-white/60">{t("admin.pr.comLines")}</p>{(s.commissionLines as any[]).map((l:any)=><div key={l.id} className="flex items-center justify-between gap-2 py-0.5"><span className="min-w-0 truncate">{l.name} × {l.qty}{l.paid&&<span className="ml-1 text-[10px] text-emerald-300">{t("admin.pr.comPaidTag")}</span>}</span><b>{money(l.amount)}</b><button type="button" onClick={()=>{if(confirm(t(l.paid?"admin.pr.comRemoveAskPaid":"admin.pr.comRemoveAsk")))onRemoveCommission([l.id])}} className="rounded-lg bg-red-500/15 px-2 py-1 text-[11px] text-red-300">{t("admin.pr.comRemove")}</button></div>)}</div>}<button type="button" onClick={()=>{if(s.no_commission||confirm(t("admin.pr.noComAsk",{name:s.name})))onNoCommission(s)}} className={`mt-2 w-full rounded-lg py-1.5 text-[11px] font-bold ${s.no_commission?"bg-amber-400 text-black":"bg-white/10 text-white/70"}`}>{s.no_commission?t("admin.pr.noComOn"):t("admin.pr.noCom")}</button></div></details>
  {s.leave&&s.pay_type!=="hourly"&&<div className="mt-2 rounded-xl border border-white/10 bg-black/20 p-2 text-xs"><p className="font-bold text-white/70">{t("admin.pr.leaveTitle")}</p>{(s.leave.mcDays+s.leave.leaveDays+s.leave.absentDays)===0?<p className="text-white/40">{t("admin.pr.leaveNone")}</p>:<p className="text-white/70">{t("admin.pr.leaveCounts",{mc:s.leave.mcDays,leave:s.leave.leaveDays,absent:s.leave.absentDays})}</p>}{s.leave.isNoLeaveMonth&&<p className="text-red-300">{t("admin.pr.leaveNoMonth")}</p>}{s.leave.unpaidDays>0&&<p className="text-amber-200">{t("admin.pr.leaveUnpaid",{n:s.leave.unpaidDays,amount:money(s.leave.deduction),days:s.leave.payDays})}</p>}</div>}
  {s.bonus&&<ServiceBonusBox userId={s.user_id} bonus={s.bonus} onChange={onBonus}/>}{s.bonus&&Number(s.bonus.amount)>0&&<div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2 text-xs"><span className={s.bonusPaid?"font-bold text-emerald-300":"text-amber-200"}>{s.bonusPaid?t("admin.bonus.paidDone",{amount:money(s.bonusPaid.amount),date:new Date(s.bonusPaid.at).toLocaleDateString(localeTag(language))}):t("admin.bonus.dueOn",{amount:money(Number(s.bonus.amount)),date:s.bonusDue})}</span>{!s.bonusPaid&&<button type="button" onClick={()=>{if(confirm(periodText+t("admin.bonus.confirm",{amount:money(Number(s.bonus.amount)),name:s.name})))onPayBonus(s)}} className="rounded-xl bg-amber-400 px-4 py-2 font-bold text-black">{t("admin.bonus.paid")}</button>}</div>}
  {c&&c.lines.length>0&&<div className="mt-2 rounded-xl bg-white/5 p-2 text-xs"><div className="grid grid-cols-3 gap-1 text-[11px] text-white/45"><span>{c.age!=null?t("admin.pr.ageNow",{n:c.age}):t("admin.pr.noAge")}</span><span className="text-right">{t("admin.pr.st.eeShort")}</span><span className="text-right">{t("admin.pr.st.erShort")}</span></div>{c.lines.map(l=><div key={l.code} className="grid grid-cols-3 gap-1"><span>{lineName(t,l)}</span><span className="text-right text-red-300">{l.ee?`− ${money(l.ee)}`:"—"}</span><span className="text-right text-sky-300">{l.er?`+ ${money(l.er)}`:"—"}</span></div>)}</div>}
  {(s.charges||[]).length>0&&<div className="mt-2 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2 text-xs"><p className="font-bold text-amber-200">{t("admin.pr.charges")}</p>{(s.charges as any[]).map((x:any)=><div key={x.id} className="mt-1 flex items-center justify-between gap-2"><span className="min-w-0 truncate">{x.name} × {x.qty}{x.reason?<span className="text-white/45"> · {x.reason}</span>:null}</span><b>{money(x.amount)}</b><button type="button" onClick={()=>onWaiveCharge&&onWaiveCharge(x.id)} className="rounded-lg bg-white/10 px-2 py-1 text-[11px]">{t("admin.pr.chargesWaive")}</button></div>)}<button type="button" onClick={()=>setS({...s,deduction:roundMoney((Number(s.deduction)||0)+(s.charges as any[]).reduce((n:number,x:any)=>n+x.amount,0)),deduction_note:[s.deduction_note,t("admin.pr.chargesNote")].filter(Boolean).join(" · "),chargeIds:(s.charges as any[]).map((x:any)=>x.id)})} className="mt-2 w-full rounded-xl bg-amber-400 py-2 text-xs font-bold text-black">{t("admin.pr.chargesAdd")}</button></div>}
  <div className="mt-2 rounded-xl border border-sky-400/30 bg-sky-400/5 p-2 text-xs"><p className="font-bold text-sky-200">{t("admin.adv.title")}</p>{advances.map((x:any)=><div key={x.id} className="mt-1 flex items-center justify-between gap-2"><span className="min-w-0 truncate">{new Date(x.at).toLocaleDateString(localeTag(language))}{x.note?<span className="text-white/45"> · {x.note}</span>:null}</span><b>{money(x.amount)}</b><button type="button" onClick={()=>{if(confirm(t("admin.adv.cancelAsk")))onVoidAdvance(x.id)}} className="rounded-lg bg-white/10 px-2 py-1 text-[11px]">{t("admin.adv.cancel")}</button></div>)}{advanceOwed>0&&<><p className="mt-1 flex justify-between font-bold text-sky-200"><span>{t("admin.adv.owed")}</span><b>{money(advanceOwed)}</b></p><button type="button" onClick={()=>setS({...s,deduction:roundMoney((Number(s.deduction)||0)+advanceOwed),deduction_note:[s.deduction_note,t("admin.adv.note")].filter(Boolean).join(" · "),advanceIds:advances.map((x:any)=>x.id)})} className="mt-2 w-full rounded-xl bg-sky-400 py-2 text-xs font-bold text-black">{t("admin.adv.takeOff")}</button></>}<div className="mt-2 grid grid-cols-5 gap-2"><input type="number" min={0} step={moneyStep()} value={adv.amount} placeholder={t("admin.adv.amount")} onChange={e=>setAdv({...adv,amount:e.target.value})} className={inp+" col-span-2 w-full"}/><input value={adv.note} maxLength={200} placeholder={t("admin.adv.notePh")} onChange={e=>setAdv({...adv,note:e.target.value})} className={inp+" col-span-3 w-full"}/></div><button type="button" disabled={!(Number(adv.amount)>0)} onClick={()=>{if(confirm(t("admin.adv.giveAsk",{amount:money(Number(adv.amount)),name:s.name})))onGiveAdvance({userId:s.user_id,name:s.name,amount:Number(adv.amount),note:adv.note})}} className="mt-2 w-full rounded-xl bg-white/10 py-2 text-xs font-bold disabled:opacity-40">{t("admin.adv.give")}</button></div>
  <div className="mt-2 grid grid-cols-3 gap-2"><label className="text-[11px] text-white/50">{t("admin.pr.deduction")}<input type="number" min={0} step={moneyStep()} value={s.deduction||""} placeholder="0" onChange={e=>setS({...s,deduction:e.target.value})} className={inp+" w-full"}/></label><label className="col-span-2 text-[11px] text-white/50">{t("admin.pr.deductionNote")}<input value={s.deduction_note||""} maxLength={300} placeholder={t("admin.pr.deductionNotePh")} onChange={e=>setS({...s,deduction_note:e.target.value})} className={inp+" w-full"}/></label></div>
  {c&&<div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs"><span className="rounded-xl bg-red-500/10 p-2 text-red-200">{t("admin.pr.staffPays")}<br/><b>− {money(c.employee+deduction)}</b></span><span className="rounded-xl bg-emerald-500/15 p-2 text-emerald-200">{t("admin.pr.netPay")}<br/><b>{money(Math.max(0,c.net-deduction))}</b></span><span className="rounded-xl bg-sky-500/10 p-2 text-sky-200">{t("admin.pr.companyCost")}<br/><b>{money(c.cost)}</b></span></div>}
  <PayslipLink userId={s.user_id} name={s.name} month={month} has={!!s.has_payslip}/>{s.has_payslip&&<button type="button" onClick={()=>{if(confirm(periodText+t("admin.pr.undoAsk",{name:s.name})))onUndo(s)}} className="mt-2 w-full rounded-xl bg-red-500/15 py-2 text-xs font-bold text-red-300">{t("admin.pr.undo")}</button>}
  <div className="mt-3 grid grid-cols-2 gap-2"><button onClick={()=>onSave(v)} className="rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("admin.set.save")}</button><button onClick={payNow} disabled={total<=0} className="rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-black disabled:opacity-40">{t("admin.pr.recordPaid")}</button></div><button type="button" onClick={()=>{if(s.status==="resigned"||confirm(t("admin.pr.resignAsk",{name:s.name})))onResign(s)}} className={`mt-2 w-full rounded-xl py-2 text-xs font-bold ${s.status==="resigned"?"bg-white/10 text-white/80":"bg-red-500/15 text-red-300"}`}>{s.status==="resigned"?t("admin.pr.resignBack"):t("admin.pr.resign")}</button><StaffContractPanel userId={s.user_id} name={s.name} role={s.position_name}/></Card>}

const STOCK_PERIODS = ["today", "month", "all"] as const;
type StockPeriod = (typeof STOCK_PERIODS)[number];
const STOCK_OUT_COLUMNS = [{ key: "sold", colour: "text-emerald-300" }, { key: "damaged", colour: "text-red-300" }, { key: "removed", colour: "text-amber-300" }] as const;

function Inventory() {
  const { toast } = useToast();
  const role = useAdminRole();
  const { canEdit: canChange } = useProductRights();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/inventory"], queryFn: () => apiRequest("GET", "/api/reborn/admin/inventory").then((r) => r.json()) });
  const [period, setPeriod] = useState<StockPeriod>("all");
  const [dates, setDates] = useState({ from: "", to: "" });
  const movementQuery = dates.from ? `from=${dates.from}&to=${dates.to || dates.from}` : `period=${period}`;
  const { data: movement = {} } = useQuery<Record<string, { sold: number; damaged: number; removed: number; leftThen?: number }>>({ queryKey: ["/api/reborn/admin/inventory/movement", movementQuery], queryFn: () => apiRequest("GET", `/api/reborn/admin/inventory/movement?${movementQuery}`).then((r) => r.json()) });
  const allItems: any[] = (data?.items || []).map((i: any) => ({ ...i, sold: 0, damaged: 0, removed: 0, ...movement[i.id] }));
  const [industry, setIndustry] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const { data: products = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/products"], queryFn: () => apiRequest("GET", "/api/reborn/pos/products").then((r) => r.json()) });
  const toggleEditor = (id: number) => setOpenId((current) => (current === id ? null : id));
  const nameOfProduct = new Map(products.map((x) => [x.id, x.name]));
  const pieces = products.filter((x) => x.bundleItemId || x.packageKind === "uses");
  const pieceOf = (x: any): string => x.bundleItemId ? (nameOfProduct.get(x.bundleItemId) || "?") : parseIds(x.packageItemIds).map((id) => nameOfProduct.get(id)).filter(Boolean).join(", ");
  const renderEditor = (id: number) => { const product = products.find((p) => p.id === id); return product ? <ProductRow key={product.id} p={product} inventory /> : null; };
  const industries = useCompanyIndustries();
  const [query, setQuery] = useState("");
  const [stockKind, setStockKind] = useState<MenuKind | "">(""); // food, drinks or other: what the list shows and prints
  const byIndustry = industry ? allItems.filter((i) => deptHas(i.department, industry)) : allItems;
  const [onlyOut, setOnlyOut] = useState(false); // only the items that are out of stock (0 or less)
  const listed = stockListOf(byIndustry.filter((i) => matchesSearch(`${i.name} ${i.category} ${(i.suppliers || []).join(" ")}`, query)), stockKind);
  const outCount = listed.filter((i) => Number(i.stock) <= 0).length; // out of stock among what the industry / search / kind chips show
  const items = onlyOut ? listed.filter((i) => Number(i.stock) <= 0) : listed;
  const cats = Array.from(new Set(items.map((i) => i.category)));
  const totals = industry
    ? items.reduce((a, it) => ({ units: a.units + it.stock, cost: a.cost + it.stockValue, retail: a.retail + it.retailValue, low: a.low + (it.low ? 1 : 0) }), { units: 0, cost: 0, retail: 0, low: 0 })
    : (data?.totals || { units: 0, cost: 0, retail: 0, low: 0 });
  const printList = () => {
    const kindName = stockKind ? t(`ip.kind.${stockKind}`) : t("admin.c.all");
    const printed = printStockList(`${t("admin.inv.printTitle")} · ${kindName}`, items.map((i) => ({ category: i.category, name: i.name, stock: i.stock, cost: i.cost, value: i.stockValue })),
      { category: t("admin.prod.category"), item: t("admin.prod.item"), stock: t("admin.prod.stock"), cost: t("admin.inv.unitCost"), value: t("admin.inv.stockValue"), counted: t("admin.inv.counted"), total: t("admin.inv.printTotal") });
    if (!printed) toast({ title: t("admin.inv.printFail"), variant: "destructive" });
  };
  const exportCsv = () => {
    const rows = [[t("admin.prod.category"), t("admin.prod.item"), t("admin.inv.sold"), t("admin.inv.damaged"), t("admin.inv.removed"), t("admin.inv.left"), t("admin.inv.unitCost"), t("admin.inv.stockValue"), t("admin.inv.retailValue")], ...items.map((i) => [i.category, i.name, String(i.sold), String(i.damaged), String(i.removed), String(i.stock), String(i.cost), String(i.stockValue), String(i.retailValue)])];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `inventory-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3">
      {industries.length > 0 && <div className="flex items-center gap-2 flex-wrap"><span className="text-xs text-white/50">{t("admin.c.industry")}</span>{["", ...industries].map((d) => <button key={d || "all"} onClick={() => setIndustry(d)} className={`rounded-full px-3 py-1 text-xs ${industry === d ? "bg-amber-400 text-black font-bold" : "bg-white/5 text-white/60"}`}>{d ? indLabel(d) : t("admin.c.all")}</button>)}</div>}
      <p className="text-xs text-white/50">{t("admin.inv.readOnlyHint")}</p>
      {canChange && <ReceiptScan />}
      {role === "admin" && <SupplierReorderPanel />}
      {canChange && <MenuImageMaker />}
      {canChange && <HappyHourManager />}
      {canChange && <TopUpPackages />}
      {canChange && <CreditPackages />}
      {canChange && <StockOutReport />}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center"><p className="text-[11px] text-white/50">{t("admin.inv.units")}</p><p className="text-base font-extrabold">{(totals.units || 0).toLocaleString()}</p></div>
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3 text-center"><p className="text-[11px] text-white/50">{t("admin.inv.stockValue")}</p><p className="text-base font-extrabold text-amber-300">{money(totals.cost || 0)}</p></div>
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-3 text-center"><p className="text-[11px] text-white/50">{t("admin.inv.retailValue")}</p><p className="text-base font-extrabold text-emerald-300">{money(totals.retail || 0)}</p></div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-white/50">{t("admin.inv.show")}</span>
        {(["", "food", "drink", "other"] as const).map((kind) => <button key={kind || "all"} type="button" onClick={() => setStockKind(kind)} aria-pressed={stockKind === kind} className={`rounded-full px-3 py-1 text-xs ${stockKind === kind ? "bg-amber-400 text-black font-bold" : "bg-white/5 text-white/60"}`}>{kind ? t(`ip.kind.${kind}`) : t("admin.c.all")}</button>)}
        <button type="button" onClick={() => setOnlyOut(!onlyOut)} aria-pressed={onlyOut} className={`rounded-full px-3 py-1 text-xs ${onlyOut ? "bg-red-500 text-white font-bold" : "bg-red-500/10 text-red-200 border border-red-400/30"}`}>🚫 {t("admin.inv.outOfStock", { n: String(outCount) })}</button>
        <button type="button" onClick={printList} disabled={items.length === 0} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-black disabled:opacity-40">{t("admin.inv.print", { n: String(items.length) })}</button>
      </div>
      <div className="flex items-center gap-2">
        {(data?.totals?.low || 0) > 0 && <span className="inline-flex items-center gap-1 text-xs text-red-300 bg-red-500/10 border border-red-400/30 rounded-lg px-2.5 py-1.5"><AlertTriangle className="w-3.5 h-3.5" /> {t("admin.inv.lowItems", { n: data.totals.low })}</span>}
        <button onClick={exportCsv} className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-white/70 inline-flex items-center gap-1.5"><Download className="w-3.5 h-3.5" /> {t("admin.c.exportCsv")}</button>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-white/50">{t("admin.inv.period")}</span>
        {STOCK_PERIODS.map((key) => <button key={key} type="button" onClick={() => { setPeriod(key); setDates({ from: "", to: "" }); }} aria-pressed={!dates.from && period === key} className={`rounded-full px-3 py-1 text-xs ${!dates.from && period === key ? "bg-amber-400 text-black font-bold" : "bg-white/5 text-white/60"}`}>{t(`admin.inv.period.${key}`)}</button>)}
        {(["from", "to"] as const).map((edge) => <label key={edge} className="flex items-center gap-1 text-xs text-white/60">{t(`admin.inv.date.${edge}`)}
          <input type="date" value={dates[edge]} min={edge === "to" ? dates.from : undefined} onChange={(e) => setDates(edge === "from" ? { from: e.target.value, to: dates.to && dates.to >= e.target.value ? dates.to : e.target.value } : { from: dates.from || e.target.value, to: e.target.value })} className={inp} style={{ colorScheme: "dark" }} /></label>)}
      </div>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("admin.search.ph")} className={inp + " w-full"} />
      {/* Desktop: spreadsheet view */}
      {items.length > 0 && <div className="hidden lg:block"><InventoryTable canChange={canChange} items={items} money={money} openId={openId} onToggle={toggleEditor} renderEditor={renderEditor} /></div>}
      {/* Mobile / tablet: grouped cards */}
      <div className="lg:hidden space-y-3">
      {cats.map((cat) => (
        <Card key={cat}>
          <p className="sticky top-14 z-20 -mx-1 mb-2 bg-[#16102b] px-1 py-1.5 font-bold text-sm flex items-center gap-2"><Boxes className="w-4 h-4 text-amber-300" /> {cat}</p>
          {items.filter((i) => i.category === cat).map((it) => (
            <div key={it.id} className="py-3 border-b border-white/5 last:border-0 space-y-2.5">
              <div className="flex items-center gap-3">
                <ProductPicture id={it.id} name={it.name} imageUrl={it.imageUrl} sizeClass="w-12 h-12" roundedClass="rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold break-words leading-snug">{it.name}{it.low && <span className="ml-1.5 align-middle text-[10px] text-red-300 bg-red-500/15 rounded px-1.5 py-0.5">{t("admin.inv.low")}</span>}{it.posVisible === false && <span className="ml-1.5 align-middle text-[10px] text-amber-300 bg-amber-500/15 rounded px-1.5 py-0.5">{t("admin.inv.notInPos")}</span>}</p>
                  <p className="text-[11px] text-white/45 break-words">{t("admin.inv.costValue", { cost: money(it.cost), value: money(it.stockValue) })}{it.suppliers?.length ? ` · ${supplierLine(it)}` : ""}</p>
                </div>
                {canChange && <button type="button" onClick={() => toggleEditor(it.id)} aria-label={t("admin.c.edit")} className="w-10 h-10 shrink-0 rounded-lg bg-white/5 border border-white/10 text-white/70 flex items-center justify-center"><Pencil className="w-4 h-4" /></button>}
              </div>
              <p className="rounded-xl bg-black/20 px-3 py-2 text-sm">{t("admin.prod.stock")}: <b className="tabular-nums">{it.stock}</b>{it.unitsPerPack > 1 && (() => { const split = packBreakdown(it.stock, it.unitsPerPack); return split ? <span className="ml-2 text-[11px] text-white/60">{t("admin.pack.split", { packs: String(split.packs), loose: String(split.loose) })}</span> : null; })()}</p>
              <p className="px-3 text-xs text-white/60">{t("admin.inv.sold")}: <b className="text-emerald-300 tabular-nums">{it.sold}</b> · {t("admin.inv.damaged")}: <b className="text-red-300 tabular-nums">{it.damaged}</b> · {t("admin.inv.removed")}: <b className="text-amber-300 tabular-nums">{it.removed}</b>{it.leftThen !== undefined && <> · {t("admin.inv.leftThen", { n: it.leftThen })}</>}</p>
              {openId === it.id && renderEditor(it.id)}
            </div>
          ))}
        </Card>
      ))}
      </div>
      {items.length === 0 && <Empty text={t("admin.inv.empty")} />}
      {canChange && pieces.length > 0 && (
        <Card>
          <p className="mb-2 text-sm font-bold">{t("admin.ib.orphans")}</p>
          <div className="space-y-2">{pieces.map((piece) => (
            <div key={piece.id}>
              <PieceRow piece={piece} onChanged={() => { qc.invalidateQueries({ queryKey: ["/api/reborn/pos/products"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/inventory"] }); }} />
              <p className="px-1 pt-0.5 text-[11px] text-white/45">{t("admin.prod.stock")}: <b className="tabular-nums">{piece.stock ?? 0}</b> · {pieceOf(piece) || t("admin.ib.noItem")}</p>
            </div>
          ))}</div>
        </Card>
      )}
      {canChange && <HappyHourList />}
    </div>
  );
}

const inventorySortValue = (it: any, key: string): string | number => ({
  name: it.name || "", category: it.category || "", department: deptLabel(it.department), suppliers: (it.suppliers || []).join(", "), cost: Number(it.cost) || 0,
  stockValue: Number(it.stockValue) || 0, retailValue: Number(it.retailValue) || 0, stock: Number(it.stock) || 0,
  sold: Number(it.sold) || 0, damaged: Number(it.damaged) || 0, removed: Number(it.removed) || 0,
} as Record<string, string | number>)[key];

function InventoryTable({ canChange, items, money, openId, onToggle, renderEditor }: { canChange: boolean; items: any[]; money: (v: number) => string; openId: number | null; onToggle: (id: number) => void; renderEditor: (id: number) => React.ReactNode }) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<SortState>(null);
  const rows = sort ? sortRows(items, sort, inventorySortValue) : [...items].sort((a, b) => (a.category || "").localeCompare(b.category || "") || (a.name || "").localeCompare(b.name || ""));
  return (
    <Card>
      <div className="overflow-auto -mx-3 sm:mx-0 max-h-[calc(100vh-9rem)]">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-white/40 border-b border-white/10">
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="name" sort={sort} onSort={setSort}>{t("admin.prod.item")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="category" sort={sort} onSort={setSort}>{t("admin.prod.category")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="department" sort={sort} onSort={setSort}>{t("admin.inv.industry")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold" sortKey="suppliers" sort={sort} onSort={setSort}>{t("admin.inv.suppliers")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right" sortKey="cost" sort={sort} onSort={setSort}>{t("admin.inv.unitCost")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right" sortKey="stockValue" sort={sort} onSort={setSort}>{t("admin.inv.stockValue")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-right" sortKey="retailValue" sort={sort} onSort={setSort}>{t("admin.inv.retailValue")}</SortableTh>
              <SortableTh className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center min-w-[130px]" sortKey="stock" sort={sort} onSort={setSort}>{t("admin.inv.left")}</SortableTh>
              {STOCK_OUT_COLUMNS.map((column) => <SortableTh key={column.key} className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2 font-semibold text-center" sortKey={column.key} sort={sort} onSort={setSort}>{t(`admin.inv.${column.key}`)}</SortableTh>)}
              {canChange && <th className="sticky top-0 z-10 bg-[#16102b] shadow-[0_1px_0_rgba(255,255,255,0.12)] py-2 px-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((it) => (
              <Fragment key={it.id}>
              <tr className={`border-b border-white/5 hover:bg-white/[0.03] ${it.low ? "bg-red-500/5" : ""}`}>
                <td className="px-2 py-1.5"><div className="flex items-center gap-2"><ProductPicture id={it.id} name={it.name} imageUrl={it.imageUrl} sizeClass="w-9 h-9" roundedClass="rounded-lg" /><span className="font-medium">{it.name}</span>{it.low && <span className="text-[10px] text-red-300 bg-red-500/15 rounded px-1.5 py-0.5">{t("admin.inv.low")}</span>}{it.posVisible === false && <span className="text-[10px] text-amber-300 bg-amber-500/15 rounded px-1.5 py-0.5">{t("admin.inv.notInPos")}</span>}</div></td>
                <td className="px-2 py-1.5 text-white/60">{it.category}</td>
                <td className="px-2 py-1.5 text-white/60">{deptLabel(it.department) || "—"}</td>
                <td className="px-2 py-1.5 text-white/50 text-xs">{it.suppliers?.length ? supplierLine(it).split(" · ").map((part: string) => <span key={part} className="block">{part}</span>) : "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-white/70">{money(it.cost)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-amber-300">{money(it.stockValue)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-emerald-300">{money(it.retailValue)}</td>
                <td className="px-2 py-1.5 text-center font-extrabold tabular-nums">{it.stock}{it.leftThen !== undefined && <span className="block text-[11px] font-normal text-white/50">{t("admin.inv.leftThen", { n: it.leftThen })}</span>}</td>
                {STOCK_OUT_COLUMNS.map((column) => <td key={column.key} className={"px-2 py-1.5 text-center tabular-nums " + (it[column.key] ? column.colour : "text-white/30")}>{it[column.key]}</td>)}
              {canChange && <td className="px-2 py-1.5"><button type="button" onClick={() => onToggle(it.id)} aria-label={t("admin.c.edit")} title={t("admin.c.edit")} className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-white/70 inline-flex items-center justify-center"><Pencil className="w-4 h-4" /></button></td>}
              </tr>
              {openId === it.id && <tr><td colSpan={12} className="p-2">{renderEditor(it.id)}</td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function AdminBookings() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"upcoming" | "all">("upcoming");
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/admin/bookings"], queryFn: () => apiRequest("GET", "/api/reborn/admin/bookings").then((r) => r.json()), refetchInterval: 30000 });
  const inv = () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/bookings"] });
  const setStatus = useMutation({
    mutationFn: (v: { id: number; status: string; note?: string }) => apiRequest("POST", `/api/reborn/admin/bookings/${v.id}/status`, { status: v.status, note: v.note }).then((r) => r.json()),
    // Says whether the member's WhatsApp message went out, and why not when it didn't.
    onSuccess: (d: any) => {
      if (d?.whatsapp === "noPhone" || d?.whatsapp === "offline") toast({ title: t("admin.c.updated"), description: t(`admin.bk.wa.${d.whatsapp}`), variant: "destructive" });
      else toast({ title: t("admin.c.updated"), description: d?.whatsapp === "sending" ? t("admin.bk.wa.sending") : undefined });
      inv();
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const fmt = (iso: string) => new Date(iso).toLocaleString(localeTag(), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  const list = rows.filter((b) => (filter === "upcoming" ? b.upcoming && (b.status !== "cancelled" || b.lateArrivalOk) : true));
  const sColor: Record<string, string> = { confirmed: "text-emerald-300", seated: "text-sky-300", pending: "text-amber-300", scheduled: "text-blue-300", completed: "text-white/40", cancelled: "text-red-300", blocked: "text-orange-300" };
  return (
    <div className="space-y-3">
      <ManualBooking onDone={inv} />
      <BlockSlot onDone={inv} />
      <div className="flex gap-2">
        {(["upcoming", "all"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${filter === f ? "bg-amber-400 text-black" : "bg-white/5 text-white/60"}`}>{t("admin.bk.filter." + f)}</button>
        ))}
        <span className="ml-auto text-xs text-white/40 self-center">{t("admin.bk.items", { n: list.length })}</span>
      </div>
      <p className="text-[11px] text-white/40 px-1">{t("admin.bk.arrivedHint")}</p>
      {list.map((b) => (
        <div key={b.id} className="rounded-xl bg-white/5 border border-white/10 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{b.status === "blocked" ? "🚫 " : ""}{b.title}</p>
              {b.status !== "blocked" && <p className="text-[11px] text-white/50">{b.memberName}{b.memberPhone ? ` · ${b.memberPhone}` : ""}</p>}
              <p className="text-[11px] text-white/40 mt-0.5">📅 {fmt(b.appointmentDate)} · {t("admin.bk.hoursN", { n: Math.round((b.duration || 120) / 60) })} · {b.description}</p>
              {b.serviceAddress && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.serviceAddress)}`} target="_blank" rel="noopener noreferrer" className="inline-block text-[11px] text-sky-300 underline mt-0.5">{t("admin.bk.openMap")}</a>}
              {b.adminNote && <p className="text-[11px] text-amber-300/80 mt-0.5">📝 {b.adminNote}</p>}
            </div>
            <span className={`text-xs font-bold flex-shrink-0 ${sColor[b.status] || "text-white/50"}`}>{tv(t, "admin.st." + b.status, b.status)}</span>
          </div>
          {b.status === "blocked" ? (
            <button onClick={() => { if (confirm(t("admin.bk.unblockConfirm"))) setStatus.mutate({ id: b.id, status: "cancelled" }); }} className="mt-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white/10 text-white/70">{t("admin.bk.unblock")}</button>
          ) : b.lateArrivalOk ? (
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              <button onClick={() => setStatus.mutate({ id: b.id, status: "seated" })} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/40">{t("admin.bk.arrivedLate")}</button>
              <span className="text-[11px] text-white/40">{t("admin.bk.arrivedLateHint")}</span>
            </div>
          ) : b.status !== "cancelled" && b.status !== "completed" && (
            <div className="flex gap-2 mt-2">
              {b.status !== "confirmed" && b.status !== "seated" && <button onClick={() => setStatus.mutate({ id: b.id, status: "confirmed" })} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">{t("admin.c.confirm")}</button>}
              {b.status === "seated"
                ? <button onClick={() => { if (confirm(t("admin.bk.leftConfirm"))) setStatus.mutate({ id: b.id, status: "completed" }); }} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/40">{t("admin.bk.left")}</button>
                : <button onClick={() => setStatus.mutate({ id: b.id, status: "seated" })} className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${b.started ? "bg-sky-500/20 text-sky-200 border border-sky-400/40" : "bg-white/10 text-white/70"}`}>{t("admin.bk.arrived")}</button>}
              <button onClick={() => { const note = prompt(t("admin.bk.rejectPrompt"), "") ?? undefined; setStatus.mutate({ id: b.id, status: "cancelled", note }); }} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-500/15 text-red-200 border border-red-400/40">{t("admin.c.reject")}</button>
            </div>
          )}
        </div>
      ))}
      {list.length === 0 && <Empty text={t("admin.bk.empty")} />}
    </div>
  );
}

const BOTTLE_TYPES = ["beer", "wine", "whisky", "other"];
const PHOTO_BOTTLE_TYPES = ["wine", "whisky"]; // the level of what is left is shown on a photo

// Keep a bottle after the bill is already paid (the customer has not left yet and some is left over): member + what is left.
function AddKeptBottle() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [member, setMember] = useState<any>(null);
  const [f, setF] = useState({ type: "beer", name: "", quantity: 1, photoUrl: "", note: "" });
  const { data: matches = [] } = useQuery<any[]>({
    queryKey: ["/api/reborn/pos/members", search],
    queryFn: () => apiRequest("GET", `/api/reborn/pos/members?q=${encodeURIComponent(search)}`).then((r) => r.json()),
    enabled: isOpen && search.trim().length >= 1 && !member,
  });
  const needsPhoto = PHOTO_BOTTLE_TYPES.includes(f.type);
  const canSave = (!!member || search.trim() !== "") && f.name.trim() !== "" && f.quantity >= 1 && (!needsPhoto || !!f.photoUrl);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/pos/bottle-keep", { memberCode: member ? member.code || member.email || member.username || member.id : "", guestName: member ? undefined : search.trim(), ...f, note: ["After the bill", f.note].filter(Boolean).join(" · ") }).then(async (r) => { const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.message || "Failed"); return body; }),
    onSuccess: (d: any) => {
      toast({ title: d.message || t("admin.c.saved") });
      if (d.bottle && !printBottleSlip(d.bottle, savedReceiptMeta())) toast({ title: t("pos.bk.noPrinter") });
      setF({ type: "beer", name: "", quantity: 1, photoUrl: "", note: "" }); setMember(null); setSearch("");
      qc.invalidateQueries({ queryKey: ["/api/reborn/pos/bottle-keeps"] });
    },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 p-3">
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="min-h-0 p-0 text-left text-amber-300" style={{ fontSize: 14, fontWeight: 700 }}>🍾 {t("admin.bot.add")} {isOpen ? "▲" : "▼"}</button>
      {isOpen && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-white/45">{t("admin.bot.addHint")}</p>
          <div className="relative">
            <input value={member ? member.name : search} onChange={(e) => { setMember(null); setSearch(e.target.value); }} placeholder={t("admin.bot.who")} className={inp + " w-full"} />
            {!member && matches.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-white/15 bg-[#160f2a] p-1 shadow-2xl">
                {matches.map((m) => <button key={m.id} type="button" onClick={() => { setMember(m); setSearch(""); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10">{m.name}<span className="ml-2 text-xs text-white/40">{[m.username && `@${m.username}`, m.code || m.email].filter(Boolean).join(" · ")}</span></button>)}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, photoUrl: "" })} className={inp}>{BOTTLE_TYPES.map((type) => <option key={type} value={type}>{tv(t, "admin.bot.type." + type, type)}</option>)}</select>
            <input type="number" min={1} value={f.quantity} onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })} placeholder={t("admin.bot.qty")} className={inp} />
          </div>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("admin.bot.name")} className={inp + " w-full"} />
          {needsPhoto && <div><p className="mb-1 text-xs text-white/50">{t("admin.bot.photo")}</p><ImageUpload value={f.photoUrl} onChange={(photoUrl) => setF({ ...f, photoUrl })} label={t("admin.bot.upload")} /></div>}
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t("admin.bot.note")} className={inp + " w-full"} />
          <button type="button" onClick={() => save.mutate()} disabled={!canSave || save.isPending} className={btnSave + " disabled:opacity-40"}><Check className="w-4 h-4" /> {t("admin.bot.keepIt")}</button>
        </div>
      )}
    </div>
  );
}

function AdminBottles() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const { data } = useQuery<{ rows: any[]; totals: KeptBottleTotals }>({ queryKey: ["/api/reborn/pos/bottle-keeps", q], queryFn: () => apiRequest("GET", `/api/reborn/pos/bottle-keeps?totals=1${q ? "&q=" + encodeURIComponent(q) : ""}`).then((r) => r.json()) });
  const rows: any[] = data?.rows || [];
  const totals = data?.totals;
  const collect = useMutation({
    mutationFn: (v: { id: number; quantity: number }) => apiRequest("POST", `/api/reborn/pos/bottle-keeps/${v.id}/collect`, { quantity: v.quantity }).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message || t("admin.bot.redeemed") }); qc.invalidateQueries({ queryKey: ["/api/reborn/pos/bottle-keeps"] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  const kept = rows.filter((b) => b.status === "kept");
  const shownBottles = kept.reduce((sum, b) => sum + (Math.floor(Number(b.quantity) || 0)), 0);
  return (
    <div className="space-y-3">
      <AddKeptBottle />
      {totals && totals.total > 0 && (
        <div className="rounded-xl bg-white/5 border border-white/10 p-3">
          <p className="text-sm font-bold text-amber-200">🍾 {t("admin.bot.totalsTitle", { n: totals.total })}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {totals.byDrink.map((d) => (
              <span key={d.type + ":" + d.name} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs">
                <span className="break-words">{d.name}</span>
                <span className="text-white/40 capitalize">{tv(t, "admin.bot.type." + d.type, d.type)}</span>
                <b className="text-amber-200">× {d.quantity}</b>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-white/40">{t("admin.bot.totalsNote")}</p>
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.bot.search")} className={inp + " w-full"} />
      <p className="text-xs text-white/40 px-1">{q.trim() ? t("admin.bot.keptShown", { n: shownBottles, total: totals?.total ?? shownBottles }) : t("admin.bot.kept", { n: totals?.total ?? shownBottles })}</p>
      {kept.map((b) => (
        <div key={b.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/5 border border-white/10 p-3">
          {b.photoUrl ? <img src={b.photoUrl} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" /> : <span className="w-12 h-12 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0"><Wine className="w-5 h-5 text-amber-300" /></span>}
          <div className="min-w-[10rem] flex-1">
            <p className="text-sm font-semibold break-words">{b.name} <span className="text-white/40 text-xs capitalize">· {tv(t, "admin.bot.type." + b.type, b.type)}</span></p>
            <p className="mt-0.5"><span className="inline-block rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-200">{t("admin.bot.left", { n: b.quantity })}</span> <span className="text-[11px] text-white/40">{b.slipNo}</span></p>
            <p className="text-[11px] text-white/40 break-words">{b.memberName || "—"}{b.memberCode ? ` · ${b.memberCode}` : ""}{b.expiresAt ? ` · ${t("admin.bot.exp", { d: new Date(b.expiresAt).toLocaleDateString(localeTag()) })}` : ""}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2">
          <button onClick={() => { if (confirm(t("admin.bot.confirm", { name: b.name, member: b.memberName || t("admin.bot.customer") }))) collect.mutate({ id: b.id, quantity: 1 }); }} disabled={collect.isPending} className={btnSave + " flex-shrink-0"}><Check className="w-4 h-4" /> {t("admin.bot.redeem")}</button>
          {b.quantity > 1 && <button onClick={() => { if (confirm(t("admin.bot.confirm", { name: b.name, member: b.memberName || t("admin.bot.customer") }))) collect.mutate({ id: b.id, quantity: b.quantity }); }} disabled={collect.isPending} className={btnSave + " flex-shrink-0"}><Check className="w-4 h-4" /> {t("admin.bot.redeemAll", { n: b.quantity })}</button>}
          <button onClick={() => printBottleSlip(b, savedReceiptMeta())} className={btnSave + " flex-shrink-0"}>🧾 {t("pos.bk.print")}</button>
          <EditKeptBottle bottle={b} />
          </div>
        </div>
      ))}
      {kept.length === 0 && <Empty text={t("admin.bot.empty")} />}
      <BottleHistory q={q} />
    </div>
  );
}

const BOTTLE_ACTION_ICON: Record<string, string> = { store: "📥", collect: "✅", edit: "✏️" };

/** Every bottle kept, redeemed or corrected, newest first, with who did it and when. */
function BottleHistory({ q }: { q: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["/api/reborn/pos/bottle-history", q], enabled: open, queryFn: () => apiRequest("GET", `/api/reborn/pos/bottle-history${q ? "?q=" + encodeURIComponent(q) : ""}`).then((r) => r.json()) });
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
      <button type="button" onClick={() => setOpen(!open)} className="min-h-0 p-0 text-left text-cyan-200" style={{ fontSize: 13, fontWeight: 600 }}>🕘 {t("admin.bot.history")} {open ? "▲" : "▼"}</button>
      {open && (
        <div className="mt-2 space-y-1.5">
          {rows.map((r) => (
            <div key={r.id} className="flex gap-2 border-b border-white/5 pb-1.5 text-xs">
              <span>{BOTTLE_ACTION_ICON[r.action] || "•"}</span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-white/80">{r.description}</p>
                <p className="text-[11px] text-white/40">{new Date(r.at).toLocaleString(localeTag())} · {t("admin.bot.by", { name: r.by })}</p>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="text-xs text-white/40">{t("admin.bot.historyEmpty")}</p>}
        </div>
      )}
    </div>
  );
}

function ManualBooking({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/booking/info"], queryFn: () => apiRequest("GET", "/api/reborn/booking/info").then((r) => r.json()), enabled: open });
  const areas: any[] = data?.areas || [];
  const [memberCode, setMemberCode] = useState(""); const [areaId, setAreaId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState(""); const [table, setTable] = useState(""); const [party, setParty] = useState(2); const [hours, setHours] = useState(2);
  const [address, setAddress] = useState("");
  const area = areas.find((a) => a.id === areaId);
  const needAddress = area?.place === "customer";
  const { data: avail } = useQuery<any>({ queryKey: ["/api/reborn/booking/availability", areaId, date, "manual"], queryFn: () => apiRequest("GET", `/api/reborn/booking/availability?areaId=${encodeURIComponent(areaId)}&date=${date}`).then((r) => r.json()), enabled: open && !!areaId && !!date });
  const slots: any[] = avail?.slots || [];
  const book = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/bookings/manual", { memberCode, areaId, date, slot, table: table || undefined, address: needAddress ? address : undefined, partySize: party, hours }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { if (!ok) { toast({ title: t("admin.c.failed"), description: d.message, variant: "destructive" }); return; } toast({ title: d.message }); setSlot(""); setTable(""); onDone(); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (!open) return <button onClick={() => setOpen(true)} className={btn + " w-full justify-center"}><Plus className="w-4 h-4" /> {t("admin.bk.bookFor")}</button>;
  return (
    <Card>
      <div className="flex items-center justify-between mb-2"><h3 className="font-bold text-sm">{t("admin.bk.bookFor")}</h3><button onClick={() => setOpen(false)} className={btnSm}><X className="w-4 h-4" /></button></div>
      <div className="mb-2"><UserPicker value={memberCode} onChange={setMemberCode} placeholder={t("admin.bk.searchMember")} /></div>
      <select value={areaId} onChange={(e) => { setAreaId(e.target.value); setSlot(""); setTable(""); }} className={inp + " w-full mb-2"}>
        <option value="">{t("admin.bk.selectArea")}</option>
        {areas.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.level})</option>)}
      </select>
      {area && (<>
        <input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => { setDate(e.target.value); setSlot(""); }} className={inp + " w-full mb-2"} style={{ colorScheme: "dark" }} />
        {avail?.closed ? <p className="text-xs text-amber-300 mb-2">{t("admin.bk.closed")}</p> : (
          <select value={slot} onChange={(e) => setSlot(e.target.value)} className={inp + " w-full mb-2"}>
            <option value="">{t("admin.bk.startTime")}</option>
            {slots.map((s: any) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}
        {area.tables?.length > 0 && (
          <select value={table} onChange={(e) => setTable(e.target.value)} className={inp + " w-full mb-2"}>
            <option value="">{t("admin.bk.selectTable")}</option>
            {area.tables.map((t: string) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        {needAddress && <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} placeholder={t("admin.bk.customerAddress")} className={inp + " w-full mb-2"} />}
        <div className="flex gap-2 mb-2">
          <label className="text-[11px] text-white/50 flex-1">{t("admin.bk.party")}<input type="number" min={1} value={party} onChange={(e) => setParty(Number(e.target.value))} className={inp + " w-full"} /></label>
          <label className="text-[11px] text-white/50 flex-1">{t("admin.bk.hours")}<input type="number" min={2} max={8} value={hours} onChange={(e) => setHours(Number(e.target.value))} className={inp + " w-full"} /></label>
        </div>
        <button onClick={() => book.mutate()} disabled={!memberCode.trim() || !slot || (area.tables?.length > 0 && !table) || (needAddress && !address.trim()) || book.isPending} className={btn + " w-full justify-center disabled:opacity-50"}>{t("admin.bk.confirmBooking")}</button>
      </>)}
    </Card>
  );
}

function BlockSlot({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/booking/info"], queryFn: () => apiRequest("GET", "/api/reborn/booking/info").then((r) => r.json()), enabled: open });
  const areas: any[] = data?.areas || [];
  const [areaId, setAreaId] = useState(""); const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [slot, setSlot] = useState(""); const [table, setTable] = useState(""); const [reason, setReason] = useState("");
  const area = areas.find((a) => a.id === areaId);
  const { data: avail } = useQuery<any>({ queryKey: ["/api/reborn/booking/availability", areaId, date, "block"], queryFn: () => apiRequest("GET", `/api/reborn/booking/availability?areaId=${encodeURIComponent(areaId)}&date=${date}`).then((r) => r.json()), enabled: open && !!areaId && !!date });
  const slots: any[] = avail?.slots || [];
  const block = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/bookings/block", { areaId, date, slot, table: table || undefined, reason }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ ok, d }: any) => { if (!ok) { toast({ title: t("admin.c.failed"), description: d.message, variant: "destructive" }); return; } toast({ title: d.message }); setSlot(""); setTable(""); setReason(""); onDone(); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  if (!open) return <button onClick={() => setOpen(true)} className={btn + " w-full justify-center"}>🚫 {t("admin.bk.blockTitle")}</button>;
  return (
    <Card>
      <div className="flex items-center justify-between mb-2"><h3 className="font-bold text-sm">{t("admin.bk.blockTitle")}</h3><button onClick={() => setOpen(false)} className={btnSm}><X className="w-4 h-4" /></button></div>
      <select value={areaId} onChange={(e) => { setAreaId(e.target.value); setSlot(""); setTable(""); }} className={inp + " w-full mb-2"}>
        <option value="">{t("admin.bk.selectArea")}</option>
        {areas.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.level})</option>)}
      </select>
      {area && (<>
        <input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => { setDate(e.target.value); setSlot(""); }} className={inp + " w-full mb-2"} style={{ colorScheme: "dark" }} />
        <select value={slot} onChange={(e) => setSlot(e.target.value)} className={inp + " w-full mb-2"}>
          <option value="">{t("admin.bk.startTime")}</option>
          {slots.map((s: any) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {area.tables?.length > 0 && (
          <select value={table} onChange={(e) => setTable(e.target.value)} className={inp + " w-full mb-2"}>
            <option value="">{t("admin.bk.wholeArea")}</option>
            {area.tables.map((t: string) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("admin.bk.reasonOpt")} className={inp + " w-full mb-2"} />
        <button onClick={() => block.mutate()} disabled={!slot || block.isPending} className={btn + " w-full justify-center disabled:opacity-50"}>{t("admin.bk.blockSlot")}</button>
      </>)}
    </Card>
  );
}

// Each company connects its own WhatsApp Business number (Meta Cloud API). The access token
// is write-only: the server never sends it back, only whether one is saved.
function WhatsAppBusinessCard() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const CLOUD = "/api/reborn/admin/whatsapp/cloud";
  const { data } = useQuery<any>({ queryKey: [CLOUD], queryFn: () => apiRequest("GET", CLOUD).then((r) => r.json()) });
  const [phoneId, setPhoneId] = useState("");
  const [token, setToken] = useState("");
  const [adminNumber, setAdminNumber] = useState("");
  useEffect(() => { if (data) { setPhoneId(data.phoneId || ""); setAdminNumber(data.adminNumber || ""); } }, [data?.phoneId, data?.adminNumber]);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", CLOUD, { phoneId, token, adminNumber }).then((r) => r.json()),
    onSuccess: (d: any) => {
      setToken("");
      qc.invalidateQueries({ queryKey: [CLOUD] });
      qc.invalidateQueries({ queryKey: ["/api/reborn/admin/whatsapp/status"] });
      if (d?.test?.ok) toast({ title: t("admin.wa.ok", { number: d.test.number || d.test.name || "" }) });
      else toast({ title: d?.test?.error === "missing" ? t("admin.wa.missing") : t("admin.wa.fail"), description: d?.test?.error === "missing" ? undefined : d?.test?.error, variant: "destructive" });
    },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const copy = (value: string) => { navigator.clipboard?.writeText(value).then(() => toast({ title: t("admin.wa.copied") })).catch(() => {}); };
  const field = "mt-1 w-full rounded-lg bg-black/30 border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-emerald-400";
  return (
    <div className="rounded-2xl border bg-white/5 border-white/10 p-4">
      <p className="text-sm font-bold flex items-center gap-2"><MessageCircle className="w-4 h-4 text-emerald-300" /> {t("admin.wa.title")}</p>
      <p className="text-[11px] text-white/50 mt-1">{t("admin.wa.hint")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-[11px] text-white/60">{t("admin.wa.phoneId")}<input className={field} inputMode="numeric" value={phoneId} onChange={(e) => setPhoneId(e.target.value)} /></label>
        <label className="text-[11px] text-white/60">{t("admin.wa.token")}{data?.tokenSet ? ` (${t("admin.wa.tokenSaved")})` : ""}<input className={field} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
        <label className="text-[11px] text-white/60">{t("admin.wa.adminNumber")}<input className={field} inputMode="tel" placeholder="628…" value={adminNumber} onChange={(e) => setAdminNumber(e.target.value)} /></label>
      </div>
      {data && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-[11px] text-white/60">{t("admin.wa.webhook")}<input className={field + " cursor-pointer"} readOnly value={data.webhookUrl} onClick={() => copy(data.webhookUrl)} /></label>
          <label className="text-[11px] text-white/60">{t("admin.wa.verify")}<input className={field + " cursor-pointer"} readOnly value={data.verifyToken} onClick={() => copy(data.verifyToken)} /></label>
        </div>
      )}
      <p className="text-[11px] text-white/40 mt-2">{t("admin.wa.subscribe")}</p>
      <button onClick={() => save.mutate()} disabled={save.isPending} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-black inline-flex items-center gap-1.5 disabled:opacity-60">{t("admin.wa.save")}</button>
    </div>
  );
}

// Facebook Page (+ its linked Instagram account): Messenger and Instagram DMs get the same
// bot as WhatsApp, on the same webhook address. The Page token is write-only.
function MetaChatCard() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const META = "/api/reborn/admin/meta";
  const { data } = useQuery<any>({ queryKey: [META], queryFn: () => apiRequest("GET", META).then((r) => r.json()) });
  const [pageId, setPageId] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => { if (data) setPageId(data.pageId || ""); }, [data?.pageId]);
  const save = useMutation({
    mutationFn: () => apiRequest("POST", META, { pageId, token }).then((r) => r.json()),
    onSuccess: (d: any) => {
      setToken("");
      qc.invalidateQueries({ queryKey: [META] });
      if (d?.test?.ok) toast({ title: t("admin.meta.ok", { page: d.test.page || "", ig: d.test.instagram ? ` · Instagram @${d.test.instagram}` : "" }) });
      else toast({ title: d?.test?.error === "missing" ? t("admin.meta.missing") : t("admin.wa.fail"), description: d?.test?.error === "missing" ? undefined : d?.test?.error, variant: "destructive" });
    },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const copy = (value: string) => { navigator.clipboard?.writeText(value).then(() => toast({ title: t("admin.wa.copied") })).catch(() => {}); };
  const field = "mt-1 w-full rounded-lg bg-black/30 border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-sky-400";
  return (
    <div className="rounded-2xl border bg-white/5 border-white/10 p-4">
      <p className="text-sm font-bold flex items-center gap-2"><MessageCircle className="w-4 h-4 text-sky-300" /> {t("admin.meta.title")}{data?.tokenSet && <span className="text-[10px] font-bold text-black bg-sky-300 rounded px-1.5 py-0.5">{t("admin.meta.on")}</span>}</p>
      <p className="text-[11px] text-white/50 mt-1">{t("admin.meta.hint")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-[11px] text-white/60">{t("admin.meta.pageId")}<input className={field} inputMode="numeric" value={pageId} onChange={(e) => setPageId(e.target.value)} /></label>
        <label className="text-[11px] text-white/60">{t("admin.meta.token")}{data?.tokenSet ? ` (${t("admin.wa.tokenSaved")})` : ""}<input className={field} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
      </div>
      {data && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-[11px] text-white/60">{t("admin.meta.webhook")}<input className={field + " cursor-pointer"} readOnly value={data.webhookUrl} onClick={() => copy(data.webhookUrl)} /></label>
          <label className="text-[11px] text-white/60">{t("admin.wa.verify")}<input className={field + " cursor-pointer"} readOnly value={data.verifyToken} onClick={() => copy(data.verifyToken)} /></label>
        </div>
      )}
      <p className="text-[11px] text-white/40 mt-2">{t("admin.meta.subscribe")}</p>
      <button onClick={() => save.mutate()} disabled={save.isPending} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-400 text-black inline-flex items-center gap-1.5 disabled:opacity-60">{t("admin.wa.save")}</button>
    </div>
  );
}

// "Facebook" / "Instagram" / "Telegram" for those chats, else the phone number.
function chatWhere(phone: string): { label: string; social: boolean; net?: "fb" | "ig" | "tg" } {
  const m = /^(fb|ig|tg):/.exec(String(phone || ""));
  if (!m) return { label: `+${String(phone || "").replace(/\D/g, "")}`, social: false };
  const net = m[1] as "fb" | "ig" | "tg";
  return { label: net === "ig" ? "Instagram" : net === "tg" ? "Telegram" : "Facebook", social: true, net };
}

// The platform's one Meta app (App ID + App Secret), kept here instead of on the server. Only the
// platform owner's admin gets an answer from the server; for any other company the card stays hidden.
function MetaAppCard() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const URL_ = "/api/reborn/admin/meta-app";
  const { data } = useQuery<any>({ queryKey: [URL_], retry: false, queryFn: () => apiRequest("GET", URL_).then((r) => r.json()) });
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const save = useMutation({
    mutationFn: () => apiRequest("POST", URL_, { appId, appSecret }).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.ma.saved") }); setAppSecret(""); qc.invalidateQueries({ queryKey: [URL_] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/meta"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: String(x.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  if (!data) return null;
  const input = "mt-1 w-full rounded-lg bg-black/30 border border-white/15 px-3 py-2 text-sm text-white";
  return (
    <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4">
      <p className="text-sm font-bold">{t("admin.ma.title")}</p>
      <p className="text-[11px] text-white/55 mt-1">{t("admin.ma.hint")}</p>
      <label className="block mt-3 text-xs text-white/60">App ID<input className={input} inputMode="numeric" value={appId} placeholder={data.appId || ""} onChange={(e) => setAppId(e.target.value)} /></label>
      <label className="block mt-2 text-xs text-white/60">App Secret<input className={input} type="password" autoComplete="off" value={appSecret} placeholder={data.hasSecret ? t("admin.ma.secretSet") : ""} onChange={(e) => setAppSecret(e.target.value)} /></label>
      <button onClick={() => save.mutate()} disabled={save.isPending || (!appId && !appSecret)} className="mt-3 px-4 py-2 rounded-xl bg-sky-400 text-black text-sm font-bold disabled:opacity-40">{t("admin.ma.save")}</button>
      <p className="text-[11px] mt-2 text-white/55">{data.ready ? t("admin.ma.ready") : t("admin.ma.notReady")}</p>
    </div>
  );
}

// "Connect with Meta": one Facebook login finds and saves the Page (Messenger), its Instagram
// and the WhatsApp Business number, and links them to the bot (server/metaConnect.ts).
function ConnectMetaCard() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const META = "/api/reborn/admin/meta";
  const { data } = useQuery<any>({ queryKey: [META], queryFn: () => apiRequest("GET", META).then((r) => r.json()) });
  const info = data?.connect;
  const [pageId, setPageId] = useState("");
  const [phoneId, setPhoneId] = useState("");
  // Back from the Facebook window: ?meta=ok | pick | error (&why=…).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const result = q.get("meta");
    if (!result) return;
    if (result === "ok") toast({ title: t("admin.mc.done") });
    else if (result === "pick") toast({ title: t("admin.mc.pickToast") });
    else { const why = q.get("why") || ""; toast({ title: t("admin.mc.failed"), description: ["expired", "cancelled", "noAssets"].includes(why) ? t(`admin.mc.why.${why}`) : why || undefined, variant: "destructive" }); }
    q.delete("meta"); q.delete("why");
    window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
  }, []);
  useEffect(() => { if (info?.pending) { setPageId(info.pending.pages[0]?.id || ""); setPhoneId(info.pending.numbers[0]?.id || ""); } }, [!!info?.pending]);
  const connect = useMutation({
    mutationFn: () => apiRequest("POST", `${META}/connect`, {}).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { window.location.href = d.url; },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: String(x.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const pick = useMutation({
    mutationFn: () => apiRequest("POST", `${META}/pick`, { pageId, phoneId }).then((r) => r.json()),
    onSuccess: (d: any) => { toast({ title: d.message }); qc.invalidateQueries({ queryKey: [META] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/whatsapp/cloud"] }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/whatsapp/status"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  if (!info) return null;
  const select = "mt-1 w-full rounded-lg bg-black/30 border border-white/15 px-3 py-2 text-sm text-white";
  const row = (ok: boolean, label: string, value: string) => (
    <p className="text-xs"><span className={ok ? "text-emerald-300" : "text-white/35"}>{ok ? "✓" : "○"}</span> {label}: <b className={ok ? "text-white" : "text-white/40"}>{ok ? value : t("admin.mc.notYet")}</b></p>
  );
  return (
    <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4">
      <p className="text-sm font-bold flex items-center gap-2"><MessageCircle className="w-4 h-4 text-sky-300" /> {t("admin.mc.title")}</p>
      <p className="text-[11px] text-white/55 mt-1">{t("admin.mc.hint")}</p>
      <div className="mt-2 space-y-0.5">
        {row(!!info.pageName, "Messenger", info.pageName)}
        {row(!!info.igUsername, "Instagram", `@${info.igUsername}`)}
        {row(!!info.waNumber, "WhatsApp", info.waNumber)}
      </div>
      {info.waTokenExpires && <p className="text-[11px] text-amber-300 mt-1">{t("admin.mc.expires", { d: new Date(info.waTokenExpires).toLocaleDateString(localeTag()) })}</p>}
      {info.pending && (
        <div className="mt-3 rounded-xl bg-black/25 p-3">
          <p className="text-xs font-bold">{t("admin.mc.pickTitle")}</p>
          {info.pending.pages.length > 0 && <label className="mt-2 block text-[11px] text-white/60">{t("admin.mc.page")}<select className={select} value={pageId} onChange={(e) => setPageId(e.target.value)}>{info.pending.pages.map((p: any) => <option key={p.id} value={p.id}>{p.name}{p.instagram ? ` · @${p.instagram}` : ""}</option>)}<option value="">{t("admin.mc.none")}</option></select></label>}
          {info.pending.numbers.length > 0 && <label className="mt-2 block text-[11px] text-white/60">{t("admin.mc.number")}<select className={select} value={phoneId} onChange={(e) => setPhoneId(e.target.value)}>{info.pending.numbers.map((n: any) => <option key={n.id} value={n.id}>{n.display}{n.name ? ` · ${n.name}` : ""}</option>)}<option value="">{t("admin.mc.none")}</option></select></label>}
          <button onClick={() => pick.mutate()} disabled={pick.isPending} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-black disabled:opacity-60">{t("admin.mc.use")}</button>
        </div>
      )}
      {info.oauth
        ? <button onClick={() => connect.mutate()} disabled={connect.isPending} className="mt-3 px-4 py-2 rounded-lg text-sm font-bold bg-[#1877F2] text-white inline-flex items-center gap-2 disabled:opacity-60">f &nbsp;{info.pageName || info.waNumber ? t("admin.mc.reconnect") : t("admin.mc.button")}</button>
        : <p className="text-[11px] text-amber-300/90 mt-3">{t("admin.mc.notSetUp")}</p>}
    </div>
  );
}

// Telegram: the admin makes a bot with @BotFather and pastes its token once — it links itself.
// Customers scan the bot's QR to start chatting.
function TelegramCard() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const TG = "/api/reborn/admin/telegram";
  const { data } = useQuery<any>({ queryKey: [TG], queryFn: () => apiRequest("GET", TG).then((r) => r.json()) });
  const [token, setToken] = useState("");
  const save = useMutation({
    mutationFn: (value: string) => apiRequest("POST", TG, { token: value }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.message); return d; }),
    onSuccess: (d: any) => { setToken(""); toast({ title: d.message }); qc.setQueryData([TG], d); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: String(x.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }),
  });
  const field = "mt-1 w-full rounded-lg bg-black/30 border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-sky-400";
  return (
    <div className={`rounded-2xl border p-4 ${data?.connected ? "bg-sky-500/10 border-sky-400/30" : "bg-white/5 border-white/10"}`}>
      <p className="text-sm font-bold flex items-center gap-2"><Send className="w-4 h-4 text-sky-300" /> {t("admin.tg.title")}</p>
      {data?.connected ? (
        <div className="mt-2 text-center">
          <p className="text-sm text-sky-200 font-semibold">{t("admin.tg.linked", { u: data.username })}</p>
          <p className="text-[11px] text-white/55 mt-1">{t("admin.tg.scanHint")}</p>
          {data.qr && <img src={data.qr} alt="Telegram QR" className="mx-auto mt-2 rounded-xl bg-white p-2" style={{ width: 200, height: 200 }} />}
          <a href={data.link} target="_blank" rel="noreferrer" className="mt-2 block text-xs font-bold text-sky-300 break-all">{data.link}</a>
          <button onClick={() => { if (confirm(t("admin.tg.unlinkConfirm"))) save.mutate(""); }} disabled={save.isPending} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500/15 border border-red-400/40 text-red-200">{t("admin.tg.unlink")}</button>
        </div>
      ) : (
        <div className="mt-2">
          <ol className="text-[11px] text-white/60 list-decimal pl-4 space-y-0.5">
            <li>{t("admin.tg.step1")} <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="font-bold text-sky-300">@BotFather</a></li>
            <li>{t("admin.tg.step2")}</li>
            <li>{t("admin.tg.step3")}</li>
          </ol>
          <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="mt-2 inline-flex px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-500/20 text-sky-200">{t("admin.tg.open")}</a>
          <label className="mt-3 block text-[11px] text-white/60">{t("admin.tg.token")}<input className={field} type="password" autoComplete="off" placeholder="123456789:AA…" value={token} onChange={(e) => setToken(e.target.value)} /></label>
          <button onClick={() => save.mutate(token)} disabled={save.isPending || !token.trim()} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-400 text-black disabled:opacity-50">{save.isPending ? t("admin.tg.linking") : t("admin.tg.link")}</button>
        </div>
      )}
    </div>
  );
}

function Crm() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["/api/reborn/admin/crm"], queryFn: () => apiRequest("GET", "/api/reborn/admin/crm").then((r) => r.json()) });
  const { data: wa } = useQuery<any>({
    queryKey: ["/api/reborn/admin/whatsapp/status"],
    queryFn: () => apiRequest("GET", "/api/reborn/admin/whatsapp/status").then((r) => r.json()),
    refetchInterval: (q: any) => { const s = q?.state?.data?.web?.status; return (s === "qr" || s === "connecting") ? 3000 : false; },
  });
  const webStatus = wa?.web?.status || "idle";
  const connect = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/whatsapp/web/connect", {}).then((r) => r.json()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/reborn/admin/whatsapp/status"] }),
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const logout = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/whatsapp/web/logout", {}).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.crm.unlinked") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/whatsapp/status"] }); },
  });
  const runReminders = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reborn/admin/whatsapp/run-reminders", {}).then((r) => r.json()),
    onSuccess: (d: any) => toast({ title: d.configured ? t("admin.crm.remSent") : t("admin.crm.remRun"), description: t("admin.crm.remDesc", { b: d.bottles, c: d.comeback, f: d.feedback, p: d.packages ?? 0 }) }),
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const { data: autoReply } = useQuery<{ on: boolean }>({ queryKey: ["/api/reborn/admin/crm/auto-reply"], queryFn: () => apiRequest("GET", "/api/reborn/admin/crm/auto-reply").then((r) => r.json()) });
  const setAutoReply = useMutation({
    mutationFn: (on: boolean) => apiRequest("PUT", "/api/reborn/admin/crm/auto-reply", { on }).then((r) => r.json()),
    onSuccess: (d: { on: boolean }) => { toast({ title: d.on ? t("admin.crm.autoOnToast") : t("admin.crm.autoOffToast") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/crm/auto-reply"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const autoReplyOn = autoReply?.on !== false;
  const contacts: any[] = data?.contacts || [];
  const [openId, setOpenId] = useState<number | null>(null);
  const openContact = contacts.find((c) => c.id === openId) || null;
  const stageColor: Record<string, string> = { new: "text-white/50", await_lang: "text-amber-300", await_name: "text-amber-300", await_email: "text-amber-300", await_phone: "text-amber-300", await_code: "text-amber-300", active: "text-emerald-300", member: "text-emerald-300" };
  const { data: meta } = useQuery<any>({ queryKey: ["/api/reborn/admin/meta"], queryFn: () => apiRequest("GET", "/api/reborn/admin/meta").then((r) => r.json()) });
  const { data: tg } = useQuery<any>({ queryKey: ["/api/reborn/admin/telegram"], queryFn: () => apiRequest("GET", "/api/reborn/admin/telegram").then((r) => r.json()) });
  const live = webStatus === "connected" || wa?.configured;
  // The QR-linked number belongs to the platform's own company; other companies use Meta only.
  const { data: cloud } = useQuery<any>({ queryKey: ["/api/reborn/admin/whatsapp/cloud"], queryFn: () => apiRequest("GET", "/api/reborn/admin/whatsapp/cloud").then((r) => r.json()) });
  return (
    <div className="space-y-3">
      <MetaAppCard />
      <ConnectMetaCard />
      <TelegramCard />
      <details className="rounded-2xl border border-white/10 bg-white/5 p-3">
        <summary className="text-xs font-semibold text-white/60 cursor-pointer">{t("admin.mc.manual")}</summary>
        <div className="mt-3 space-y-3">
          <WhatsAppBusinessCard />
          <MetaChatCard />
        </div>
      </details>
      {/* QR login — link an existing WhatsApp number */}
      <div hidden={cloud?.qrLinkAvailable === false} className={`rounded-2xl border p-4 ${webStatus === "connected" ? "bg-emerald-500/10 border-emerald-400/30" : "bg-white/5 border-white/10"}`}>
        <p className="text-sm font-bold flex items-center gap-2"><MessageCircle className="w-4 h-4 text-emerald-300" /> {t("admin.crm.connectTitle")}</p>
        {webStatus === "connected" ? (
          <div className="mt-2">
            <p className="text-sm text-emerald-300 font-semibold">{t("admin.crm.linked")}{wa?.web?.number ? ` · +${wa.web.number}` : ""}</p>
            <p className="text-[11px] text-white/50 mt-1">{t("admin.crm.linkedHint")}</p>
            <button onClick={() => { if (confirm(t("admin.crm.unlinkConfirm"))) logout.mutate(); }} disabled={logout.isPending} className="mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500/15 border border-red-400/40 text-red-200">{t("admin.crm.unlink")}</button>
          </div>
        ) : webStatus === "qr" && wa?.web?.qr ? (
          <div className="mt-3 text-center">
            <p className="text-[11px] text-white/60 mb-2">{t("admin.crm.scanHow")}</p>
            <img src={wa.web.qr} alt={t("admin.crm.qrAlt")} className="mx-auto rounded-xl bg-white p-2" style={{ width: 240, height: 240 }} />
            <p className="text-[11px] text-white/40 mt-2">{t("admin.crm.waiting")}</p>
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-[11px] text-white/50">{t("admin.crm.linkHint")}</p>
            <p className="text-[11px] text-amber-300/90 mt-1">{t("admin.crm.warn")}</p>
            <button onClick={() => connect.mutate()} disabled={connect.isPending} className="mt-2 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-black inline-flex items-center gap-1.5">{connect.isPending || webStatus === "connecting" ? t("admin.crm.starting") : t("admin.crm.showQr")}</button>
          </div>
        )}
      </div>

      <div className={`rounded-2xl border p-3 ${live ? "bg-emerald-500/10 border-emerald-400/30" : "bg-amber-500/10 border-amber-400/30"}`}>
        <p className="text-sm font-bold flex items-center gap-2"><MessageCircle className="w-4 h-4" /> {t("admin.crm.botStatus", { s: live ? t("admin.crm.active") : t("admin.crm.inactive") })}</p>
        <p className="text-[11px] text-white/50 mt-1">{live ? t("admin.crm.liveHint") : t("admin.crm.offHint")}</p>
        <button onClick={() => runReminders.mutate()} disabled={runReminders.isPending} className="mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 inline-flex items-center gap-1.5"><Send className="w-3.5 h-3.5" /> {t("admin.crm.runNow")}</button>
      </div>
      <div className={`rounded-2xl border p-3 ${autoReplyOn ? "bg-emerald-500/10 border-emerald-400/30" : "bg-red-500/10 border-red-400/30"}`}>
        <p className="text-sm font-bold">🤖 {t("admin.crm.autoTitle", { s: autoReplyOn ? t("admin.crm.active") : t("admin.crm.autoStopped") })}</p>
        <p className="text-[11px] text-white/50 mt-1">{autoReplyOn ? t("admin.crm.autoOnHint") : t("admin.crm.autoOffHint")}</p>
        <button onClick={() => setAutoReply.mutate(!autoReplyOn)} disabled={setAutoReply.isPending} className={`mt-2 px-3 py-1.5 rounded-lg text-xs font-bold ${autoReplyOn ? "bg-red-500 text-white" : "bg-emerald-500 text-black"}`}>{autoReplyOn ? t("admin.crm.autoTurnOff") : t("admin.crm.autoTurnOn")}</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3 text-center"><p className="text-[11px] text-white/50">{t("admin.crm.contacts")}</p><p className="text-base font-extrabold">{data?.count || 0}</p></div>
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-3 text-center"><p className="text-[11px] text-white/50">{t("admin.ov.members")}</p><p className="text-base font-extrabold text-emerald-300">{data?.stages?.member || 0}</p></div>
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3 text-center"><p className="text-[11px] text-white/50">{t("admin.crm.inProgress")}</p><p className="text-base font-extrabold text-amber-300">{(data?.stages?.await_name || 0) + (data?.stages?.await_email || 0) + (data?.stages?.await_phone || 0) + (data?.stages?.await_code || 0)}</p></div>
      </div>
      <p className="text-xs text-white/40 px-1 pt-1">{t("admin.crm.tapHint")}</p>
      {contacts.map((c) => (
        <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full flex items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-left hover:bg-white/10">
          <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-black font-bold" style={{ background: "linear-gradient(135deg,#c9a84c,#a855f7)" }}>{(c.name || c.phone || "?").slice(0, 1).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold truncate">{c.name || t("admin.crm.unknown")} <span className={`text-[11px] ${stageColor[c.stage] || "text-white/40"}`}>· {tv(t, "admin.stage." + c.stage, c.stage)}</span>{c.botPaused && <span className="ml-1.5 text-[10px] font-bold text-black bg-amber-300 rounded px-1.5 py-0.5 align-middle">🙋 {t("admin.crm.botPaused")}</span>}</span>
            <span className="block text-[11px] text-white/40 truncate">{chatWhere(c.phone).social ? <b className="text-sky-300">{chatWhere(c.phone).label}</b> : c.phone}{c.email ? ` · ${c.email}` : ""}{c.lastVisitAt ? ` · ${t("admin.crm.visit", { d: new Date(c.lastVisitAt).toLocaleDateString(localeTag()) })}` : ""}</span>
          </span>
          <MessageCircle className="w-4 h-4 text-emerald-300 flex-shrink-0" />
        </button>
      ))}
      {contacts.length === 0 && <Empty text={t("admin.crm.empty")} />}

      {openContact && <CrmChat contact={openContact} connected={chatWhere(openContact.phone).net === "tg" ? !!tg?.connected : chatWhere(openContact.phone).social ? !!meta?.tokenSet : webStatus === "connected" || !!wa?.configured} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function CrmChat({ contact, connected, onClose }: { contact: any; connected: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ name: contact.name || "", email: contact.email || "", lang: contact.lang || "en", notes: contact.notes || "" });
  const msgsKey = ["/api/reborn/admin/crm", contact.id, "messages"];
  const { data: msgs = [] } = useQuery<any[]>({
    queryKey: msgsKey,
    queryFn: () => apiRequest("GET", `/api/reborn/admin/crm/${contact.id}/messages`).then((r) => r.json()),
    refetchInterval: 4000,
  });
  // Open on the newest message, and follow new ones — unless the admin scrolled up to read older messages.
  const listRef = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  const lastMsgId = msgs.length ? msgs[msgs.length - 1].id : null;
  useEffect(() => {
    const box = listRef.current;
    if (box && stickToEnd.current) box.scrollTop = box.scrollHeight;
  }, [lastMsgId, editing]);
  const send = useMutation({
    mutationFn: () => apiRequest("POST", `/api/reborn/admin/crm/${contact.id}/send`, { text }).then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    onSuccess: ({ d }: any) => { setText(""); stickToEnd.current = true; qc.invalidateQueries({ queryKey: msgsKey }); if (d?.message && d.message !== "Sent") toast({ title: d.message }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const saveEdit = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/reborn/admin/crm/${contact.id}`, f).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.c.saved") }); setEditing(false); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/crm"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const [paused, setPaused] = useState(!!contact.botPaused);
  const toggleBot = useMutation({
    mutationFn: (botPaused: boolean) => apiRequest("PATCH", `/api/reborn/admin/crm/${contact.id}`, { botPaused }).then((r) => r.json()),
    onSuccess: (row: any) => { setPaused(!!row.botPaused); toast({ title: row.botPaused ? t("admin.crm.pausedToast") : t("admin.crm.resumedToast") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/crm"] }); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  const del = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/reborn/admin/crm/${contact.id}`, {}).then((r) => r.json()),
    onSuccess: () => { toast({ title: t("admin.crm.deleted") }); qc.invalidateQueries({ queryKey: ["/api/reborn/admin/crm"] }); onClose(); },
    onError: (x: any) => toast({ title: t("admin.c.failed"), description: x.message, variant: "destructive" }),
  });
  // Portal to <body>: inside the page a transformed / animated parent turns "fixed" into "relative to the page",
  // which left the chat below the screen on a phone.
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6 text-white" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="relative w-full max-w-lg bg-[#160f2a] border border-white/10 rounded-t-3xl sm:rounded-3xl flex flex-col" style={{ maxHeight: "88dvh" }} onClick={(e) => e.stopPropagation()}>
        {/* header */}
        <div className="flex items-center gap-2 p-3 border-b border-white/10">
          <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-black font-bold" style={{ background: "linear-gradient(135deg,#c9a84c,#a855f7)" }}>{(contact.name || contact.phone || "?").slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold truncate">{contact.name || t("admin.crm.unknown")}</p>
            <p className="text-[11px] text-white/40 truncate">{chatWhere(contact.phone).label} · {tv(t, "admin.stage." + contact.stage, contact.stage)} · {contact.lang?.toUpperCase()}</p>
          </div>
          <button onClick={() => setEditing((v) => !v)} className={btnSm} title={t("admin.c.edit")}><Pencil className="w-4 h-4 text-white/70" /></button>
          <button onClick={() => { if (confirm(t("admin.crm.delConfirm", { name: contact.name || contact.phone }))) del.mutate(); }} className={btnSm} title={t("admin.c.delete")}><Trash2 className="w-4 h-4 text-red-300" /></button>
          <button onClick={onClose} className={btnSm} title={t("admin.c.close")}><X className="w-4 h-4 text-white/70" /></button>
        </div>

        {/* Bot on/off for this number (paused = handed to staff) */}
        <div className={`flex items-center gap-2 px-3 py-2 border-b border-white/10 text-xs ${paused ? "bg-amber-400/10" : ""}`}>
          <span className="flex-1 text-white/70">{paused ? `🙋 ${t("admin.crm.pausedHint")}` : `🤖 ${t("admin.crm.botOnHint")}`}</span>
          <button onClick={() => toggleBot.mutate(!paused)} disabled={toggleBot.isPending} className={`px-2.5 py-1 rounded-lg font-bold ${paused ? "bg-emerald-500 text-black" : "bg-white/10 text-white/80"}`}>{paused ? t("admin.crm.resumeBot") : t("admin.crm.pauseBot")}</button>
        </div>

        {editing && (
          <div className="p-3 border-b border-white/10 space-y-2 bg-black/20">
            <div className="grid grid-cols-2 gap-2">
              <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("admin.c.name")} className={inp} />
              <select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value })} className={inp}><option value="en">English</option><option value="zh">中文</option><option value="id">Bahasa</option></select>
            </div>
            <input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder={t("admin.c.email")} className={inp + " w-full"} />
            <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder={t("admin.crm.notes")} className={inp + " w-full"} />
            <button onClick={() => saveEdit.mutate()} disabled={saveEdit.isPending} className={btnSave}><Check className="w-4 h-4" /> {t("admin.crm.saveProfile")}</button>
          </div>
        )}

        {/* messages */}
        <div ref={listRef} onScroll={(e) => { const b = e.currentTarget; stickToEnd.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }} className="flex-1 overflow-y-auto p-3 space-y-2" style={{ minHeight: 200 }}>
          {msgs.length === 0 && <p className="text-center text-xs text-white/40 py-8">{t("admin.crm.noMsgs")}</p>}
          {msgs.map((m) => (
            <div key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm ${m.direction === "out" ? "bg-emerald-600/80 text-white rounded-br-sm" : "bg-white/10 text-white rounded-bl-sm"}`}>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className="text-[9px] opacity-50 mt-0.5">{m.viaBot ? t("admin.crm.bot") : ""}{new Date(m.createdAt).toLocaleString(localeTag())}</p>
              </div>
            </div>
          ))}
        </div>

        {/* composer */}
        <div className="p-3 border-t border-white/10">
          {!connected && <p className="text-[11px] text-amber-300 mb-1.5">{t("admin.crm.notLinked")}</p>}
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (text.trim()) send.mutate(); } }} rows={1} placeholder={t("admin.crm.typeMsg")} className={inp + " flex-1 resize-none"} style={{ maxHeight: 120 }} />
            <button onClick={() => text.trim() && send.mutate()} disabled={send.isPending || !text.trim()} className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 text-black disabled:opacity-40" style={{ background: "#25D366" }}><Send className="w-5 h-5" /></button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// apply gold gradient to primary buttons via style since Tailwind class can't hold gradient var here
// (btn uses text-black; background set inline where used would be ideal, but keep simple)
