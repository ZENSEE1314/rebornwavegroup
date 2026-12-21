// Filters for the song lists: by the language of the title and by how many words (characters) the title has.
// The song system sends no language or length, so both are read from the title itself.

export type SongLang = "" | "zh" | "en" | "id" | "ja" | "ko";
export type SongFilter = { lang: SongLang; words: number }; // words 0 = any; MAX_WORDS_STEP means that many or more

export const MAX_WORDS_STEP = 9;
export const SONG_LANGS: SongLang[] = ["zh", "en", "id", "ja", "ko"];

const BRACKETS = /\([^)]*\)|（[^）]*）|\[[^\]]*\]|【[^】]*】/g;
const HAN = /[\u3400-\u9fff]/;
const KANA = /[\u3040-\u30ff]/;
const HANGUL = /[\uac00-\ud7af\u1100-\u11ff]/;
const WORD = /[A-Za-z0-9\u00c0-\u024f]+/g;
const ASIAN = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af\u1100-\u11ff]/g;

// Common Indonesian / Malay words: a title in Latin letters with one of them is Bahasa, otherwise English.
const BAHASA_WORDS = new Set([
  "aku", "kamu", "kau", "dia", "kita", "kami", "mereka", "engkau", "anda", "saya", "awak",
  "cinta", "hati", "rindu", "sayang", "kasih", "rasa", "mimpi", "mata", "hujan", "bintang", "malam", "pagi", "hari", "bulan", "langit", "senja",
  "yang", "dan", "untuk", "tak", "tidak", "bukan", "dengan", "dari", "ini", "itu", "ada", "tiada", "mau", "ingin", "jangan", "dalam", "pada",
  "selamat", "tinggal", "pergi", "pulang", "kembali", "bila", "saat", "sebuah", "seperti", "selalu", "masih", "hanya", "karena", "tanpa", "lagi", "sudah", "belum", "sampai",
  "tolong", "maaf", "terima", "kasihku", "cintaku", "hatiku", "separuh", "bahagia", "sedih", "rindukan", "menangis", "lupakan", "pernah", "semua", "setia", "kenangan", "sahabat", "ibu", "bapak", "kampung",
]);

const stripBrackets = (title: string) => String(title || "").replace(BRACKETS, " ");

// Chinese, Japanese and Korean letters count one each; a word in Latin letters counts one.
export function titleWords(title: string): number {
  const text = stripBrackets(title);
  const asian = (text.match(ASIAN) || []).length;
  const latin = (text.replace(ASIAN, " ").match(WORD) || []).length;
  return asian + latin;
}

export function songLanguage(title: string): SongLang {
  const text = stripBrackets(title);
  if (HANGUL.test(text)) return "ko";
  if (KANA.test(text)) return "ja";
  if (HAN.test(text)) return "zh";
  const words = (text.toLowerCase().match(WORD) || []);
  if (words.length === 0) return "";
  return words.some((word) => BAHASA_WORDS.has(word)) ? "id" : "en";
}

export const isFilterOn = (filter: SongFilter) => !!filter.lang || filter.words > 0;

export function songPasses<T extends { title?: string }>(song: T, filter: SongFilter): boolean {
  const title = song.title || "";
  if (filter.lang && songLanguage(title) !== filter.lang) return false;
  if (filter.words > 0) {
    const count = titleWords(title);
    if (filter.words >= MAX_WORDS_STEP ? count < MAX_WORDS_STEP : count !== filter.words) return false;
  }
  return true;
}

export function filterSongs<T extends { title?: string }>(songs: T[], filter: SongFilter): T[] {
  return isFilterOn(filter) ? songs.filter((song) => songPasses(song, filter)) : songs;
}
