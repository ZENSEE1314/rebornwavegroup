// Admin broadcast image (Admin › Broadcast "Message all members").
//
// The client sends the picked poster as a compressed data URL (the existing
// ImageUpload component). The server validates it here, stores it ONCE in
// app_settings under `broadcastImage:<id>`, and each member's in-app message
// carries only a small marker line naming that key — never a copy of the
// image per member. Announcements / support chat resolve the marker back to
// the stored data URL and strip it from the visible text.

export const BROADCAST_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
export const BROADCAST_IMAGE_KEY_PREFIX = "broadcastImage:";

export type BroadcastImage = {
  dataUrl: string;
  mime: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
  bytes: number;
  filename: string;
};

const MAGIC: Record<BroadcastImage["mime"], string[]> = {
  "image/jpeg": ["/9j/"],
  "image/png": ["iVBORw0KGgo"],
  "image/webp": ["UklGR"],
};
const EXT: Record<BroadcastImage["mime"], string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Empty / missing input is a normal text-only broadcast, not an error.
export function parseBroadcastImage(
  input: unknown,
): { ok: true; image: BroadcastImage | null } | { ok: false; reason: "type" | "size" } {
  if (input === undefined || input === null || input === "") return { ok: true, image: null };
  if (typeof input !== "string") return { ok: false, reason: "type" };
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.trim());
  if (!m) return { ok: false, reason: "type" };
  const mime = m[1] as BroadcastImage["mime"];
  const base64 = m[2];
  if (!MAGIC[mime].some((prefix) => base64.startsWith(prefix))) return { ok: false, reason: "type" };
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const bytes = Math.floor((base64.length * 3) / 4) - padding;
  if (bytes <= 0) return { ok: false, reason: "type" };
  if (bytes > BROADCAST_IMAGE_MAX_BYTES) return { ok: false, reason: "size" };
  return {
    ok: true,
    image: { dataUrl: `data:${mime};base64,${base64}`, mime, base64, bytes, filename: `broadcast.${EXT[mime]}` },
  };
}

const MARKER = /\n*\[\[broadcast-image:([A-Za-z0-9-]+)\]\]\s*$/;

export function broadcastImageMarker(id: string): string {
  return `\n\n[[broadcast-image:${id}]]`;
}

// Split a stored in-app message into its visible text and image key (if any).
export function splitBroadcastImage(content: string): { text: string; imageKey: string | null } {
  const text = String(content || "");
  const m = MARKER.exec(text);
  if (!m) return { text, imageKey: null };
  return { text: text.slice(0, m.index), imageKey: BROADCAST_IMAGE_KEY_PREFIX + m[1] };
}
