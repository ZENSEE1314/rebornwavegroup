export type PhoneKind = "ios" | "ios-inapp" | "android" | null;

// Browsers inside another app (Facebook, Instagram, Line, WeChat, TikTok, the Google app) have no "Add to Home Screen".
const IN_APP = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|GSA\//i;

export const phoneKind = (userAgent: string, touchPoints = 0): PhoneKind => {
  // Every real iPhone browser names "Safari/"; the plain web view of another app (a link opened inside a chat) does not.
  if (/iphone|ipad|ipod/i.test(userAgent)) return IN_APP.test(userAgent) || !userAgent.includes("Safari/") ? "ios-inapp" : "ios";
  // An iPad, or an iPhone asking for the desktop site, calls itself a Mac: only the touch screen gives it away.
  if (/macintosh/i.test(userAgent) && touchPoints > 1) return "ios";
  return /android/i.test(userAgent) ? "android" : null;
};
