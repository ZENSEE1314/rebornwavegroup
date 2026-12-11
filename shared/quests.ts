// Quests: a member does something for the club (review, post, follow), sends a screenshot, staff approve it,
// and the reward (a free drink) lands in the member's prizes to be redeemed at the counter.

export const QUEST_KEYS = ["google", "post", "follow"] as const;
export type QuestKey = (typeof QUEST_KEYS)[number];
export type QuestStatus = "pending" | "approved" | "rejected";

export interface QuestConfig {
  enabled: Record<QuestKey, boolean>;
  reward: string;
  googleUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
}

export const MAX_PROOF_CHARS = 1_500_000;
const DEFAULT_REWARD = "1 Ladies Drink";
const MAX_REWARD_CHARS = 60;
const MAX_URL_CHARS = 300;

const REBORN_LINKS = {
  googleUrl: "https://www.google.com/maps/search/?api=1&query=Reborn+Wave+House+Batam",
  instagramUrl: "https://www.instagram.com/rebornwavegroup/",
  tiktokUrl: "https://www.tiktok.com/@reborn.wave.group",
};

/** Reborn starts with its quests on; another company switches its own on after adding its links. */
export function defaultQuestConfig(isReborn: boolean): QuestConfig {
  return {
    enabled: { google: isReborn, post: isReborn, follow: isReborn },
    reward: DEFAULT_REWARD,
    ...(isReborn ? REBORN_LINKS : { googleUrl: "", instagramUrl: "", tiktokUrl: "" }),
  };
}

const webAddress = (raw: unknown, fallback: string): string => {
  if (typeof raw !== "string") return fallback;
  const value = raw.trim().slice(0, MAX_URL_CHARS);
  return value === "" || /^https:\/\/[^\s]+$/i.test(value) ? value : fallback;
};

export function cleanQuestConfig(raw: unknown, base: QuestConfig): QuestConfig {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const enabled = { ...base.enabled };
  for (const key of QUEST_KEYS) if (typeof input.enabled?.[key] === "boolean") enabled[key] = input.enabled[key];
  const reward = typeof input.reward === "string" ? input.reward.trim().slice(0, MAX_REWARD_CHARS) : "";
  return {
    enabled,
    reward: reward || base.reward,
    googleUrl: webAddress(input.googleUrl, base.googleUrl),
    instagramUrl: webAddress(input.instagramUrl, base.instagramUrl),
    tiktokUrl: webAddress(input.tiktokUrl, base.tiktokUrl),
  };
}

/** A quest is offered when it is switched on and has somewhere to send the member. */
export function isQuestOpen(config: QuestConfig, key: QuestKey): boolean {
  if (!config.enabled[key]) return false;
  if (key === "google") return !!config.googleUrl;
  return !!(config.instagramUrl || config.tiktokUrl);
}

export const isQuestKey = (value: unknown): value is QuestKey => QUEST_KEYS.includes(value as QuestKey);

/** The screenshot as sent by the app, or null when it is not a picture or is too big. */
export function cleanProof(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_PROOF_CHARS) return null;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(raw) ? raw : null;
}
