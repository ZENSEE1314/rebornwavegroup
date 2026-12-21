import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { filterSongs, songLanguage, titleWords } from "./songFilter";

describe("number of words in a song title", () => {
  it("should count each Chinese character as one word", () => {
    assert.equal(titleWords("想你的夜"), 4);
  });

  it("should leave out the bracket after the title", () => {
    assert.equal(titleWords("爱过就足够(T.I)"), 5);
  });

  it("should count each word of an English title once", () => {
    assert.equal(titleWords("Let It Be"), 3);
  });
});

describe("language of a song title", () => {
  it("should read Chinese letters as Chinese", () => {
    assert.equal(songLanguage("地快凉地快坐(潮洲)(Teo_Jiu)"), "zh");
  });

  it("should read Korean and Japanese letters", () => {
    assert.equal(songLanguage("사랑해"), "ko");
    assert.equal(songLanguage("さくら"), "ja");
  });

  it("should read a Latin title with a common Indonesian word as Bahasa", () => {
    assert.equal(songLanguage("Aku Cinta Kamu"), "id");
  });

  it("should read other Latin titles as English", () => {
    assert.equal(songLanguage("Yesterday Once More"), "en");
  });
});

describe("filtering a list of songs", () => {
  const songs = [{ title: "想你的夜" }, { title: "Let It Be" }, { title: "Aku Cinta Kamu" }, { title: "我不难过" }];

  it("should keep all songs when no filter is set", () => {
    assert.equal(filterSongs(songs, { lang: "", words: 0 }).length, 4);
  });

  it("should keep the songs of one language", () => {
    assert.deepEqual(filterSongs(songs, { lang: "zh", words: 0 }).map((x) => x.title), ["想你的夜", "我不难过"]);
  });

  it("should keep the songs with that many words in the title", () => {
    assert.deepEqual(filterSongs(songs, { lang: "", words: 3 }).map((x) => x.title), ["Let It Be", "Aku Cinta Kamu"]);
  });

  it("should combine language and words", () => {
    assert.deepEqual(filterSongs(songs, { lang: "zh", words: 4 }).map((x) => x.title), ["想你的夜", "我不难过"]);
  });

  it("should keep titles of nine words or more when the last step is chosen", () => {
    assert.deepEqual(filterSongs([{ title: "a b c d e f g h i j" }, { title: "a b" }], { lang: "", words: 9 }).length, 1);
  });
});
