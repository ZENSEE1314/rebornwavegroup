import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.MEI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mei-'));
const P = await import('../profile.mjs');
const { buildPersona, createBrain } = await import('../brain.mjs');

test('age must be an adult', () => {
  assert.throws(() => P.cleanProfile({ age: 17 }), /adult/);
  assert.throws(() => P.cleanProfile({ age: 'x' }), /adult/);
  assert.equal(P.cleanProfile({ age: 25 }).age, 25);
  assert.equal(P.cleanProfile({ age: 200 }).age, 99);
});

test('name, personality and numbers are cleaned', () => {
  assert.throws(() => P.cleanProfile({ name: '   ' }), /name/);
  const p = P.cleanProfile({ name: ' Lin\u0000a ', personality: 'x'.repeat(900), face: { mouthW: 9, eyeL: [2, -1] }, voice: { pitch: 50 } });
  assert.equal(p.name, 'Lina');
  assert.equal(p.personality.length, 600);
  assert.equal(p.face.mouthW, 0.5);
  assert.deepEqual(p.face.eyeL, [1, 0]);
  assert.equal(p.voice.pitch, 2);
});

test('image mode needs a saved picture', () => {
  assert.equal(P.cleanProfile({ mode: 'image' }).mode, 'mei');
});

test('face pictures: only png/jpeg/webp, saved and read back', () => {
  assert.throws(() => P.saveFaceImage('data:image/svg+xml;base64,AAAA'), /PNG/);
  assert.throws(() => P.saveFaceImage('data:image/png;base64,AAAA'), /empty/);
  const bytes = Buffer.alloc(500, 7).toString('base64');
  assert.equal(P.saveFaceImage('data:image/png;base64,' + bytes), 'image/png');
  assert.equal(P.readFaceImage().length, 500);
  const withFace = P.cleanProfile({ mode: 'image' }, { ...P.DEFAULT_PROFILE, faceType: 'image/png' });
  assert.equal(withFace.mode, 'image');
});

test('profile survives a save and load', () => {
  const p = P.cleanProfile({ name: 'Ayu', age: 24, personality: 'Calm.' });
  P.saveProfile(p);
  const q = P.loadProfile();
  assert.equal(q.name, 'Ayu'); assert.equal(q.age, 24);
});

test('persona text carries name, age, personality and language rule', () => {
  const t = fs.readFileSync(new URL('../persona.md', import.meta.url), 'utf8');
  const s = buildPersona(t, { name: 'Ayu', age: 24, personality: 'Calm night-radio host.', language: 'id' });
  assert.match(s, /You are Ayu, a 24-year-old/);
  assert.match(s, /Calm night-radio host/);
  assert.match(s, /Always answer in Bahasa Indonesia/);
  assert.doesNotMatch(s, /\{\w+\}/);
});

test('built-in script uses her name, age and forced language', async () => {
  const brain = createBrain({ getProfile: () => ({ name: 'Ayu', age: 24, personality: '', language: 'zh' }) });
  const r = await brain.reply({ kind: 'chat', user: 'Bo', text: 'how old are you?' });
  assert.equal(r.lang, 'zh');
  assert.match(r.text, /24/);
  const w = await brain.reply({ kind: 'chat', user: 'Bo', text: 'who are you' });
  assert.match(w.text, /Ayu/);
});
