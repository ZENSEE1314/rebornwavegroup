import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLang, cleanReply, createBrain } from '../brain.mjs';
import { accept, priority } from '../moderation.mjs';

test('detects the three languages', () => {
  assert.equal(detectLang('你好'), 'zh');
  assert.equal(detectLang('halo kak apa kabar'), 'id');
  assert.equal(detectLang('hello there'), 'en');
});

test('cleanReply reads JSON, strips markdown, falls back on bad emotion', () => {
  const r = cleanReply('{"reply":"**Hi** there","emotion":"angry","lang":"en"}', 'zh');
  assert.deepEqual(r, { text: 'Hi there', emotion: 'happy', lang: 'en' });
  assert.equal(cleanReply('{"reply":""}', 'en'), null);
});

test('built-in script answers in the viewer language, "who" before "hello"', async () => {
  const brain = createBrain({});
  const r = await brain.reply({ kind: 'chat', user: 'Lina', text: '你好 你是谁?' });
  assert.equal(r.lang, 'zh');
  assert.match(r.text, /AI/);
  const g = await brain.reply({ kind: 'gift', user: 'Bo', gift: 'Rose', count: 1 });
  assert.match(g.text, /Rose/);
});

test('moderation drops links, phone numbers, spam and repeats', () => {
  const c = (text, user = 'a') => ({ kind: 'chat', user, text });
  assert.equal(accept(c('visit www.spam.com'), []), false);
  assert.equal(accept(c('call me 0812 3456 7890'), []), false);
  assert.equal(accept(c('aaaaaaaaaaaa'), []), false);
  assert.equal(accept(c('hi'), [{ user: 'a', text: 'hi' }]), false);
  assert.equal(accept(c('hi'), []), true);
});

test('gifts outrank questions outrank chat', () => {
  assert.ok(priority({ kind: 'gift', count: 1 }) > priority({ kind: 'chat', text: 'why?' }));
  assert.ok(priority({ kind: 'chat', text: 'why?' }) > priority({ kind: 'chat', text: 'lol' }));
});
