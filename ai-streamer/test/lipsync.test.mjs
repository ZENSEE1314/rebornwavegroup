import test from 'node:test';
import assert from 'node:assert/strict';
await import('../public/lipsync.js');
const { TextLipSync, shapeOf, syllabify, SHAPES } = globalThis.LipSync;

test('letters map to mouth shapes', () => {
  assert.equal(shapeOf('a'), 'a'); assert.equal(shapeOf('o'), 'o');
  assert.equal(shapeOf(' '), 'rest');
  assert.ok(['a', 'o', 'e', 'i', 'u'].includes(shapeOf('你')));
});

test('text becomes syllables, not one flap per letter', () => {
  const sy = syllabify('hello world');
  const n = sy.items.filter((i) => i.kind === 'syl').length;
  assert.equal(n, 3); // e, o, o
  assert.ok(n < 'hello world'.length / 2);
  assert.equal(syllabify('你好').items.length, 2);
  assert.ok(syllabify('Hi.').items.some((i) => i.kind === 'pause'));
});

test('vowels open more than pauses; round vs wide differ', () => {
  const at = (txt, pos) => { const s = new TextLipSync(txt, 'en', 1000); s.last = 0; s.pos = pos; return s.frame(1); };
  assert.ok(at('aaa', 0.5).o > 0.2);
  assert.equal(at('a. a', 1.4).o, 0);
  assert.ok(at('o', 0.5).w < 0 && at('i', 0.5).w > 0);
});

test('bounded outputs, boundary resync, ends cleanly', () => {
  const s = new TextLipSync('hello world, how are you', 'en', 2000);
  for (let t = 1; t < 3000; t += 16) {
    const f = s.frame(t);
    assert.ok(f.o >= 0 && f.o <= 0.7 && Math.abs(f.w) <= 1);
    if (f.done) return;
  }
  assert.fail('never finished');
});

test('boundary re-syncs', () => {
  const s = new TextLipSync('hello world', 'en', 2000);
  s.boundary(6);
  assert.equal(s.pos, s.charStart[6]);
});

test('shapes stay inside 0..1', () => {
  for (const [o] of Object.values(SHAPES)) assert.ok(o >= 0 && o <= 1);
});
