import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const src = readFileSync(new URL("./reborn-pos.tsx", import.meta.url), "utf8");
test("one tap on a happy hour deal item adds the whole group (buy + free)", () => {
  assert.match(src, /add\(p\.id, p\.happyNow && p\.deal \? p\.deal\.buy \+ p\.deal\.free : 1\)/);
  assert.match(src, /Math\.floor\(q \/ \(d\.buy \+ d\.free\)\) \* d\.free/);
});
test("the deal is shown on the POS tile and the member order page, and one tap adds the group there too", () => {
  const order = readFileSync(new URL("./reborn-order.tsx", import.meta.url), "utf8");
  assert.match(src, /pos\.happy\.deal/);
  assert.match(order, /vn\.happy\.deal/);
  assert.match(order, /add\(p\.id, d \? d\.buy \+ d\.free : 1\)/);
});
