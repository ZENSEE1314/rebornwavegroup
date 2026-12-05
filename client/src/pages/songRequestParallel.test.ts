import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("./reborn-song.tsx", import.meta.url), "utf8");

test("only the song being sent is locked, not every request button", () => {
  assert.ok(!src.includes("pending={req.isPending}"));
  assert.ok(src.includes("sending.includes(keyOf(x))"));
});
