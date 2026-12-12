import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { createLateAnswers } from "./lateAnswers";

const keeper = () => createLateAnswers<string>({ keepMs: () => 60_000, giveUpMs: 1_000 });

test("should return the answer that arrives in time", async () => {
  assert.equal(await keeper().ask("q", (deliver) => deliver("songs"), 100), "songs");
});

test("should give a late answer to the next ask without asking the box again", async () => {
  const answers = keeper();
  let sent = 0;
  const send = (deliver: (a: string) => void) => { sent++; setTimeout(() => deliver("late songs"), 30); };
  assert.equal(await answers.ask("q", send, 5), null);
  await sleep(50);
  assert.equal(await answers.ask("q", send, 5), "late songs");
  assert.equal(sent, 1);
});

test("should send one question when the same one is asked twice at once", async () => {
  const answers = keeper();
  let sent = 0;
  const send = (deliver: (a: string) => void) => { sent++; setTimeout(() => deliver("songs"), 10); };
  const both = await Promise.all([answers.ask("q", send, 100), answers.ask("q", send, 100)]);
  assert.deepEqual([both, sent], [["songs", "songs"], 1]);
});

test("should ask the box again after it never answered", async () => {
  const answers = createLateAnswers<string>({ keepMs: () => 60_000, giveUpMs: 10 });
  let sent = 0;
  await answers.ask("q", () => { sent++; }, 5);
  await sleep(30);
  await answers.ask("q", () => { sent++; }, 5);
  assert.equal(sent, 2);
});
