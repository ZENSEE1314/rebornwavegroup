import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import type { TopUpPackage } from "@shared/topUpPackages";

const URL = "/api/reborn/pos/topup-packages";
const inputClass = "mt-0.5 block w-36 rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-sm text-white";

export const useTopUpPackages = () => useQuery<TopUpPackage[]>({ queryKey: [URL], queryFn: () => apiRequest("GET", URL).then((r) => r.json()) });

// Admin › Inventory: the ready-made "pay X, get Y more" packages the cashier picks on a bill.
export function TopUpPackages() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: list = [] } = useTopUpPackages();
  const [paid, setPaid] = useState("");
  const [bonus, setBonus] = useState("");
  const save = useMutation({
    mutationFn: (packages: TopUpPackage[]) => apiRequest("PUT", "/api/reborn/admin/topup-packages", { packages }).then((r) => r.json()),
    onSuccess: () => { setPaid(""); setBonus(""); qc.invalidateQueries({ queryKey: [URL] }); },
    onError: (e: any) => toast({ title: t("admin.c.failed"), description: e.message, variant: "destructive" }),
  });
  return (
    <div className="mb-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3">
      <p className="text-[13px] font-bold text-amber-200">🎁 {t("pos.promo.title")}</p>
      <p className="mt-1 text-[11px] text-white/45">{t("pos.promo.hint")}</p>
      {list.map((item) => (
        <div key={`${item.paid}+${item.bonus}`} className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2 text-sm text-white">
          <span>{t("pos.rc.promoPackage", { paid: money(item.paid), bonus: money(item.bonus) })}</span>
          <button type="button" aria-label={t("pos.promo.remove")} onClick={() => save.mutate(list.filter((other) => other !== item))} disabled={save.isPending} className="h-9 w-9 p-0 text-red-300"><X className="mx-auto h-4 w-4" /></button>
        </div>
      ))}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-[11px] text-white/50">{t("pos.promo.paid")}<input type="number" inputMode="numeric" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} className={inputClass} /></label>
        <label className="text-[11px] text-white/50">{t("pos.promo.bonus")}<input type="number" inputMode="numeric" min={0} value={bonus} onChange={(e) => setBonus(e.target.value)} className={inputClass} /></label>
        <button type="button" onClick={() => save.mutate([...list, { paid: Number(paid), bonus: Number(bonus) }])} disabled={!(Number(paid) > 0) || save.isPending} className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-black disabled:opacity-40">+ {t("pos.promo.add")}</button>
      </div>
    </div>
  );
}
