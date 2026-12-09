import test from 'node:test';
import assert from 'node:assert/strict';
await import('../public/facefind.js');
const { fromLandmarks } = globalThis.FaceFind;

function mesh(over = {}) {
  const pts = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  Object.assign(pts, {
    33: { x: 0.33, y: 0.4 }, 133: { x: 0.45, y: 0.4 }, 362: { x: 0.55, y: 0.4 }, 263: { x: 0.67, y: 0.4 },
    468: { x: 0.39, y: 0.4 }, 473: { x: 0.61, y: 0.4 },
    13: { x: 0.5, y: 0.66 }, 14: { x: 0.5, y: 0.665 }, 61: { x: 0.42, y: 0.665 }, 291: { x: 0.58, y: 0.665 },
  }, over);
  return pts;
}

test('eyes, mouth and width come out of the face mesh', () => {
  const f = fromLandmarks(mesh(), 1000, 1000);
  assert.deepEqual(f.eyeL, [0.39, 0.4]);
  assert.deepEqual(f.eyeR, [0.61, 0.4]);
  assert.ok(Math.abs(f.mouth[0] - 0.5) < 1e-9 && Math.abs(f.mouth[1] - 0.6625) < 1e-9);
  assert.ok(Math.abs(f.mouthW - 0.16) < 1e-9);
  assert.ok(f.mouthOpen < 0.12);
  assert.ok(f.eyeScale > 0.5 && f.eyeScale < 3);
});

test('left and right are by picture side, and an open mouth is flagged', () => {
  const f = fromLandmarks(mesh({ 468: { x: 0.61, y: 0.4 }, 473: { x: 0.39, y: 0.4 }, 14: { x: 0.5, y: 0.74 } }), 1000, 1000);
  assert.equal(f.eyeL[0], 0.39);
  assert.ok(f.mouthOpen > 0.12);
});

test('without pupil points it uses the eye centres', () => {
  const f = fromLandmarks(mesh().slice(0, 468), 1000, 1000);
  assert.ok(Math.abs(f.eyeL[0] - 0.39) < 1e-9);
});
