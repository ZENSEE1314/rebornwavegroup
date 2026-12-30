import { useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { phoneKind } from "@shared/homeScreen";
import { useTranslation } from "@/lib/i18n";

// Android Chrome offers its own install box, once and early: keep it for the button.
// Browsers cannot silently add to the home screen: one tap here opens Chrome's
// own Install box, and the user confirms there. iPhone has no such box at all.
interface InstallPrompt extends Event { prompt: () => Promise<unknown>; userChoice?: Promise<{ outcome: string }> }
let savedPrompt: InstallPrompt | null = null;
window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); savedPrompt = event as InstallPrompt; });

// Built by .github/workflows/android-app-apk.yml from mobile/ (Expo) and
// published to this fixed release, so the link never changes.
const ANDROID_APK_URL = "https://github.com/ZENSEE1314/rebornwavegroup/releases/download/android-latest/reborn-wave.apk";

const STEPS = {
  ios: ["ac.home.ios1", "ac.home.ios2", "ac.home.ios3"],
  "ios-inapp": ["ac.home.inApp", "ac.home.ios1", "ac.home.ios2", "ac.home.ios3"],
  android: ["ac.home.android1", "ac.home.android2"],
};

export function AddToHomeScreen() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const kind = phoneKind(navigator.userAgent, navigator.maxTouchPoints);
  const isAndroid = /android/i.test(navigator.userAgent);

  const handleAddHome = async () => {
    if (savedPrompt) {
      const prompt = savedPrompt;
      savedPrompt = null; // the browser allows each box to be shown only once
      await prompt.prompt();
      return;
    }
    setIsOpen((open) => !open);
  };
  const loginAddress = `${window.location.origin}/login`;
  const handleCopy = () => navigator.clipboard?.writeText(loginAddress).then(() => setIsCopied(true), () => {});

  return (
    <div className="mb-5 space-y-2">
      {/* 1. Real Android app file: tap downloads the APK, then tap the file to install. */}
      <a href={ANDROID_APK_URL} download className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-black">
        <Download className="h-4 w-4" /> Download Android App
      </a>
      {isAndroid && <p className="text-center text-xs text-white/60">Tap download, then open the file and tap Install. 下载后打开文件点安装。Unduh, buka file, ketuk Pasang.</p>}
      {/* 2. No download: Chrome's install box adds the icon to the home screen. */}
      <button type="button" onClick={handleAddHome} aria-expanded={isOpen} className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-sm font-bold text-amber-100">
        <SquarePlus className="h-4 w-4" /> {t("ac.home.add")}
      </button>
      {isOpen && (
        <div className="rounded-xl border border-white/10 bg-black/50 p-4 text-sm text-white/85">
          <ol className="space-y-2">
            {(kind ? STEPS[kind] : []).map((key, index) => (
              <li key={key} className="flex gap-2">
                <span className="font-bold text-amber-300">{index + 1}.</span>
                <span className="flex-1">{t(key)}{key === "ac.home.ios1" && <Share className="ml-1 inline h-4 w-4 align-text-bottom text-sky-300" />}</span>
              </li>
            ))}
          </ol>
          {!kind && <p>Install app: open your browser menu (⋮) → Install app / Add to Home Screen. 安装应用：浏览器菜单 → 安装应用。Pasang aplikasi: menu browser → Pasang aplikasi.</p>}
          {kind && kind !== "android" && (
            <div className="mt-3 border-t border-white/10 pt-3 text-white/70">
              <p>{t("ac.home.iosMissing")}</p>
              <p className="mt-2 select-all break-all text-center font-semibold text-white">{loginAddress}</p>
              <button type="button" onClick={handleCopy} className="mt-2 w-full rounded-lg border border-white/20 px-3 py-2 font-semibold text-white">
                {t(isCopied ? "ac.home.copied" : "ac.home.copy")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
