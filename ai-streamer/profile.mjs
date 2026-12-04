// Who the streamer is: name, age, personality, face picture, voice. Saved in data/ (git-ignored).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.MEI_DATA_DIR || path.join(here, 'data');
const PROFILE_FILE = () => path.join(DATA_DIR, 'profile.json');
const FACE_FILE = () => path.join(DATA_DIR, 'face.bin');
const FACE_MAX_BYTES = 3.5 * 1024 * 1024;
export const MIN_AGE = 18;

export const DEFAULT_PROFILE = {
  name: 'Mei',
  age: 21,
  personality: 'Cheerful, playful and a little teasing. Warm to everyone, loves games, music, food and late-night chats.',
  language: 'auto', // auto | en | zh | id
  mode: 'mei', // mei = the drawn character, image = the uploaded face
  face: { eyeL: [0.38, 0.4], eyeR: [0.62, 0.4], mouth: [0.5, 0.66], mouthW: 0.16, eyeScale: 1, blink: true, videoMode: false, clipT: 0 },
  voice: { pitch: 1.3, rate: 1.05, openaiVoice: 'nova' },
  faceType: '',
};

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const pt = (v, d) => (Array.isArray(v) && v.length === 2 ? [num(v[0], 0, 1, d[0]), num(v[1], 0, 1, d[1])] : d);
const text = (v, max, d) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max) : d);

// Returns a clean profile or throws Error(message) the setup page can show.
export function cleanProfile(input, base = DEFAULT_PROFILE) {
  const i = input || {};
  const age = i.age === undefined ? base.age : Math.round(Number(i.age));
  if (!Number.isFinite(age) || age < MIN_AGE) throw new Error(`The host must be an adult: age ${MIN_AGE} or older.`);
  const name = text(i.name, 30, base.name);
  if (!name) throw new Error('Give her a name.');
  const f = i.face || {};
  return {
    name,
    age: Math.min(age, 99),
    personality: text(i.personality, 600, base.personality),
    language: ['auto', 'en', 'zh', 'id'].includes(i.language) ? i.language : base.language,
    mode: i.mode === 'image' && base.faceType ? 'image' : i.mode === 'mei' ? 'mei' : base.mode,
    face: {
      eyeL: pt(f.eyeL, base.face.eyeL),
      eyeR: pt(f.eyeR, base.face.eyeR),
      mouth: pt(f.mouth, base.face.mouth),
      mouthW: num(f.mouthW, 0.04, 0.5, base.face.mouthW),
      eyeScale: num(f.eyeScale, 0.5, 3, base.face.eyeScale ?? 1),
      blink: f.blink === undefined ? base.face.blink : !!f.blink,
      videoMode: f.videoMode === undefined ? !!base.face.videoMode : !!f.videoMode,
      clipT: num(f.clipT, 0, 600, base.face.clipT || 0),
    },
    voice: {
      pitch: num(i.voice?.pitch, 0.5, 2, base.voice.pitch),
      rate: num(i.voice?.rate, 0.6, 1.6, base.voice.rate),
      openaiVoice: ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'].includes(i.voice?.openaiVoice) ? i.voice.openaiVoice : base.voice.openaiVoice,
    },
    faceType: base.faceType || '',
  };
}

export function loadProfile() {
  try {
    const saved = JSON.parse(fs.readFileSync(PROFILE_FILE(), 'utf8'));
    const withType = { ...DEFAULT_PROFILE, ...saved, faceType: saved.faceType || '' };
    if (withType.faceType && !fs.existsSync(FACE_FILE())) withType.faceType = '';
    return cleanProfile({ ...withType, mode: saved.mode }, withType);
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(p) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PROFILE_FILE(), JSON.stringify(p, null, 2));
}

// dataUrl: "data:image/png;base64,...."  -> stores the bytes, returns the mime type.
export function saveFaceImage(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Use a PNG, JPG or WebP picture.');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > FACE_MAX_BYTES) throw new Error('That picture is too big (max 3.5 MB).');
  if (bytes.length < 200) throw new Error('That picture looks empty.');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FACE_FILE(), bytes);
  return m[1];
}
export function readFaceImage() {
  try { return fs.readFileSync(FACE_FILE()); } catch { return null; }
}
export function removeFaceImage() {
  try { fs.unlinkSync(FACE_FILE()); } catch { /* none */ }
}

// ---- real mouth shapes captured from the host's own video ----
const MOUTH_PNG = () => path.join(DATA_DIR, 'mouths.png');
const MOUTH_JSON = () => path.join(DATA_DIR, 'mouths.json');

export function cleanMouthMeta(m) {
  const n = (v, lo, hi) => { const x = Number(v); if (!Number.isFinite(x) || x < lo || x > hi) throw new Error('Bad mouth data.'); return x; };
  const cols = Math.round(n(m?.cols, 1, 8)), rows = Math.round(n(m?.rows, 1, 8));
  if (!Array.isArray(m.cells) || m.cells.length !== cols * rows) throw new Error('Bad mouth data.');
  const eyes = m.eyes ? { y: Math.round(n(m.eyes.y, 0, 4000)), w: Math.round(n(m.eyes.w, 20, 800)), h: Math.round(n(m.eyes.h, 20, 400)), pw: n(m.eyes.pw, 0.5, 4), ph: n(m.eyes.ph, 0.2, 2) } : undefined;
  return {
    ...(eyes ? { eyes } : {}),
    cw: Math.round(n(m.cw, 20, 400)), ch: Math.round(n(m.ch, 20, 400)), cols, rows,
    pw: n(m.pw, 0.5, 3), ph: n(m.ph, 0.4, 3),
    cells: m.cells.map((c) => ({ open: n(c.open, 0, 1), wide: n(c.wide, 0, 1) })),
  };
}
export function saveMouths(dataUrl, meta) {
  const clean = cleanMouthMeta(meta);
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Bad mouth picture.');
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length > 3 * 1024 * 1024 || bytes.length < 200) throw new Error('Bad mouth picture size.');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(MOUTH_PNG(), bytes);
  fs.writeFileSync(MOUTH_JSON(), JSON.stringify(clean));
}
export const hasMouths = () => fs.existsSync(MOUTH_PNG()) && fs.existsSync(MOUTH_JSON());
export const readMouthPng = () => { try { return fs.readFileSync(MOUTH_PNG()); } catch { return null; } };
export const readMouthMeta = () => { try { return JSON.parse(fs.readFileSync(MOUTH_JSON(), 'utf8')); } catch { return null; } };
export function removeMouths() { for (const f of [MOUTH_PNG(), MOUTH_JSON()]) { try { fs.unlinkSync(f); } catch { /* none */ } } }

// ---- her own video (played while she talks, "video mode"): kept as one file, sniffed by its first bytes
const CLIP = () => path.join(DATA_DIR, 'clip.bin');
export const MAX_CLIP = 12 * 1024 * 1024;
export function clipTypeOf(buf) {
  if (buf && buf.length > 12 && buf.slice(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  if (buf && buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'video/webm';
  return '';
}
export function saveClip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 2000 || buf.length > MAX_CLIP) throw new Error('The video must be an mp4 or webm file under 12 MB.');
  if (!clipTypeOf(buf)) throw new Error('That does not look like an mp4 or webm video.');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CLIP(), buf);
}
const BANK_JPG = () => path.join(DATA_DIR, 'bank.jpg');
const BANK_JSON = () => path.join(DATA_DIR, 'bank.json');
export function cleanBankMeta(m) {
  const n = (v, lo, hi) => { const x = Number(v); if (!Number.isFinite(x) || x < lo || x > hi) throw new Error('Bad frame data.'); return x; };
  if (!Array.isArray(m?.frames) || m.frames.length < 12 || m.frames.length > 400) throw new Error('Bad frame data.');
  return {
    cw: Math.round(n(m.cw, 40, 1000)), ch: Math.round(n(m.ch, 40, 1800)), cols: Math.round(n(m.cols, 1, 20)), fps: n(m.fps, 4, 60), neutral: Math.round(n(m.neutral, 0, m.frames.length - 1)),
    frames: m.frames.map((f) => ({ o: n(f.o, 0, 5), w: n(f.w, 0, 5), e: n(f.e, 0, 5), x: n(f.x, -100, 100), y: n(f.y, -100, 100), l: n(f.l, -3, 3), a: n(f.a, -3.2, 3.2), yw: n(f.yw, -10, 10) })),
  };
}
export function saveBankSheet(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 2000 || buf.length > MAX_CLIP || !(buf[0] === 0xff && buf[1] === 0xd8)) throw new Error('Bad frame picture.');
  fs.mkdirSync(DATA_DIR, { recursive: true }); try { fs.unlinkSync(BANK_JSON()); } catch { /* none */ } fs.writeFileSync(BANK_JPG(), buf); // the old numbers go: they would not match the new picture
}
export function saveBankMeta(meta) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(BANK_JSON(), JSON.stringify(cleanBankMeta(meta))); }
export const hasBank = () => fs.existsSync(BANK_JPG()) && fs.existsSync(BANK_JSON());
export const readBankSheet = () => { try { return fs.readFileSync(BANK_JPG()); } catch { return null; } };
export const readBankMeta = () => { try { return JSON.parse(fs.readFileSync(BANK_JSON(), 'utf8')); } catch { return null; } };
export function removeBank() { for (const f of [BANK_JPG(), BANK_JSON()]) { try { fs.unlinkSync(f); } catch { /* none */ } } }
export const hasClip = () => fs.existsSync(CLIP());
export const readClip = () => { try { return fs.readFileSync(CLIP()); } catch { return null; } };
export function removeClip() { try { fs.unlinkSync(CLIP()); } catch { /* none */ } }
