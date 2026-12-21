// Open a TikTok link in the TikTok app on an Android phone instead of the TikTok website.
// A phone browser keeps https links in the browser; an "intent://" link asks Android for the app and falls back to the website if there is none.
// iPhone and computers keep the normal link (an iPhone opens the app by itself from Safari). Inside the Reborn app the normal link is handed to the phone already.

const TIKTOK_HOST = /^(www\.|m\.|vm\.)?tiktok\.com$/i;

export function appLinkFor(url: string, userAgent: string, inRebornApp = false): string {
  if (inRebornApp || !/Android/i.test(userAgent)) return url;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return url; }
  if (!TIKTOK_HOST.test(parsed.hostname)) return url;
  const path = `${parsed.hostname}${parsed.pathname}${parsed.search}`;
  return `intent://${path}#Intent;scheme=https;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

// Click handler for a normal <a href={url}>: on Android the TikTok app is asked for first.
export function openInApp(event: { preventDefault: () => void }, url: string) {
  const inApp = typeof window !== "undefined" && !!(window as any).__REBORN_NATIVE_APP__;
  const target = appLinkFor(url, typeof navigator === "undefined" ? "" : navigator.userAgent, inApp);
  if (target === url) return;
  event.preventDefault();
  window.location.href = target;
}
