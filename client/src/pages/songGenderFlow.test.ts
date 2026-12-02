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
