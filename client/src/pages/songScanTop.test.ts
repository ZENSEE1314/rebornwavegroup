import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const src = readFileSync(new URL("./reborn-song.tsx", import.meta.url), "utf8");

test("checked-in Songs page has the scan camera button at the top", () => {
  assert.match(src, /function ScanAgainRow/);
  assert.match(src, /<ScanAgainRow label=/);
});

test("singers / songs ask again while the song system is still loading", () => {
  assert.equal((src.match(/refetchInterval: \(q: any\) => \(q\?\.state\?\.data\?\.loading/g) || []).length, 2);
});

test("every member page has the scan camera in the top bar", () => {
  const layout = readFileSync(new URL("../components/RebornLayout.tsx", import.meta.url), "utf8");
  assert.match(layout, /function HeaderScan/);
  assert.match(layout, /<HeaderScan \/>/);
});

test("Male / Female singer tiles sit above the singers gallery", () => {
  assert.match(src, /vn\.song\.maleSingers/);
  assert.match(src, /vn\.song\.femaleSingers/);
});
