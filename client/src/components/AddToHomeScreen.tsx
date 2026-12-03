import { useState } from "react";
import { Share, SquarePlus } from "lucide-react";
import { phoneKind } from "@shared/homeScreen";
import { useTranslation } from "@/lib/i18n";
import { isStandalone } from "@/lib/push";

// Android Chrome offers its own install box, once and early: keep it for the button.
interface InstallPrompt extends Event { prompt: () => Promise<unknown> }
let savedPrompt: InstallPrompt | null = null;
window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); savedPrompt = event as InstallPrompt; });

const STEPS = {
  ios: ["ac.home.ios1", "ac.home.ios2", "ac.home.ios3"],
  "ios-inapp": ["ac.home.inApp", "ac.home.ios1", "ac.home.ios2", "ac.home.ios3"],
  android: ["ac.home.android1", "ac.home.android2"],
};

// An iPhone does not let a web page add itself: the button shows the taps to make. Hidden once opened from the home screen, and inside our phone app.
export function AddToHomeScreen() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const kind = phoneKind(navigator.userAgent);
  if (!kind || isStandalone() || (window as any).ReactNativeWebView) return null;

  const handleClick = async () => {
    if (!savedPrompt) return setIsOpen((open) => !open);
    const prompt = savedPrompt;
    savedPrompt = null; // the browser allows each box to be shown only once
    await prompt.prompt();
  };

  return (
    <div className="mb-5">
      <button type="button" onClick={handleClick} aria-expanded={isOpen} className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-sm font-bold text-amber-100">
        <SquarePlus className="h-4 w-4" /> {t("ac.home.add")}
      </button>
      {isOpen && (
        <ol className="mt-2 space-y-2 rounded-xl border border-white/10 bg-black/50 p-4 text-sm text-white/85">
          {STEPS[kind].map((key, index) => (
            <li key={key} className="flex gap-2">
              <span className="font-bold text-amber-300">{index + 1}.</span>
              <span className="flex-1">{t(key)}{key === "ac.home.ios1" && <Share className="ml-1 inline h-4 w-4 align-text-bottom text-sky-300" />}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
