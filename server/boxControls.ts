// Remote buttons for the karaoke box (Admin › Requests › Song system controls): the admin presses one, the bridge program at the venue
// takes it from this queue and presses the same button on the box. The box's buttons are plain presses (it cannot tell us whether it is
// muted or paused), so mute and pause are toggles: press again to undo.
export const BOX_CONTROL_COMMANDS = {
  voice: "MuOr",         // the singer's own voice on / off
  musicUp: "Music_up",   // music volume
  musicDown: "Music_down",
  micUp: "Mic_up",       // microphone volume
  micDown: "Mic_down",
  toneDown: "Tone_down", // the key of the music, one step lower
  toneNormal: "Tone_normal",
  toneUp: "Tone_up",
  mute: "Mute",          // mute / unmute
  pause: "Play",         // pause / resume the song on now
  repeat: "Reset",       // play the song on now again from the start
  skip: "Skip",          // cut the song on now (a song ordered on the box itself)
} as const;

export type BoxControl = keyof typeof BOX_CONTROL_COMMANDS;

const MAX_PENDING = 20;
const TOGGLE_CONTROLS = new Set<BoxControl>(["voice", "mute", "pause"]); // plain presses that flip a state: pressing twice = not pressing
const PRESS_EXPIRES_MS = 60_000; // a press nobody collected in a minute is dropped, so it never fires late

export const isBoxControl = (value: unknown): value is BoxControl => typeof value === "string" && Object.prototype.hasOwnProperty.call(BOX_CONTROL_COMMANDS, value);

// A song waiting on the box, picked by the number the box gave it (xH): remove it, or play it next.
export const BOX_SONG_COMMANDS = { remove: "Del1", next: "Pro2" } as const;
export type BoxSongAction = keyof typeof BOX_SONG_COMMANDS;
export const isBoxSongAction = (value: unknown): value is BoxSongAction => typeof value === "string" && Object.prototype.hasOwnProperty.call(BOX_SONG_COMMANDS, value);
export const isBoxSongId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,20}$/.test(value);

const MAX_COPIES_PER_REPORT = 10; // leaves room in the queue for what people press

/**
 * One song is in the box's list only once: the numbers of the extra waiting copies. The first entry (the one playing) is never taken;
 * of several copies the app's own order is the one kept. The box's list carries no song number, so title + singer tell two songs apart.
 */
export function extraCopies(songs: Array<{ id: string; title: string; artist: string; app?: boolean }>): string[] {
  const keyOf = (song: { title: string; artist: string }) => `${song.title}\n${song.artist}`.toLowerCase();
  const kept = new Map<string, number>(); // song -> the position that stays
  songs.forEach((song, index) => {
    const at = kept.get(keyOf(song));
    if (at === undefined || (at > 0 && song.app && !songs[at].app)) kept.set(keyOf(song), index);
  });
  return songs.filter((song, index) => index > 0 && song.id && kept.get(keyOf(song)) !== index).map((song) => song.id).slice(0, MAX_COPIES_PER_REPORT);
}

/** What the admin pressed, waiting for the bridge (per company; memory only, gone after a restart). */
export class BoxControlQueue {
  private readonly pending = new Map<string, Array<{ command: string; at: number }>>();

  /** Adds the box command of a control; false when too many are already waiting (the bridge is not collecting them).
      A toggle button (voice / mute / pause) already waiting is not added again: two queued toggles cancel each other
      out, which is exactly the "I pressed Analog and it double-clicked" bug. Volume/tone steps still stack. */
  push(company: string, control: BoxControl, now = Date.now()): boolean {
    const list = (this.pending.get(company) ?? []).filter((press) => now - press.at <= PRESS_EXPIRES_MS);
    if (TOGGLE_CONTROLS.has(control) && list.some((press) => press.command === BOX_CONTROL_COMMANDS[control])) { this.pending.set(company, list); return true; }
    if (list.length >= MAX_PENDING) return false;
    list.push({ command: BOX_CONTROL_COMMANDS[control], at: now });
    this.pending.set(company, list);
    return true;
  }

  /** Adds a command for one song of the box's own list: "Del1:<id>" / "Pro2:<id>" (the bridge splits it at the colon). */
  pushSong(company: string, action: BoxSongAction, id: string, now = Date.now()): boolean {
    const list = (this.pending.get(company) ?? []).filter((press) => now - press.at <= PRESS_EXPIRES_MS);
    const command = `${BOX_SONG_COMMANDS[action]}:${id}`;
    if (list.some((press) => press.command === command)) return true; // already waiting
    if (list.length >= MAX_PENDING) return false;
    list.push({ command, at: now });
    this.pending.set(company, list);
    return true;
  }

  /** The order staff chose for the waiting songs: "Order:<id>,<id>"; the bridge moves the box's list to match. */
  pushOrder(company: string, ids: string[], now = Date.now()): boolean {
    const list = (this.pending.get(company) ?? []).filter((press) => now - press.at <= PRESS_EXPIRES_MS);
    if (list.length >= MAX_PENDING) return false;
    list.push({ command: `Order:${ids.join(",")}`, at: now });
    this.pending.set(company, list);
    return true;
  }

  /** Hands every waiting command to the bridge, once. */
  take(company: string, now = Date.now()): string[] {
    const list = this.pending.get(company) ?? [];
    this.pending.delete(company);
    return list.filter((press) => now - press.at <= PRESS_EXPIRES_MS).map((press) => press.command);
  }
}

/** The singer's voice a press asks for: an explicit desired state wins (idempotent — asking twice changes nothing);
    no desired state (old clients / admin blind press) flips the current one. */
export function desiredVocal(current: unknown, requested: unknown): "original" | "karaoke" {
  if (requested === "original" || requested === "karaoke") return requested;
  return current === "original" ? "karaoke" : "original";
}

const DEDUPE_TTL_MS = 60_000;
const DEDUPE_MAX = 500;
/** One tap = one press, even if the request is retried or double-sent: the first claim of a command id wins. */
export class PressDedupe {
  private readonly seen = new Map<string, number>();
  claim(key: string, commandId: unknown, now = Date.now()): boolean {
    if (typeof commandId !== "string" || !commandId || commandId.length > 80) return true; // no id: nothing to dedupe on
    for (const [k, at] of this.seen) if (now - at > DEDUPE_TTL_MS) this.seen.delete(k);
    const id = `${key}:${commandId}`;
    if (this.seen.has(id)) return false;
    if (this.seen.size >= DEDUPE_MAX) this.seen.delete(this.seen.keys().next().value!);
    this.seen.set(id, now);
    return true;
  }
}

const VOCAL_CLAIM_MS = 15_000;
/** Only one bridge presses the voice button for one change: if two bridges run (POS PC + box app), both see the
    desired voice differ from theirs and both would press MuOr — the voice flips twice and lands back where it was.
    The first bridge to claim (song, desired voice) presses; the other stands down. A later flip back is a new claim. */
/** A blind Analog flip (old admin client, no desired state, no command id) must not flip twice on a double-tap:
    the second flip for the same song inside 3 s is the same tap arriving again, not a new wish. */
export class VocalFlipGuard {
  private readonly last = new Map<string, number>();
  claim(company: string, songId: unknown, now = Date.now()): boolean {
    const id = `${company}:${String(songId)}`;
    if (now - (this.last.get(id) || 0) < 3000) return false;
    this.last.set(id, now);
    return true;
  }
}

/** Which bridge copies are alive: two copies (POS PC + box app / old start file) double every order and Analog press,
    so Admin shows the count, host and version instead of staff guessing. A copy counts while seen in the last 2 min. */
export class BridgeRegistry {
  private readonly seen = new Map<string, Map<string, { host: string; version: string; at: number }>>();
  note(company: string, id: unknown, host: unknown, version: unknown, now = Date.now()) {
    const bridgeId = String(id || "").slice(0, 80);
    if (!bridgeId) return;
    const byId = this.seen.get(company) ?? new Map();
    byId.set(bridgeId, { host: String(host || "").slice(0, 60), version: String(version || "").slice(0, 20), at: now });
    this.seen.set(company, byId);
  }
  list(company: string, now = Date.now()) {
    return [...(this.seen.get(company) ?? new Map()).entries()]
      .filter(([, b]) => now - b.at <= 120_000)
      .map(([id, b]) => ({ id, host: b.host, version: b.version, seenSecondsAgo: Math.max(0, Math.round((now - b.at) / 1000)) }));
  }
}

export class VocalPressClaim {
  private readonly claims = new Map<string, { at: number; claimId: string }>();
  claim(company: string, songId: unknown, vocal: unknown, claimId: unknown = "", now = Date.now()): boolean {
    if (vocal !== "original" && vocal !== "karaoke") return false;
    for (const [k, c] of this.claims) if (now - c.at > VOCAL_CLAIM_MS) this.claims.delete(k);
    const id = `${company}:${String(songId)}:${vocal}`;
    const held = this.claims.get(id);
    if (held) return !!claimId && held.claimId === String(claimId); // the same bridge re-asking after a retry is still the presser
    this.claims.set(id, { at: now, claimId: String(claimId || "") });
    return true;
  }
}
