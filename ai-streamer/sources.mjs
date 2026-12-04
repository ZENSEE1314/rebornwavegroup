// Where chat comes from. Each source calls onEvent({kind,user,text,gift,count}).
import { WebSocket } from 'ws';

export async function connectTikTok(username, onEvent, log = console.log, onState = () => {}) {
  let stopped = false, timer = null;
  const { WebcastPushConnection } = await import('tiktok-live-connector');
  const conn = new WebcastPushConnection(username.replace(/^@/, ''));
  const name = (d) => d.nickname || d.uniqueId || 'friend';
  conn.on('chat', (d) => onEvent({ kind: 'chat', user: name(d), text: d.comment }));
  conn.on('gift', (d) => {
    // Streak gifts fire many times; thank once when the streak ends.
    if (d.giftType === 1 && !d.repeatEnd) return;
    onEvent({ kind: 'gift', user: name(d), gift: d.giftName, count: d.repeatCount || 1 });
  });
  conn.on('follow', (d) => onEvent({ kind: 'follow', user: name(d) }));
  conn.on('member', (d) => onEvent({ kind: 'join', user: name(d) }));
  conn.on('streamEnd', () => { log('[tiktok] stream ended'); onState('waiting'); });
  conn.on('disconnected', () => { if (stopped) return; log('[tiktok] disconnected, retrying in 15 s'); onState('waiting'); timer = setTimeout(start, 15000); });
  async function start() {
    if (stopped) return;
    onState('connecting');
    try {
      const st = await conn.connect();
      if (stopped) { try { conn.disconnect(); } catch { /* closed */ } return; }
      log(`[tiktok] connected to @${username} (room ${st.roomId})`);
      onState('live');
    } catch (e) {
      log('[tiktok] could not connect (is @' + username + ' live right now?):', e.message || e);
      onState('waiting');
      if (!stopped) timer = setTimeout(start, 20000);
    }
  }
  await start();
  return { stop() { stopped = true; clearTimeout(timer); try { conn.disconnect(); } catch { /* closed */ } onState('off'); } };
}

// Twitch chat, read-only, no login needed.
export function connectTwitch(channel, onEvent, log = console.log, onState = () => {}) {
  let stopped = false, timer = null;
  channel = channel.replace(/^#/, '').toLowerCase();
  let ws;
  const open = () => {
    ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    ws.on('open', () => {
      ws.send('CAP REQ :twitch.tv/tags');
      ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 89999));
      ws.send('JOIN #' + channel);
      log('[twitch] joined #' + channel); onState('live');
    });
    ws.on('message', (buf) => {
      for (const line of buf.toString().split('\r\n')) {
        if (line.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); continue; }
        const m = line.match(/display-name=([^;]*);.*? PRIVMSG #\S+ :(.*)$/);
        if (m) onEvent({ kind: 'chat', user: m[1] || 'friend', text: m[2] });
      }
    });
    ws.on('close', () => { if (stopped) return; onState('waiting'); timer = setTimeout(open, 10000); });
    ws.on('error', () => {});
  };
  open();
  return { stop() { stopped = true; clearTimeout(timer); try { ws.close(); } catch { /* closed */ } onState('off'); } };
}
