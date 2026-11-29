const KNOWN_TIERS = ["bronze", "silver", "gold", "rainbow"];

export function eggImage(tier: string): string {
  return `/eggs/${KNOWN_TIERS.includes(tier) ? tier : "bronze"}.webp`;
}
