// Members type a singer's pinyin letters ("lsj" or "lishengjie" for 李圣杰). The song system only matches the name as written, so the letters are matched here.
import { pinyin } from "pinyin-pro";

const LETTERS = /^[a-z]{2,}$/;
const letters = (query: string) => query.toLowerCase().replace(/\s+/g, "");
export const isPinyinQuery = (query: string) => LETTERS.test(letters(query));

export function singersByPinyin<T extends { name: string }>(singers: T[], query: string): T[] {
  const want = letters(query);
  return singers.filter((singer) => {
    const words = /[\u3400-\u9fff]/.test(singer.name) ? pinyin(singer.name, { toneType: "none", type: "array" }) : [];
    return words.map((word) => word[0]).join("").startsWith(want) || words.join("").startsWith(want);
  });
}
