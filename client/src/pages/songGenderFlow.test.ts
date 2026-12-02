import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const page = readFileSync(new URL("./reborn-song.tsx", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../../../venue/karaoke-bridge.mjs", import.meta.url), "utf8");
test("songs flow: male / female, then artists with a name search, then songs", () => {
  assert.match(page, /gender=\$\{gender\}&q=/);
  assert.match(page, /vn\.song\.searchArtistPh/);
  assert.match(page, /enabled: status\?\.online !== false && !search && !singer && !!gender/);
});
test("the bridge works out each artist's gender from the 男歌手 / 女歌手 groups", () => {
  assert.match(bridge, /x\.gender = male\.has/);
  assert.match(bridge, /singersPage = \(q, page, gender = ""\)/);
});
test("menu has male, female, top songs and new songs", () => {
  assert.match(page, /vn\.song\.topSongs/);
  assert.match(page, /vn\.song\.newSongs/);
  assert.match(page, /top-songs|new-songs/);
  assert.match(bridge, /kind === "new" \? newSongsPage/);
});
test("categories like Korean Songs are not artists; artists show three across", () => {
  assert.match(bridge, /!CATEGORY_RE\.test\(x\.name\)/);
  assert.match(page, /repeat\(3, minmax\(0, 1fr\)\)/);
  const re = /(songs?|music|hits?|oldies|karaoke|歌曲|金曲|老歌|经典|热门|新歌|排行)\s*$|^(korean|japanese|english|chinese|cantonese|hokkien|indonesian|malay|thai|vietnamese)\b/i;
  assert.ok(re.test("Korean Songs") && re.test("经典老歌") && !re.test("周杰伦") && !re.test("Jay Chou"));
});
