export interface SongName { title: string; artist?: string | null }

const tidy = (text: string | null | undefined) => String(text || "").trim().toLowerCase().replace(/\s+/g, " ");

// Compared by name, not by library id: two taps arriving together can each save their own library row for a new song.
export const isSameSong = (a: SongName, b: SongName): boolean => tidy(a.title) === tidy(b.title) && tidy(a.artist) === tidy(b.artist);
