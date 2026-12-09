// Decides which chat messages Mei reads, and in what order.
const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ly|me|xyz)\b)/i;
const PHONE_RE = /\+?\d[\d\s-]{8,}\d/;
const blocked = () => (process.env.BLOCKED_WORDS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export function accept(ev, recent) {
  if (ev.kind !== 'chat') return true;
  const t = (ev.text || '').trim();
  if (t.length < 1 || t.length > 200) return false;
  if (URL_RE.test(t) || PHONE_RE.test(t)) return false;
  const low = t.toLowerCase();
  if (blocked().some((w) => low.includes(w))) return false;
  if (/(.)\1{7,}/.test(t)) return false; // aaaaaaaa
  if (recent.some((r) => r.user === ev.user && r.text === t)) return false; // repeats
  return true;
}

export function priority(ev) {
  if (ev.kind === 'gift') return 100 + Math.min(ev.count || 1, 50);
  if (ev.kind === 'follow') return 80;
  if (ev.kind === 'chat') return /[?？]|吗|什么|怎么|\bapa\b|\bhow\b|\bwhy\b/i.test(ev.text) ? 60 : 40;
  if (ev.kind === 'join') return 10;
  return 5;
}
