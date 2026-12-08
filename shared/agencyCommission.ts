// Commission on a bill brought by an agency: the agency's % and an extra % for the PR / staff who brought them. Both are worked out on the
// items that may earn commission only, after discount, without service fee and tax (the same line rules as shared/referral.ts).
import { referralCommission, type ReferralLine } from "./referral";

export interface AgencyRates { agencyPercent: number; bringerPercent: number }
export const DEFAULT_AGENCY_RATES: AgencyRates = { agencyPercent: 15, bringerPercent: 5 };

const percentOr = (value: unknown, fallback: number) => {
  const n = Number(value);
  return value === "" || value === null || !Number.isFinite(n) ? fallback : Math.max(0, Math.min(100, n));
};

export const cleanAgencyRates = (raw: any): AgencyRates => ({
  agencyPercent: percentOr(raw?.agencyPercent, DEFAULT_AGENCY_RATES.agencyPercent),
  bringerPercent: percentOr(raw?.bringerPercent, DEFAULT_AGENCY_RATES.bringerPercent),
});

/** The part of a bill that earns agency commission: promo-priced, free, package and no-commission lines are left out. */
export const agencyBase = (lines: ReferralLine[], subtotal: number, discount: number): number =>
  referralCommission(lines, { subtotal, discount, total: 1, due: 1, percent: 0 }).base;
