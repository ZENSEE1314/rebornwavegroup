import test from 'node:test';
import assert from 'node:assert/strict';
await import('../public/framebank.js');
const { prepare, choose, FrameBankPlayer } = globalThis.FrameBank;

// 120 frames (5 s at 24 fps): the mouth opens and closes, the head drifts slowly, one blink at frames 60-64
function clip() {
  const frames = Array.from({ length: 120 }, (_, i) => ({
    o: 0.02 + 0.2 * (0.5 + 0.5 * Math.sin(i / 3)), w: 0.5 + 0.1 * Math.sin(i / 5), e: 0.1,
    x: 0.3 * Math.sin(i / 40), y: 0.1 * Math.cos(i / 50), l: 0, a: 0.05 * Math.sin(i / 30), yw: 0.05 * Math.sin(i / 35),
  }));
  [60, 61, 62, 63, 64].forEach((i, k) => { frames[i].e = [0.07, 0.03, 0.01, 0.04, 0.08][k]; });
  return { frames, fps: 24, neutral: 10 };
}

test('a blink in the clip is found and kept out of normal choosing', () => {
  const b = prepare(clip());
  assert.equal(b.runs.length, 1);
  assert.ok(b.runs[0].s <= 60 && b.runs[0].e >= 64);
  assert.equal(b.inRun[62], 1);
  for (let k = 0; k < 20; k++) assert.equal(b.inRun[choose(b, 55, Math.random(), Math.random())], 0);
});

test('the frame with the wanted mouth is chosen, but only a near-by one while the head would have to jump', () => {
  const b = prepare(clip());
  const wideOpen = choose(b, 20, 1, 0.5);
  assert.ok(b.rel[wideOpen].o > 0.7);
  const shut = choose(b, 20, 0, 0.5);
  assert.ok(b.rel[shut].o < 0.3);
  assert.ok(Math.abs(shut - 20) < 20); // did not run across the clip
});

test('five minutes of talking: the mouth follows the words, blinks come every few seconds, jumps stay rare', () => {
  const b = prepare(clip());
  const p = new FrameBankPlayer(b);
  let t = 0; p.start(t);
  let err = 0, n = 0, blinks = 0, wasRun = false;
  const T = 5 * 60 * 1000;
  for (; t < T; t += 16) {
    const to = 0.5 + 0.45 * Math.sin(t / 130), tw = 0.5 + 0.3 * Math.sin(t / 310); // a syllable-like mouth, about 5 a second
    p.update(t, to, tw);
    err += Math.abs(b.rel[p.cur].o - to); n++;
    const inRun = !!p.run; if (inRun && !wasRun) blinks++; wasRun = inRun;
  }
  assert.ok(err / n < 0.3, 'mouth error ' + err / n);
  assert.ok(blinks > 60 && blinks < 140, 'blinks ' + blinks); // one every 2.2-5.5 s, quantised to the 24 fps steps
  assert.ok(p.jumps / p.steps < 0.4, 'jump share ' + p.jumps / p.steps);
});

test('a clip with no blink plays without ever blinking', () => {
  const c = clip(); c.frames.forEach((f) => { f.e = 0.1; });
  const b = prepare(c); assert.equal(b.runs.length, 0);
  const p = new FrameBankPlayer(b); p.start(0);
  for (let t = 0; t < 20000; t += 16) p.update(t, 0.5, 0.5);
  assert.equal(p.run, null);
});
