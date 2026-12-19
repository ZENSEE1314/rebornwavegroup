import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { forgetOpenOrders, readOpenOrders } from "@/lib/open-orders";

// A member who signed up or logged in on a phone that ordered from a table QR with no account: those orders (and their points) move to the account.
export function OrderClaim() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const tried = useRef(false);
  useEffect(() => {
    const orders = readOpenOrders();
    if (!user || !orders.length || tried.current) return;
    tried.current = true;
    apiRequest("POST", "/api/reborn/orders/claim", { orders })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.bills > 0) toast({ title: d.message, description: d.points > 0 ? t("ac.guest.movedPoints", { n: d.points }) : t("ac.guest.movedOpen") });
        if (r.ok) forgetOpenOrders();
      })
      .catch(() => { /* not retried on every render; the next visit tries again */ });
  }, [user, toast, t]);
  return null;
}
