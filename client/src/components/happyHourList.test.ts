import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const list = readFileSync(new URL("./HappyHourList.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../pages/reborn-admin.tsx", import.meta.url), "utf8");
test("Inventory shows an editable list of happy hour items under the bundles", () => {
  assert.match(list, /x\.happyStart && x\.happyEnd/);
  assert.match(list, /\/api\/reborn\/admin\/happy-hour\/items/);
  assert.match(admin, /\{canChange && <HappyHourList \/>\}/);
});
