import test from 'node:test';
import assert from 'node:assert/strict';
await import('../public/motion.js');
const { headPose, waveArm } = globalThis.Motion;

test('head pose stays in range for every mood and time', () => {
  for (const emotion of ['neutral', 'happy', 'shy', 'surprised', 'wink', 'sad', 'unknown'])
    for (let t = 0; t < 60; t += 0.37) {
      const p = headPose(t, { speaking: true, nod: 1, emotion });
      assert.ok(Math.abs(p.yaw) <= 1 && Math.abs(p.pitch) <= 1 && Math.abs(p.roll) <= 4, `${emotion} ${t}`);
    }
});

test('she is not frozen: the head moves over time', () => {
  const a = headPose(0, {}), b = headPose(3, {});
  assert.notDeepEqual(a, b);
});

test('shy looks down, surprised leans back, a nod dips the head', () => {
  assert.ok(headPose(5, { emotion: 'shy' }).pitch > headPose(5, { emotion: 'surprised' }).pitch);
  assert.ok(headPose(5, { nod: 1 }).pitch > headPose(5, { nod: 0 }).pitch);
});

test('arm rests at 0 and swings when raised', () => {
  const rest = waveArm(1, 0);
  assert.ok(Math.abs(rest.upper) < 1e-9 && Math.abs(rest.hand) < 1e-9);
  const up = waveArm(1, 1);
  assert.ok(up.upper < 0 && up.fore < -50);
  assert.notEqual(waveArm(1, 1).fore, waveArm(1.2, 1).fore);
});
