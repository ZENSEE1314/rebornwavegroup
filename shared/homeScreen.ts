export type PhoneKind = "ios" | "ios-inapp" | "android" | null;

// Browsers inside another app (Facebook, Instagram, Line, WeChat, TikTok) have no "Add to Home Screen".
const IN_APP = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|musical_ly/i;

export const phoneKind = (userAgent: string): PhoneKind => {
  if (/iphone|ipad|ipod/i.test(userAgent)) return IN_APP.test(userAgent) ? "ios-inapp" : "ios";
  return /android/i.test(userAgent) ? "android" : null;
};
