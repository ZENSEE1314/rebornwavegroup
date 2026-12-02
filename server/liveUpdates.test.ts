import { strict as assert } from "node:assert";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";

process.env.DATABASE_URL ||= "postgres://test:test@127.0.0.1:1/test";
const { installLiveMutationBroadcast, onLiveUpdate } = await import("./liveUpdates");

const announced: string[] = [];
const app = express();
installLiveMutationBroadcast(app);
app.post(/.*/, (_req, res) => { res.json({}); });
let server: ReturnType<typeof app.listen>;
let base = "";

before(() => new Promise<void>((resolve) => {
  onLiveUpdate((resource) => announced.push(resource));
  server = app.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; resolve(); });
}));
after(() => { server.close(); });

const post = async (path: string) => { announced.length = 0; await fetch(base + path, { method: "POST" }); await new Promise((r) => setTimeout(r, 30)); return announced.length; };

describe("live updates after a POST", () => {
  it("should stay quiet when the POS only asks for a bill quote", async () => {
    assert.equal(await post("/api/reborn/pos/quote"), 0);
  });

  it("should tell the apps when an order changes", async () => {
    assert.equal(await post("/api/reborn/pos/orders/1/pay"), 1);
  });
});
