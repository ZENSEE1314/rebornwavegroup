import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanProof, cleanQuestConfig, defaultQuestConfig, isQuestOpen } from "./quests";

test("should offer all three quests to Reborn by default", () => {
  const config = defaultQuestConfig(true);
  assert.deepEqual(["google", "post", "follow"].map((key) => isQuestOpen(config, key as any)), [true, true, true]);
});

test("should offer no quest to another company by default", () => {
  assert.equal(isQuestOpen(defaultQuestConfig(false), "follow"), false);
});

test("should keep the old link when the new one is not an https address", () => {
  const base = defaultQuestConfig(true);
  assert.equal(cleanQuestConfig({ instagramUrl: "javascript:alert(1)" }, base).instagramUrl, base.instagramUrl);
});

test("should close the Google quest when its link is emptied", () => {
  assert.equal(isQuestOpen(cleanQuestConfig({ googleUrl: "" }, defaultQuestConfig(true)), "google"), false);
});

test("should accept a jpeg screenshot", () => {
  assert.equal(cleanProof("data:image/jpeg;base64,AAAA"), "data:image/jpeg;base64,AAAA");
});

test("should refuse a file that is not a picture", () => {
  assert.equal(cleanProof("data:text/html;base64,AAAA"), null);
});
