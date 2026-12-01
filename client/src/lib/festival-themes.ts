import { appMoney } from "@/lib/money";
import { activeFestival, type FestivalId } from "@/lib/festivals";

export interface FestivalTheme {
  accent: string;
  accent2: string;
  // Colours of the four kinds of bulb in the string of lights.
  bulbs: [string, string, string, string];
  // What falls over the screen; null = plain snow.
  particles: string[] | null;
  // Worn by the egg on the home page's puzzle button.
  hat: string;
}

const RED = "#dc2626";
const GOLD = "#fbbf24";
const GREEN = "#16a34a";
const ORANGE = "#f97316";
const PURPLE = "#a855f7";
const PINK = "#ec4899";
const WHITE = "#f8fafc";
const BLUE = "#60a5fa";

export const FESTIVAL_THEMES: Record<FestivalId, FestivalTheme> = {
  christmas: { accent: RED, accent2: GREEN, bulbs: ["#ef4444", "#22c55e", GOLD, BLUE], particles: null, hat: "🎅" },
  newyear: { accent: GOLD, accent2: PURPLE, bulbs: [GOLD, WHITE, PURPLE, PINK], particles: ["🎆", "✨", "🎉", "🥂"], hat: "🥳" },
  cny: { accent: RED, accent2: GOLD, bulbs: ["#ef4444", GOLD, "#ef4444", GOLD], particles: ["🧧", "🏮", "🪙", "🧨"], hat: "🧧" },
  cnylead: { accent: RED, accent2: GOLD, bulbs: ["#ef4444", GOLD, "#ef4444", GOLD], particles: ["🧧", "🏮", "🪙"], hat: "🏮" },
  valentine: { accent: PINK, accent2: "#f43f5e", bulbs: [PINK, "#f43f5e", WHITE, "#fb7185"], particles: ["💖", "💕", "🌹"], hat: "💘" },
  ramadan: { accent: GREEN, accent2: GOLD, bulbs: [GOLD, "#22c55e", WHITE, GOLD], particles: ["🌙", "⭐", "🏮"], hat: "🌙" },
  eidfitr: { accent: GREEN, accent2: GOLD, bulbs: [GOLD, "#22c55e", WHITE, GOLD], particles: ["🌙", "⭐", "🕌"], hat: "🌙" },
  eidadha: { accent: GREEN, accent2: GOLD, bulbs: [GOLD, "#22c55e", WHITE, GOLD], particles: ["🌙", "⭐", "🐑"], hat: "🌙" },
  indonesia: { accent: RED, accent2: WHITE, bulbs: ["#ef4444", WHITE, "#ef4444", WHITE], particles: ["🇮🇩", "🎉", "✨"], hat: "🇮🇩" },
  singapore: { accent: "#ef4444", accent2: WHITE, bulbs: ["#ef4444", WHITE, "#ef4444", WHITE], particles: ["🇸🇬", "🎆", "✨"], hat: "🇸🇬" },
  malaysia: { accent: "#2563eb", accent2: GOLD, bulbs: ["#ef4444", WHITE, "#2563eb", GOLD], particles: ["🇲🇾", "🎆", "✨"], hat: "🇲🇾" },
  midautumn: { accent: "#f59e0b", accent2: "#ef4444", bulbs: [GOLD, "#ef4444", WHITE, "#f59e0b"], particles: ["🥮", "🌕", "🏮"], hat: "🥮" },
  dragonboat: { accent: GREEN, accent2: GOLD, bulbs: ["#22c55e", GOLD, "#ef4444", WHITE], particles: ["🐉", "🛶", "🌿"], hat: "🐉" },
  deepavali: { accent: ORANGE, accent2: PURPLE, bulbs: [ORANGE, GOLD, PURPLE, PINK], particles: ["🪔", "✨", "🎆"], hat: "🪔" },
  halloween: { accent: ORANGE, accent2: "#7c3aed", bulbs: [ORANGE, "#7c3aed", GREEN, ORANGE], particles: ["🎃", "🦇", "👻"], hat: "🎃" },
  easter: { accent: "#a78bfa", accent2: "#34d399", bulbs: ["#a78bfa", "#34d399", GOLD, PINK], particles: ["🥚", "🐣", "🌷"], hat: "🐣" },
  islamicnewyear: { accent: GREEN, accent2: GOLD, bulbs: [GOLD, "#22c55e", WHITE, GOLD], particles: ["🌙", "⭐", "🕌"], hat: "🕌" },
  maulid: { accent: GREEN, accent2: WHITE, bulbs: ["#22c55e", WHITE, GOLD, "#22c55e"], particles: ["🌙", "⭐", "🕌"], hat: "🌙" },
  isra: { accent: "#2563eb", accent2: GOLD, bulbs: [BLUE, GOLD, WHITE, BLUE], particles: ["🌙", "⭐", "✨"], hat: "🌙" },
  thaipusam: { accent: ORANGE, accent2: GOLD, bulbs: [ORANGE, GOLD, "#ef4444", GOLD], particles: ["🪔", "🌺", "✨"], hat: "🪔" },
  vesak: { accent: "#f59e0b", accent2: WHITE, bulbs: [GOLD, WHITE, "#f59e0b", PINK], particles: ["🪷", "🏮", "✨"], hat: "🪷" },
  qingming: { accent: GREEN, accent2: WHITE, bulbs: ["#22c55e", WHITE, "#86efac", WHITE], particles: ["🌿", "🌸", "🕯️"], hat: "🌿" },
  qixi: { accent: PINK, accent2: PURPLE, bulbs: [PINK, PURPLE, WHITE, "#fb7185"], particles: ["💞", "🌸", "✨"], hat: "💞" },
  zhongyuan: { accent: ORANGE, accent2: "#7c3aed", bulbs: [ORANGE, GOLD, "#7c3aed", ORANGE], particles: ["🏮", "🕯️"], hat: "🏮" },
  mothersday: { accent: PINK, accent2: "#fb7185", bulbs: [PINK, WHITE, "#fb7185", GOLD], particles: ["💐", "🌸", "💖"], hat: "💐" },
  fathersday: { accent: "#2563eb", accent2: GOLD, bulbs: [BLUE, GOLD, WHITE, "#2563eb"], particles: ["💙", "⭐", "🏆"], hat: "🏆" },
  malaysiaday: { accent: "#2563eb", accent2: GOLD, bulbs: ["#ef4444", WHITE, "#2563eb", GOLD], particles: ["🇲🇾", "🎆", "✨"], hat: "🇲🇾" },
  kartini: { accent: PINK, accent2: RED, bulbs: [PINK, WHITE, RED, PINK], particles: ["🌸", "👘", "🇮🇩"], hat: "👘" },
  pancasila: { accent: RED, accent2: WHITE, bulbs: ["#ef4444", WHITE, "#ef4444", WHITE], particles: ["🇮🇩", "⭐", "🦅"], hat: "🦅" },
  heroesday: { accent: RED, accent2: WHITE, bulbs: ["#ef4444", WHITE, "#ef4444", WHITE], particles: ["🇮🇩", "⭐", "🎖️"], hat: "🎖️" },
};

export interface ActiveFestival { id: FestivalId; theme: FestivalTheme }

// The festival the app wears today (null on an ordinary day), for the company's country.
export function currentFestival(date: Date = new Date()): ActiveFestival | null {
  const id = activeFestival(date, appMoney().currency);
  return id ? { id, theme: FESTIVAL_THEMES[id] } : null;
}
