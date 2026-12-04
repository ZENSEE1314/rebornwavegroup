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

test('an OpenAI-compatible service can be the brain, and a failure falls back to the script', async () => {
  const http = await import('node:http');
  let seen = null;
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(b) };
      if (seen.body.model === 'broken') { res.writeHead(500).end('no'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: '{"reply":"Hi there, friend!","emotion":"happy","lang":"en"}' } }] }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}/v1/`;
  const mk = (model) => createBrain({ llm: { baseUrl: base, apiKey: 'k1', model }, log: () => {} });
  const ok = await mk('free-model').reply({ kind: 'chat', user: 'Lina', text: 'hello!' });
  assert.equal(ok.text, 'Hi there, friend!');
  assert.equal(seen.url, '/v1/chat/completions'); assert.equal(seen.auth, 'Bearer k1');
  assert.equal(seen.body.messages[0].role, 'system'); assert.equal(seen.body.messages.at(-1).role, 'user');
  assert.equal(mk('free-model').hasModel, true);
  const bad = await mk('broken').reply({ kind: 'chat', user: 'Lina', text: 'hello!' });
  assert.ok(bad.text.length > 0); // the built-in script answered
  srv.close();
});
