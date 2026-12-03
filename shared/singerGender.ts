export type SingerGender = "m" | "f" | "";

// The song system files its singers the other way round: its "male singers" group holds the women, and the reverse.
// Swapped on the server, not in the bridge, so the program already running at the venue needs no update.
export const toBoxGender = (asked: unknown): SingerGender => (asked === "m" ? "f" : asked === "f" ? "m" : "");
