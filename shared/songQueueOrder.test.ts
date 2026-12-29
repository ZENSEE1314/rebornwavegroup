import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSongQueueOrder, orderSongQueue } from "./songQueueOrder";

// Table A picks 3 songs first, then table B picks 3.
const picks = () => [
  { id: "A1", group: "t:A" }, { id: "A2", group: "t:A" }, { id: "A3", group: "t:A" },
  { id: "B1", group: "t:B" }, { id: "B2", group: "t:B" }, { id: "B3", group: "t:B" },
];
const ids = (rows: { id: string }[]) => rows.map((r) => r.id).join(" ");

test("fifo is the default and keeps strict pick order", () => {
  assert.equal(cleanSongQueueOrder(undefined), "fifo");
  assert.equal(cleanSongQueueOrder("roundrobin"), "roundrobin");
  assert.equal(ids(orderSongQueue(picks(), { order: "fifo", perTurn: 2 })), "A1 A2 A3 B1 B2 B3");
});

test("roundrobin gives each table 2, then cycles back for the rest", () => {
  assert.equal(ids(orderSongQueue(picks(), { order: "roundrobin", perTurn: 2 })), "A1 A2 B1 B2 A3 B3");
});

test("roundrobin counts songs already sung tonight toward the turn", () => {
  // A already sang 1 this round: only one more A before B's turn.
  const sung = new Map([["t:A", 1]]);
  assert.equal(ids(orderSongQueue(picks(), { order: "roundrobin", perTurn: 2, sung })), "A1 B1 B2 A2 A3 B3");
});

test("staff play-next still goes first in both modes", () => {
  const rows = [...picks(), { id: "C1", group: "t:C", bumpedAt: new Date() }];
  assert.equal(orderSongQueue(rows, { order: "fifo" })[0].id, "C1");
  assert.equal(orderSongQueue(rows, { order: "roundrobin", perTurn: 2 })[0].id, "C1");
});
