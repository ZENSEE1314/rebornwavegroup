import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBroadcastImage, broadcastImageMarker, splitBroadcastImage, BROADCAST_IMAGE_MAX_BYTES } from "./broadcastImage";

// 1x1 transparent PNG.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==";

test("text-only broadcast: no image is fine", () => {
  for (const v of [undefined, null, ""]) {
    const r = parseBroadcastImage(v);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.image, null);
  }
});

test("accepts a real png and jpeg data URL", () => {
  const png = parseBroadcastImage(PNG);
  assert.equal(png.ok, true);
  if (png.ok && png.image) {
    assert.equal(png.image.mime, "image/png");
    assert.equal(png.image.filename, "broadcast.png");
    assert.ok(png.image.bytes > 0);
  }
  const jpg = parseBroadcastImage(JPEG);
  assert.equal(jpg.ok, true);
  if (jpg.ok && jpg.image) assert.equal(jpg.image.filename, "broadcast.jpg");
});

test("rejects non-images, wrong magic and remote URLs", () => {
  for (const v of [
    "https://example.com/poster.jpg",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    "data:image/png;base64,/9j/4AAQSkZJRg==", // jpeg bytes claiming to be png
    "data:image/jpeg;base64,not base64!!",
    12345,
  ]) {
    const r = parseBroadcastImage(v);
    assert.equal(r.ok, false, String(v));
  }
});

test("rejects an image over the size cap", () => {
  const big = "data:image/jpeg;base64,/9j/" + "A".repeat(Math.ceil((BROADCAST_IMAGE_MAX_BYTES * 4) / 3));
  const r = parseBroadcastImage(big);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.reason, "size");
});

test("marker round-trips and strips from visible text", () => {
  const content = `📢 Merry Christmas\n\nCome tonight${broadcastImageMarker("abc-123")}`;
  const { text, imageKey } = splitBroadcastImage(content);
  assert.equal(text, "📢 Merry Christmas\n\nCome tonight");
  assert.equal(imageKey, "broadcastImage:abc-123");
});

test("plain messages are untouched", () => {
  const { text, imageKey } = splitBroadcastImage("📢 Hello\n\nNo picture here [[broadcast-image:x]] mid-text");
  assert.equal(imageKey, null);
  assert.ok(text.includes("mid-text"));
});
