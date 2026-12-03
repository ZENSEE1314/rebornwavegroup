// WhatsApp sign-up: a reply to "what is your email?" that says there is none, in the many ways people type it.
const MAX_SKIP_REPLY = 80;

const SAYS_NONE = [
  /\bskip\b/,
  /\b(no|don'?t have|do not have|dun have|don'?t got|have no|haven'?t got|without)\s+(an? |any |my )?e-?\s?mail/,
  /^(sorry,? )?(i )?(don'?t|do not|dun) have( one| it| any)?[\s.!]*$/,
  /\b(tidak|tdk|gak|ga|nggak|ngga|enggak|gk|belum|blm|tak|tanpa)\s+(ada |punya |pakai |pake )?(e-?mail|surel)/,
  /^(maaf,? )?(saya |aku )?(tidak|tdk|gak|ga|nggak|ngga|enggak|gk|belum|blm|tak)\s+(ada|punya)( kak| min| ya)?[\s.!]*$/,
  /(e-?mail|surel)(nya)?\s+(saya |aku )?(tidak|tdk|gak|ga|nggak|ngga|enggak|gk|belum|blm|tak)\s+(ada|punya)/,
  /(没有?|沒有?|无|無|不用|不要)\s*(电子|電子)?(邮箱|郵箱|邮件|郵件|e-?mail)/,
  /^(我)?(没有|沒有)[\s。.!！]*$/,
];

export function saysNoEmail(reply: string): boolean {
  const text = reply.trim().toLowerCase().replace(/[‘’]/g, "'");
  if (text.includes("@") || text.length > MAX_SKIP_REPLY) return false;
  return SAYS_NONE.some((pattern) => pattern.test(text));
}
