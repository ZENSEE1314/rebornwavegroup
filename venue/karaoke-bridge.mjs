// Karaoke bridge: runs on a PC at the venue (Node 18+, no packages) and joins our song queue to the karaoke box on the venue Wi-Fi
// (the box's own "phone song ordering" page, e.g. http://192.168.100.4:8084/demo/). Our app keeps the fair queue; this program
//   - takes the song that is "on now" in the app, finds it in the box's song list and orders it on the box (CommandServlet Add1),
//   - waits until the box is idle again (nothing playing or waiting) and then tells the app the song ended (POST /api/karaoke/next),
//   - cuts the song on the box (Skip) when the app skipped or cancelled it.
// It only adds a song when the box is idle, so songs ordered by hand on the box are never mixed up with ours.
//
//   CLOUD_URL=https://rebornwave.group KARAOKE_TOKEN=xxxx BOX_URL=http://192.168.100.4:8084/demo node venue/karaoke-bridge.mjs
// Optional: TENANT_SLUG (a company on the shared host), POLL_MS (default 1500). BOX_URL can be left out: the box is found on the network by itself
// (and remembered in karaoke-box.json); the setup file from Admin > Requests > Karaoke system sets everything up for a new PC.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Told to the app on every call: 2 = this program keeps every song ordered on the box while "Song system songs" is on (older copies cut them to "Songs per turn").
const BRIDGE_VERSION = "2";
const DEFAULT_POLL_MS = 1500;
const BOX_TIMEOUT_MS = 8000;
const CONTROL_EVERY_MS = 700;   // buttons pressed in the app are read on their own loop so a slow song round never holds them up
const CLOUD_TIMEOUT_MS = 20000;
const CLOUD_TRIES = 3;            // a call to the app that fails on the venue line (network error, 5xx) is tried again, so an answer is not lost
const CLOUD_RETRY_WAIT_MS = 400;
const STATE_EVERY_MS = 10000;
const NOT_STARTED_MS = 25000; // the box took a song but never showed it as busy: give up on it
const GONE_CONFIRM_ROUNDS = 3; // a song missing from the box list / an idle count must repeat this many rounds in a row before it counts as finished: one stale read (empty, truncated, or without the playing song) must never skip a song that is playing
const GONE_CONFIRM_MS = 12000; // ...and, when the box list cannot prove it moved on (empty list), stay missing this long: 3 rounds is only ~4.5 s, and a busy box / weak Wi-Fi can return bad lists for longer than that mid-song (the intermittent auto-skip). A non-empty list that counts no hidden song proves the box moved on, so that finishes at 3 rounds and turn order is kept.
const GONE_HIDDEN_MS = 60000; // while the box counts more songs than it lists, a song is playing that the list hides: a missing live song then needs this long before it counts as finished
const PLAYER_CALLBACK = "cb";
const MIN_LOOKAHEAD = 2;   // from this many songs on the box the bridge loads songs ahead (the app's setting; 0 / 1 = one song at a time)
const MAX_MOVE_TRIES = 3; // the box did not take a "play next" this many times for the same songs: leave its order alone
const MAX_LOOKAHEAD = 30; // the app's "all waiting songs" choice
const JOB_POLL_TIMEOUT_MS = 30000; // the app holds the request up to 20 s
const RETRY_AFTER_ERROR_MS = 3000;
const SEARCH_PAGES = 3;          // pages (15 songs each) read per search text for a member's search
const FIND_PAGES = 40;           // pages read when looking for the one requested song by its initials
const BOX_PAGE_SIZE = 15;
const PHOTO_PARALLEL = 8;        // singer photos fetched side by side
const CATALOG_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "karaoke-catalog.json"); // the box's whole song list, kept next to the program
const SINGERS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "karaoke-singers.json"); // the singers (name + photo file), kept next to the program
const CATALOG_MAX_AGE_MS = 7 * 24 * 3600 * 1000; // the box's song list rarely changes: a restart should not re-read 13,600 pages (a few minutes of load on the box) every day
const SINGERS_PAGE = 24;
const NEW_SONGS_MAX = 150; // how far back from the end of the box's list "New songs" goes
// Groups the box files songs under (not artists): never listed as a singer.
const CATEGORY_RE = /(songs?|music|hits?|oldies|karaoke|歌曲|金曲|老歌|经典|热门|新歌|排行)\s*$|^(korean|japanese|english|chinese|cantonese|hokkien|indonesian|malay|thai|vietnamese)\b/i; // list categories such as "Korean Songs"
const GROUP_SINGERS = new Set(["男歌手", "女歌手", "男女对唱", "组合", "乐队", "合唱", "群星", "其他", "其它"]);
const SINGER_SONGS_PAGE = 30;
const NO_PHOTO = "singer_photo.png";
const PHOTO_FILE = /^[A-Za-z0-9_.-]{1,60}\.(jpg|jpeg|png)$/i;
const CRAWL_WORKERS = 4;
const CRAWL_RETRIES = 3;
const LOCAL_RESULT_LIMIT = 40;
const hasChinese = (text) => /[\u3400-\u9fff]/.test(String(text || ""));

// The box answers with JSONP: cb({...}); the song list inside is itself a JSON string.
export function parseJsonp(text) {
  const start = text.indexOf("(");
  const end = text.lastIndexOf(")");
  if (start < 0 || end < start) throw new Error("not a JSONP answer");
  return JSON.parse(text.slice(start + 1, end));
}

const plain = (value) => String(value || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The best song of the box's search result for a requested title / artist: same title first, local songs before cloud ones.
export function pickSong(results, title, artist) {
  const wantTitle = plain(title);
  const wantArtist = plain(artist);
  let best = null;
  let bestScore = 0;
  for (const song of results) {
    const gotTitle = plain(song.sONGNAME);
    let score = 0;
    if (gotTitle === wantTitle) score += 10;
    else if (gotTitle.includes(wantTitle) || wantTitle.includes(gotTitle)) score += 4;
    else continue;
    if (wantArtist && plain(song.sINGER).includes(wantArtist)) score += 5;
    if (!song.cLOUD) score += 1;
    if (score > bestScore) { best = song; bestScore = score; }
  }
  return best;
}

// The box writes "<the title in pinyin>  <singer>, <singer>" into the singer field: the singers are what follows the double space.
export function singerNames(sINGER) {
  const parts = String(sINGER || "").split(/\s{2,}/);
  return (parts.length > 1 ? parts.slice(1).join(" ") : parts[0]).split(/[,\uff0c\u3001]/).map((x) => x.trim()).filter(Boolean);
}
const keepBrackets = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The song the box really has for a requested title and singer: the same title (a bracket like (T.I) is ignored) and, when the singer is known, that singer.
// Never a partial match: a wrong song is worse than none. Songs that are on the box itself come before cloud ones.
export function exactSong(results, title, artist) {
  const wantTitle = plain(title);
  const wantArtist = keepBrackets(artist);
  const matches = results.filter((x) => plain(x.sONGNAME) === wantTitle && (!wantArtist || singerNames(x.sINGER).some((name) => { const got = keepBrackets(name); return got && (got.includes(wantArtist) || wantArtist.includes(got)); })));
  return matches.sort((a, b) => Number(a.cLOUD) - Number(b.cLOUD))[0] || null;
}

// A song of the kept list with its title and singer already simplified for searching.
// "Hebe(田馥甄)" is the singer 田馥甄 in the singers list: the name inside the brackets is the key when there is one.
const singerKey = (token) => { const m = /^(.*?)[(（]([^)）]+)[)）]\s*$/.exec(token); return m ? m[2].trim() : token; };
// The first letter of each word: "Xiao Xing Yun" -> "xxy", what a karaoke system's initials search types (the pinyin initials of a Chinese title).
export function initialsOf(words) { return String(words || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((word) => word[0]).join(""); }
// The title's initials: the box writes the title's pinyin before the double space of the singer field; an English title uses its own words.
function titleInitials(song) {
  const parts = String(song.sINGER || "").split(/\s{2,}/);
  if (parts.length > 1) return initialsOf(parts[0]);
  return hasChinese(song.sONGNAME) ? "" : initialsOf(String(song.sONGNAME || "").replace(/\([^)]*\)/g, " "));
}
// The language and the number of words of a title, read from the title itself. The same rules as shared/songFilter.ts (venue/songFilterParity.test.ts keeps the two equal).
const BAHASA_WORDS = new Set([
  "aku", "kamu", "kau", "dia", "kita", "kami", "mereka", "engkau", "anda", "saya", "awak",
  "cinta", "hati", "rindu", "sayang", "kasih", "rasa", "mimpi", "mata", "hujan", "bintang", "malam", "pagi", "hari", "bulan", "langit", "senja",
  "yang", "dan", "untuk", "tak", "tidak", "bukan", "dengan", "dari", "ini", "itu", "ada", "tiada", "mau", "ingin", "jangan", "dalam", "pada",
  "selamat", "tinggal", "pergi", "pulang", "kembali", "bila", "saat", "sebuah", "seperti", "selalu", "masih", "hanya", "karena", "tanpa", "lagi", "sudah", "belum", "sampai",
  "tolong", "maaf", "terima", "kasihku", "cintaku", "hatiku", "separuh", "bahagia", "sedih", "rindukan", "menangis", "lupakan", "pernah", "semua", "setia", "kenangan", "sahabat", "ibu", "bapak", "kampung",
]);
const stripTitleBrackets = (title) => String(title || "").replace(/\([^)]*\)|（[^）]*）|\[[^\]]*\]|【[^】]*】/g, " ");
const ASIAN_LETTERS = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af\u1100-\u11ff]/g;
const LATIN_WORD = /[A-Za-z0-9\u00c0-\u024f]+/g;
export function titleWords(title) {
  const text = stripTitleBrackets(title);
  return (text.match(ASIAN_LETTERS) || []).length + (text.replace(ASIAN_LETTERS, " ").match(LATIN_WORD) || []).length;
}
export function songLanguage(title) {
  const text = stripTitleBrackets(title);
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(text)) return "ko";
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\u3400-\u9fff]/.test(text)) return "zh";
  const words = text.toLowerCase().match(LATIN_WORD) || [];
  if (!words.length) return "";
  return words.some((word) => BAHASA_WORDS.has(word)) ? "id" : "en";
}
function indexSong(song) {
  const names = singerNames(song.sINGER);
  const keys = names.map(singerKey);
  return { ...song, lg: songLanguage(song.sONGNAME), tw: titleWords(song.sONGNAME), pt: plain(song.sONGNAME), ps: plain(song.sINGER), pi: titleInitials(song), si: keys.filter((key) => !hasChinese(key)).map(initialsOf), names, keys };
}

const SYSTEM_TURN = "system"; // songs picked on the box itself take turns like one more table
const groupOf = (song) => song.table || song.name || String(song.id);

// The order of the box's waiting songs when the box is one more table. `appSongs` are our loaded songs in the fair queue's order ({ id, group, round }),
// `turn` is who has the turn now and for how many songs, `served` the tables that had a turn since the box last had one.
export function turnOrder({ systemIds, appSongs, perTurn, turn, served }) {
  const waiting = [...systemIds];
  const order = turn.who === SYSTEM_TURN ? waiting.splice(0, Math.max(0, perTurn - turn.count)) : [];
  const seen = new Set(turn.who === SYSTEM_TURN ? [] : served);
  let block = null;
  for (const [i, song] of appSongs.entries()) {
    const key = `${song.group}|${song.round}`;
    if (key !== block) {
      const isSameTurn = i === 0 && turn.who === song.group && turn.count < perTurn;
      if (!isSameTurn && seen.has(song.group) && waiting.length) { order.push(...waiting.splice(0, perTurn)); seen.clear(); }
      seen.add(song.group);
      block = key;
    }
    order.push(song.id);
  }
  return [...order, ...waiting];
}

export function createBridge({ cloudUrl, token, boxUrl, tenantSlug = "", fetchImpl = fetch, log = console.log, now = () => Date.now(), catalog: givenCatalog = null, catalogFile = CATALOG_FILE, singers: givenSingers = null, singersFile = SINGERS_FILE, showCloud = true }) {
  const box = boxUrl.replace(/\/+$/, "");
  // This copy's name tag on every call: Admin shows how many bridges are alive (2 copies = every song twice, Analog twice).
  const bridgeClaimId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let bridgeHost = ""; try { bridgeHost = os.hostname(); } catch { /* no host name: the id alone still counts the copy */ }
  const cloud = cloudUrl.replace(/\/+$/, "");
  let sent = null; // { id, code, at, seenBusy, repeatDone } the app's song that is on the box now
  // Loading ahead: the app's songs ordered on the box, in the order the box plays them (the first is playing): { id, code, xH, at, repeatDone }. xH is the box's own number of the song, known once it shows in the box's list.
  let ahead = [];
  const codeOfSong = new Map(); // app song id → the box's song number, or null when the box does not have it
  // The box only has a toggle between the singer's own voice (original / analog) and accompaniment, and cannot tell us which is on: we remember what we last set (it starts as accompaniment).
  let boxVocal = "karaoke";
  let lastStateAt = 0, lastStateCount = -1;
  let staffOrder = []; // the box's numbers of waiting songs in the order staff chose in the app
  const setStaffOrder = (ids) => { staffOrder = ids; lastStateAt = 0; };
  let staffNext = null; // the box's number of the song staff pressed "play next" on
  // Taking turns with the songs picked on the box: who has the turn, and which tables had one since the box's last turn.
  let turn = { who: null, count: 0 };
  const served = new Set();
  let lastTop = null;
  const isTakingTurns = () => systemRule?.on === true;
  const perTurn = () => Math.max(1, Number(systemRule?.perTurn) || 1);
  // The box's whole song list (about 200,000 songs, read once and kept): the box's own search misses many Chinese songs, ours does not.
  let catalog = givenCatalog ? givenCatalog.map(indexSong) : null;
  // The singers of the box (name, photo file, songs in the list): the app shows them as a gallery, most songs first.
  let singers = givenSingers ? givenSingers.map((x) => ({ ...x, pn: plain(x.name), pp: plain(x.pinyin), pq: plain(x.qt_name) })) : null;
  let photoOf = new Map();
  let popular = [];
  const buildSingerIndex = () => {
    if (!singers || !catalog) return;
    photoOf = new Map(singers.filter((x) => x.picture && x.picture !== NO_PHOTO).map((x) => [x.name, x.picture]));
    const counts = new Map();
    for (const song of catalog) for (const key of song.keys) counts.set(key, (counts.get(key) || 0) + 1);
    for (const x of singers) x.songs = counts.get(x.name) || 0;
    const singerInitials = new Map(singers.filter((x) => x.pinyin).map((x) => [x.name, initialsOf(x.pinyin)]));
    for (const song of catalog) song.si = song.keys.map((key) => singerInitials.get(key) || (hasChinese(key) ? "" : initialsOf(key))).filter(Boolean);
    // Gender: the box files songs under the groups "男歌手" / "女歌手" beside the singer's own name, so an artist who shares a song with a group is that gender.
    const male = new Set(), female = new Set();
    for (const song of catalog) {
      const isMale = song.keys.includes("男歌手"), isFemale = song.keys.includes("女歌手");
      if (!isMale && !isFemale) continue;
      for (const key of song.keys) { if (isMale) male.add(key); if (isFemale) female.add(key); }
    }
    for (const x of singers) x.gender = male.has(x.name) && !female.has(x.name) ? "m" : female.has(x.name) && !male.has(x.name) ? "f" : "";
    // A singer's language is the language most of their songs are in.
    const tally = new Map();
    for (const song of catalog) { if (!song.lg) continue; for (const key of song.keys) { const t = tally.get(key) || {}; t[song.lg] = (t[song.lg] || 0) + 1; tally.set(key, t); } }
    for (const x of singers) { const t = tally.get(x.name); x.lang = t ? Object.entries(t).sort((a, b) => b[1] - a[1])[0][0] : ""; }
    popular = singers.filter((x) => x.songs > 0 && !GROUP_SINGERS.has(x.name) && !CATEGORY_RE.test(x.name)).sort((a, b) => b.songs - a.songs || a.name.localeCompare(b.name));
  };
  buildSingerIndex();
  const photoFor = (song) => { for (const key of song.keys) { const file = photoOf.get(key); if (file) return file; } return ""; };
  const songView = (song) => ({ code: song.sONGBM, title: song.sONGNAME, artist: song.names.join(", ") || song.sINGER, photo: photoFor(song), cloud: !!song.cLOUD });

  const boxCall = async (servlet, params) => {
    const query = new URLSearchParams({ ...params, jsonpCallback: PLAYER_CALLBACK });
    const res = await fetchImpl(`${box}/${servlet}?${query}`, { signal: AbortSignal.timeout(BOX_TIMEOUT_MS) });
    return parseJsonp(await res.text());
  };
  const cloudCall = async (method, path, body) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetchImpl(`${cloud}${path}`, {
          method, signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS),
          headers: { "content-type": "application/json", "x-karaoke-token": token, "x-bridge-version": BRIDGE_VERSION, "x-bridge-id": bridgeClaimId, ...(bridgeHost ? { "x-bridge-host": bridgeHost } : {}), ...(tenantSlug ? { "x-tenant-slug": tenantSlug } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) { const failure = new Error(`${path}: ${res.status}`); failure.retry = res.status >= 500; throw failure; }
        return await res.json();
      } catch (error) {
        const isNetwork = error.retry === undefined; // no answer at all (fetch failed, timeout), as opposed to a refusal such as 401
        if (attempt >= CLOUD_TRIES || !(isNetwork || error.retry)) throw error;
        await new Promise((resolve) => setTimeout(resolve, CLOUD_RETRY_WAIT_MS));
      }
    }
  };

  const boxCount = async () => Number((await boxCall("PlaylistServlet", { onSelectPage: "false", click: "false", type: "1" })).number) || 0;
  // Press the box's voice toggle toward `want` — once per change. Two bridges can run at once (POS PC + the box's
  // own app; the PC lock cannot see the box app), and both would see the desired voice differ from theirs and both
  // press MuOr: the voice flips twice and lands back where it was ("Analog double-clicks"). So the change is claimed
  // on the server first; the bridge that loses stands down and trusts the winner pressed it. If the claim cannot be
  // read (old server / line down), press as before rather than never.
  const pressVoice = async (want, song) => {
    if (want === boxVocal) return false;
    let granted = true;
    try { granted = (await cloudCall("POST", "/api/karaoke/vocal-claim", { songId: song?.id, vocal: want, claimId: bridgeClaimId })).granted !== false; } catch { granted = true; }
    if (granted) await boxCall("CommandServlet", { cmd: "MuOr", cmdValue: "" });
    else log(`singer's voice ${want === "original" ? "on" : "off"} already pressed by another bridge: standing down`);
    boxVocal = want;
    return granted;
  };
  // One search text on the box, page after page (the box returns 15 songs a page); stops at the end of the list or when `enough` says so.
  const searchBox = async (text, pages, enough = () => false) => {
    const all = [];
    for (let page = 1; page <= pages; page++) {
      const found = await boxCall("SearchServlet", { songName: text, songType: "", singer: "", lang: "", sortType: "", page: String(page) });
      const list = JSON.parse(found.songList || "[]");
      all.push(...list);
      if (list.length < BOX_PAGE_SIZE || enough(all)) break;
    }
    return all;
  };
  // Songs of the kept list whose title or singer (the box writes the title's pinyin into the singer field) contain the text: best matches first.
  // Letters only (two or more) also match the first letters of the title's pinyin words ("wbng" = 我不难过) or of the singer's name ("zjl" = 周杰伦), like a karaoke system.
  const searchLocal = (text) => {
    const want = plain(text);
    if (!want || !catalog) return [];
    const isInitials = /^[a-z]{2,}$/.test(want);
    const scored = [];
    for (const song of catalog) {
      if (!showCloud && song.cLOUD) continue;
      const inTitle = song.pt.indexOf(want);
      const inSinger = song.ps.indexOf(want);
      const isTitleInitials = isInitials && song.pi.startsWith(want);
      const isSingerInitials = isInitials && (song.si || []).some((letters) => letters.startsWith(want));
      if (inTitle < 0 && inSinger < 0 && !isTitleInitials && !isSingerInitials) continue;
      const wordScore = inTitle < 0 && inSinger < 0 ? Infinity : song.pt === want ? 0 : inTitle === 0 ? 1 : inTitle > 0 ? 2 : 3;
      scored.push({ song, score: Math.min(wordScore, isTitleInitials ? (song.pi === want ? 1.5 : 2.5) : Infinity, isSingerInitials ? 3.5 : Infinity) });
    }
    return scored.sort((a, b) => a.score - b.score || Number(a.song.cLOUD) - Number(b.song.cLOUD)).slice(0, LOCAL_RESULT_LIMIT).map((x) => x.song);
  };
  async function loadCatalog() {
    try {
      if (fs.existsSync(catalogFile) && Date.now() - fs.statSync(catalogFile).mtimeMs < CATALOG_MAX_AGE_MS) {
        catalog = JSON.parse(fs.readFileSync(catalogFile, "utf8")).map(indexSong);
        log(`song list loaded from ${catalogFile}: ${catalog.length} songs`);
        return;
      }
      const first = await boxCall("SearchServlet", { songName: "", songType: "", singer: "", lang: "", sortType: "", page: "1" });
      const lastPage = Number(first.maxPage) || 1;
      log(`reading the box's song list: ${lastPage} pages (a few minutes, searches work meanwhile)`);
      const pages = new Array(lastPage);
      let next = 1, done = 0;
      const worker = async () => {
        while (next <= lastPage) {
          const page = next++;
          for (let attempt = 1; attempt <= CRAWL_RETRIES; attempt++) {
            try { pages[page - 1] = JSON.parse((await boxCall("SearchServlet", { songName: "", songType: "", singer: "", lang: "", sortType: "", page: String(page) })).songList || "[]"); break; }
            catch (error) { if (attempt === CRAWL_RETRIES) { pages[page - 1] = []; log(`page ${page} skipped: ${error.message}`); } }
          }
          if (++done % 2000 === 0) log(`  ${done} / ${lastPage} pages`);
        }
      };
      await Promise.all(Array.from({ length: CRAWL_WORKERS }, worker));
      const raw = pages.flat().map((x) => ({ sONGBM: x.sONGBM, sONGNAME: x.sONGNAME, sINGER: x.sINGER, cLOUD: x.cLOUD }));
      fs.writeFileSync(catalogFile, JSON.stringify(raw));
      catalog = raw.map(indexSong);
      log(`song list ready: ${catalog.length} songs`);
    } catch (error) { log(`song list not read yet: ${error.message}`); }
  }
  async function loadAll() { await loadCatalog(); await loadSingers(); buildSingerIndex(); }
  async function loadSingers() {
    try {
      if (fs.existsSync(singersFile) && Date.now() - fs.statSync(singersFile).mtimeMs < CATALOG_MAX_AGE_MS) {
        singers = JSON.parse(fs.readFileSync(singersFile, "utf8")).map((x) => ({ ...x, pn: plain(x.name), pp: plain(x.pinyin), pq: plain(x.qt_name) }));
        buildSingerIndex();
        log(`singers loaded: ${singers.length}`);
        return;
      }
      const ask = (page) => boxCall("SingerServlet", { singer: "", singerType: "", sortType: "", page: String(page) });
      const lastPage = Number((await ask(1)).maxPage) || 1;
      log(`reading the box's singers: ${lastPage} pages`);
      const pages = new Array(lastPage);
      let next = 1;
      const worker = async () => {
        while (next <= lastPage) {
          const page = next++;
          for (let attempt = 1; attempt <= CRAWL_RETRIES; attempt++) {
            try { pages[page - 1] = JSON.parse((await ask(page)).singerList || "[]"); break; } catch { if (attempt === CRAWL_RETRIES) pages[page - 1] = []; }
          }
        }
      };
      await Promise.all(Array.from({ length: CRAWL_WORKERS }, worker));
      const raw = pages.flat().map((x) => ({ name: x.name, picture: x.picture, pinyin: x.pinyin || "", qt_name: x.qt_name || "" }));
      fs.writeFileSync(singersFile, JSON.stringify(raw));
      singers = raw.map((x) => ({ ...x, pn: plain(x.name), pp: plain(x.pinyin), pq: plain(x.qt_name) }));
      buildSingerIndex();
      log(`singers ready: ${singers.length}`);
    } catch (error) { log(`singers not read yet: ${error.message}`); }
  }
  const findCode = async (song) => {
    if (song.karaokeCode) return song.karaokeCode;
    if (catalog) { const match = exactSong(searchLocal(song.title), song.title, song.artist); if (match) return match.sONGBM; }
    const exact = (all) => exactSong(all, song.title, song.artist);
    for (const text of song.boxQueries?.length ? song.boxQueries : [song.title]) {
      const match = exact(await searchBox(text, text === song.title ? 1 : FIND_PAGES, (all) => !!exact(all)));
      if (match) return match.sONGBM;
    }
    return null;
  };
  // The songs waiting on the box itself, so staff and members can see them next to our queue.
  const rawPlaylist = async () => JSON.parse((await boxCall("PlaylistServlet", { onSelectPage: "true", click: "true", type: "1" })).songList || "[]");
  // One song is in the box's list only once, whoever added it: the extra copies that are waiting are taken off. The song playing (first) is never touched,
  // and the copy the bridge ordered itself is the one kept.
  const boxPlaylist = async () => {
    const list = await rawPlaylist();
    const ours = new Set(ahead.map((e) => e.xH).filter(Boolean));
    const isOurs = (x) => ours.has(String(x.xH ?? ""));
    const kept = new Map(); // song number -> the entry that stays
    for (const x of list) {
      const code = String(x.sONGBM ?? "");
      if (code && (!kept.has(code) || (kept.get(code) !== list[0] && !isOurs(kept.get(code)) && isOurs(x)))) kept.set(code, x);
    }
    const extra = list.filter((x, i) => i > 0 && x.xH && x.sONGBM && kept.get(String(x.sONGBM)) !== x);
    for (const x of extra) { await boxCall("CommandServlet", { cmd: "Del1", cmdValue: String(x.xH) }); log(`"${x.sONGNAME}" was on the box twice: the extra copy taken off`); }
    return list.filter((x) => !extra.includes(x));
  };
  // Order a song on the box, unless it is already in its list (then that copy is used).
  const addToBox = async (code) => {
    if ((await rawPlaylist()).some((x) => String(x.sONGBM) === String(code))) return;
    await boxCall("CommandServlet", { cmd: "Add1", cmdValue: code });
  };
  let systemRule = null; // { on, perTurn } from the app's queue board, set each round
  async function reportBoxState(count, known = null) {
    lastStateAt = now(); lastStateCount = count;
    try {
      const list = known ?? (count > 0 ? await boxPlaylist() : []);
      // The box counts the song playing plus the ones waiting. When it counts more than its list holds, the playing song is not in the list,
      // so the first song of the list is waiting, not playing: the app is told, and does not show that first song as "on now".
      let playingHidden = false;
      try { playingHidden = (await boxCount()) > list.length; } catch { /* no count: keep the list's own meaning */ }
      const ours = new Set(ahead.map((e) => e.xH).filter(Boolean));
      // The song the app itself ordered is in the box's list too: leave it out so it is not shown twice (the box's own number xH lets the app remove or move a song).
      const own = sent ? list.findIndex((x) => String(x.sONGBM) === String(sent.code)) : -1;
      const isOurs = (x, i) => i === own || ours.has(String(x.xH ?? "")); // marked, so members do not see the app's song twice
      let mine = list.filter((x, i) => !isOurs(x, i));
      let taken = [];
      // Admin › Requests › Song system songs: off = songs ordered on the box itself are taken off (never the one playing); on = they all stay and take turns with the tables.
      if (systemRule && !systemRule.on && !ahead.some((e) => !e.xH) && !(sent && own === -1)) { // not while one of our own songs is still unmatched on the box's list
        const playingNow = mine.length && list[0] === mine[0] ? 1 : 0;
        const cut = mine.slice(playingNow).filter((x) => x.xH);
        taken = cut.slice();
        for (const x of cut.reverse()) { await boxDelete(x, false); log(`song system off: took "${x.sONGNAME}" off the box`); }
      }
      await cloudCall("POST", "/api/karaoke/box-state", { playingHidden, songs: list.map((x, i) => [x, i]).filter(([x]) => !taken.includes(x)).map(([x, i]) => ({ id: String(x.xH ?? ""), title: x.sONGNAME, artist: singerNames(x.sINGER).join(", "), ...(isOurs(x, i) ? { app: true } : {}) })) });
    } catch (error) { log(`box list not sent: ${error.message}`); }
  }
  const finish = (finishedId, skip, extra = {}) => cloudCall("POST", "/api/karaoke/next", { finishedId, ...(skip ? { skip: true } : {}), ...extra });

  // Buttons the admin or a singer pressed in the app (volume, mute, pause, voice): press them on the box.
  async function pressControlsOnce() {
    try {
      const { commands } = await cloudCall("GET", "/api/karaoke/controls");
      for (const press of commands || []) {
        const [cmd, value = ""] = String(press).split(":"); // "Del1:<id>" = a command with the box's number of one song
        if (cmd === "Order") { setStaffOrder(value.split(",").filter(Boolean)); continue; } // not a button of the box: moveAhead makes the box match
        if (cmd === "Pro2") { setStaffOrder([value, ...staffOrder.filter((id) => id !== value)]); staffNext = value; } // staff put this one first: the app's songs do not jump back over it
        await boxCall("CommandServlet", { cmd, cmdValue: value });
        if (cmd === "MuOr") boxVocal = boxVocal === "original" ? "karaoke" : "original"; // the box's voice button flipped: keep our idea of it right
        log(`admin pressed ${cmd}${value ? ` ${value}` : ""}`);
      }
    } catch (error) { log(`controls not read: ${error.message}`); }
  }

  // ── Loading songs ahead ────────────────────────────────────────────────────────────────────────────
  // With a lookahead the box holds the next songs of the app's fair queue already, so the next song starts the moment one ends (no wait for the app).
  // The app's order decides: the box's list is kept equal to [song on now, next songs ...]. When a table with a turn comes in, the songs now out of order
  // are taken off the box (Del1) and loaded again when their turn comes.
  const boxDelete = (entry, isPlaying) => boxCall("CommandServlet", isPlaying ? { cmd: "Skip", cmdValue: "" } : { cmd: "Del1", cmdValue: String(entry.xH) });
  const codeFor = async (song) => {
    if (song.karaokeCode) return song.karaokeCode;
    if (codeOfSong.has(song.id)) return codeOfSong.get(song.id);
    const code = await findCode(song);
    codeOfSong.set(song.id, code);
    return code;
  };
  async function loadAhead(board, wanted, list = [], playingHidden = false) {
    const desired = [board.nowPlaying, ...(board.queue || [])].filter(Boolean).slice(0, wanted);
    let same = board.nowPlaying ? 1 : 0; // the song on now is already on the box
    while (same < ahead.length && same < desired.length && ahead[same].id === desired[same].id) same++;
    const wrong = ahead.slice(same);
    if (wrong.some((e) => !e.xH)) return; // just ordered and not in the box's list yet: it can be taken off next round
    // A song missing from the list while the box hides the one playing may BE the one playing: never take it off
    // (Del1/Skip there cuts the current song — a new WhatsApp/app order must only join the back of the queue).
    if (playingHidden && wrong.some((e) => e.isLive || !list.some((x) => String(x.xH) === e.xH))) return;
    for (const entry of wrong) { await boxDelete(entry, false); log(`song ${entry.id} taken off the box: it waits for its turn`); }
    ahead = ahead.slice(0, same);
    for (const song of desired.slice(ahead.length)) {
      const code = await codeFor(song);
      if (!code) break; // a song the box does not have: nothing after it is loaded, so the order stays right (the app skips it when its turn comes)
      await addToBox(code);
      ahead.push({ id: song.id, code, xH: null, at: now(), repeatDone: song.repeat || 0, group: groupOf(song), isLive: song.id === board.nowPlaying?.id });
      log(`loaded "${song.title}" (${code}) on the box`);
    }
  }
  // When the box hides the playing song, list[0] is only the first WAITING song — treating it as on air
  // made the bridge Skip/Pro2 against the wrong song and cut the current one when a new order arrived.
  const isOnAir = (list, entry, playingHidden = false) => !playingHidden && !!entry?.xH && String(list[0]?.xH ?? "") === entry.xH;
  // The order the waiting songs should be in. By itself: the app's songs first (in the app's order), then the songs ordered by hand on the box.
  // After staff re-ordered the list: their order, with the app's songs keeping the app's order among themselves and new app songs right behind the last of them.
  function wantedOrder(waiting, ours) {
    const kept = staffOrder.filter((id) => waiting.includes(id));
    const oursKept = ours.filter((id) => kept.includes(id));
    const placed = kept.map((id) => (ours.includes(id) ? oursKept.shift() : id));
    const after = placed.reduce((end, id, i) => (ours.includes(id) ? i + 1 : end), 0);
    placed.splice(after, 0, ...ours.filter((id) => !kept.includes(id)));
    return [...placed, ...waiting.filter((id) => !placed.includes(id))];
  }
  // The song playing is never interrupted; the waiting ones are moved with the box's "play next" (right behind the song playing).
  let lastMove = { key: "", tries: 0 };
  function turnsWanted(waiting, ours, board) {
    const queued = new Map((board.queue || []).map((song) => [song.id, song]));
    const loaded = ours.map((xH) => ahead.find((e) => e.xH === xH));
    const live = loaded.filter((e) => e.id === board.nowPlaying?.id).map((e) => e.xH); // the app already says it is on: it goes first
    const appSongs = loaded.filter((e) => e.id !== board.nowPlaying?.id).map((e) => ({ id: e.xH, group: e.group, round: queued.get(e.id)?.round }));
    const picked = waiting.filter((id) => !ours.includes(id));
    const kept = staffOrder.filter((id) => picked.includes(id));
    const systemIds = [...kept, ...picked.filter((id) => !kept.includes(id))];
    const order = [...live, ...turnOrder({ systemIds, appSongs, perTurn: perTurn(), turn, served })];
    return staffNext && order.includes(staffNext) ? [staffNext, ...order.filter((id) => id !== staffNext)] : order;
  }
  // How many songs from the front of the wanted order must be sent to "play next" for the box's list to match it.
  const movesNeeded = (waiting, wanted) => {
    for (let k = 0; k < wanted.length; k++) {
      const front = new Set(wanted.slice(0, k));
      if (waiting.filter((id) => !front.has(id)).join() === wanted.slice(k).join()) return k;
    }
    return wanted.length;
  };
  async function moveAhead(list, board, playingHidden = false) {
    if (playingHidden) return; // playing song hidden: append only (Add1), never Pro2 — reordering now can cut it
    // No app song on now: the box queue already has an order (A playing, B waiting).
    // A new WhatsApp/app order appends behind B — do not Pro2 it in front of songs
    // that were already waiting. Staff re-order and taking-turns mode still reorder.
    if (!isTakingTurns() && !board.nowPlaying && !staffOrder.length && !staffNext) return;
    const waiting = list.slice(1).map((x) => String(x.xH ?? ""));
    const ours = ahead.map((e) => e.xH).filter((xH) => xH && waiting.includes(xH));
    const wanted = isTakingTurns() ? turnsWanted(waiting, ours, board) : wantedOrder(waiting, ours);
    const moves = movesNeeded(waiting, wanted);
    if (!moves) return;
    const key = wanted.join();
    lastMove = { key, tries: lastMove.key === key ? lastMove.tries + 1 : 1 };
    if (lastMove.tries > MAX_MOVE_TRIES) return;
    for (const id of wanted.slice(0, moves).reverse()) await boxCall("CommandServlet", { cmd: "Pro2", cmdValue: id }); // last first, so the first ends up in front
    lastStateAt = 0; // the app is told the new order on the next round
    log(`put the waiting songs in order (${ours.length} from the app)`);
  }
  // Called every round: when another song reaches the top of the box's list, it counts for its side's turn.
  function countTurn(list) {
    const top = list.length ? String(list[0].xH ?? "") : null;
    if (top === lastTop) return;
    lastTop = top;
    if (top === null) return;
    if (top === staffNext) staffNext = null;
    const ours = ahead.find((e) => e.xH === top);
    const who = ours ? ours.group : SYSTEM_TURN;
    turn = { who, count: turn.who === who ? turn.count + 1 : 1 };
    if (ours) served.add(who); else served.clear();
  }
  // Nothing is on in the app while the box takes turns: our songs wait on the box among its own songs and the app is told when one starts.
  async function waitForOurTurn(board, list, playingHidden = false) {
    if (ahead[0]?.isLive) { // the app moved on without it (skipped / done there): cut it
      if (!ahead[0].xH) return "starting";
      await boxDelete(ahead[0], isOnAir(list, ahead[0], playingHidden));
      log(`song ${ahead[0].id} left the app's queue: cut on the box`);
      ahead.shift();
      return "cut";
    }
    if (board.paused) {
      // Paused takes our waiting songs off, never the one playing: a stale paused board must not skip a song halfway.
      for (const entry of ahead) if (entry.xH && !isOnAir(list, entry, playingHidden)) await boxDelete(entry, false);
      ahead = ahead.filter((e) => !e.xH || isOnAir(list, e, playingHidden));
      return "idle";
    }
    const onAir = ahead.find((e) => isOnAir(list, e, playingHidden));
    if (onAir) {
      if (!(board.queue || []).some((song) => song.id === onAir.id)) { // cancelled just as it started
        await boxDelete(onAir, true);
        ahead = ahead.filter((e) => e !== onAir);
        return "cut";
      }
      await cloudCall("POST", "/api/karaoke/next", { startId: onAir.id });
      onAir.isLive = true;
      ahead = [onAir, ...ahead.filter((e) => e !== onAir)];
      log(`song ${onAir.id} is playing on the box`);
      return "started";
    }
    if (!list.length && !ahead.length) {
      if (!board.queue?.length) return "idle";
      await cloudCall("POST", "/api/karaoke/next", {});
      log("started the first waiting song");
      return "started";
    }
    await loadAhead(board, Math.min(MAX_LOOKAHEAD, Math.max(MIN_LOOKAHEAD, Number(board.lookahead) || 0)), list, playingHidden);
    await moveAhead(list, board, playingHidden);
    return ahead.length ? "waiting for a turn" : "box busy";
  }
  async function tickAhead(board) {
    const list = await boxPlaylist();
    const count = list.length;
    if (now() - lastStateAt > STATE_EVERY_MS || count !== lastStateCount) await reportBoxState(count, list);
    const current = board.nowPlaying;
    // which entry of the box's list is each loaded song (the box numbers a song when it is added)
    const taken = new Set(ahead.map((e) => e.xH).filter(Boolean));
    for (const entry of ahead) {
      if (entry.xH) continue;
      const hit = [...list].reverse().find((x) => String(x.sONGBM) === String(entry.code) && !taken.has(String(x.xH))); // the newest one is ours
      if (hit) { entry.xH = String(hit.xH); taken.add(entry.xH); }
    }
    const onBox = new Set(list.map((x) => String(x.xH)));
    // Our copy of a song can be the one taken off when the box held it twice, while the same song still plays under another number: follow the song, not the number.
    for (const entry of ahead) {
      if (!entry.xH || onBox.has(entry.xH)) continue;
      const hit = list.find((x) => String(x.sONGBM) === String(entry.code) && !taken.has(String(x.xH)));
      if (hit) { taken.delete(entry.xH); entry.xH = String(hit.xH); taken.add(entry.xH); }
    }
    staffOrder = staffOrder.filter((id) => onBox.has(id));
    if (current) for (const entry of ahead) if (entry.id === current.id) entry.isLive = true;
    // The box counts more songs than it lists: the playing song is hidden and list[0] is only waiting.
    let playingHidden = false;
    try { playingHidden = (await boxCount()) > list.length; } catch { /* no count: the time guard below still applies */ }
    if (!playingHidden) countTurn(list); // hidden: list[0] is waiting, not a turn starting
    const first = ahead[0];
    const lostFirst = first && !first.xH && now() - first.at > NOT_STARTED_MS;
    // Missing once is not finished: a list can come back stale, truncated, or without the song playing (the box counts more songs than it lists), and finishing here makes the app move on and the next round cut the song that is still playing. It must be missing GONE_CONFIRM_ROUNDS rounds in a row.
    for (const entry of ahead) {
      if (entry.xH && !onBox.has(entry.xH)) { entry.missingRounds = (entry.missingRounds || 0) + 1; if (!entry.missingSince) entry.missingSince = now(); }
      else { entry.missingRounds = 0; entry.missingSince = 0; }
    }
    const gone = ahead.filter((e) => (e.xH && !onBox.has(e.xH) && e.missingRounds >= GONE_CONFIRM_ROUNDS && ((!playingHidden && list.length > 0) || now() - (e.missingSince || now()) >= (playingHidden && e.isLive ? GONE_HIDDEN_MS : GONE_CONFIRM_MS))) || (!e.xH && now() - e.at > NOT_STARTED_MS)); // played to the end, or taken off by hand, or never showed up
    ahead = ahead.filter((e) => !gone.includes(e));
    if (first && gone.includes(first) && (first.isLive || !isTakingTurns())) {
      // The box moved on. Taking turns, the app only starts our next song if that is what the box plays now.
      const next = ahead.find((e) => isOnAir(list, e, playingHidden));
      await finish(first.id, !!lostFirst, isTakingTurns() ? (next ? { startId: next.id } : { hold: true }) : {});
      log(lostFirst ? `song ${first.id} never started on the box: skipped` : `song ${first.id} finished on the box (missing ${first.missingRounds || 0} rounds / ${Math.round((now() - (first.missingSince || now())) / 1000)}s, playingHidden=${playingHidden}, ordered ${Math.round((now() - first.at) / 1000)}s ago, box list: ${list.map((x) => x.xH).join(",") || "empty"})`);
      return lostFirst ? "lost" : "finished";
    }
    if (!current && isTakingTurns()) return waitForOurTurn(board, list, playingHidden);
    await moveAhead(list, board, playingHidden);
    if (!current) {
      const queuedIds = new Set((board.queue || []).map((song) => song.id));
      const onAir = ahead.find((e) => isOnAir(list, e, playingHidden));
      if (onAir && queuedIds.has(onAir.id)) { // our appended song reached the top of the box: start it in the app now
        await cloudCall("POST", "/api/karaoke/next", { startId: onAir.id });
        onAir.isLive = true;
        ahead = [onAir, ...ahead.filter((e) => e !== onAir)];
        log(`song ${onAir.id} is playing on the box`);
        return "started";
      }
      // Box busy with someone else's song (playing, maybe hidden, plus waiting): a new
      // WhatsApp/app order only appends to the back of the box queue. Never start it
      // in the app yet and never cut the song playing to make room for it.
      if ((list.length || playingHidden) && board.queue?.length && ahead.every((e) => queuedIds.has(e.id))) {
        if (!board.paused) await loadAhead(board, Math.min(MAX_LOOKAHEAD, Math.max(MIN_LOOKAHEAD, Number(board.lookahead) || 0)), list, playingHidden);
        return "waiting for a turn";
      }
      if (ahead.length) { // the app has nothing on now (skipped / done there): cut what the box still plays of ours
        if (!ahead[0].xH) return "starting"; // its box number is not known yet: it can be taken off next round
        await boxDelete(ahead[0], isOnAir(list, ahead[0], playingHidden));
        for (const entry of ahead.slice(1)) if (entry.xH) await boxDelete(entry, false);
        log(`song ${ahead[0].id} left the app's queue: cut on the box`);
        ahead = [];
        return "cut";
      }
      if (board.paused || !board.queue?.length) return "idle";
      if (list.length || playingHidden) { // box busy, nothing of ours loaded yet: append and wait
        await loadAhead(board, Math.min(MAX_LOOKAHEAD, Math.max(MIN_LOOKAHEAD, Number(board.lookahead) || 0)), list, playingHidden);
        return "waiting for a turn";
      }
      await cloudCall("POST", "/api/karaoke/next", {});
      log("started the first waiting song");
      return "started";
    }
    if (ahead.length && ahead[0].id !== current.id) { // the app chose another song than the one the box plays: the box follows the app
      if (!ahead[0].xH) return "starting";
      const at = ahead.findIndex((e) => e.id === current.id);
      const drop = at > 0 ? ahead.slice(0, at) : ahead;
      await boxDelete(drop[0], isOnAir(list, drop[0], playingHidden));
      for (const entry of drop.slice(1)) if (entry.xH) await boxDelete(entry, false);
      ahead = at > 0 ? ahead.slice(at) : [];
      log("the box was playing another song than the app's: cut");
      return "cut";
    }
    if (!ahead.length) {
      const code = await codeFor(current);
      if (!code) { await finish(current.id, true); log(`"${current.title}" is not in the box's song list: skipped`); return "not found"; }
      const wantVocal = current.vocal === "original" ? "original" : "karaoke";
      // the voice button works on the song playing: never on someone else's
      if (count === 0 && wantVocal !== boxVocal) { await pressVoice(wantVocal, current); log(`singer's voice ${wantVocal === "original" ? "on" : "off"} for "${current.title}"`); }
      await addToBox(code);
      ahead.push({ id: current.id, code, xH: null, at: now(), repeatDone: current.repeat || 0, group: groupOf(current), isLive: true });
      log(`ordered "${current.title}" (${code}) on the box`);
    } else if (isOnAir(list, ahead[0], playingHidden)) { // repeat and voice act on the song playing: only when that is ours
      if ((current.repeat || 0) > ahead[0].repeatDone) { await boxCall("CommandServlet", { cmd: "Reset", cmdValue: "" }); ahead[0].repeatDone = current.repeat; log(`song ${current.id} played again`); return "repeated"; }
      const wantVoice = current.vocal === "original" ? "original" : "karaoke";
      if (wantVoice !== boxVocal) { await pressVoice(wantVoice, current); log(`singer's voice ${wantVoice === "original" ? "on" : "off"} while "${current.title}" plays`); }
    }
    if (!board.paused) await loadAhead(board, Math.min(MAX_LOOKAHEAD, Math.max(MIN_LOOKAHEAD, Number(board.lookahead) || 0)), list, playingHidden);
    return ahead.length > 1 ? "loaded ahead" : "playing";
  }
  // Back to one song at a time (the setting was turned off): keep the song that plays, take the waiting ones off the box.
  async function leaveLookahead() {
    const playing = ahead[0]?.isLive ? ahead[0] : null;
    const waiting = ahead.filter((e) => e !== playing);
    ahead = [];
    for (const entry of waiting) if (entry.xH) await boxDelete(entry, false);
    if (playing) sent = { id: playing.id, code: playing.code, at: now(), seenBusy: true, repeatDone: playing.repeatDone };
  }

  // One round: look at the app's queue and the box, and move whichever side is behind. `controls: false` when pressControls runs on its own loop.
  async function tick({ controls = true } = {}) {
    if (controls) await pressControlsOnce();
    const board = await cloudCall("GET", "/api/karaoke/queue");
    systemRule = typeof board.systemOn === "boolean" ? { on: board.systemOn, perTurn: board.perTurn } : null;
    if (isTakingTurns() || Number(board.lookahead) >= MIN_LOOKAHEAD) return tickAhead(board);
    if (ahead.length) await leaveLookahead();
    const count = await boxCount();
    const current = board.nowPlaying;
    if (now() - lastStateAt > STATE_EVERY_MS || count !== lastStateCount) await reportBoxState(count);

    if (sent) {
      if (!current || current.id !== sent.id) { // skipped or cancelled in the app
        if (count > 0) await boxCall("CommandServlet", { cmd: "Skip", cmdValue: "" });
        log(`song ${sent.id} left the app's queue: ${count > 0 ? "cut on the box" : "box already idle"}`);
        sent = null;
        return "cut";
      }
      if ((current.repeat || 0) > sent.repeatDone) { // the singer pressed Repeat: play it again
        await boxCall("CommandServlet", { cmd: "Reset", cmdValue: "" });
        sent.repeatDone = current.repeat;
        sent.seenBusy = true;
        log(`song ${sent.id} played again`);
        return "repeated";
      }
      const wantVoice = current.vocal === "original" ? "original" : "karaoke";
      if (wantVoice !== boxVocal) { // the singer switched the original voice on / off while the song plays
        await pressVoice(wantVoice, current);
        log(`singer's voice ${wantVoice === "original" ? "on" : "off"} while "${current.title}" plays`);
      }
      if (count > 0) { sent.seenBusy = true; sent.idleRounds = 0; return "playing"; }
      // One idle read is not the end either: the box count can flicker to 0 mid-song, and finishing here skips the song that is playing.
      if (sent.seenBusy && (sent.idleRounds = (sent.idleRounds || 0) + 1) < GONE_CONFIRM_ROUNDS) return "playing";
      if (sent.seenBusy) { // the box played it and is idle again
        const done = sent.id;
        sent = null;
        await finish(done, false);
        log(`song ${done} finished on the box`);
        return "finished";
      }
      if (now() - sent.at > NOT_STARTED_MS) {
        const lost = sent.id;
        sent = null;
        await finish(lost, true);
        log(`song ${lost} never started on the box: skipped`);
        return "lost";
      }
      return "starting";
    }

    if (board.paused) return "idle";
    // Nothing is on in the app yet but members are waiting and the box is idle: start the first of the queue (the app only starts a song when asked).
    if (!current) {
      if (!board.queue?.length || count > 0) return "idle";
      await cloudCall("POST", "/api/karaoke/next", {});
      log("started the first waiting song");
      return "started";
    }
    if (count > 0) return "box busy"; // someone is playing songs on the box by hand: wait until it is idle
    const code = await findCode(current);
    if (!code) {
      await finish(current.id, true);
      log(`"${current.title}" is not in the box's song list: skipped`);
      return "not found";
    }
    const wantVocal = current.vocal === "original" ? "original" : "karaoke";
    if (wantVocal !== boxVocal) { // the singer wants the original voice on (or off): the box's own toggle
      await pressVoice(wantVocal, current);
      log(`singer's voice ${wantVocal === "original" ? "on" : "off"} for "${current.title}"`);
    }
    await boxCall("CommandServlet", { cmd: "Add1", cmdValue: code });
    sent = { id: current.id, code, at: now(), seenBusy: false, repeatDone: current.repeat || 0 };
    log(`ordered "${current.title}" (${code}) on the box`);
    return "ordered";
  }

  // The gallery of singers: search by name / pinyin / English name, otherwise the ones with the most songs first.
  const singersPage = (q, page, gender = "", lang = "") => {
    if (!singers || !catalog) return { singers: [], maxPage: 1, loading: true };
    const want = plain(q);
    const inGender = gender === "m" || gender === "f" ? popular.filter((x) => x.gender === gender) : popular;
    const byGender = lang ? inGender.filter((x) => x.lang === lang) : inGender;
    const list = want ? byGender.filter((x) => x.pn.includes(want) || x.pp.includes(want) || x.pq.includes(want)) : byGender;
    const from = (Math.max(1, Number(page) || 1) - 1) * SINGERS_PAGE;
    return { singers: list.slice(from, from + SINGERS_PAGE).map((x) => ({ name: x.name, pinyin: x.pinyin, photo: x.picture === NO_PHOTO ? "" : x.picture, songs: x.songs })), maxPage: Math.max(1, Math.ceil(list.length / SINGERS_PAGE)) };
  };
  // Songs picked by language and / or by the number of words of the title (members choose the filter first, then the song).
  const browseCache = new Map();
  const browsePage = ({ lang = "", words = 0, page = 1 }) => {
    if (!catalog) return { songs: [], maxPage: 1, loading: true };
    const w = Number(words) || 0;
    const cacheKey = `${lang}|${w}|${showCloud}`;
    let list = browseCache.get(cacheKey);
    if (!list) {
      list = catalog.filter((x) => (showCloud || !x.cLOUD) && (!lang || x.lg === lang) && (!w || (w >= 9 ? x.tw >= 9 : x.tw === w))).sort((a, b) => (a.sONGNAME < b.sONGNAME ? -1 : a.sONGNAME > b.sONGNAME ? 1 : 0));
      if (browseCache.size >= 6) browseCache.delete(browseCache.keys().next().value);
      browseCache.set(cacheKey, list);
    }
    const from = (Math.max(1, Number(page) || 1) - 1) * SINGER_SONGS_PAGE;
    return { songs: list.slice(from, from + SINGER_SONGS_PAGE).map(songView), maxPage: Math.max(1, Math.ceil(list.length / SINGER_SONGS_PAGE)) };
  };
  const songsOfSinger = (name, page) => {
    if (!catalog) return { songs: [], maxPage: 1, loading: true };
    const list = catalog.filter((x) => (showCloud || !x.cLOUD) && x.keys.includes(name)).sort((a, b) => a.sONGNAME.localeCompare(b.sONGNAME));
    const from = (Math.max(1, Number(page) || 1) - 1) * SINGER_SONGS_PAGE;
    return { songs: list.slice(from, from + SINGER_SONGS_PAGE).map(songView), maxPage: Math.max(1, Math.ceil(list.length / SINGER_SONGS_PAGE)) };
  };
  // "New songs": the end of the box's own list is where it adds the newest songs, so the list is read from the back.
  const newSongsPage = (page) => {
    if (!catalog) return { songs: [], maxPage: 1, loading: true };
    const list = catalog.filter((x) => showCloud || !x.cLOUD).reverse().slice(0, NEW_SONGS_MAX);
    const from = (Math.max(1, Number(page) || 1) - 1) * SINGER_SONGS_PAGE;
    return { songs: list.slice(from, from + SINGER_SONGS_PAGE).map(songView), maxPage: Math.max(1, Math.ceil(list.length / SINGER_SONGS_PAGE)) };
  };
  const fetchPhoto = async (file) => {
    if (!PHOTO_FILE.test(String(file || ""))) return { data: "", type: "" };
    const res = await fetchImpl(`${box}/singer/${file}`, { signal: AbortSignal.timeout(BOX_TIMEOUT_MS) });
    if (!res.ok) return { data: "", type: "" };
    return { data: Buffer.from(await res.arrayBuffer()).toString("base64"), type: res.headers.get("content-type") || "image/jpeg" };
  };
  // A member's search: from the kept list when it is ready, else by asking the box (the text and, for Chinese, its pinyin initials).
  const searchAnswer = async (job) => {
    if (catalog) return { songs: searchLocal(job.q).map(songView) };
    const seen = new Set();
    const songs = [];
    for (const text of job.queries?.length ? job.queries : [job.q]) {
      for (const x of await searchBox(text, SEARCH_PAGES)) {
        if (seen.has(x.sONGBM) || (hasChinese(job.q) && !plain(x.sONGNAME).includes(plain(job.q)) && !plain(x.sINGER).includes(plain(job.q)))) continue;
        seen.add(x.sONGBM);
        songs.push(songView(indexSong(x)));
      }
    }
    return { songs };
  };

  // One round of the helper: ask the app for what members asked for (the request is held open up to 20 s), answer each from the kept lists or the box.
  async function serveSearches() {
    const res = await fetchImpl(`${cloud}/api/karaoke/jobs`, { signal: AbortSignal.timeout(JOB_POLL_TIMEOUT_MS), headers: { "x-karaoke-token": token, ...(tenantSlug ? { "x-tenant-slug": tenantSlug } : {}) } });
    if (!res.ok) throw new Error(`/api/karaoke/jobs: ${res.status}`);
    const { jobs = [] } = await res.json();
    // Pages and searches first, then the photos side by side: a page of singers asks for dozens of photos, and one after the other they kept the next page waiting until it timed out.
    const answerOf = async (job) => {
      const kind = job.kind || "search";
      return kind === "singers" ? singersPage(job.q, job.page, job.gender, job.lang) : kind === "browse" ? browsePage(job) : kind === "new" ? newSongsPage(job.page) : kind === "singer" ? songsOfSinger(job.name, job.page) : kind === "photo" ? await fetchPhoto(job.file) : await searchAnswer(job);
    };
    const answerJob = async (job) => {
      await cloudCall("POST", `/api/karaoke/jobs/${job.id}`, await answerOf(job));
      if (job.kind !== "photo") log(`${job.kind || "search"} "${job.q || job.name || ""}": answered`);
    };
    // Each answer is a round trip to the app over a slow line, so the questions are answered side by side, and the same question asked by several members (or typed letter by letter) is worked out once.
    const sameQuestion = new Map();
    for (const job of jobs.filter((x) => x.kind !== "photo")) {
      const key = JSON.stringify([job.kind || "search", job.q ?? "", job.page ?? 1, job.name ?? "", job.gender ?? "", job.lang ?? "", job.words ?? 0]);
      sameQuestion.set(key, [...(sameQuestion.get(key) || []), job]);
    }
    await Promise.all(Array.from(sameQuestion.values(), async (group) => {
      try {
        const answer = await answerOf(group[0]);
        await Promise.all(group.map(async (job) => { await cloudCall("POST", `/api/karaoke/jobs/${job.id}`, answer); }));
        log(`${group[0].kind || "search"} "${group[0].q || group[0].name || ""}": answered${group.length > 1 ? ` (${group.length} members)` : ""}`);
      } catch (error) { log(`${group[0].kind || "search"} "${group[0].q || group[0].name || ""}": not delivered (${error.message})`); } // one lost answer must not hold up the others
    }));
    const photos = jobs.filter((x) => x.kind === "photo");
    for (let i = 0; i < photos.length; i += PHOTO_PARALLEL) await Promise.all(photos.slice(i, i + PHOTO_PARALLEL).map((job) => answerJob(job).catch((e) => log(`photo: ${e.message}`))));
    return jobs.length;
  }

  // Links the app's own song library to the box: every library song the box has gets its number on the box, so members only browse and request playable songs.
  async function linkLibrary() {
    if (!catalog) return 0;
    const library = await cloudCall("GET", "/api/karaoke/library");
    const byCode = new Map(catalog.map((x) => [String(x.sONGBM), x]));
    const links = [];
    let unlinked = 0;
    for (const song of library) {
      const match = exactSong(searchLocal(song.title), song.title, song.artist);
      if (match) { if (String(match.sONGBM) !== String(song.code || "")) links.push({ id: song.id, code: match.sONGBM }); continue; }
      const old = song.code ? byCode.get(String(song.code)) : null;
      if (song.code && (!old || plain(old.sONGNAME) !== plain(song.title))) { links.push({ id: song.id, code: null }); unlinked++; } // a link to a different song: off
    }
    if (links.length) await cloudCall("POST", "/api/karaoke/link", { links });
    log(`library: ${links.length - unlinked} linked, ${unlinked} wrong links taken off (of ${library.length} songs)`);
    return links.length;
  }

  // The song loop and the buttons loop share ahead/sent/boxVocal: run them one at a time, so a button press can never land in the middle of a song round (and cut/delete against a half-updated list).
  let roundChain = Promise.resolve();
  const oneAtATime = (fn) => (...args) => { const run = roundChain.then(() => fn(...args)); roundChain = run.catch(() => {}); return run; };
  return { tick: oneAtATime(tick), pressControls: oneAtATime(pressControlsOnce), serveSearches, loadCatalog, loadAll, linkLibrary, singersPage, browsePage, songsOfSinger, searchLocal, catalogSize: () => (catalog ? catalog.length : 0) };
}

const BOX_PORT = 8084;
const BOX_PATH = "demo";
const FIND_TIMEOUT_MS = 900;
const FIND_BATCH = 64;
const BOX_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "karaoke-box.json"); // the box found last time, kept next to the program
// One bridge only, wherever it was started from (POS app, setup file, autostart): the lock lives in the PC's temp folder,
// not next to the program, so copies in different folders still see each other. Two copies order every song twice and
// press the voice button twice (off turns back on).
export const LOCK_FILE = path.join(os.tmpdir(), "reborn-karaoke-bridge.lock");

// Claims the single-instance lock for this PC. Returns a release function, or null when another live copy
// already holds it. A lock left by a copy that is no longer running is taken over. Only main() claims it, so the
// Android app embedding runBridge is untouched.
export function claimBridgeLock(lockFile = LOCK_FILE, pid = process.pid, isAlive = (other) => { try { process.kill(other, 0); return true; } catch (error) { return error.code === "EPERM"; } }) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockFile, "wx");
      fs.writeFileSync(fd, String(pid));
      fs.closeSync(fd);
      return () => { try { if (Number(fs.readFileSync(lockFile, "utf8")) === pid) fs.unlinkSync(lockFile); } catch { /* already gone */ } };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let holder = NaN;
      try { holder = Number(fs.readFileSync(lockFile, "utf8")); } catch { /* unreadable: treat as stale */ }
      if (holder && holder !== pid && isAlive(holder)) return null;
      try { fs.unlinkSync(lockFile); } catch { /* another copy took it first: the retry sees its lock */ }
    }
  }
  return null;
}

/** Does a karaoke box answer at this address? (its song search replies with a song list) */
export async function isBox(boxUrl, fetchImpl = fetch) {
  try {
    const query = new URLSearchParams({ songName: "a", page: "1", jsonpCallback: PLAYER_CALLBACK });
    const res = await fetchImpl(`${boxUrl}/SearchServlet?${query}`, { signal: AbortSignal.timeout(FIND_TIMEOUT_MS) });
    return /songList/.test(await res.text());
  } catch { return false; }
}

/** Looks for the box on this PC's own networks (every address of each /24, port 8084) and returns its address, or null. */
export async function findBox({ fetchImpl = fetch, interfaces = os.networkInterfaces(), log = () => {} } = {}) {
  const hosts = [];
  for (const list of Object.values(interfaces)) {
    for (const nic of list || []) {
      if (nic.family !== "IPv4" || nic.internal) continue;
      const [a, b, c] = nic.address.split(".");
      for (let host = 1; host <= 254; host++) { const ip = `${a}.${b}.${c}.${host}`; if (ip !== nic.address && !hosts.includes(ip)) hosts.push(ip); }
    }
  }
  log(`looking for the karaoke box among ${hosts.length} addresses ...`);
  for (let i = 0; i < hosts.length; i += FIND_BATCH) {
    const batch = hosts.slice(i, i + FIND_BATCH);
    const found = await Promise.all(batch.map(async (ip) => { const url = `http://${ip}:${BOX_PORT}/${BOX_PATH}`; return (await isBox(url, fetchImpl)) ? url : null; }));
    const hit = found.find(Boolean);
    if (hit) return hit;
  }
  return null;
}

// The box address: the one given, else the one found last time, else look for it on the network.
async function boxAddress(given) {
  if (given) return given;
  try { const saved = JSON.parse(fs.readFileSync(BOX_FILE, "utf8")).boxUrl; if (saved && await isBox(saved)) return saved; } catch { /* nothing saved yet */ }
  const found = await findBox({ log: console.log });
  if (found) { try { fs.writeFileSync(BOX_FILE, JSON.stringify({ boxUrl: found })); } catch { /* read-only folder: it is found again next time */ } }
  return found;
}

/** Runs the bridge for good: the song loop, the buttons loop and the searches loop (also used by the Android app on the box itself). */
export async function runBridge({ cloudUrl, token, boxUrl, tenantSlug = "", pollMs = DEFAULT_POLL_MS, showCloud = true, log = console.log }) {
  const bridge = createBridge({ cloudUrl, token, boxUrl, tenantSlug, showCloud, log });
  log(`Karaoke bridge: ${boxUrl} <-> ${cloudUrl}`);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const LINK_EVERY_MS = 6 * 3600 * 1000;
  void bridge.loadAll().then(async () => { for (;;) { try { await bridge.linkLibrary(); } catch (error) { log(`library link waiting: ${error.message}`); } await wait(LINK_EVERY_MS); } });
  const playLoop = async () => { for (;;) { try { await bridge.tick({ controls: false }); } catch (error) { log(`waiting: ${error.message}`); } await wait(pollMs); } };
  const controlLoop = async () => { for (;;) { await bridge.pressControls(); await wait(CONTROL_EVERY_MS); } };
  const searchLoop = async () => { for (;;) { try { await bridge.serveSearches(); } catch (error) { log(`search helper waiting: ${error.message}`); await wait(RETRY_AFTER_ERROR_MS); } } };
  await Promise.all([playLoop(), controlLoop(), searchLoop()]);
}

async function main() {
  const { CLOUD_URL, KARAOKE_TOKEN, BOX_URL, TENANT_SLUG, POLL_MS } = process.env;
  if (!CLOUD_URL || !KARAOKE_TOKEN) { console.error("Set CLOUD_URL and KARAOKE_TOKEN (the setup file from Admin > Requests > Karaoke system does it for you)."); process.exit(1); }
  // One bridge only: opening the POS, the start file and autostart can each launch a copy, and two copies double every order and button press.
  let releaseLock;
  try { releaseLock = claimBridgeLock(); } catch { releaseLock = () => {}; } // cannot write the lock: run anyway rather than not at all
  if (!releaseLock) { console.error("Another karaoke bridge is already running on this PC, so this copy stops. (Two copies would order every song twice.)"); return; }
  process.on("exit", releaseLock);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { releaseLock(); process.exit(0); });
  const boxUrl = await boxAddress(BOX_URL);
  if (!boxUrl) { console.error("Could not find the karaoke box on this network. Check that this PC is on the same Wi-Fi / cable as the box, or set BOX_URL (for example http://192.168.1.20:8084/demo)."); process.exit(1); }
  await runBridge({ cloudUrl: CLOUD_URL, token: KARAOKE_TOKEN, boxUrl, tenantSlug: TENANT_SLUG || "", pollMs: Number(POLL_MS) || DEFAULT_POLL_MS, showCloud: process.env.SHOW_CLOUD_SONGS !== "0" });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
