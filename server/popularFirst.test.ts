import assert from "node:assert/strict";
import { test } from "node:test";
import { popularFirst, type Counted } from "./popularFirst";

const song = (title: string, artist: string, karaokeCode: string) => ({ title, artist, karaokeCode });
const fromRow = (row: Counted) => song(row.title!, row.artist!, row.karaokeCode!);
const row = (title: string, artist: string, karaokeCode: string | null, requestCount: number): Counted => ({ title, artist, karaokeCode, requestCount });
const box = [song("想你的夜(T.I)", "Shila", "1"), song("想你的夜", "彦妮", "2")];
const artists = (list: Array<{ artist: string }>) => list.map((s) => s.artist);

test("should put the most requested singer first", () => {
  assert.deepEqual(artists(popularFirst(box, [row("想你的夜(T.I)", "彦妮", "2", 7)], fromRow)), ["彦妮", "Shila"]);
});

test("should list an often requested version the box search left out", () => {
  assert.deepEqual(artists(popularFirst(box, [row("想你的夜(T.I)", "关哲", "9", 7)], fromRow)), ["关哲", "Shila", "彦妮"]);
});

test("should not add a version requested only once or without a box number", () => {
  const ordered = popularFirst(box, [row("想你的夜", "關喆", "3", 1), row("想你的夜", "关哲", null, 7)], fromRow);
  assert.deepEqual(artists(ordered), ["Shila", "彦妮"]);
});

test("should keep the box's order when nothing was requested", () => {
  assert.deepEqual(popularFirst(box, [], fromRow), box);
});
