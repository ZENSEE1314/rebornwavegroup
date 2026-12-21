import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { appLinkFor } from "./appLink";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const TIKTOK = "https://www.tiktok.com/@reborn.wave.group";

describe("opening TikTok in its app", () => {
  it("should ask Android for the TikTok app and keep the website as the fallback", () => {
    const link = appLinkFor(TIKTOK, ANDROID);
    assert.ok(link.startsWith("intent://www.tiktok.com/@reborn.wave.group#Intent;scheme=https;"));
    assert.ok(link.includes(`S.browser_fallback_url=${encodeURIComponent(TIKTOK)}`));
  });

  it("should leave the link alone on an iPhone", () => {
    assert.equal(appLinkFor(TIKTOK, IPHONE), TIKTOK);
  });

  it("should leave the link alone inside the Reborn app", () => {
    assert.equal(appLinkFor(TIKTOK, ANDROID, true), TIKTOK);
  });

  it("should leave other websites alone", () => {
    assert.equal(appLinkFor("https://www.instagram.com/rebornwavegroup/", ANDROID), "https://www.instagram.com/rebornwavegroup/");
  });
});
