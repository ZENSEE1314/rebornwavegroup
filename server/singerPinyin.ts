// Members type a singer's pinyin letters ("lsj" or "lishengjie" for 李圣杰). The song system only matches the name as written, and its own singer list leaves
// people out, so the letters are matched against the singers of its song list (boxSingerNames.json: [name, songs], most songs first).
import { pinyin } from "pinyin-pro";
import singerRows from "./boxSingerNames.json";

const LETTERS = /^[a-z]{2,}$/;
const letters = (query: string) => query.toLowerCase().replace(/\s+/g, "");
export const isPinyinQuery = (query: string) => LETTERS.test(letters(query));

export interface NamedSinger { name: string; songs: number }
let index: Array<NamedSinger & { initials: string; full: string }> | null = null;
function singerIndex() {
  index ||= (singerRows as Array<[string, number]>).map(([name, songs]) => {
    const words = pinyin(name, { toneType: "none", type: "array", surname: "head" });
    return { name, songs, initials: words.map((word) => word[0]).join(""), full: words.join("") };
  });
  return index;
}

export function singersByPinyin(query: string): NamedSinger[] {
  const want = letters(query);
  // Whole initials first ("lsj" = 李圣杰 before 刘三姐妹), then the start of the initials or of the full pinyin; each group most songs first.
  const exact = singerIndex().filter((s) => s.initials === want);
  const starts = singerIndex().filter((s) => s.initials !== want && (s.initials.startsWith(want) || s.full.startsWith(want)));
  return [...exact, ...starts].map(({ name, songs }) => ({ name, songs }));
}
