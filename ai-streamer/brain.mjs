// Mei's brain: turns a chat event into a spoken reply.
// With ANTHROPIC_API_KEY it asks Claude; without one it uses a small built-in script
// so the whole stream still runs (good for testing the picture and the voice).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const EMOTIONS = ['neutral', 'happy', 'shy', 'surprised', 'wink', 'sad'];

export function detectLang(text) {
  if (/[㐀-鿿]/.test(text)) return 'zh';
  if (/\b(apa|kamu|aku|saya|halo|hai|terima kasih|makasih|nggak|gak|ya|bisa|dong|kak|sih|lagi|banget|selamat|malam|pagi|siapa)\b/i.test(text)) return 'id';
  return 'en';
}

const SCRIPT = {
  hello: {
    en: ['Hi {n}! So happy you dropped by!', 'Hello {n}, welcome to my little corner!'],
    zh: ['{n}你好呀，欢迎来到我的直播间！', '嗨{n}，今天也要开心哦！'],
    id: ['Halo {n}! Senang kamu mampir!', 'Hai {n}, selamat datang di live aku!'],
  },
  who: {
    en: ["I'm {me}, an AI virtual streamer. I'm here every night to chat with you!"],
    zh: ['我是{me}，一个AI虚拟主播，每天晚上都陪你们聊天！'],
    id: ['Aku {me}, streamer virtual berbasis AI. Aku di sini tiap malam buat ngobrol sama kalian!'],
  },
  age: {
    en: ["I'm {age} years old, and forever online!"],
    zh: ['我今年{age}岁啦，永远在线！'],
    id: ['Aku {age} tahun, dan selalu online!'],
  },
  thanks: {
    en: ["Aww, thank you {n}! You're the sweetest."],
    zh: ['谢谢你{n}，你最贴心了！'],
    id: ['Makasih ya {n}, kamu baik banget!'],
  },
  gift: {
    en: ['Wow, {n} sent {g}! Thank you so much, I love it!'],
    zh: ['哇，{n}送了{g}！太感谢了，我好喜欢！'],
    id: ['Wow, {n} kirim {g}! Terima kasih banyak, aku suka banget!'],
  },
  follow: {
    en: ['{n} just followed me! Welcome to the family!'],
    zh: ['{n}关注我啦！欢迎加入大家庭！'],
    id: ['{n} baru saja follow aku! Selamat datang di keluarga!'],
  },
  join: {
    en: ['Hi {n}, welcome in!'],
    zh: ['欢迎{n}进来坐坐！'],
    id: ['Selamat datang {n}!'],
  },
  question: {
    en: ["Ooh, good question, {n}! Let me think... I'd say go with your heart."],
    zh: ['这个问题好问，{n}！让我想想……我觉得跟着感觉走就好。'],
    id: ['Wah, pertanyaan bagus, {n}! Menurut aku, ikuti kata hati aja.'],
  },
  chat: {
    en: ['Haha, I like that, {n}! Tell me more.', 'Mm-hm, I hear you, {n}!'],
    zh: ['哈哈，我喜欢，{n}！再多说一点吧。', '嗯嗯，我懂你，{n}！'],
    id: ['Haha, aku suka itu, {n}! Cerita lagi dong.', 'Iya iya, aku ngerti, {n}!'],
  },
  idle: {
    en: ["It's quiet in here... say something, I'm listening!", 'Type anything in the chat, I love reading it out loud!'],
    zh: ['好安静呀……说点什么吧，我在听！', '在聊天室打个字吧，我最喜欢念给大家听了！'],
    id: ['Sepi nih... ketik sesuatu dong, aku dengerin!', 'Ketik apa aja di chat ya, aku suka baca keras-keras!'],
  },
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fill = (s, ev) => s.replace('{n}', ev.user || '').replace('{g}', ev.gift || '').replaceAll('{me}', ev.me || 'Mei').replaceAll('{age}', ev.age || '');

function offlineReply(ev) {
  const text = ev.text || '';
  const lang = ev.lang || detectLang(text);
  let kind = 'chat', emotion = 'happy';
  if (ev.kind === 'gift') { kind = 'gift'; emotion = 'surprised'; }
  else if (ev.kind === 'follow') { kind = 'follow'; emotion = 'wink'; }
  else if (ev.kind === 'join') { kind = 'join'; }
  else if (ev.kind === 'idle') { kind = 'idle'; }
  else if (/who are you|your name|are you (real|a bot|ai)|你是谁|你是机器人|siapa kamu|kamu bot/i.test(text)) kind = 'who';
  else if (/^(hi|hello|hey|halo|hai|你好|嗨|哈喽)/i.test(text.trim())) kind = 'hello';
  else if (/how old|your age|几岁|多大|年龄|umur|usia/i.test(text)) { kind = 'age'; emotion = 'wink'; }
  else if (/thank|thx|谢谢|terima kasih|makasih/i.test(text)) { kind = 'thanks'; emotion = 'shy'; }
  else if (/[?？]|\b(how|why|what|when|bagaimana|kenapa|apa)\b|吗|什么|怎么/i.test(text)) { kind = 'question'; emotion = 'neutral'; }
  return { text: fill(pick(SCRIPT[kind][lang] || SCRIPT[kind].en), ev), emotion, lang };
}

export function cleanReply(raw, fallbackLang) {
  let obj = null;
  const m = String(raw).match(/\{[\s\S]*\}/);
  if (m) { try { obj = JSON.parse(m[0]); } catch { /* fall through */ } }
  const text = String((obj && obj.reply) || raw || '').replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 220);
  if (!text || text.startsWith('{')) return null;
  const emotion = obj && EMOTIONS.includes(obj.emotion) ? obj.emotion : 'happy';
  const lang = obj && ['en', 'zh', 'id'].includes(obj.lang) ? obj.lang : fallbackLang;
  return { text, emotion, lang };
}

const LANG_NAME = { en: 'English', zh: '中文 (Chinese)', id: 'Bahasa Indonesia' };

export function buildPersona(template, p) {
  const languageRule = p.language && p.language !== 'auto'
    ? `- Always answer in ${LANG_NAME[p.language]}, whatever language the viewer writes in.`
    : '- Answer in the same language the viewer wrote in (English, 中文 or Bahasa Indonesia).';
  return template
    .replaceAll('{name}', p.name).replaceAll('{age}', String(p.age))
    .replaceAll('{personality}', p.personality).replaceAll('{languageRule}', languageRule);
}

export function createBrain({ apiKey, model = 'claude-haiku-5-5', llm = null, log = console.log, getProfile = () => ({ name: 'Mei', age: 21, personality: '', language: 'auto' }) } = {}) {
  const template = fs.readFileSync(path.join(here, 'persona.md'), 'utf8');
  const extra = process.env.STREAM_TOPIC ? `\nTonight's stream topic: ${process.env.STREAM_TOPIC}\n` : '';
  const history = [];
  let client = null;
  const reset = () => { history.length = 0; };

  async function getClient() {
    if (!apiKey) return null;
    if (!client) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      client = new Anthropic({ apiKey });
    }
    return client;
  }

  function describe(ev) {
    const who = JSON.stringify(ev.user || 'viewer');
    switch (ev.kind) {
      case 'gift': return `[event] viewer ${who} sent ${ev.count > 1 ? ev.count + ' x ' : ''}${JSON.stringify(ev.gift)}. Thank them.`;
      case 'follow': return `[event] viewer ${who} just followed you. Welcome them.`;
      case 'join': return `[event] viewer ${who} just joined the stream. Greet them.`;
      case 'idle': return '[event] nobody has written for a while. Say something to bring the chat to life (a question, a tiny story, a fun fact).';
      default: return `[chat] viewer ${who} wrote: ${JSON.stringify(ev.text)}`;
    }
  }

  // Any OpenAI-compatible chat endpoint (free LLM services, Groq, OpenRouter, Ollama ...): POST {baseUrl}/chat/completions
  async function askCompatible(system) {
    const r = await fetch(llm.baseUrl.replace(/\/+$/, '').replace(/\/chat\/completions$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(llm.apiKey ? { authorization: 'Bearer ' + llm.apiKey } : {}) },
      body: JSON.stringify({ model: llm.model, max_tokens: 220, temperature: 0.8, messages: [{ role: 'system', content: system }, ...history] }),
      signal: AbortSignal.timeout(25000),
    });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`);
    const j = await r.json();
    return String(j.choices?.[0]?.message?.content ?? '');
  }

  async function reply(ev) {
    const lang = ev.lang || detectLang(ev.text || ev.user || '');
    const c = llm ? null : await getClient();
    const prof = getProfile();
    const forced = prof.language && prof.language !== 'auto' ? prof.language : lang;
    const evx = { ...ev, lang: forced, me: prof.name, age: prof.age };
    if (!c && !llm) return offlineReply(evx);
    try {
      history.push({ role: 'user', content: describe(ev) });
      while (history.length > 12) history.shift();
      const system = buildPersona(template, getProfile()) + extra;
      const raw = llm ? await askCompatible(system) : (await c.messages.create({ model, max_tokens: 220, system, messages: history })).content.map((b) => b.text || '').join('');
      const out = cleanReply(raw, lang);
      if (!out) throw new Error('empty reply');
      history.push({ role: 'assistant', content: JSON.stringify({ reply: out.text, emotion: out.emotion, lang: out.lang }) });
      while (history.length > 12) history.shift();
      return out;
    } catch (e) {
      history.pop();
      log(`[brain] ${llm ? 'the AI service' : 'Claude'} failed, using the built-in script:`, e.message);
      return offlineReply(evx);
    }
  }
  return { reply, reset, hasModel: !!apiKey || !!llm, provider: llm ? 'compatible' : apiKey ? 'claude' : 'script' };
}
