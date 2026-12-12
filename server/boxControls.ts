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

  /** Adds the box command of a control; false when too many are already waiting (the bridge is not collecting them). */
  push(company: string, control: BoxControl, now = Date.now()): boolean {
    const list = (this.pending.get(company) ?? []).filter((press) => now - press.at <= PRESS_EXPIRES_MS);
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
