import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.MEI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mei-s-'));
process.env.TIKTOK_USER = 'fromenv';
const S = await import('../settings.mjs');
const { accept } = await import('../moderation.mjs');

test('a pasted TikTok link or @name becomes a plain username', () => {
  S.saveSettings({ tiktokUser: 'https://www.tiktok.com/@lina.live?lang=en' });
  assert.equal(S.loadSettings().tiktokUser, 'lina.live');
  S.saveSettings({ tiktokUser: '@Mei_Show' });
  assert.equal(S.loadSettings().tiktokUser, 'Mei_Show');
});

test('keys are kept when the box is left empty, never returned, and can be removed', () => {
  S.saveSettings({ anthropicApiKey: 'sk-secret-1' });
  S.saveSettings({ anthropicApiKey: '' });
  assert.equal(S.loadSettings().anthropicApiKey, 'sk-secret-1');
  const pub = S.publicSettings();
  assert.equal(pub.hasAnthropicApiKey, true);
  assert.ok(!JSON.stringify(pub).includes('sk-secret'));
  S.saveSettings({ clearKeys: ['anthropicApiKey'] });
  assert.equal(S.publicSettings().hasAnthropicApiKey, false);
});

test('saved settings become the environment; with none the start-up value is used', () => {
  S.saveSettings({ tiktokUser: 'lina', topic: 'Night market special' });
  S.applySettings();
  assert.equal(process.env.TIKTOK_USER, 'lina');
  assert.equal(process.env.STREAM_TOPIC, 'Night market special');
  fs.rmSync(path.join(process.env.MEI_DATA_DIR, 'settings.json'));
  S.applySettings();
  assert.equal(process.env.TIKTOK_USER, 'fromenv');
});

test('blocked words changed in the studio apply at once', () => {
  assert.equal(accept({ kind: 'chat', user: 'a', text: 'badword here' }, []), true);
  S.saveSettings({ blockedWords: 'badword, other' }); S.applySettings();
  assert.equal(accept({ kind: 'chat', user: 'a', text: 'badword here' }, []), false);
});
