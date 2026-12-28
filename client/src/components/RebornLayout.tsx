import { OrderClaim } from "@/components/OrderClaim";
import { forgetOfflineData, prepareOfflinePos, useIsOffline } from "@/lib/offline-sales";
import { PasswordInput } from "@/components/PasswordInput";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { installUiClicks } from "@/lib/sfx";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { ServiceCallAlert } from "@/components/ServiceCallAlert";
import { ReadyItemsAlert } from "@/components/ReadyItemsAlert";
import { NewOrderAlert } from "@/components/NewOrderAlert";
import { AlarmEnableBar } from "@/components/AlarmEnableBar";
import { LevelUpWatcher } from "@/components/LevelRing";
import { LoginRewardWatcher } from "@/components/DailyCheckin";
import { useTenantBrand } from "@/hooks/useTenantBrand";
import { applyAppSkin } from "@/lib/appSkin";
import { useTranslation } from "@/lib/i18n";
import { apiRequest } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { useFeatureState, featureForPath } from "@/lib/features";
import { currentFestival } from "@/lib/festival-themes";
import { FestivalParticles, FestivalLights } from "@/components/FestivalDecor";
import { VenueScanner, useVenueCheckIn } from "@/components/VenueScan";
import { ClaimCard, claimCodeOf } from "@/components/ClaimScan";
import {
  Home, PawPrint, Disc3, Headphones, X, Gift, Coins,
  Calendar, Trophy, Users, User, Music, Mic2, LogOut, Sparkles, MessageCircle,
  Utensils, Star, Megaphone, Camera,
} from "lucide-react";

// Pages that wear the gaming skin (.gx in index.css), with their accent colour.
const GX_ACCENT: Record<string, string> = {
  "/chat": "#22d3ee", "/profile": "#a855f7", "/order": "#f97316", "/loyalty-program": "#f3c14b",
  "/my-referral": "#22c55e", "/bookings": "#8b5cf6", "/songs": "#ec4899", "/pos": "#14b8a6",
  "/spin": "#f59e0b", "/bottles": "#e11d48", "/support": "#60a5fa", "/reborn-admin": "#f3c14b", "staff-feedback": "#fb7185", "/table-six": "#f59e0b",
};

interface NavItem { label: string; tkey: string; icon: ReactNode; path: string; }

const MAIN_NAV: NavItem[] = [
  { label: "Home", tkey: "nav.home", icon: <Home className="w-5 h-5" />, path: "/" },
  { label: "Pet", tkey: "nav.pet", icon: <PawPrint className="w-5 h-5" />, path: "/pet" },
  { label: "KOS", tkey: "nav.kos", icon: <Mic2 className="w-5 h-5" />, path: "/kos" },
  { label: "Chat", tkey: "nav.chat", icon: <MessageCircle className="w-5 h-5" />, path: "/chat" },
  { label: "Profile", tkey: "nav.profile", icon: <User className="w-5 h-5" />, path: "/profile" },
];

// All features live on the home page grid; this list is still exported for reference.
export const MENU_ITEMS: NavItem[] = [
  { label: "Pet Care", tkey: "nav.petCare", icon: <PawPrint className="w-5 h-5" />, path: "/pet" },
  { label: "Puzzles & Eggs", tkey: "pz.tile", icon: <Gift className="w-5 h-5" />, path: "/puzzle" },
  { label: "Spin & Win", tkey: "nav.spin", icon: <Disc3 className="w-5 h-5" />, path: "/spin" },
  { label: "My Prizes", tkey: "nav.myPrizes", icon: <Gift className="w-5 h-5" />, path: "/spin?tab=prizes" },
  { label: "Order to Table", tkey: "nav.order", icon: <Utensils className="w-5 h-5" />, path: "/order" },
  { label: "Bookings", tkey: "nav.bookings", icon: <Calendar className="w-5 h-5" />, path: "/bookings" },
  { label: "Events", tkey: "nav.events", icon: <Megaphone className="w-5 h-5" />, path: "/events" },
  { label: "Buddy Table", tkey: "nav.tableSix", icon: <Users className="w-5 h-5" />, path: "/table-six" },
  { label: "Loyalty Program", tkey: "nav.loyalty", icon: <Trophy className="w-5 h-5" />, path: "/loyalty-program" },
  { label: "Kings of Singers", tkey: "nav.kingsOfSingers", icon: <Mic2 className="w-5 h-5" />, path: "/kos" },
  { label: "Song Request", tkey: "nav.songRequest", icon: <Music className="w-5 h-5" />, path: "/songs" },
  { label: "Referrals", tkey: "nav.referrals", icon: <Users className="w-5 h-5" />, path: "/my-referral" },
  { label: "Support & FAQ", tkey: "nav.support", icon: <Headphones className="w-5 h-5" />, path: "/support" },
  { label: "Staff Feedback", tkey: "nav.staffFeedback", icon: <Star className="w-5 h-5" />, path: "/staff-feedback" },
  { label: "Profile", tkey: "nav.profile", icon: <User className="w-5 h-5" />, path: "/profile" },
];

function ForcePasswordChange() {
  const { t } = useTranslation();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    setErr("");
    if (pw.length < 6) { setErr(t("hm.pw.min6")); return; }
    if (pw !== pw2) { setErr(t("hm.pw.mismatch")); return; }
    setBusy(true);
    try {
      const r = await apiRequest("POST", "/api/reborn/profile", { newPassword: pw });
      if (!r.ok) { const d = await r.json().catch(() => ({})); setErr(d.message || t("hm.common.failed")); setBusy(false); return; }
      window.location.reload();
    } catch (e: any) { setErr(e?.message || t("hm.common.failed")); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-black/85 backdrop-blur-sm" />
      <div className="relative w-full max-w-sm bg-[#160f2a] border border-white/10 rounded-3xl p-6">
        <h3 className="text-lg font-extrabold mb-1">{t("hm.pw.setNew")}</h3>
        <p className="text-sm text-white/50 mb-4">{t("hm.pw.setNewDesc")}</p>
        {/* Eye button shows/hides what they type */}
        <div className="mb-2"><PasswordInput value={pw} onChange={setPw} placeholder={t("hm.pw.new")} className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60" /></div>
        <div className="mb-2"><PasswordInput value={pw2} onChange={setPw2} placeholder={t("hm.pw.confirmNew")} className="w-full px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-sm focus:outline-none focus:border-amber-400/60" /></div>
        {err && <p className="text-xs text-red-300 mb-2">{err}</p>}
        <button onClick={submit} disabled={busy} className="w-full py-3 rounded-xl font-bold text-black disabled:opacity-50" style={{ background: "linear-gradient(90deg,#c9a84c,#f0d787)" }}>{busy ? t("hm.common.saving") : t("hm.pw.saveContinue")}</button>
      </div>
    </div>
  );
}

// Pull-to-refresh: drag down from the very top to reload (works in the app WebView + browser).
function PullToRefresh() {
  const [disp, setDisp] = useState(0);
  const pull = useRef(0); const start = useRef<number | null>(null); const busy = useRef(false);
  useEffect(() => {
    const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;
    const onStart = (e: TouchEvent) => { start.current = atTop() ? e.touches[0].clientY : null; pull.current = 0; };
    const onMove = (e: TouchEvent) => {
      if (start.current == null || busy.current || !atTop()) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy > 0) { pull.current = Math.min(90, dy * 0.5); setDisp(pull.current); }
    };
    const onEnd = () => {
      if (pull.current > 60) { busy.current = true; setDisp(70); window.location.reload(); }
      else { pull.current = 0; setDisp(0); }
      start.current = null;
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => { window.removeEventListener("touchstart", onStart); window.removeEventListener("touchmove", onMove); window.removeEventListener("touchend", onEnd); };
  }, []);
  if (disp <= 0) return null;
  return (
    <div style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 60, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
      <div style={{ marginTop: Math.max(6, disp - 34), transform: `rotate(${disp * 4}deg)` }} className="w-9 h-9 rounded-full bg-black/70 border border-white/20 flex items-center justify-center text-lg">{disp > 60 ? "🔄" : "⬇️"}</div>
    </div>
  );
}

// Camera button in the top bar of every page: scan the table QR without scrolling down to a card.
// A claim-later QR (staff hand the item over) opens its card instead of a check-in.
function HeaderScan() {
  const { t } = useTranslation();
  const [scanning, setScanning] = useState(false);
  const [claimCode, setClaimCode] = useState("");
  const checkIn = useVenueCheckIn();
  const onDetect = (scanned: string) => {
    setScanning(false);
    const claim = claimCodeOf(scanned);
    if (claim) setClaimCode(claim); else checkIn(scanned);
  };
  return (
    <>
      <button type="button" onClick={() => setScanning(true)} aria-label={t("vn.kos.scanTableQr")} title={t("vn.kos.scanTableQr")} className="w-9 h-9 flex items-center justify-center rounded-full border border-amber-400/40 bg-amber-400/10 p-0">
        <Camera className="w-4 h-4 text-amber-300" />
      </button>
      {scanning && <VenueScanner onClose={() => setScanning(false)} onDetect={onDetect} />}
      {claimCode && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-auto bg-black/90 p-4 text-white">
          <ClaimCard code={claimCode} onDone={() => setClaimCode("")} />
        </div>, document.body)}
    </>
  );
}

export function RebornLayout({ children, title, active, wide, hideNav }: { children: ReactNode; title?: string; active?: string; wide?: boolean; hideNav?: boolean }) {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useTranslation();
  const brand = useTenantBrand();
  const brandLook = JSON.stringify(brand.look);
  useEffect(() => { if (!brand.isLoading) applyAppSkin(brand.skin, brand.palette, brand.look); }, [brand.isLoading, brand.skin, brand.palette, brandLook]);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const isOffline = useIsOffline();
  useEffect(() => { if (user) void prepareOfflinePos(); }, [user]);
  const tokens = (user as any)?.tokens ?? 0;
  // Switched-off features leave the dock; while the list loads they show faded and can't be tapped.
  const { off: featuresOff, loaded: featuresLoaded } = useFeatureState();
  const navItems = MAIN_NAV.filter((it) => !featuresLoaded || !featuresOff.has(featureForPath(it.path) || ""));
  const gx = active ? GX_ACCENT[active] : undefined;
  const festival = currentFestival();

  const logout = async () => {
    try { await apiRequest("POST", "/api/auth/logout"); } catch {}
    forgetOfflineData();
    window.location.href = "/";
  };
  const go = (p: string) => navigate(p);
  useEffect(() => { installUiClicks(); }, []); // a soft tick on every button tap
  // Red count badges on the dock: unread chats, unopened gifts, pet needs.
  const { data: badges } = useQuery<{ chat: number; kos: number; pet: number }>({
    queryKey: ["/api/reborn/badges"],
    queryFn: () => apiRequest("GET", "/api/reborn/badges").then((r) => r.json()),
    enabled: !!user && !hideNav, refetchInterval: 15000, refetchOnWindowFocus: true,
  });
  const badgeFor = (path: string) => (path === "/chat" ? badges?.chat : path === "/kos" ? badges?.kos : path === "/pet" ? badges?.pet : 0) || 0;

  return (
    <div className={`rwg-app min-h-screen text-white ${festival ? "fest" : ""}`} style={{ background: "radial-gradient(120% 100% at 50% 0%, #1a1030 0%, #0a0714 60%)", ...(festival ? { ["--fa" as string]: festival.theme.accent, ["--fb" as string]: festival.theme.accent2 } : {}) }}>
      <PullToRefresh />
      {festival && <FestivalParticles theme={festival.theme} />}
      <ServiceCallAlert />
      <OrderClaim />
      <AlarmEnableBar />
      <NewOrderAlert />
      <ReadyItemsAlert />
      <LevelUpWatcher userId={(user as any)?.id} />
      <LoginRewardWatcher userId={(user as any)?.id} />
      {/* Top bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-white/10 backdrop-blur-md" style={{ background: "rgba(10,7,20,0.75)" }}>
        <button onClick={() => go("/")} className="flex min-w-0 items-center gap-2 text-left font-extrabold tracking-widest text-sm">
          {brand.logoUrl
            ? <img src={brand.logoUrl} alt="" className="w-7 h-7 rounded-xl object-cover" />
            : <span className="w-7 h-7 rounded-xl flex items-center justify-center" style={{ background: brand.primary ? `linear-gradient(135deg,${brand.primary},${brand.accent || brand.primary})` : "linear-gradient(135deg,#c9a84c,#a855f7)" }}>
                <Sparkles className="w-4 h-4" />
              </span>}
          {title || brand.appName || "REBORN WAVE"}
        </button>
        <div className="flex flex-shrink-0 items-center gap-1.5 sm:gap-2">
          {!featuresOff.has("kos") && <HeaderScan />}
          <div className="rwg-token-chip flex items-center gap-1.5 px-3 py-1.5 rounded-full border">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-amber-300">{tokens}</span>
          </div>
          <button onClick={() => setConfirmLogout(true)} aria-label={t("nav.logout")} className="rwg-logout">
            <LogOut className="w-4 h-4" />
            <span>{t("nav.logout")}</span>
          </button>
        </div>
        {festival && <FestivalLights theme={festival.theme} />}
      </header>

      {/* Content */}
      {isOffline && active !== "/pos" && <div role="status" className="mx-auto max-w-2xl px-4 pt-3"><p className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-100">📴 {t("net.offlineNotice")}</p></div>}
      <main key={active || title || "page"} style={gx ? { ["--gx" as any]: gx } : undefined} className={`rwg-enter ${gx ? "gx" : ""} ${wide ? "max-w-[1400px]" : "max-w-2xl"} mx-auto px-4 pt-4 ${hideNav ? "pb-6" : "pb-28"}`}>{children}</main>

      {/* Bottom nav — hidden while inside a live game so you can't tap out by accident */}
      {!hideNav && (
        <nav className="rwg-dock fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md">
          <div className="max-w-2xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}>
            {navItems.map((it) => {
              const isActive = active === it.path || active === it.label.toLowerCase();
              return (
                <button key={it.path} onClick={() => go(it.path)} disabled={!featuresLoaded && !!featureForPath(it.path)} className={`rwg-nav-item ${isActive ? "is-active" : ""} disabled:opacity-40`}>
                  <span className="rwg-nav-ic">{it.icon}</span>
                  {badgeFor(it.path) > 0 && <span className="rwg-nav-badge" aria-label={t("nav.badge", { n: badgeFor(it.path) })}>{badgeFor(it.path) > 99 ? "99+" : badgeFor(it.path)}</span>}
                  <span className="rwg-nav-lbl">{t(it.tkey)}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {(user as any)?.mustChangePassword && <ForcePasswordChange />}

      {/* Logout confirm */}
      {confirmLogout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6" onClick={() => setConfirmLogout(false)}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
          <div className="relative w-full max-w-xs bg-[#160f2a] border border-white/10 rounded-3xl p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <span className="w-12 h-12 rounded-full bg-red-500/15 border border-red-400/30 flex items-center justify-center mx-auto mb-3"><LogOut className="w-5 h-5 text-red-300" /></span>
            <h3 className="text-lg font-extrabold mb-1">{t("hm.layout.logoutTitle")}</h3>
            <p className="text-sm text-white/50 mb-5">{t("logout.confirm")}</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmLogout(false)} className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/70 text-sm font-semibold">{t("common.cancel")}</button>
              <button onClick={logout} className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-bold flex items-center justify-center gap-1.5"><LogOut className="w-4 h-4" /> {t("nav.logout")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
