// Copies the Mei server (one folder up) into desktop/app/ so the installer can pack it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..'), out = path.join(here, 'app');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['server.mjs', 'brain.mjs', 'moderation.mjs', 'profile.mjs', 'settings.mjs', 'sources.mjs', 'persona.md']) fs.copyFileSync(path.join(src, f), path.join(out, f));
for (const d of ['public', 'models']) fs.cpSync(path.join(src, d), path.join(out, d), { recursive: true });
// the face finder's files come from this folder's own install, else the server's
const mp = [path.join(here, 'node_modules'), path.join(src, 'node_modules')].map((d) => path.join(d, '@mediapipe', 'tasks-vision')).find((d) => fs.existsSync(d));
if (!mp) throw new Error('Run "npm install" first.');
const to = path.join(out, 'vendor-mp');
fs.mkdirSync(path.join(to, 'wasm'), { recursive: true });
fs.copyFileSync(path.join(mp, 'vision_bundle.mjs'), path.join(to, 'vision_bundle.mjs'));
for (const f of fs.readdirSync(path.join(mp, 'wasm'))) fs.copyFileSync(path.join(mp, 'wasm', f), path.join(to, 'wasm', f));
console.log('Server copied to', out);
