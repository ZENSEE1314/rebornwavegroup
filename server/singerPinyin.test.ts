import assert from "node:assert/strict";
import { test } from "node:test";
import { isPinyinQuery, singersByPinyin } from "./singerPinyin";

const singers = [{ name: "周杰伦" }, { name: "李圣杰" }, { name: "Beyond" }];
const names = (query: string) => singersByPinyin(singers, query).map((s) => s.name);

test("should find a singer by the first letters of their pinyin", () => assert.deepEqual(names("Lsj"), ["李圣杰"]));

test("should find a singer by their full pinyin", () => assert.deepEqual(names("zhou jie"), ["周杰伦"]));

test("should treat only letters as pinyin", () => assert.equal(isPinyinQuery("李圣"), false));
