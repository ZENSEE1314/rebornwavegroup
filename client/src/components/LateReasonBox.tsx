import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useTranslation } from "@/lib/i18n";

// Shown right after a late check-in (the check-in itself is already saved): the staff member says why. It stays until a reason is sent.
export function LateReasonBox({ attendanceId, minutes, onDone }: { attendanceId: number; minutes: number; onDone: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => apiRequest("POST", `/api/reborn/staff/attendance/${attendanceId}/late-reason`, { reason }).then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || ""); return d; }),
    onSuccess: onDone,
    onError: (e: any) => setError(String(e.message || "").replace(/^\d{3}:\s*/, "") || t("vn.late.failed")),
  });
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 text-white">
      <div className="w-full max-w-sm rounded-3xl border border-amber-400/40 bg-[#160f2a] p-5">
        <p className="text-lg font-extrabold text-amber-300">{t("vn.late.title", { m: minutes })}</p>
        <p className="mt-1 text-sm text-white/60">{t("vn.late.ask")}</p>
        <textarea value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} maxLength={300} rows={3} placeholder={t("vn.late.placeholder")} className="mt-3 w-full rounded-xl bg-white/10 px-3 py-2.5 text-sm" />
        {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
        <button type="button" onClick={() => save.mutate()} disabled={reason.trim().length < 3 || save.isPending} className="mt-3 w-full rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-black disabled:opacity-40">{t("vn.late.send")}</button>
      </div>
    </div>
  );
}
