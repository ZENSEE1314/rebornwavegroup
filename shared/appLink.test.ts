import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { appLinkFor } from "./appLink";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const TIKTOK = "https://www.tiktok.com/@reborn.wave.group";

describe("opening TikTok in its app", () => {
  it("should pin the Android intent to the TikTok app so the browser cannot take it back", () => {
    const link = appLinkFor(TIKTOK, ANDROID);
    assert.ok(link.startsWith("intent://www.tiktok.com/@reborn.wave.group#Intent;scheme=https;"));
    assert.ok(link.includes("package=com.zhiliaoapp.musically;"));
    assert.ok(link.includes(`S.browser_fallback_url=${encodeURIComponent(TIKTOK)}`));
  });

  it("should open the profile itself in the iPhone TikTok app", () => {
    assert.equal(appLinkFor(TIKTOK, IPHONE), "snssdk1233://user?uniqueId=reborn.wave.group");
  });

  it("should open a video in the iPhone TikTok app", () => {
    assert.equal(
      appLinkFor("https://www.tiktok.com/@reborn.wave.group/video/7106594312292453675", IPHONE),
      "snssdk1233://aweme/detail/7106594312292453675",
    );
  });

  it("should leave the link alone on a computer", () => {
    assert.equal(appLinkFor(TIKTOK, DESKTOP), TIKTOK);
  });

  it("should leave other websites alone", () => {
    assert.equal(appLinkFor("https://www.instagram.com/rebornwavegroup/", ANDROID), "https://www.instagram.com/rebornwavegroup/");
    assert.equal(appLinkFor("https://www.instagram.com/rebornwavegroup/", IPHONE), "https://www.instagram.com/rebornwavegroup/");
  });
});
