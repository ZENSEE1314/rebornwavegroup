import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./rebornGame.ts", import.meta.url), "utf8");
test("generic singer groups are left out of the singers gallery", () => {
  assert.match(src, /GENERIC_SINGER_GROUPS = new Set\(\[[^\]]*"女歌手"/);
  assert.match(src, /x\.name && !isGenericSinger\(x\.name\)/);
});
