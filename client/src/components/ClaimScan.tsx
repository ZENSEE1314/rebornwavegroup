// Claim-later QR: staff scan the QR a customer holds (camera here, or the phone's own camera which opens /claim), see what it is for
// and hand the item over once. Server: server/itemClaims.ts.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { localeTag, useTranslation } from "@/lib/i18n";

interface Claim { productName: string; orderNo?: string | null; status: string; claimedByName?: string | null; claimedAt?: string | null }

async function callClaim(path: string, code: string): Promise<{ ok: boolean; claim?: Claim; message?: string }> {
  try {
    const res = await apiRequest("POST", `/api/reborn/pos/claims/${path}`, { code });
    return { ok: true, claim: (await res.json()).claim };
  } catch (error) {
    const raw = error instanceof Error ? error.message : "";
    return { ok: false, message: raw.replace(/^\d+:\s*/, "").replace(/^\{.*"message":"([^"]+)".*\}$/, "$1") };
  }
}

// The claim code inside a scanned text when it is a claim-later link (`/claim?c=CODE`); null for any other QR.
export function claimCodeOf(scanned: string): string | null {
  try {
    const url = new URL(scanned, window.location.origin);
    return url.pathname === "/claim" ? url.searchParams.get("c") : null;
  } catch {
    return null;
  }
}

export function ClaimCard({ code, onDone }: { code: string; onDone?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [claim, setClaim] = useState<Claim | null>(null);
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [justClaimed, setJustClaimed] = useState(false);

  useEffect(() => {
    setClaim(null); setError(""); setJustClaimed(false);
    void callClaim("lookup", code).then((r) => (r.ok ? setClaim(r.claim!) : setError(r.message || t("pos.claim.invalid"))));
  }, [code]);

  const handOver = async () => {
    setIsBusy(true);
    const r = await callClaim("claim", code);
    setIsBusy(false);
    if (r.ok) { setClaim(r.claim!); setJustClaimed(true); void qc.invalidateQueries({ queryKey: ["/api/reborn/pos/orders"] }); } else setError(r.message || t("pos.claim.invalid"));
  };

  const when = claim?.claimedAt ? new Date(claim.claimedAt).toLocaleString(localeTag()) : "";
  return (
    <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#16102b] p-4 text-white">
      {error && <p role="alert" className="mb-2 text-sm font-semibold text-red-300">{error}</p>}
      {!claim && !error && <p className="text-sm text-white/60">…</p>}
      {claim && (
        <>
          <p className="text-xs text-white/50">{t("pos.claim.item")}</p>
          <p className="text-xl font-extrabold">{claim.productName}</p>
          {claim.orderNo && <p className="text-xs text-white/50">{t("pos.claim.bill", { n: claim.orderNo })}</p>}
          {claim.status === "open" && <button type="button" disabled={isBusy} onClick={handOver} className="mt-3 min-h-[48px] w-full rounded-xl bg-emerald-500 px-4 font-bold text-white disabled:opacity-50">{t("pos.claim.handOver")}</button>}
          {claim.status === "claimed" && <p className={`mt-3 rounded-xl p-3 text-sm font-bold ${justClaimed ? "bg-emerald-500/20 text-emerald-100" : "bg-red-500/20 text-red-100"}`}>{justClaimed ? t("pos.claim.done") : t("pos.claim.used", { name: claim.claimedByName || "—", time: when })}</p>}
          {claim.status === "void" && <p className="mt-3 rounded-xl bg-red-500/20 p-3 text-sm font-bold text-red-100">{t("pos.claim.void")}</p>}
        </>
      )}
      {onDone && <button type="button" onClick={onDone} className="mt-3 min-h-[44px] w-full rounded-xl bg-white/10 px-4 text-sm font-bold">{t("pos.claim.close")}</button>}
    </div>
  );
}

export default function ClaimScan() {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen || code) return;
    let scanner: { start(): Promise<void>; stop(): void; destroy(): void } | null = null;
    let isCancelled = false;
    let isDone = false;
    setError("");
    (async () => {
      try {
        const QrScanner = (await import("qr-scanner")).default;
        if (!videoRef.current || isCancelled) return;
        scanner = new QrScanner(videoRef.current, (result: { data: string }) => {
          if (isDone || !result?.data) return;
          isDone = true;
          setCode(result.data);
        }, { returnDetailedScanResult: true, highlightScanRegion: true, preferredCamera: "environment" });
        await scanner!.start();
      } catch (e) { setError(e instanceof Error ? e.message : t("pos.claim.noCamera")); }
    })();
    return () => { isCancelled = true; try { scanner?.stop(); scanner?.destroy(); } catch { /* already stopped */ } };
  }, [isOpen, code]);

  const close = () => { setIsOpen(false); setCode(""); setTyped(""); };
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} className="mb-3 mr-2 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70">🎟 {t("pos.claim.scan")}</button>
      {isOpen && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 overflow-auto bg-black/90 p-4 text-white">
          {code ? <ClaimCard code={code} onDone={close} /> : (
            <>
              <video ref={videoRef} className="w-full max-w-sm aspect-square rounded-2xl bg-black object-cover" muted playsInline />
              <p className="text-center text-sm text-white/70">{t("pos.claim.point")}</p>
              {error && <p role="alert" className="max-w-sm text-center text-sm text-red-300">{error}</p>}
              <form className="flex w-full max-w-sm gap-2" onSubmit={(event) => { event.preventDefault(); if (typed.trim()) setCode(typed.trim()); }}>
                <input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={t("pos.claim.typeCode")} aria-label={t("pos.claim.typeCode")} className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-white/5 px-3 text-sm" />
                <button type="submit" className="min-h-[44px] rounded-xl bg-white/15 px-4 text-sm font-bold">{t("pos.claim.check")}</button>
              </form>
              <button type="button" onClick={close} className="min-h-[44px] rounded-xl bg-white/10 px-6 font-bold">{t("pos.claim.close")}</button>
            </>
          )}
        </div>, document.body)}
    </>
  );
}
