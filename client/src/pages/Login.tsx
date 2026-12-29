import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";
import { Mail, User, Lock, Eye, EyeOff, AlertCircle, Phone, Calendar, Users, Sparkles, ArrowLeft, CheckCircle, Crown, Star, Zap, Gift } from "lucide-react";
import { useTranslation, getCurrentLanguage, translate } from "@/lib/i18n";
import { LanguageSelector } from "@/components/LanguageSelector";
import { AddToHomeScreen } from "@/components/AddToHomeScreen";
import rwgLogo from "@assets/rwg-logo.png";
import { useTenantBrand, rememberedTenantSlug, FLAGSHIP_TENANT_SLUG } from "@/hooks/useTenantBrand";
import { applyAppSkin } from "@/lib/appSkin";

/* ─── Validation schemas (messages are i18n keys, translated where shown) ─── */
// Log in with an email, or with the phone number for accounts made without email.
// A request that never reached the server (no internet, the server or venue PC is off) says so in plain words instead of the browser's "Failed to fetch".
async function reachServer(input: string, init: RequestInit): Promise<Response> {
  try { return await fetch(input, init); } catch { throw new Error(translate("srv.err.offline")); }
}
const isPhoneLogin = (v: string) => !v.includes("@") && v.replace(/\D/g, "").length >= 8 && /^[\d\s()+.-]+$/.test(v);
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().refine((v) => isPhoneLogin(v) || z.string().email().safeParse(v).success, "ac.login.v.emailOrPhone"),
  password: z.string().min(6, "ac.login.v.passwordMin"),
  rememberMe: z.boolean().optional(),
});

const registerSchema = z.object({
  // Optional: without an email the member logs in with their phone number.
  email: z.string().trim().toLowerCase().email("ac.login.v.email").or(z.literal("")),
  username: z.string().min(3, "ac.login.v.usernameMin").max(20, "ac.login.v.usernameMax"),
  password: z.string().min(6, "ac.login.v.passwordMin"),
  firstName: z.string().min(1, "ac.login.v.firstName"),
  lastName: z.string().min(1, "ac.login.v.lastName"),
  countryCode: z.string().min(1, "ac.login.v.countryCode"),
  phoneNumber: z.string().min(7, "ac.login.v.phone"),
  dateOfBirth: z.string().min(1, "ac.login.v.dob"),
  gender: z.string().refine((val) => val === "male" || val === "female", {
    message: "ac.login.v.gender",
  }),
  referralCode: z.string().optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("ac.login.v.email"),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, "ac.login.v.token"),
  newPassword: z.string().min(6, "ac.login.v.passwordMin"),
  confirmPassword: z.string().min(6, "ac.login.v.confirmPw"),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: "ac.login.v.pwMismatch",
  path: ["confirmPassword"],
});

type LoginFormData = z.infer<typeof loginSchema>;
type RegisterFormData = z.infer<typeof registerSchema>;
type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;
type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

/* ─── Small helper components ─── */
function FieldError({ msg }: { msg?: string }) {
  const { t } = useTranslation();
  if (!msg) return null;
  return (
    <p className="text-xs text-red-400 flex items-center gap-1 mt-1.5">
      <AlertCircle className="w-3 h-3 flex-shrink-0" />
      {msg.startsWith("ac.") ? t(msg) : msg}
    </p>
  );
}

function FormField({
  label,
  icon: Icon,
  rightSlot,
  error,
  children,
}: {
  label: string;
  icon?: React.ElementType;
  rightSlot?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="text-amber-200/70 text-xs font-semibold uppercase tracking-wider mb-2 block">{label}</label>
      <div className={`relative ${Icon ? "auth-has-icon" : ""}`}>
        {Icon && <Icon className="auth-field-icon absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" />}
        <div>{children}</div>
        {rightSlot && <div className="absolute right-3 top-1/2 -translate-y-1/2">{rightSlot}</div>}
      </div>
      <FieldError msg={error} />
    </div>
  );
}

/* ─── Register benefit pills ─── */
const REGISTER_PERKS = [
  { icon: Crown, label: "ac.login.perk.membership" },
  { icon: Gift, label: "ac.login.perk.blindbox" },
  { icon: Zap, label: "ac.login.perk.ktv" },
  { icon: Star, label: "ac.login.perk.referral" },
];

/* ═══════════════════════════════════════
   Main Login Component
═══════════════════════════════════════ */
export default function Login() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<"login" | "register" | "forgot" | "reset">(
    () => (new URLSearchParams(window.location.search).get("tab") === "register" ? "register" : "login"),
  );
  // Another business's app (white-label) signs in under its own name and logo, not Reborn's.
  const brand = useTenantBrand();
  const enteredSlug = rememberedTenantSlug();
  const isWhiteLabel = brand.isLoading ? !!enteredSlug && enteredSlug !== FLAGSHIP_TENANT_SLUG : brand.isWhiteLabel;
  const brandName = isWhiteLabel ? brand.appName : "Reborn Wave Group";
  const brandLook = JSON.stringify(brand.look);
  useEffect(() => { if (!brand.isLoading) applyAppSkin(brand.skin, brand.palette, brand.look); }, [brand.isLoading, brand.skin, brand.palette, brandLook]);
  // ?next=/kos?table=V1&k=… — the member scanned a table QR before logging in.
  const nextPath = new URLSearchParams(window.location.search).get("next") || "";
  const scannedTable = (() => { try { return new URL(nextPath, window.location.origin).searchParams.get("table") || ""; } catch { return ""; } })();
  const scannedKey = (() => { try { return new URL(nextPath, window.location.origin).searchParams.get("k") || ""; } catch { return ""; } })();
  const isPhoneBrowser = /Android|iPhone|iPad/i.test(navigator.userAgent) && !(window as any).__REBORN_NATIVE_APP__ && !/RebornWaveGroupApp/i.test(navigator.userAgent);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState("");
  const [emailStatus, setEmailStatus] = useState<any>(null);
  const [referralCodeFromUrl, setReferralCodeFromUrl] = useState("");
  const { toast } = useToast();

  /* Shared class snippets */
  const inputBase =
    "rwg-input w-full h-11 rounded-xl text-sm text-white placeholder:text-white/25 border-0 focus-visible:ring-0 focus-visible:ring-offset-0";
  const selectBase =
    "rwg-select h-11 rounded-xl text-sm text-amber-100 px-3 border-0 cursor-pointer";
  const eyeBtn =
    "text-amber-400/40 hover:text-amber-300 transition-colors";
  const submitBtn =
    "w-full h-12 bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-black font-bold rounded-xl border-0 shadow-lg shadow-amber-900/40 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-amber-700/50 mt-2 text-sm tracking-wide";

  /* ─── Forms ─── */
  const loginForm = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", rememberMe: false },
  });

  const registerForm = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: "", username: "", password: "",
      firstName: "", lastName: "",
      countryCode: "+62", phoneNumber: "",
      dateOfBirth: "", gender: "male", referralCode: "",
    },
  });

  const forgotPasswordForm = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const resetPasswordForm = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token: "", newPassword: "", confirmPassword: "" },
  });

  /* Auto-fill referral code from URL */
  useEffect(() => {
    const rememberedEmail = window.localStorage.getItem("reborn.rememberedEmail");
    const rememberedPassword = window.localStorage.getItem("reborn.rememberedPassword");
    if (rememberedEmail) {
      loginForm.setValue("email", rememberedEmail);
      loginForm.setValue("rememberMe", true);
    }
    if (rememberedPassword) {
      loginForm.setValue("password", rememberedPassword);
      loginForm.setValue("rememberMe", true);
    }

    const currentURL = window.location.href;
    const urlParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.substring(1));
    const resetToken = urlParams.get("token") || hashParams.get("token");
    if (resetToken) {
      resetPasswordForm.setValue("token", resetToken);
      setResetEmailSent(true);
      setActiveTab("reset");
      return;
    }
    let refCode = urlParams.get("ref") || hashParams.get("ref");
    if (!refCode) {
      const refMatch = currentURL.match(/[?&]ref=([^&]+)/);
      if (refMatch) refCode = decodeURIComponent(refMatch[1]);
    }
    if (refCode) {
      setReferralCodeFromUrl(refCode);
      registerForm.setValue("referralCode", refCode);
      setActiveTab("register");
    }
  }, [loginForm, registerForm, resetPasswordForm]);

  /* ─── Mutations ─── */
  const loginMutation = useMutation({
    mutationFn: async (data: LoginFormData) => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const response = await reachServer("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Lang": getCurrentLanguage() },
          credentials: "include",
          body: JSON.stringify(data),
          signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.message || t("ac.login.err.loginFailed"));
        }
        return result;
      } catch (error: any) {
        if (error?.name === "AbortError") {
          throw new Error(t("ac.login.err.timeout"));
        }
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
    },
    onSuccess: (user, variables) => {
      if (variables.rememberMe) {
        window.localStorage.setItem("reborn.rememberedEmail", variables.email);
        window.localStorage.setItem("reborn.rememberedPassword", variables.password);
      } else {
        window.localStorage.removeItem("reborn.rememberedEmail");
        window.localStorage.removeItem("reborn.rememberedPassword");
      }
      queryClient.setQueryData(["/api/auth/user"], user);
      toast({ title: t("ac.login.toast.welcomeBack"), description: t("ac.login.toast.loggedIn") });
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    },
    onError: (err: any) => setError(err.message || t("ac.login.err.loginRetry")),
  });

  const registerMutation = useMutation({
    mutationFn: async (data: RegisterFormData) => {
      const fullPhoneNumber = `${data.countryCode}${data.phoneNumber}`;
      const registrationData: any = { ...data, phoneNumber: fullPhoneNumber };
      if (!registrationData.email) delete registrationData.email; // no email → phone-number login
      delete (registrationData as any).countryCode;
      const response = await reachServer("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Lang": getCurrentLanguage() },
        body: JSON.stringify(registrationData),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || t("ac.login.err.registerFailed"));
      }
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("ac.login.toast.accountCreated"), description: t("ac.login.toast.welcomeRwg") });
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    },
    onError: (err: any) => setError(err.message || t("ac.login.err.registerRetry")),
  });

  const forgotPasswordMutation = useMutation({
    mutationFn: async (data: ForgotPasswordFormData) => {
      const response = await reachServer("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Lang": getCurrentLanguage() },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || t("ac.login.err.resetEmail"));
      }
      return response.json();
    },
    onSuccess: (data: any) => {
      if (data?.recoveryToken) {
        setRecoveryToken(data.recoveryToken);
        setEmailStatus(data.emailStatus || null);
        resetPasswordForm.setValue("token", data.recoveryToken);
      } else {
        setRecoveryToken("");
        setEmailStatus(null);
      }
      setResetEmailSent(true);
      toast({
        title: data?.recoveryToken ? t("ac.login.toast.recoveryReady") : t("ac.login.toast.resetSent"),
        description: data?.recoveryToken ? t("ac.login.toast.recoveryDesc") : t("ac.login.toast.checkInbox"),
      });
    },
    onError: (err: any) =>
      toast({ title: t("ac.login.toast.error"), description: err.message || t("ac.login.err.resetEmail"), variant: "destructive" }),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async (data: ResetPasswordFormData) => {
      const response = await reachServer("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Lang": getCurrentLanguage() },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || t("ac.login.err.reset"));
      }
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("ac.login.toast.pwReset"), description: t("ac.login.toast.pwResetDesc") });
      setActiveTab("login");
      setResetEmailSent(false);
      setRecoveryToken("");
      setEmailStatus(null);
      resetPasswordForm.reset();
    },
    onError: (err: any) =>
      toast({ title: t("ac.login.toast.error"), description: err.message || t("ac.login.err.reset"), variant: "destructive" }),
  });

  const onLogin = (data: LoginFormData) => { setError(""); loginMutation.mutate(data); };
  const onRegister = (data: RegisterFormData) => { setError(""); registerMutation.mutate(data); };
  const onForgotPassword = (data: ForgotPasswordFormData) => { forgotPasswordMutation.mutate(data); };
  const onResetPassword = (data: ResetPasswordFormData) => { resetPasswordMutation.mutate(data); };

  /* ══════════════════════════════════════
     RENDER
  ══════════════════════════════════════ */
  return (
    <>
      {/* Inline animation styles */}
      <style>{`
        @keyframes rwg-login-float {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          33%       { transform: translateY(-18px) rotate(3deg); }
          66%       { transform: translateY(-8px) rotate(-2deg); }
        }
        @keyframes rwg-login-pulse {
          0%, 100% { opacity: 0.15; transform: scale(1); }
          50%       { opacity: 0.35; transform: scale(1.12); }
        }
        @keyframes rwg-login-shimmer {
          0%   { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        @keyframes rwg-login-spin-slow {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        .rwg-gold-orb-1 {
          position: fixed; top: -120px; right: -80px;
          width: 420px; height: 420px; border-radius: 50%;
          background: radial-gradient(circle, rgba(201,168,76,0.18) 0%, transparent 70%);
          animation: rwg-login-pulse 7s ease-in-out infinite;
          pointer-events: none; z-index: 0;
        }
        .rwg-gold-orb-2 {
          position: fixed; bottom: -100px; left: -60px;
          width: 360px; height: 360px; border-radius: 50%;
          background: radial-gradient(circle, rgba(233,69,96,0.15) 0%, transparent 70%);
          animation: rwg-login-pulse 9s ease-in-out infinite 2s;
          pointer-events: none; z-index: 0;
        }
        .rwg-gold-orb-3 {
          position: fixed; top: 40%; left: 50%;
          width: 600px; height: 600px; border-radius: 50%;
          transform: translate(-50%, -50%);
          background: radial-gradient(circle, rgba(201,168,76,0.05) 0%, transparent 60%);
          animation: rwg-login-pulse 12s ease-in-out infinite 1s;
          pointer-events: none; z-index: 0;
        }
        .rwg-floating-gem {
          animation: rwg-login-float linear infinite;
          pointer-events: none;
        }
        .rwg-card-glow {
          box-shadow:
            0 0 0 1px rgba(201,168,76,0.15),
            0 4px 6px rgba(0,0,0,0.4),
            0 20px 60px rgba(0,0,0,0.5),
            0 0 80px rgba(201,168,76,0.06);
        }
        .rwg-gold-tab-active {
          background: linear-gradient(135deg, #C9A84C, #F5D87A);
          color: #000;
          font-weight: 700;
          box-shadow: 0 0 20px rgba(201,168,76,0.35);
        }
        .rwg-gold-tab-inactive {
          color: rgba(255,255,255,0.35);
        }
        .rwg-gold-tab-inactive:hover {
          color: rgba(201,168,76,0.7);
        }
        .rwg-member-badge {
          display: inline-flex; align-items: center; gap: 6px;
          background: linear-gradient(135deg, rgba(201,168,76,0.15), rgba(201,168,76,0.05));
          border: 1px solid rgba(201,168,76,0.25);
          border-radius: 999px; padding: 4px 14px;
          font-size: 11px; font-weight: 600;
          color: #C9A84C; letter-spacing: 0.02em;
        }
        .rwg-perk-pill {
          display: flex; align-items: center; gap: 6px;
          background: rgba(201,168,76,0.06);
          border: 1px solid rgba(201,168,76,0.15);
          border-radius: 8px; padding: 7px 12px;
          font-size: 11px; color: rgba(255,255,255,0.6);
          transition: all 0.2s;
        }
        .rwg-perk-pill:hover {
          background: rgba(201,168,76,0.1);
          color: rgba(255,255,255,0.85);
          border-color: rgba(201,168,76,0.3);
        }
        .rwg-divider-gold {
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(201,168,76,0.2), transparent);
          margin: 16px 0;
        }
      `}</style>

      <div className="rwg-auth rwg-page-bg min-h-screen flex items-center justify-center px-4 py-8 relative overflow-hidden">
        {/* Atmospheric orbs */}
        <div className="rwg-gold-orb-1" />
        <div className="rwg-gold-orb-2" />
        <div className="rwg-gold-orb-3" />
        <div className="rwg-grid-overlay" />

        {/* Floating decorative gems */}
        <div className="rwg-floating-gem fixed top-[15%] left-[8%] text-2xl opacity-20" style={{ animationDuration: "8s" }}>💎</div>
        <div className="rwg-floating-gem fixed top-[65%] right-[6%] text-xl opacity-15" style={{ animationDuration: "11s", animationDelay: "3s" }}>⭐</div>
        <div className="rwg-floating-gem fixed top-[40%] left-[5%] text-lg opacity-10" style={{ animationDuration: "14s", animationDelay: "1.5s" }}>✨</div>
        <div className="rwg-floating-gem fixed bottom-[20%] right-[10%] text-2xl opacity-15" style={{ animationDuration: "9s", animationDelay: "5s" }}>👑</div>

        <div className="relative z-10 w-full max-w-[440px]">
          {/* ── Top bar ── */}
          <div className="flex items-center justify-between mb-6">
            <a href={isWhiteLabel && brand.slug ? `/t/${brand.slug}` : "/"} className="flex items-center gap-2.5 group">
              <div className="w-9 h-9 rounded-xl overflow-hidden ring-1 ring-amber-500/20 group-hover:ring-amber-400/50 transition-all shadow-lg shadow-amber-900/30 grid place-items-center bg-white/5">
                {!isWhiteLabel ? (
                  <img src={rwgLogo} alt="RWG" className="w-full h-full object-contain" />
                ) : brand.logoUrl ? (
                  <img src={brand.logoUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-base font-black text-amber-300">{brandName.charAt(0).toUpperCase()}</span>
                )}
              </div>
              <div>
                <span className="text-sm font-bold text-white/70 group-hover:text-white transition-colors block leading-tight">
                  {brandName}
                </span>
                {!isWhiteLabel && <span className="text-[10px] text-amber-400/60 tracking-widest uppercase">{t("ac.login.eliteExperience")}</span>}
              </div>
            </a>
            <LanguageSelector />
          </div>

          {/* ── Social proof strip ── */}
          {!isWhiteLabel && (
            <div className="flex justify-center mb-5">
              <span className="rwg-member-badge">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {t("ac.login.members")}
              </span>
            </div>
          )}

          {/* ── Card ── */}
          <div className="auth-card rwg-card rwg-card-glow p-7">
            {/* Header */}
            <div className="text-center mb-6">
              <div className="auth-emblem arc-icon mx-auto mb-4" style={{ width: 68, height: 68, ["--c1" as any]: "#ffe89a", ["--c2" as any]: "#c98a12" }}>
                {activeTab === "login" ? (
                  <Crown className="w-7 h-7 text-black" />
                ) : activeTab === "register" ? (
                  <Sparkles className="w-7 h-7 text-black" />
                ) : (
                  <Lock className="w-7 h-7 text-black" />
                )}
              </div>

              {activeTab === "login" && (
                <>
                  <h1 className="auth-title">{isWhiteLabel ? brandName : t("auth.title")}</h1>
                  <p className="text-white/40 text-sm mt-1">{isWhiteLabel ? t("vn.tenant.signInHere") : t("auth.subtitle")}</p>
                </>
              )}
              {activeTab === "register" && (
                <>
                  <h1 className="auth-title">{t("auth.signUp")}</h1>
                  <p className="text-white/40 text-sm mt-1">{t("ac.login.joinToday")}</p>
                </>
              )}
              {(activeTab === "forgot" || activeTab === "reset") && (
                <>
                  <h1 className="auth-title">{t("ac.login.resetTitle")}</h1>
                  <p className="text-white/40 text-sm mt-1">{t("ac.login.resetSub")}</p>
                </>
              )}
            </div>

            {/* Came from a table QR scanned with the phone camera */}
            {scannedTable && (activeTab === "login" || activeTab === "register") && (
              <div className="mb-5 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3.5 text-center">
                <p className="font-bold text-amber-200 text-sm">📷 {t("ac.login.tableScan", { t: scannedTable })}</p>
                <p className="text-xs text-white/60 mt-1">{t("ac.login.tableScanHint")}</p>
                {scannedKey && (
                  <>
                    <a href={`/open-order?table=${encodeURIComponent(scannedTable)}&k=${encodeURIComponent(scannedKey)}`} className="mt-3 block min-h-11 w-full rounded-xl bg-amber-300 py-2.5 text-center text-sm font-bold text-black no-underline">{t("ac.guest.order")}</a>
                    <p className="mt-1 text-[11px] text-white/50">{t("ac.guest.orderHint")}</p>
                  </>
                )}
                {isPhoneBrowser && (
                  <a href={`rebornwave://open?path=${encodeURIComponent(nextPath)}`} className="inline-block mt-2.5 px-4 py-2 rounded-xl bg-amber-300 text-black text-xs font-bold">{t("ac.login.openInApp")}</a>
                )}
              </div>
            )}

            {/* ── Tab switcher ── */}
            {(activeTab === "login" || activeTab === "register") && (
              <div className="rwg-tab-switcher mb-5">
                <button
                  type="button"
                  onClick={() => { setActiveTab("login"); setError(""); }}
                  className={`flex-1 py-2.5 rounded-lg text-sm transition-all duration-200 ${
                    activeTab === "login" ? "rwg-gold-tab-active" : "rwg-gold-tab-inactive"
                  }`}
                >
                  {t("auth.login")}
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab("register"); setError(""); }}
                  className={`flex-1 py-2.5 rounded-lg text-sm transition-all duration-200 ${
                    activeTab === "register" ? "rwg-gold-tab-active" : "rwg-gold-tab-inactive"
                  }`}
                >
                  {t("auth.signUp")}
                </button>
              </div>
            )}

            {/* ── Error banner ── */}
            {error && (
              <div className="rwg-error-alert mb-4">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                {error}
              </div>
            )}

            {/* ══════════════════════════════
                LOGIN FORM
            ══════════════════════════════ */}
            {activeTab === "login" && (
              <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4">
                <FormField label={t("ac.login.emailOrPhone")} icon={Mail} error={loginForm.formState.errors.email?.message}>
                  <Input
                    placeholder={t("ac.login.enterEmailOrPhone")}
                    className={inputBase}
                    autoComplete="username"
                    type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    {...loginForm.register("email")}
                  />
                </FormField>

                <FormField
                  label={t("auth.password")}
                  icon={Lock}
                  error={loginForm.formState.errors.password?.message}
                  rightSlot={
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className={eyeBtn}>
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                >
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder={t("auth.enterPassword")}
                    className={`${inputBase} pr-10`}
                    autoComplete="current-password"
                    {...loginForm.register("password")}
                  />
                </FormField>

                <div className="flex items-center justify-between pt-0.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-3.5 h-3.5 rounded border-white/20 accent-amber-500"
                      {...loginForm.register("rememberMe")}
                    />
                    <span className="text-xs text-white/40">{t("ac.login.rememberMe")}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => { setActiveTab("forgot"); setError(""); }}
                    className="text-xs text-amber-400/70 hover:text-amber-300 transition-colors"
                  >
                    {t("auth.forgotPassword")}
                  </button>
                </div>

                <Button type="submit" disabled={loginMutation.isPending} className={submitBtn}>
                  {loginMutation.isPending ? t("auth.signingIn") : t("auth.signIn")}
                </Button>

                {/* Register CTA */}
                <p className="text-center text-xs text-white/30 mt-3">
                  {t("ac.login.newHere")}{" "}
                  <button
                    type="button"
                    onClick={() => { setActiveTab("register"); setError(""); }}
                    className="text-amber-400/80 hover:text-amber-300 font-semibold transition-colors"
                  >
                    {t("ac.login.createFree")}
                  </button>
                </p>
              </form>
            )}

            {/* ══════════════════════════════
                REGISTER FORM
            ══════════════════════════════ */}
            {activeTab === "register" && (
              <form onSubmit={registerForm.handleSubmit(onRegister)} className="space-y-3.5">
                {/* Referral banner */}
                {referralCodeFromUrl && (
                  <div className="rwg-referral-banner">
                    <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    {t("ac.login.referralApplied")}
                  </div>
                )}

                {/* Perks strip */}
                <div className="grid grid-cols-2 gap-1.5 mb-1">
                  {REGISTER_PERKS.map(({ icon: Icon, label }) => (
                    <div key={label} className="rwg-perk-pill">
                      <Icon className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                      <span className="text-[10px] leading-tight">{t(label)}</span>
                    </div>
                  ))}
                </div>

                <div className="rwg-divider-gold" />

                {/* First + Last name */}
                <div className="grid grid-cols-2 gap-3">
                  <FormField label={t("auth.firstName")} icon={User} error={registerForm.formState.errors.firstName?.message}>
                    <Input placeholder={t("ac.login.phFirstName")} className={inputBase} {...registerForm.register("firstName")} />
                  </FormField>
                  <FormField label={t("auth.lastName")} icon={User} error={registerForm.formState.errors.lastName?.message}>
                    <Input placeholder={t("ac.login.phLastName")} className={inputBase} {...registerForm.register("lastName")} />
                  </FormField>
                </div>

                <FormField label={t("ac.login.emailOptional")} icon={Mail} error={registerForm.formState.errors.email?.message}>
                  <Input placeholder={t("ac.login.emailOptionalPh")} className={inputBase} autoComplete="email" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} {...registerForm.register("email")} />
                </FormField>

                <FormField label={t("ac.login.username")} icon={User} error={registerForm.formState.errors.username?.message}>
                  <Input placeholder={t("ac.login.phUsername")} className={inputBase} autoComplete="username" {...registerForm.register("username")} />
                </FormField>

                <FormField
                  label={t("auth.password")}
                  icon={Lock}
                  error={registerForm.formState.errors.password?.message}
                  rightSlot={
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className={eyeBtn}>
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                >
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder={t("ac.login.phCreatePw")}
                    className={`${inputBase} pr-10`}
                    autoComplete="new-password"
                    {...registerForm.register("password")}
                  />
                </FormField>

                {/* Phone number */}
                <div>
                  <label className="text-amber-200/70 text-xs font-semibold uppercase tracking-wider mb-2 block">
                    {t("auth.phoneNumber")}
                  </label>
                  <div className="flex gap-2 items-stretch">
                    <div className="relative flex-shrink-0 w-[120px]">
                      <select className={`${selectBase} w-full`} {...registerForm.register("countryCode")}>
                        <option value="+62">🇮🇩 +62</option>
                        <option value="+65">🇸🇬 +65</option>
                        <option value="+60">🇲🇾 +60</option>
                        <option value="+1">🇺🇸 +1</option>
                        <option value="+44">🇬🇧 +44</option>
                        <option value="+86">🇨🇳 +86</option>
                        <option value="+81">🇯🇵 +81</option>
                        <option value="+82">🇰🇷 +82</option>
                        <option value="+63">🇵🇭 +63</option>
                        <option value="+66">🇹🇭 +66</option>
                        <option value="+84">🇻🇳 +84</option>
                        <option value="+91">🇮🇳 +91</option>
                        <option value="+61">🇦🇺 +61</option>
                        <option value="+33">🇫🇷 +33</option>
                        <option value="+49">🇩🇪 +49</option>
                        <option value="+39">🇮🇹 +39</option>
                        <option value="+34">🇪🇸 +34</option>
                        <option value="+7">🇷🇺 +7</option>
                        <option value="+55">🇧🇷 +55</option>
                        <option value="+52">🇲🇽 +52</option>
                        <option value="+27">🇿🇦 +27</option>
                        <option value="+971">🇦🇪 +971</option>
                        <option value="+966">🇸🇦 +966</option>
                        <option value="+351">🇵🇹 +351</option>
                        <option value="+31">🇳🇱 +31</option>
                        <option value="+46">🇸🇪 +46</option>
                        <option value="+47">🇳🇴 +47</option>
                        <option value="+45">🇩🇰 +45</option>
                        <option value="+41">🇨🇭 +41</option>
                        <option value="+90">🇹🇷 +90</option>
                        <option value="+92">🇵🇰 +92</option>
                        <option value="+880">🇧🇩 +880</option>
                      </select>
                    </div>
                    <div className="relative flex-1">
                      <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/40 pointer-events-none z-10" />
                      <Input
                        placeholder={t("ac.login.phPhone")}
                        className={`${inputBase} pl-10`}
                        type="tel"
                        {...registerForm.register("phoneNumber")}
                      />
                    </div>
                  </div>
                  <FieldError msg={registerForm.formState.errors.phoneNumber?.message || registerForm.formState.errors.countryCode?.message} />
                </div>

                {/* DOB + Gender */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-amber-200/70 text-xs font-semibold uppercase tracking-wider mb-2 block">
                      {t("auth.dateOfBirth")}
                    </label>
                    <div className="relative">
                      <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/40 pointer-events-none z-10" />
                      <Input type="date" className={`${inputBase} pl-10`} {...registerForm.register("dateOfBirth")} />
                    </div>
                    <FieldError msg={registerForm.formState.errors.dateOfBirth?.message} />
                  </div>
                  <div>
                    <label className="text-amber-200/70 text-xs font-semibold uppercase tracking-wider mb-2 block">
                      {t("auth.gender")}
                    </label>
                    <div className="relative">
                      <Users className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400/40 pointer-events-none z-10" />
                      <select className={`${selectBase} w-full pl-10`} {...registerForm.register("gender")}>
                        <option value="">{t("auth.gender")}</option>
                        <option value="male">{t("auth.male")}</option>
                        <option value="female">{t("auth.female")}</option>
                      </select>
                    </div>
                    <FieldError msg={registerForm.formState.errors.gender?.message} />
                  </div>
                </div>

                {/* Referral code */}
                <div>
                  <label className="text-amber-200/70 text-xs font-semibold uppercase tracking-wider mb-2 block">
                    {t("auth.referralCodeOptional")}
                    {referralCodeFromUrl && (
                      <span className="text-emerald-400 normal-case font-normal ml-2">{t("ac.login.fromInvite")}</span>
                    )}
                  </label>
                  <Input
                    placeholder={t("auth.referralCodeOptional")}
                    className={`rwg-input w-full h-11 rounded-xl text-sm text-white placeholder:text-white/25 border-0 focus-visible:ring-0 focus-visible:ring-offset-0 ${
                      referralCodeFromUrl ? "border border-emerald-500/30" : ""
                    }`}
                    {...registerForm.register("referralCode")}
                    readOnly={!!referralCodeFromUrl}
                  />
                  {!referralCodeFromUrl && (
                    <p className="text-xs text-white/25 mt-1.5">{t("auth.referralCodeInfo")}</p>
                  )}
                </div>

                <Button type="submit" disabled={registerMutation.isPending} className={submitBtn}>
                  {registerMutation.isPending ? t("auth.creatingAccount") : t("auth.createAccount")}
                </Button>
              </form>
            )}

            {/* ══════════════════════════════
                FORGOT PASSWORD
            ══════════════════════════════ */}
            {activeTab === "forgot" && !resetEmailSent && (
              <form onSubmit={forgotPasswordForm.handleSubmit(onForgotPassword)} className="space-y-4">
                <FormField label={t("ac.login.emailAddress")} icon={Mail} error={forgotPasswordForm.formState.errors.email?.message}>
                  <Input
                    placeholder={t("ac.login.phEnterEmail")}
                    className={inputBase}
                    autoComplete="email"
                    type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    {...forgotPasswordForm.register("email")}
                  />
                </FormField>

                <Button type="submit" disabled={forgotPasswordMutation.isPending} className={submitBtn}>
                  {forgotPasswordMutation.isPending ? t("ac.login.sending") : t("ac.login.sendReset")}
                </Button>

                <button
                  type="button"
                  onClick={() => setActiveTab("login")}
                  className="w-full flex items-center justify-center gap-1.5 text-sm text-white/35 hover:text-amber-300/60 transition-colors py-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t("ac.login.backToLogin")}
                </button>
              </form>
            )}

            {/* ══════════════════════════════
                RESET EMAIL SENT + TOKEN FORM
            ══════════════════════════════ */}
            {((activeTab === "forgot" && resetEmailSent) || activeTab === "reset") && (
              <div className="space-y-5">
                <div className="text-center py-4">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
                    <CheckCircle className="w-7 h-7 text-emerald-400" />
                  </div>
                  <h3 className="font-semibold text-white mb-1">
                    {recoveryToken ? t("ac.login.emailFailedTitle") : t("ac.login.resetSentTitle")}
                  </h3>
                  <p className="text-sm text-white/40">
                    {recoveryToken ? t("ac.login.emailFailedDesc") : t("ac.login.resetSentDesc")}
                  </p>
                </div>

                {recoveryToken && (
                  <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 p-4">
                    <p className="text-xs text-amber-100/80 mb-2">
                      {t("ac.login.recoveryIntro")}
                    </p>
                    <code className="block rounded-xl bg-black/30 px-3 py-2 text-amber-200 break-all text-sm">
                      {recoveryToken}
                    </code>
                    {emailStatus && (
                      <div className="mt-3 rounded-xl bg-black/20 p-3 text-[11px] leading-relaxed text-amber-100/70">
                        <div>{t("ac.login.emailProvider", { v: emailStatus.provider || t("ac.login.none") })}</div>
                        <div>{t("ac.login.sender", { v: emailStatus.from || t("ac.login.notSet") })}</div>
                        <div>{t("ac.login.resendKey", { v: emailStatus.hasResendKey ? t("ac.login.yes") : t("ac.login.no") })}</div>
                        {emailStatus.error && <div className="mt-1 break-words">{t("ac.login.errorLine", { v: emailStatus.error })}</div>}
                      </div>
                    )}
                  </div>
                )}

                <div className="rwg-divider-gold" />
                <p className="text-xs text-white/35 text-center">{t("ac.login.haveToken")}</p>

                <form onSubmit={resetPasswordForm.handleSubmit(onResetPassword)} className="space-y-3">
                  <FormField label={t("ac.login.resetToken")} error={resetPasswordForm.formState.errors.token?.message}>
                    <Input
                      placeholder={t("ac.login.phPasteToken")}
                      className={inputBase}
                      {...resetPasswordForm.register("token")}
                    />
                  </FormField>

                  <FormField
                    label={t("ac.login.newPassword")}
                    icon={Lock}
                    error={resetPasswordForm.formState.errors.newPassword?.message}
                    rightSlot={
                      <button type="button" onClick={() => setShowNewPassword(!showNewPassword)} className={eyeBtn}>
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    }
                  >
                    <Input
                      type={showNewPassword ? "text" : "password"}
                      placeholder={t("ac.login.phNewPw")}
                      className={`${inputBase} pr-10`}
                      {...resetPasswordForm.register("newPassword")}
                    />
                  </FormField>

                  <FormField
                    label={t("ac.login.confirmPassword")}
                    icon={Lock}
                    error={resetPasswordForm.formState.errors.confirmPassword?.message}
                    rightSlot={
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className={eyeBtn}>
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    }
                  >
                    <Input
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder={t("ac.login.phConfirmPw")}
                      className={`${inputBase} pr-10`}
                      {...resetPasswordForm.register("confirmPassword")}
                    />
                  </FormField>

                  <Button type="submit" disabled={resetPasswordMutation.isPending} className={submitBtn}>
                    {resetPasswordMutation.isPending ? t("ac.login.resetting") : t("ac.login.resetBtn")}
                  </Button>
                </form>

                <button
                  type="button"
                  onClick={() => { setResetEmailSent(false); setActiveTab("login"); forgotPasswordForm.reset(); }}
                  className="w-full flex items-center justify-center gap-1.5 text-sm text-white/35 hover:text-amber-300/60 transition-colors py-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t("ac.login.backToLogin")}
                </button>
              </div>
            )}
          </div>

          {/* App installation + WhatsApp, below the login card */}
          <div className="mt-5">
            <AddToHomeScreen />
            {!isWhiteLabel && (
              <a href="https://wa.me/6281336361314" target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-bold text-black no-underline">
                💬 WhatsApp +62 813-3636-1314
              </a>
            )}
          </div>

          {/* ── Footer ── */}
          <div className="text-center mt-6 space-y-1">
            <p className="text-white/20 text-xs">{t("ac.login.copyright")}</p>
            <p className="text-white/15 text-[10px] tracking-wider uppercase">{t("ac.login.locations")}</p>
          </div>
        </div>
      </div>
    </>
  );
}
