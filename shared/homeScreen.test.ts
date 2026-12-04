import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { phoneKind } from "./homeScreen";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

describe("adding the app to a phone's home screen", () => {
  it("should recognise an iPhone browser", () => {
    assert.equal(phoneKind(IPHONE), "ios");
  });

  it("should recognise a browser inside another app on an iPhone", () => {
    assert.equal(phoneKind(`${IPHONE} Instagram 300.0`), "ios-inapp");
  });

  it("should recognise the web view of another app on an iPhone, which does not name Safari", () => {
    assert.equal(phoneKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"), "ios-inapp");
  });

  it("should recognise an iPad or iPhone that calls itself a Mac", () => {
    assert.equal(phoneKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", 5), "ios");
  });

  it("should offer nothing on a computer", () => {
    assert.equal(phoneKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36"), null);
  });

  it("should have a page, signed in or not, behind the address the home screen icon opens", () => {
    const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
    const { start_url: start } = JSON.parse(readFileSync(new URL("../client/public/manifest.webmanifest", import.meta.url), "utf8"));
    assert.deepEqual([app.includes(`<Route path="${start}"`), new RegExp(`"${start}"[^\\n]*LoginFirst`).test(app)], [true, true]);
  });
});
