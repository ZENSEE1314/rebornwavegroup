import assert from "node:assert/strict";
import { test } from "node:test";
import { isPinyinQuery, singersByPinyin } from "./singerPinyin";

const names = (query: string) => singersByPinyin(query).map((s) => s.name);

test("should find 李圣杰 by the first letters of the pinyin", () => assert.ok(names("Lsj").slice(0, 24).includes("李圣杰")));

test("should find a singer by the full pinyin", () => assert.equal(names("zhou jie lun")[0], "周杰伦"));

test("should treat only letters as pinyin", () => assert.equal(isPinyinQuery("李圣"), false));
