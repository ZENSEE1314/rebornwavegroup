import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const server = fs.readFileSync(new URL("./rebornGame.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const systemBranch = server.slice(server.indexOf("if (query && isBoxOnline(companyKey)) {"), server.indexOf("await seedSongsIfEmpty();\n      const [catalog, box]"));

test("should not mix YouTube songs into the Song system search", () => {
  assert.ok(systemBranch.length > 0);
  assert.equal(systemBranch.includes("searchYoutubeKaraoke"), false);
});

test("should say the system was slow when it did not answer", () => {
  assert.ok(systemBranch.includes("...(found ? {} : { slow: true })"));
});

test("should keep YouTube songs out of the Song system Top songs list", () => {
  const top = server.slice(server.indexOf('app.get("/api/reborn/karaoke/top-songs"'), server.indexOf('app.get("/api/reborn/karaoke/singer-songs"'));
  assert.ok(top.includes('notLike(songs.karaokeCode, "yt:%")'));
});
