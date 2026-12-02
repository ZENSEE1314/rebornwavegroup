import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const admin = readFileSync(new URL("./reborn-admin.tsx", import.meta.url), "utf8");
test("Inventory shows how many items are out of stock and can list only those", () => {
  assert.match(admin, /const outCount = listed\.filter\(\(i\) => Number\(i\.stock\) <= 0\)\.length/);
  assert.match(admin, /const items = onlyOut \? listed\.filter/);
  assert.match(admin, /admin\.inv\.outOfStock/);
});
