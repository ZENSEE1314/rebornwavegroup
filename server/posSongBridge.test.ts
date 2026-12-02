import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const { createSongBridge } = createRequire(import.meta.url)("../pos-desktop/songBridge.js");
const PROGRAM = 'console.log("linked " + process.env.CLOUD_URL + " " + process.env.KARAOKE_TOKEN); setInterval(() => {}, 1000);';
const PROCESS_EXIT_MS = 300;
const folder = mkdtempSync(path.join(tmpdir(), "pos-song-"));
const site = createServer((_req, res) => { res.end(PROGRAM); });
const bridge = createSongBridge({ folder });
let cloudUrl = "";

const waitFor = async (isDone: () => boolean) => { for (let i = 0; i < 200 && !isDone(); i++) await new Promise((r) => setTimeout(r, 25)); };

before(() => new Promise<void>((resolve) => { site.listen(0, "127.0.0.1", () => { cloudUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}`; resolve(); }); }));
after(async () => { bridge.stop(); site.close(); await new Promise((r) => setTimeout(r, PROCESS_EXIT_MS)); rmSync(folder, { recursive: true, force: true }); });

describe("song system inside the POS app", () => {
  it("should run the downloaded program with this company's address and key", async () => {
    await bridge.start({ cloudUrl, token: "KEY1" });
    await waitFor(() => bridge.status().lines.length > 0);
    assert.equal(bridge.status().lines[0], `linked ${cloudUrl} KEY1`);
  });

  it("should stop the program when switched off", () => {
    bridge.stop();
    assert.deepEqual([bridge.status().isOn, bridge.status().isRunning], [false, false]);
  });

  it("should refuse a site without https", () => {
    assert.throws(() => bridge.start({ cloudUrl: "http://example.com", token: "KEY1" }), /https/);
  });
});
