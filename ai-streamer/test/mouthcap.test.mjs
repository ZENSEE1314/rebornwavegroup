import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.MEI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mei-m-'));
await import('../public/mouthcap.js');
const P = await import('../profile.mjs');
const { metrics, pickCells, neutralScore } = globalThis.MouthCap;

function mesh(gap, mouthHalf) {
  const pts = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  Object.assign(pts, {
    468: { x: 0.4, y: 0.4 }, 473: { x: 0.6, y: 0.4 }, 1: { x: 0.5, y: 0.55 },
    13: { x: 0.5, y: 0.66 }, 14: { x: 0.5, y: 0.66 + gap }, 61: { x: 0.5 - mouthHalf, y: 0.67 }, 291: { x: 0.5 + mouthHalf, y: 0.67 },
  });
  return pts;
}

test('metrics are in eye-distance units, so face size does not matter', () => {
  const a = metrics(mesh(0.04, 0.08), 1000, 1000);
  const b = metrics(mesh(0.04, 0.08), 500, 500);
  assert.ok(Math.abs(a.open - b.open) < 1e-9 && Math.abs(a.wide - b.wide) < 1e-9);
  assert.ok(Math.abs(a.open - 0.2) < 1e-9);   // gap 0.04 / eye distance 0.2
  assert.ok(Math.abs(a.wide - 0.8) < 1e-9);
  assert.ok(Math.abs(a.angle) < 1e-9 && Math.abs(a.yaw) < 1e-9);
});

test('pickCells covers closed to wide open and narrow to wide', () => {
  const frames = [];
  for (let o = 0; o <= 10; o++) for (let w = 0; w <= 4; w++) frames.push({ open: o * 0.03, wide: 0.7 + w * 0.05 });
  const cells = pickCells(frames);
  assert.equal(cells.length, 18);
  assert.ok(cells[0].open < 0.05 && cells[5].open > 0.95);              // first col closed, last col wide open
  assert.ok(cells[0].wide < 0.1 && cells[12].wide > 0.9);                // first row narrow, last row wide
  assert.deepEqual(pickCells([]), []);
});

test('the calmest frame has a shut mouth and a straight face', () => {
  const calm = neutralScore({ open: 0, angle: 0, yaw: 0 });
  assert.ok(calm < neutralScore({ open: 0.3, angle: 0, yaw: 0 }));
  assert.ok(calm < neutralScore({ open: 0, angle: 0.2, yaw: 0.1 }));
});

test('mouth shapes are stored and validated', () => {
  const meta = { cw: 130, ch: 95, cols: 2, rows: 1, pw: 1.3, ph: 0.95, cells: [{ open: 0, wide: 0.5 }, { open: 1, wide: 0.5 }] };
  const png = 'data:image/png;base64,' + Buffer.alloc(400, 1).toString('base64');
  assert.throws(() => P.saveMouths('data:image/jpeg;base64,AAAA', meta), /picture/);
  assert.throws(() => P.saveMouths(png, { ...meta, cells: [{ open: 0, wide: 0 }] }), /Bad mouth data/);
  assert.throws(() => P.saveMouths(png, { ...meta, cols: 99 }), /Bad mouth data/);
  P.saveMouths(png, meta);
  assert.ok(P.hasMouths());
  assert.equal(P.readMouthMeta().cells.length, 2);
  P.removeMouths();
  assert.equal(P.hasMouths(), false);
});

test('a real blink in the video is found; no blink means no eye frames', () => {
  const { pickBlink } = globalThis.MouthCap;
  const mk = (vals) => vals.map((eyeOpen) => ({ eyeOpen, yaw: 0 }));
  const withBlink = mk([0.1, 0.1, 0.1, 0.1, 0.09, 0.1, 0.1, 0.05, 0.01, 0.06, 0.1, 0.1]);
  const b = pickBlink(withBlink);
  assert.equal(b.shut, 8);
  assert.ok(withBlink[b.half].eyeOpen > 0.02 && withBlink[b.half].eyeOpen < 0.09);
  assert.equal(pickBlink(mk([0.1, 0.1, 0.09, 0.1, 0.1, 0.09, 0.1, 0.1, 0.095, 0.1])), null);
  assert.equal(pickBlink(mk([0.1, 0.01])), null);
});

test('eye strip data in the mouth meta is checked', () => {
  const cells = Array.from({ length: 18 }, () => ({ open: 0.5, wide: 0.5 }));
  const base = { cw: 200, ch: 146, cols: 6, rows: 3, pw: 1.3, ph: 0.95, cells };
  assert.equal(P.cleanMouthMeta({ ...base, eyes: { y: 438, w: 380, h: 140, pw: 1.9, ph: 0.7 } }).eyes.h, 140);
  assert.equal(P.cleanMouthMeta(base).eyes, undefined);
  assert.throws(() => P.cleanMouthMeta({ ...base, eyes: { y: 438, w: 9999, h: 140, pw: 1.9, ph: 0.7 } }));
});
