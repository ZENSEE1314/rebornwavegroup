// Opened when a claim-later QR is scanned with a phone camera: staff see the item and hand it over once.
import { RebornLayout } from "@/components/RebornLayout";
import { ClaimCard } from "@/components/ClaimScan";
import { useTranslation } from "@/lib/i18n";

export default function RebornClaim() {
  const { t } = useTranslation();
  const code = new URLSearchParams(window.location.search).get("c") || "";
  return (
    <RebornLayout>
      <div className="flex flex-col items-center gap-3 p-4">
        <h1 className="text-lg font-extrabold text-white">🎟 {t("pos.claim.title")}</h1>
        {code ? <ClaimCard code={code} /> : <p className="text-sm text-white/60">{t("pos.claim.invalid")}</p>}
      </div>
    </RebornLayout>
  );
}
