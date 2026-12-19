import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { forgetGuest, readGuest } from "@/lib/guest";

const BENEFITS = ["points", "discount", "daily", "songs", "pet", "referral"] as const;
export const GUEST_ORDER_EVENT = "rw-guest-order-sent";

// For a guest (ordered from a table QR with no account): a small button on every page and, right after an order, a box that lists what an account gives and offers sign up or log in.
// For a member who just signed up or logged in on the phone a guest used: the guest's orders and points are moved to the account.
export function GuestBenefits() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const isGuest = (user as any)?.authProvider === "guest";
  const [open, setOpen] = useState(false);
  const claimed = useRef(false);

  useEffect(() => {
    if (!isGuest) return;
    const show = () => setOpen(true);
    window.addEventListener(GUEST_ORDER_EVENT, show);
    return () => window.removeEventListener(GUEST_ORDER_EVENT, show);
  }, [isGuest]);

  useEffect(() => {
    const keep = readGuest();
    if (!user || isGuest || !keep || claimed.current) return;
    claimed.current = true;
    apiRequest("POST", "/api/reborn/guest/claim", { guestId: keep.id, token: keep.token })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (r.ok) toast({ title: d.message, description: d.points > 0 ? t("ac.guest.movedPoints", { n: d.points }) : undefined });
        forgetGuest();
      })
      .catch(() => { /* not retried on every render; the next visit tries again */ });
  }, [user, isGuest, toast, t]);

  if (!isGuest) return null;
  const go = (tab: "login" | "register") => { window.location.href = `/login?tab=${tab}&next=${encodeURIComponent("/")}`; };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="fixed bottom-24 right-3 z-40 rounded-full bg-amber-400 px-4 py-2 text-xs font-bold text-black shadow-lg">🎁 {t("ac.guest.pill")}</button>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-3 text-white sm:items-center" onClick={() => setOpen(false)}>
          <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-amber-400/40 bg-[#160f2a] p-5" onClick={(e) => e.stopPropagation()}>
            <p className="text-lg font-extrabold text-amber-300">{t("ac.guest.title")}</p>
            <p className="mt-1 text-sm text-white/70">{t("ac.guest.sub")}</p>
            <ul className="mt-3 space-y-1.5 text-sm">{BENEFITS.map((key) => <li key={key} className="flex gap-2"><span>✅</span><span>{t(`ac.guest.b.${key}`)}</span></li>)}</ul>
            <button type="button" onClick={() => go("register")} className="mt-4 w-full rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black">{t("ac.guest.signup")}</button>
            <button type="button" onClick={() => go("login")} className="mt-2 w-full rounded-xl bg-white/10 py-2.5 text-sm font-bold">{t("ac.guest.login")}</button>
            <button type="button" onClick={() => setOpen(false)} className="mt-2 w-full py-2 text-xs text-white/50">{t("ac.guest.later")}</button>
          </div>
        </div>
      )}
    </>
  );
}
