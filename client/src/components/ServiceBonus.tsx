// Admin › Payroll: the service fee bonus pool, and each person's share with the days the admin can approve (so they take nothing off).
import { useTranslation } from "@/lib/i18n";
import { money } from "@/lib/money";
import type { PersonBonus } from "@shared/serviceBonus";

export type BonusChange = { change: "excuse"; key: string; on: boolean } | { change: "member" | "forfeit"; userId: string; on: boolean };

export function ServiceBonusCard({ pool }: { pool: { revenue: number; losses: number; pool: number; qualified: number; share: number } }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3 text-xs">
      <p className="text-sm font-extrabold text-amber-200">{t("admin.bonus.title")}</p>
      <p className="text-white/70">{t("admin.bonus.pool", { revenue: money(pool.revenue), losses: money(pool.losses), pool: money(pool.pool) })}</p>
      <p className="text-white/50">{t("admin.bonus.split", { n: pool.qualified, share: money(pool.share) })}</p>
    </div>
  );
}

const useItemLabel = () => {
  const { t } = useTranslation();
  return (item: PersonBonus["items"][number]) => {
    if (item.kind === "late") return t("admin.bonus.late", { min: item.minutes ?? 0, h: item.hours ?? 0 });
    if (item.kind === "absent") return t("admin.bonus.absent");
    return t(item.type === "mc" ? "admin.bonus.mc" : "admin.bonus.leave");
  };
};

/** Staff › My target: my own bonus so far and what was taken off (read only). */
export function MyServiceBonus({ bonus }: { bonus: PersonBonus }) {
  const { t } = useTranslation();
  const labelOf = useItemLabel();
  return (
    <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-2.5 text-xs">
      <p className="flex justify-between gap-2 font-bold text-amber-200"><span>{t("admin.bonus.title")}</span><span>{money(bonus.amount)}</span></p>
      <p className="mt-1 text-white/55">{bonus.isLostAll ? t("admin.bonus.lost") : t("admin.bonus.share", { share: money(bonus.share), deduction: money(bonus.deduction) })}</p>
      {bonus.items.map((item) => (
        <p key={item.key} className={`mt-1 flex justify-between gap-2 ${item.isExcused ? "text-white/40" : "text-white/70"}`}>
          <span>{item.date} · {labelOf(item)}</span>
          <span>{item.isExcused ? t("admin.bonus.excused") : item.kind !== "absent" && `- ${money(item.amount)}`}</span>
        </p>
      ))}
      <p className="mt-1 text-white/40">{t("admin.bonus.soFar")}</p>
    </div>
  );
}

export function ServiceBonusBox({ userId, bonus, onChange }: { userId: string; bonus: PersonBonus; onChange: (change: BonusChange) => void }) {
  const { t } = useTranslation();
  const labelOf = useItemLabel();
  return (
    <div className="mt-2 rounded-xl border border-amber-400/30 bg-black/20 p-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-amber-200">{t("admin.bonus.title")}</p>
        <b className="text-amber-200">{money(bonus.amount)}</b>
      </div>
      <label className="mt-1 flex items-center gap-2 text-white/70">
        <input type="checkbox" checked={bonus.isMember} onChange={(e) => onChange({ change: "member", userId, on: e.target.checked })} />
        {t("admin.bonus.member")}
      </label>
      {bonus.isMember && (
        <>
          {bonus.isLostAll
            ? <p className="text-red-300">{t("admin.bonus.lost")}</p>
            : <p className="text-white/50">{t("admin.bonus.share", { share: money(bonus.share), deduction: money(bonus.deduction) })}</p>}
          {bonus.items.map((item) => (
            <div key={item.key} className="mt-1 flex items-center justify-between gap-2">
              <span className={item.isExcused ? "text-white/40 line-through" : "text-white/75"}>
                {item.date} · {labelOf(item)}{item.kind !== "absent" && ` · ${money(item.amount)}`}
              </span>
              <button type="button" aria-pressed={item.isExcused} onClick={() => onChange({ change: "excuse", key: item.key, on: !item.isExcused })}
                className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold ${item.isExcused ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/80"}`}>
                {t(item.isExcused ? "admin.bonus.excused" : "admin.bonus.excuse")}
              </button>
            </div>
          ))}
          <button type="button" aria-pressed={bonus.isForfeited} onClick={() => onChange({ change: "forfeit", userId, on: !bonus.isForfeited })}
            className={`mt-2 w-full rounded-lg py-1.5 text-[11px] font-bold ${bonus.isForfeited ? "bg-amber-400 text-black" : "bg-white/10 text-white/70"}`}>
            {t(bonus.isForfeited ? "admin.bonus.restore" : "admin.bonus.forfeit")}
          </button>
        </>
      )}
    </div>
  );
}
