// The logo printed at the top of contracts and letters of appointment: one PNG / JPEG for the whole company. Server: server/staffContracts.ts.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/lib/i18n";

const KEY = ["/api/reborn/admin/letterhead-logo"];
const MAX_WIDTH = 900;
const WHITE_LIMIT = 245;

// Shrinks the picture and cuts off the white margin around it, so the logo fills the space on the letterhead.
function prepareLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, MAX_WIDTH / image.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) { reject(new Error("canvas")); return; }
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let left = width, right = 0, top = height, bottom = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        if (data[at] < WHITE_LIMIT || data[at + 1] < WHITE_LIMIT || data[at + 2] < WHITE_LIMIT) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
      }
      if (right <= left || bottom <= top) { resolve(canvas.toDataURL("image/png")); return; }
      const cut = document.createElement("canvas");
      cut.width = right - left + 1; cut.height = bottom - top + 1;
      cut.getContext("2d")!.drawImage(canvas, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);
      resolve(cut.toDataURL("image/png"));
    };
    image.onerror = () => reject(new Error("image"));
    image.src = URL.createObjectURL(file);
  });
}

export function LetterheadLogo() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [isBusy, setIsBusy] = useState(false);
  const { data } = useQuery<{ logo: string }>({ queryKey: KEY, queryFn: () => apiRequest("GET", KEY[0]).then((r) => r.json()) });

  const save = async (logo: string) => {
    setIsBusy(true);
    try {
      const res = await apiRequest("PUT", KEY[0], { logo });
      toast({ title: (await res.json()).message });
      qc.invalidateQueries({ queryKey: KEY });
    } catch (e: any) { toast({ title: String(e.message || "").replace(/^\d{3}:\s*/, ""), variant: "destructive" }); }
    setIsBusy(false);
  };
  const pick = async (file?: File) => {
    if (!file) return;
    try { await save(await prepareLogo(file)); } catch { toast({ title: t("admin.ctr.logoBad"), variant: "destructive" }); }
  };

  return (
    <div className="rounded-xl border border-white/10 p-3">
      <p className="text-xs font-bold">{t("admin.ctr.logo")}</p>
      <p className="mb-2 text-[11px] text-white/50">{t("admin.ctr.logoHint")}</p>
      {data?.logo ? <img src={data.logo} alt="" className="mb-2 max-h-16 max-w-full rounded bg-white p-1" /> : <p className="mb-2 text-[11px] text-white/40">{t("admin.ctr.logoNone")}</p>}
      <label className="inline-block cursor-pointer rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">{isBusy ? "…" : t("admin.ctr.logoUpload")}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {data?.logo && <button type="button" disabled={isBusy} onClick={() => save("")} className="ml-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold">{t("admin.ctr.logoRemove")}</button>}
    </div>
  );
}
