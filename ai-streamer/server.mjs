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

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const IDLE_MS = Number(process.env.IDLE_SECONDS || 45) * 1000;
const MAX_QUEUE = 8;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const brain = createBrain({ apiKey: process.env.ANTHROPIC_API_KEY, model: process.env.MEI_MODEL || undefined, log });
const queue = [];
const recent = [];
let speaking = false;
let lastActivity = Date.now();
let lastJoinGreet = 0;
let doneResolve = null;

// ---------- web server ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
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
  if (url.pathname === '/status') {
    return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ queue: queue.length, speaking, model: brain.hasModel }));
  }
  let rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.join(here, 'public', path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(path.join(here, 'public'))) return void res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    if (err) return void res.writeHead(404).end('not found');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });
const send = (obj) => { const s = JSON.stringify(obj); for (const c of wss.clients) if (c.readyState === 1) c.send(s); };
wss.on('connection', (ws) => {
  ws.on('message', (m) => {
    let j; try { j = JSON.parse(m); } catch { return; }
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
    send({ type: 'say', text: out.text, emotion: out.emotion, lang: out.lang });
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
if (process.env.TIKTOK_USER) connectTikTok(process.env.TIKTOK_USER, enqueue, log).catch((e) => log('[tiktok]', e.message));
if (process.env.TWITCH_CHANNEL) connectTwitch(process.env.TWITCH_CHANNEL, enqueue, log);

server.listen(PORT, () => {
  log(`Mei is ready: stage http://localhost:${PORT}/   test chat http://localhost:${PORT}/control.html`);
  log(brain.hasModel ? `Brain: Claude (${process.env.MEI_MODEL || 'claude-haiku-5-5'})` : 'Brain: built-in script (set ANTHROPIC_API_KEY for real conversation)');
});
