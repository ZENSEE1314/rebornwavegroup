import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { songLanguage as appLanguage, titleWords as appWords } from "../shared/songFilter";
// @ts-ignore the bridge is a plain .mjs program
import { createBridge, songLanguage as bridgeLanguage, titleWords as bridgeWords } from "./karaoke-bridge.mjs";

const TITLES = ["想你的夜", "爱过就足够(T.I)", "Let It Be", "Aku Cinta Kamu", "사랑해", "さくら", "Walking on Air", "地快凉地快坐(潮洲)(Teo_Jiu)", "a b c d e f g h i j k", ""];

describe("the bridge reads a song title like the app does", () => {
  it("should find the same language", () => {
    for (const title of TITLES) assert.equal(bridgeLanguage(title), appLanguage(title), title);
  });

  it("should count the same number of words", () => {
    for (const title of TITLES) assert.equal(bridgeWords(title), appWords(title), title);
  });
});

describe("browsing the box by language and number of words", () => {
  const catalog = [
    { sONGBM: "1", sONGNAME: "想你的夜", sINGER: "xnd  关哲", cLOUD: 0 },
    { sONGBM: "2", sONGNAME: "我不难过", sINGER: "wbng  孙燕姿", cLOUD: 0 },
    { sONGBM: "3", sONGNAME: "Let It Be", sINGER: "Let It Be  The Beatles", cLOUD: 0 },
    { sONGBM: "4", sONGNAME: "Aku Cinta Kamu", sINGER: "Aku Cinta Kamu  Rossa", cLOUD: 0 },
    { sONGBM: "5", sONGNAME: "云端漫步", sINGER: "ydmb  关哲", cLOUD: 1 },
  ];
  const singers = [{ name: "关哲", picture: "a.jpg", pinyin: "guan zhe" }, { name: "The Beatles", picture: "b.jpg", pinyin: "" }, { name: "Rossa", picture: "c.jpg", pinyin: "" }];
  const bridge = createBridge({ cloudUrl: "http://cloud", token: "t", boxUrl: "http://box", catalog, singers, showCloud: false, log: () => {} });

  it("should list only the songs of the chosen language", () => {
    assert.deepEqual(bridge.browsePage({ lang: "zh", words: 0, page: 1 }).songs.map((x: any) => x.code).sort(), ["1", "2"]);
  });

  it("should list only the songs with that many words", () => {
    assert.deepEqual(bridge.browsePage({ lang: "", words: 3, page: 1 }).songs.map((x: any) => x.code).sort(), ["3", "4"]);
  });

  it("should leave out songs that are not stored on the box when cloud songs are hidden", () => {
    assert.ok(!bridge.browsePage({ lang: "zh", words: 4, page: 1 }).songs.some((x: any) => x.code === "5"));
  });

  it("should list only the singers whose songs are in the chosen language", () => {
    assert.deepEqual(bridge.singersPage("", 1, "", "zh").singers.map((x: any) => x.name), ["关哲"]);
  });
});
