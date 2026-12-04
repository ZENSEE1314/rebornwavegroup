// Ready-made top-up packages the cashier picks on a bill: the customer pays `paid` (kept as RP credits, spend on anything)
// and gets `bonus` spending credit on top (full-price items only, no discount).
export interface TopUpPackage { paid: number; bonus: number }

export const TOPUP_PACKAGES_KEY = "topUpPackages";
const MAX_PACKAGES = 20;

/** A saved or typed list made safe: whole amounts, something paid, no repeats, biggest first. */
export function cleanTopUpPackages(value: unknown): TopUpPackage[] {
  const whole = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));
  const seen = new Map<string, TopUpPackage>();
  for (const item of Array.isArray(value) ? value : []) {
    const paid = whole(item?.paid), bonus = whole(item?.bonus);
    if (paid > 0) seen.set(`${paid}+${bonus}`, { paid, bonus });
  }
  return Array.from(seen.values()).sort((a, b) => b.paid - a.paid).slice(0, MAX_PACKAGES);
}
