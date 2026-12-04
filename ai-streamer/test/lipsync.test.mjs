import test from 'node:test';
import assert from 'node:assert/strict';
await import('../public/lipsync.js');
const { TextLipSync, shapeOf, SHAPES } = globalThis.LipSync;

test('letters map to mouth shapes', () => {
  assert.equal(shapeOf('a'), 'a'); assert.equal(shapeOf('o'), 'o'); assert.equal(shapeOf('m'), 'closed');
  assert.equal(shapeOf('f'), 'fv'); assert.equal(shapeOf(' '), 'rest'); assert.equal(shapeOf('，'), 'rest');
  assert.ok(['a', 'o', 'e', 'i', 'u'].includes(shapeOf('你')));
});

test('vowels open the mouth more than m, and round vs wide differ', () => {
  const s = new TextLipSync('ma', 'en', 1000);
  s.last = 0; s.pos = 0.5; // inside "m"
  assert.equal(s.frame(1).o, 0);
  s.pos = 1.5; s.last = 0; // inside "a"
  const a = s.frame(1);
  assert.ok(a.o > 0.5);
  const oo = new TextLipSync('o', 'en', 500); oo.pos = 0.5; oo.last = 0;
  const ee = new TextLipSync('i', 'en', 500); ee.pos = 0.5; ee.last = 0;
  assert.ok(oo.frame(1).w < 0 && ee.frame(1).w > 0);
});

test('a word boundary re-syncs and the text ends cleanly', () => {
  const s = new TextLipSync('hello world', 'en', 2000);
  s.boundary(6);
  assert.equal(Math.floor(s.pos), 6);
  s.pos = 50; s.last = 0;
  assert.equal(s.frame(1).done, true);
});

test('shapes stay inside 0..1', () => {
  for (const [o] of Object.values(SHAPES)) assert.ok(o >= 0 && o <= 1);
});
