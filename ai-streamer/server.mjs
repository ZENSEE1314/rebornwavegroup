// Mei - AI live streamer. Run it, open http://localhost:8787/ as an OBS / TikTok LIVE Studio
// browser source, and point it at a live chat (TIKTOK_USER / TWITCH_CHANNEL) or type in /control.html.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createBrain } from './brain.mjs';
import { accept, priority } from './moderation.mjs';
import { connectTikTok, connectTwitch } from './sources.mjs';
import { applySettings, saveSettings, publicSettings } from './settings.mjs';
import { loadProfile, saveProfile, cleanProfile, saveFaceImage, readFaceImage, removeFaceImage, saveMouths, hasMouths, readMouthPng, readMouthMeta, removeMouths, saveClip, hasClip, readClip, removeClip, clipTypeOf, MAX_CLIP, saveBankSheet, saveBankMeta, hasBank, readBankSheet, readBankMeta, removeBank, MIN_AGE } from './profile.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// the face finder's files: next to the server in the Windows app, else inside node_modules
const MP_DIR = [path.join(here, 'vendor-mp'), path.join(here, 'node_modules', '@mediapipe', 'tasks-vision')].find((d) => fs.existsSync(path.join(d, 'vision_bundle.mjs'))) || path.join(here, 'node_modules', '@mediapipe', 'tasks-vision');
const PORT = Number(process.env.PORT || 8787);
const IDLE_MS = Number(process.env.IDLE_SECONDS || 45) * 1000;
const MAX_QUEUE = 8;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

let profile = loadProfile();
applySettings();
let OPENAI_KEY = '', brain = null;
const llmFromEnv = () => (process.env.LLM_BASE_URL && process.env.LLM_MODEL ? { baseUrl: process.env.LLM_BASE_URL, apiKey: process.env.LLM_API_KEY || '', model: process.env.LLM_MODEL } : null);
const makeBrain = () => createBrain({ llm: llmFromEnv(), apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.MEI_MODEL || undefined, log, getProfile: () => profile });
OPENAI_KEY = process.env.OPENAI_API_KEY || ''; brain = makeBrain();
const link = { tiktok: 'off', twitch: 'off' }; let tiktokSrc = null, twitchSrc = null;
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
  (!!process.env.SETUP_TOKEN && req.headers['x-setup-token'] === process.env.SETUP_TOKEN);
const publicProfile = () => ({ ...profile, hasFace: !!profile.faceType, hasMouths: hasMouths(), hasClip: hasClip(), hasBank: hasBank(), tts: !!OPENAI_KEY, minAge: MIN_AGE });
const json = (res, code, obj) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(obj));
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let body = '', n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('too big')); req.destroy(); } else body += c; });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}
const queue = [];
const recent = [];
let speaking = false;
let lastActivity = Date.now();
let lastJoinGreet = 0;
let doneResolve = null;

// ---------- web server ----------
const TYPES = { '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/chat') {
    // Any other platform bridge (YouTube, Facebook, a script) can post here.
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4000) req.destroy(); });
    req.on('end', () => {
      try {
        const j = JSON.parse(body);
        enqueue({ kind: j.kind || 'chat', user: String(j.user || 'viewer').slice(0, 40), text: String(j.text || ''), gift: j.gift, count: j.count });
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      } catch { res.writeHead(400).end('{"ok":false}'); }
    });
    return;
  }
  if (url.pathname === '/status') return json(res, 200, { queue: queue.length, speaking, model: brain.hasModel, provider: brain.provider, tts: !!OPENAI_KEY, clients: wss.clients.size, tiktok: link.tiktok, twitch: link.twitch });
  if (url.pathname === '/api/settings' && req.method === 'GET') {
    if (!isLocal(req)) return json(res, 403, { error: 'Settings can only be changed from the computer running Mei.' });
    return json(res, 200, publicSettings());
  }
  if (url.pathname === '/api/settings' && req.method === 'POST') {
    if (!isLocal(req)) return json(res, 403, { error: 'Settings can only be changed from the computer running Mei.' });
    return void readBody(req, 20000).then((b) => {
      try { saveSettings(JSON.parse(b)); applySettings(); brain = makeBrain(); OPENAI_KEY = process.env.OPENAI_API_KEY || ''; connectSources(); send({ type: 'profile' }); json(res, 200, publicSettings()); }
      catch (e) { json(res, 400, { error: e.message || 'Bad settings.' }); }
    }).catch(() => json(res, 413, { error: 'Too big.' }));
  }
  if (url.pathname === '/api/profile' && req.method === 'GET') return json(res, 200, publicProfile());
  if (url.pathname === '/api/profile' && req.method === 'POST') {
    if (!isLocal(req)) return json(res, 403, { error: 'Setup can only be changed from the computer running Mei.' });
    readBody(req, 20000).then((b) => {
      try {
        profile = cleanProfile(JSON.parse(b), profile);
        saveProfile(profile); brain.reset();
        send({ type: 'profile' });
        log(`profile saved: ${profile.name}, ${profile.age}, mode ${profile.mode}`);
        json(res, 200, publicProfile());
      } catch (e) { json(res, 400, { error: e.message }); }
    }).catch(() => json(res, 413, { error: 'Too much data.' }));
    return;
  }
  if (url.pathname === '/api/face' && req.method === 'GET') {
    const img = readFaceImage();
    if (!img || !profile.faceType) return void res.writeHead(404).end();
    return void res.writeHead(200, { 'content-type': profile.faceType, 'cache-control': 'no-store' }).end(img);
  }
  if (url.pathname === '/api/face' && req.method === 'POST') {
    if (!isLocal(req)) return json(res, 403, { error: 'Setup can only be changed from the computer running Mei.' });
    readBody(req, 5 * 1024 * 1024).then((b) => {
      try {
        const j = JSON.parse(b);
        if (j.remove) { removeFaceImage(); profile = { ...profile, faceType: '', mode: 'mei' }; }
        else {
          if (j.rights !== true) throw new Error('Confirm that you have the right to use this picture.');
          profile = { ...profile, faceType: saveFaceImage(j.image) };
        }
        saveProfile(profile); send({ type: 'profile' });
        json(res, 200, publicProfile());
      } catch (e) { json(res, 400, { error: e.message }); }
    }).catch(() => json(res, 413, { error: 'That picture is too big.' }));
    return;
  }
  if (url.pathname === '/api/bank.jpg' && req.method === 'GET') {
    const b = readBankSheet(); return b ? void res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).end(b) : void res.writeHead(404).end();
  }
  if (url.pathname === '/api/bank.json' && req.method === 'GET') {
    const m = readBankMeta(); return m ? json(res, 200, m) : void res.writeHead(404).end();
  }
  if (url.pathname === '/api/bank' && req.method === 'POST') {
    if (!isLocal(req)) return json(res, 403, { error: 'Setup can only be changed from the computer running Mei.' });
    if (url.searchParams.get('remove') === '1') { removeBank(); send({ type: 'profile' }); return json(res, 200, publicProfile()); }
    if (req.headers['x-rights'] !== '1') return json(res, 400, { error: 'Confirm that this is your own video, or that you have permission to use it.' });
    const part = url.searchParams.get('part');
    const chunks = []; let n = 0, dead = false;
    req.on('data', (c) => { n += c.length; if (n > MAX_CLIP) { dead = true; json(res, 413, { error: 'The frames are too big (limit 12 MB). Use a shorter video.' }); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (dead) return;
      try {
        const body = Buffer.concat(chunks);
        if (part === 'sheet') saveBankSheet(body); else if (part === 'meta') { saveBankMeta(JSON.parse(body.toString('utf8'))); send({ type: 'profile' }); } else throw new Error('Bad request.');
        json(res, 200, publicProfile());
      } catch (e) { json(res, 400, { error: e.message }); }
    });
    return;
  }
  if (url.pathname === '/api/clip' && req.method === 'GET') {
    const buf = readClip(); if (!buf) return void res.writeHead(404).end();
    const type = clipTypeOf(buf) || 'video/mp4', total = buf.length;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');   // a browser seeks in a video with Range requests
    if (m && (m[1] || m[2])) {
      let a = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2])), b = m[1] && m[2] ? Number(m[2]) : total - 1;
      b = Math.min(b, total - 1);
      if (a > b || a >= total) return void res.writeHead(416, { 'content-range': `bytes */${total}` }).end();
      return void res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${a}-${b}/${total}`, 'accept-ranges': 'bytes', 'content-length': b - a + 1, 'cache-control': 'no-store' }).end(buf.subarray(a, b + 1));
    }
    return void res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': total, 'cache-control': 'no-store' }).end(buf);
  }
  if (url.pathname === '/api/clip' && req.method === 'POST') {
    if (!isLocal(req)) return json(res, 403, { error: 'Setup can only be changed from the computer running Mei.' });
    if (url.searchParams.get('remove') === '1') { removeClip(); send({ type: 'profile' }); return json(res, 200, publicProfile()); }
    if (req.headers['x-rights'] !== '1') return json(res, 400, { error: 'Confirm that this is your own video, or that you have permission to use it.' });
    const chunks = []; let n = 0, dead = false;
    req.on('data', (c) => { n += c.length; if (n > MAX_CLIP) { dead = true; json(res, 413, { error: 'The video must be under 12 MB.' }); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (dead) return;
      try { saveClip(Buffer.concat(chunks)); send({ type: 'profile' }); json(res, 200, publicProfile()); }
      catch (e) { json(res, 400, { error: e.message }); }
    });
    return;
  }
  if (url.pathname === '/api/mouths.json' && req.method === 'GET') {
    const m = readMouthMeta(); return m ? json(res, 200, m) : void res.writeHead(404).end();
  }
  if (url.pathname === '/api/mouths.png' && req.method === 'GET') {
    const png = readMouthPng(); if (!png) return void res.writeHead(404).end();
    return void res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }).end(png);
  }
  if (url.pathname === '/api/mouths' && req.method === 'POST') {
    if (!isLocal(req)) return json(res, 403, { error: 'Setup can only be changed from the computer running Mei.' });
    readBody(req, 4.5 * 1024 * 1024).then((b) => {
      try {
        const j = JSON.parse(b);
        if (j.remove) removeMouths();
        else {
          if (j.rights !== true) throw new Error('Confirm that this is your own video, or that you have permission to use it.');
          saveMouths(j.sheet, j.meta);
        }
        send({ type: 'profile' });
        json(res, 200, publicProfile());
      } catch (e) { json(res, 400, { error: e.message }); }
    }).catch(() => json(res, 413, { error: 'Too much data.' }));
    return;
  }
  if (url.pathname === '/tts' && req.method === 'POST') {
    if (!OPENAI_KEY) return json(res, 404, { error: 'No server voice set up.' });
    readBody(req, 4000).then(async (b) => {
      const { text } = JSON.parse(b);
      const r = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + OPENAI_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts', voice: profile.voice.openaiVoice, response_format: 'mp3',
          input: String(text).slice(0, 400), instructions: `Speak as ${profile.name}: ${profile.personality}`.slice(0, 500),
        }),
      });
      if (!r.ok) throw new Error('voice service answered ' + r.status);
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' }).end(Buffer.from(await r.arrayBuffer()));
    }).catch((e) => { log('[tts]', e.message); json(res, 502, { error: 'voice failed' }); });
    return;
  }
  // face finder: MediaPipe's code + model are served from this machine, so it works offline
  if (url.pathname.startsWith('/vendor/')) {
    const MP = { '/vendor/mp/vision_bundle.mjs': 'vision_bundle.mjs', '/vendor/mp/wasm/vision_wasm_internal.js': 'wasm/vision_wasm_internal.js',
      '/vendor/mp/wasm/vision_wasm_internal.wasm': 'wasm/vision_wasm_internal.wasm', '/vendor/mp/wasm/vision_wasm_module_internal.js': 'wasm/vision_wasm_module_internal.js',
      '/vendor/mp/wasm/vision_wasm_module_internal.wasm': 'wasm/vision_wasm_module_internal.wasm' };
    const f = url.pathname === '/vendor/face_landmarker.task' ? path.join(here, 'models', 'face_landmarker.task')
      : MP[url.pathname] ? path.join(MP_DIR, MP[url.pathname]) : null;
    if (!f) return void res.writeHead(404).end();
    return fs.readFile(f, (err, data) => err ? res.writeHead(404).end('missing - run npm install') :
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'public, max-age=86400' }).end(data));
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.join(here, 'public', path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(path.join(here, 'public'))) return void res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    if (err) return void res.writeHead(404).end('not found');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });
const send = (obj) => { const s = JSON.stringify(obj); for (const c of wss.clients) if (c.readyState === 1) c.send(s); };
wss.on('connection', (ws, req) => {
  const local = isLocal(req);
  ws.on('message', (m) => {
    let j; try { j = JSON.parse(m); } catch { return; }
    if (j.type === 'test-say' && local) { send({ type: 'say', text: String(j.text || '').slice(0, 220), emotion: 'happy', lang: j.lang || 'en' }); return; }
    if (j.type === 'done' && doneResolve) doneResolve();
    if (j.type === 'chat') enqueue({ kind: j.kind || 'chat', user: String(j.user || 'viewer').slice(0, 40), text: String(j.text || ''), gift: j.gift, count: j.count });
  });
});

// ---------- queue ----------
function enqueue(ev) {
  lastActivity = Date.now();
  if (ev.kind === 'join') {
    if (Date.now() - lastJoinGreet < 25000 || queue.some((q) => q.kind === 'join')) return;
  }
  if (!accept(ev, recent)) return;
  recent.push({ user: ev.user, text: ev.text }); if (recent.length > 30) recent.shift();
  if (ev.kind === 'chat') send({ type: 'chat', user: ev.user, text: ev.text });
  ev.p = priority(ev);
  queue.push(ev);
  queue.sort((a, b) => b.p - a.p);
  while (queue.length > MAX_QUEUE) queue.pop(); // drop the least important
  pump();
}

async function pump() {
  if (speaking) return;
  const ev = queue.shift();
  if (!ev) return;
  speaking = true;
  try {
    if (ev.kind === 'join') lastJoinGreet = Date.now();
    send({ type: 'thinking' });
    const out = await brain.reply(ev);
    log(`${ev.kind} ${ev.user || ''}: ${ev.text || ev.gift || ''}\n        -> Mei (${out.emotion}/${out.lang}): ${out.text}`);
    const wait = new Promise((r) => { doneResolve = r; });
    const hasStage = wss.clients.size > 0;
    send({ type: 'say', text: out.text, emotion: out.emotion, lang: out.lang, kind: ev.kind });
    const cap = 4000 + out.text.length * 180;
    await Promise.race([hasStage ? wait : new Promise((r) => setTimeout(r, 1500)), new Promise((r) => setTimeout(r, cap))]);
    await new Promise((r) => setTimeout(r, 500));
  } catch (e) {
    log('[pump]', e.message);
  } finally {
    doneResolve = null;
    speaking = false;
    lastActivity = Date.now();
    pump();
  }
}

setInterval(() => {
  if (!speaking && queue.length === 0 && Date.now() - lastActivity > IDLE_MS && wss.clients.size > 0) {
    enqueue({ kind: 'idle', user: '' });
  }
}, 5000);

// ---------- sources ----------
let srcGen = 0;
function connectSources() {
  const gen = ++srcGen;
  tiktokSrc?.stop?.(); twitchSrc?.stop?.(); tiktokSrc = twitchSrc = null; link.tiktok = link.twitch = 'off';
  if (process.env.TIKTOK_USER) connectTikTok(process.env.TIKTOK_USER, enqueue, log, (st) => { link.tiktok = st; }).then((h) => { if (gen === srcGen) tiktokSrc = h; else h?.stop?.(); }).catch((e) => { link.tiktok = 'waiting'; log('[tiktok]', e.message); });
  if (process.env.TWITCH_CHANNEL) twitchSrc = connectTwitch(process.env.TWITCH_CHANNEL, enqueue, log, (st) => { link.twitch = st; });
}
connectSources();

server.listen(PORT, () => {
  log(`Mei is ready: stage http://localhost:${PORT}/   test chat http://localhost:${PORT}/control.html`);
  log(OPENAI_KEY ? 'Voice: OpenAI speech (lip sync follows the real audio)' : 'Voice: browser voices (lip sync follows the words)');
  log(`Host: ${profile.name}, ${profile.age}  setup http://localhost:${PORT}/setup.html`);
  log(brain.provider === 'compatible' ? `Brain: ${process.env.LLM_MODEL} at ${process.env.LLM_BASE_URL}` : brain.hasModel ? `Brain: Claude (${process.env.MEI_MODEL || 'claude-haiku-5-5'})` : 'Brain: built-in script (set ANTHROPIC_API_KEY for real conversation)');
});
