import test from "node:test";
import assert from "node:assert/strict";
import { boardForBridge } from "./bridgeBoard";

const board = (systemOn: boolean) => ({ systemOn, perTurn: 2, lookahead: 30 });

test("an old song program is not told the switch is on, so it keeps every box song", () => {
  assert.equal("systemOn" in boardForBridge(board(true), undefined), false);
});

test("a current song program still gets the switch", () => {
  assert.equal(boardForBridge(board(true), "2").systemOn, true);
});

test("switch off is told to old and new programs alike", () => {
  assert.equal(boardForBridge(board(false), undefined).systemOn, false);
  assert.equal(boardForBridge(board(false), "2").systemOn, false);
});

test("the rest of the board is untouched", () => {
  assert.equal(boardForBridge(board(true), undefined).lookahead, 30);
});
