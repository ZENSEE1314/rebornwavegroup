// The studio's connection settings (TikTok name, keys, topic), saved next to the profile in data/settings.json.
// They are turned into the same environment variables the plain `npm start` uses, so nothing else changes.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './profile.mjs';

const FILE = () => path.join(DATA_DIR, 'settings.json');
const FIELDS = {
  tiktokUser: { env: 'TIKTOK_USER', max: 40 }, twitchChannel: { env: 'TWITCH_CHANNEL', max: 40 },
  anthropicApiKey: { env: 'ANTHROPIC_API_KEY', max: 200, secret: true }, openaiApiKey: { env: 'OPENAI_API_KEY', max: 200, secret: true },
  llmBaseUrl: { env: 'LLM_BASE_URL', max: 200 }, llmApiKey: { env: 'LLM_API_KEY', max: 300, secret: true }, llmModel: { env: 'LLM_MODEL', max: 100 },
  topic: { env: 'STREAM_TOPIC', max: 200 }, blockedWords: { env: 'BLOCKED_WORDS', max: 500 },
};
const startEnv = Object.fromEntries(Object.values(FIELDS).map((f) => [f.env, process.env[f.env] || '']));

export function loadSettings() {
  try { return JSON.parse(fs.readFileSync(FILE(), 'utf8')); } catch { return {}; }
}
const clean = (k, v) => {
  const f = FIELDS[k]; let s = String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, f.max);
  if (k === 'llmBaseUrl' && s && !/^https?:\/\/[^\s]+$/i.test(s)) throw new Error('The AI service address must start with http:// or https://');
  if (k === 'tiktokUser' || k === 'twitchChannel') s = s.replace(/^.*(tiktok\.com\/|twitch\.tv\/)/i, '').replace(/^[@#]+/, '').replace(/[/?&#].*$/, '').replace(/[^\w.]/g, '');
  return s;
};
// patch: only the fields sent change. A secret sent as "" is kept; send { clearKeys: ['openaiApiKey'] } to remove one.
export function saveSettings(patch = {}) {
  const cur = loadSettings(), next = { ...cur };
  for (const k of Object.keys(FIELDS)) {
    if (!(k in patch)) continue;
    const v = clean(k, patch[k]);
    if (FIELDS[k].secret && v === '') continue;
    next[k] = v;
  }
  for (const k of patch.clearKeys || []) if (FIELDS[k]?.secret) delete next[k];
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(next), { mode: 0o600 });
  return next;
}
// What was typed in the studio wins; otherwise what the .env / host gave at start-up.
export function applySettings() {
  const s = loadSettings();
  for (const [k, f] of Object.entries(FIELDS)) process.env[f.env] = s[k] || startEnv[f.env] || '';
}
// For the page: never the keys themselves.
export function publicSettings() {
  const s = loadSettings(), out = {};
  for (const [k, f] of Object.entries(FIELDS)) {
    if (f.secret) out['has' + k[0].toUpperCase() + k.slice(1)] = !!(s[k] || startEnv[f.env]);
    else out[k] = s[k] ?? startEnv[f.env] ?? '';
  }
  return out;
}
