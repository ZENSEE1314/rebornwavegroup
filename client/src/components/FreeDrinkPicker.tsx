import { Minus, Plus } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

// "Choose your N free drinks" — shown under a cart line whose product gives
// free drinks (e.g. a hard-liquor bottle). The picks may mix (2 Coke +
// 2 Sprite), may be fewer than the allowance, and can never pass it.
export interface FreeDrinkOption { id: number; name: string; stock?: number | null }

export function FreeDrinkPicker({ parentName, allowance, options, value, onChange }: {
  parentName: string;
  allowance: number;
  options: FreeDrinkOption[];
  value: Record<number, number>;
  onChange: (next: Record<number, number>) => void;
}) {
  const { t } = useTranslation();
  if (allowance <= 0 || options.length === 0) return null;
  const chosen = options.reduce((sum, o) => sum + (value[o.id] || 0), 0);
  const left = Math.max(0, allowance - chosen);
  const set = (id: number, qty: number) => onChange({ ...value, [id]: Math.max(0, qty) });
  return (
    <div className="mt-1.5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-2.5">
      <p className="text-[13px] font-bold text-emerald-200">
        🎁 {t("vn.free.choose", { n: allowance, item: parentName })}
        <span className="ml-1 font-semibold text-emerald-200/70">
          {left > 0 ? t("vn.free.left", { n: left }) : t("vn.free.allChosen")}
        </span>
      </p>
      <div className="mt-1.5 space-y-1">
        {options.map((o) => {
          const qty = value[o.id] || 0;
          const soldOut = o.stock !== null && o.stock !== undefined && o.stock <= qty;
          return (
            <div key={o.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-white/90">
                {o.name} <span className="text-[11px] font-bold text-emerald-300">{t("vn.free.free")}</span>
                {soldOut && qty === 0 && <span className="ml-1 text-[11px] text-red-300">{t("vn.order.soldOut")}</span>}
              </span>
              <button type="button" onClick={() => set(o.id, qty - 1)} disabled={qty <= 0} aria-label={t("vn.order.decrease")}
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-white/15 text-white disabled:opacity-30"><Minus className="h-5 w-5" /></button>
              <span className="min-w-5 text-center font-bold" aria-live="polite">{qty}</span>
              <button type="button" onClick={() => set(o.id, qty + 1)} disabled={left <= 0 || soldOut} aria-label={t("vn.order.increase")}
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-emerald-400 text-black disabled:opacity-30"><Plus className="h-5 w-5" /></button>
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-white/45">{t("vn.free.mixHint")}</p>
    </div>
  );
}

// The picks as the order API takes them, trimmed to the allowance (the cart
// quantity may have dropped after picking).
export function freeChoicesOf(value: Record<number, number> | undefined, allowance: number): Array<{ productId: number; qty: number }> {
  let left = allowance;
  const out: Array<{ productId: number; qty: number }> = [];
  for (const [id, qty] of Object.entries(value || {})) {
    const take = Math.min(Math.max(0, Math.floor(qty) || 0), left);
    if (take > 0) { out.push({ productId: Number(id), qty: take }); left -= take; }
    if (left <= 0) break;
  }
  return out;
}
