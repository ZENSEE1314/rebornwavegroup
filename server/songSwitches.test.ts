import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const server = readFileSync(new URL("./rebornGame.ts", import.meta.url), "utf8");
const admin = readFileSync(new URL("../client/src/pages/reborn-admin.tsx", import.meta.url), "utf8");
test("table songs off refuses requests and stops the queue; the board carries both switches", () => {
  assert.match(server, /songSwitches\(\)\)\.tablesOn\) return res\.status\(400\)/);
  assert.match(server, /\(await songQueuePaused\(\)\) \|\| !\(await songSwitches\(\)\)\.tablesOn \? \[\]/);
  assert.match(server, /tablesOn: switches\.tablesOn, systemOn: switches\.systemOn/);
  assert.match(server, /\/api\/reborn\/admin\/song-queue\/switches/);
});
test("Admin › Requests has the two switches and a box per table plus the song system", () => {
  assert.match(admin, /admin\.req\.tableSongs/);
  assert.match(admin, /admin\.req\.systemSongs/);
  assert.match(admin, /admin\.req\.byTable/);
});
test("the by-table board lists every venue table, even with no songs", () => {
  assert.match(server, /\/api\/reborn\/admin\/song-tables/);
  assert.match(admin, /for \(const x of venueTables\?\.tables \|\| \[\]\) groups\.set\(x\.label, \[\]\)/);
  assert.match(admin, /admin\.req\.tableEmpty/);
});
