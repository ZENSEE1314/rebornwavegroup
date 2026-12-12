import { test } from "node:test";
import assert from "node:assert/strict";
import { popularFirst } from "./popularFirst";

const box = [{ title: "想你的夜(T.I)", artist: "Shila" }, { title: "想你的夜(T.I)", artist: "J Sheon" }, { title: "想你的夜(T.I)", artist: "关哲" }];

test("should put the most requested singer's version first", () => {
  const ordered = popularFirst(box, [{ title: "想你的夜(T.I)", artist: "关哲", requestCount: 7 }, { title: "想你的夜(T.I)", artist: "Shila", requestCount: 1 }]);
  assert.deepEqual(ordered.map((song) => song.artist), ["关哲", "Shila", "J Sheon"]);
});

test("should keep the box's order when nothing was requested before", () => {
  assert.deepEqual(popularFirst(box, []), box);
});
