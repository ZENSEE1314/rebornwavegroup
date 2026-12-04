import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.MEI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mei-v-'));
await import('../public/videoloop.js');
const P = await import('../profile.mjs');

test('the loop fades the next copy in only near the end of the clip', () => {
  const { loopFade } = globalThis;
  assert.equal(loopFade(1, 5), 0);
  assert.equal(loopFade(4.5, 5), 0);       // 0.5 s left: not yet (fade is 0.45)
  assert.ok(Math.abs(loopFade(4.775, 5) - 0.5) < 1e-6);
  assert.equal(loopFade(5, 5), 1);
  assert.equal(loopFade(1, 0.5), 0);       // too short to loop with a fade
});

test('only real mp4 / webm files are kept as her video', () => {
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(3000)]);
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(3000)]);
  assert.equal(P.clipTypeOf(mp4), 'video/mp4'); assert.equal(P.clipTypeOf(webm), 'video/webm');
  assert.throws(() => P.saveClip(Buffer.alloc(3000, 65)), /mp4 or webm/);
  assert.throws(() => P.saveClip(Buffer.alloc(10)), /under 12 MB/);
  assert.equal(P.hasClip(), false);
  P.saveClip(mp4); assert.equal(P.hasClip(), true);
  assert.equal(P.readClip().length, mp4.length);
  P.removeClip(); assert.equal(P.hasClip(), false);
});

test('video mode and the calm-frame time are part of the profile', () => {
  const p = P.cleanProfile({ face: { videoMode: true, clipT: 3.2 } });
  assert.equal(p.face.videoMode, true); assert.equal(p.face.clipT, 3.2);
  assert.equal(P.cleanProfile({ face: { clipT: 9999 } }).face.clipT, 600);
  assert.equal(P.cleanProfile({}).face.videoMode, false);
});
