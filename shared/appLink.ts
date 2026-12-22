// Open a TikTok link in the TikTok app, on the profile itself — not the
// TikTok website, whose "open in app" prompt loses the profile.
//
// Android: an intent:// link pinned to the TikTok package. Without the
// package, Android hands the link back to the browser and the guest lands
// on tiktok.com. The profile URL stays as the fallback when the app is
// not installed.
// iPhone: TikTok's own snssdk1233:// scheme with the username, because
// universal links do not fire from inside other apps' browsers. If the
// app does not take over (not installed), openInApp falls back to the
// profile on the web after a short wait.
// Computers keep the normal link.

const TIKTOK_HOST = /^(www\.|m\.|vm\.)?tiktok\.com$/i;
const TIKTOK_PACKAGE = "com.zhiliaoapp.musically";

export function appLinkFor(url: string, userAgent: string): string {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return url; }
  if (!TIKTOK_HOST.test(parsed.hostname)) return url;

  if (/Android/i.test(userAgent)) {
    const path = `${parsed.hostname}${parsed.pathname}${parsed.search}`;
    return `intent://${path}#Intent;scheme=https;package=${TIKTOK_PACKAGE};action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  }

  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    const profile = parsed.pathname.match(/^\/@([\w.]+)\/?$/);
    if (profile) return `snssdk1233://user?uniqueId=${encodeURIComponent(profile[1])}`;
    const video = parsed.pathname.match(/\/video\/(\d+)/);
    if (video) return `snssdk1233://aweme/detail/${video[1]}`;
  }

  return url;
}

// Click handler for a normal <a href={url}>: the TikTok app is asked for
// first; the web profile is only the fallback when there is no app.
export function openInApp(event: { preventDefault: () => void }, url: string) {
  const target = appLinkFor(url, typeof navigator === "undefined" ? "" : navigator.userAgent);
  if (target === url) return;
  event.preventDefault();
  if (target.startsWith("snssdk1233://")) {
    // No app installed means the scheme does nothing; if this page is
    // still in front after a moment, send the guest to the web profile.
    const fallback = window.setTimeout(() => {
      if (!document.hidden) window.location.href = url;
    }, 1200);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) window.clearTimeout(fallback);
    }, { once: true });
  }
  window.location.href = target;
}
