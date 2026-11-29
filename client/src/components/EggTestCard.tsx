import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";
import { eggImage } from "@/lib/egg-images";
import { printTestEgg } from "@/lib/egg-qr";

const TIERS = ["bronze", "silver", "gold", "rainbow"] as const;

// POS: print a test egg QR of any kind (no bill needed). Scanning it gives a real egg that hatches in 2 minutes and gives no prize.
export function EggTestCard() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const print = async (tier: string) => {
    setBusy(tier);
    const ok = await printTestEgg(tier);
    setBusy(null);
    if (!ok) toast({ title: t("pza.print.failed"), variant: "destructive" });
  };

  return (
    <div className="mb-3 rounded-2xl border border-white/10 bg-white/5 p-3">
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="min-h-0 p-0 text-left text-violet-200" style={{ fontSize: 13, fontWeight: 700 }}>🥚 {t("pza.test.title")} {isOpen ? "▲" : "▼"}</button>
      {isOpen && (
        <div className="mt-2">
          <p className="mb-2 text-[11px] text-white/50">{t("pza.test.hint")}</p>
          <div className="flex flex-wrap gap-2">
            {TIERS.map((tier) => (
              <button key={tier} type="button" disabled={busy !== null} onClick={() => print(tier)} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold disabled:opacity-50">
                <img src={eggImage(tier)} alt="" width={28} height={28} className="h-7 w-7 object-contain" />
                {t(`pz.tier.${tier}`)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
