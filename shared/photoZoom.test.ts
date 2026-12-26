import { test } from "node:test";
import assert from "node:assert/strict";
import { clampPhotoZoom, stepPhotoZoom, cyclePhotoZoom, pinchPhotoZoom, clampPhotoPan } from "./photoZoom.ts";

test("+ steps up 1-2-3-4 and stops at the top, − steps back down", () => {
  assert.equal(stepPhotoZoom(1, 1), 2);
  assert.equal(stepPhotoZoom(2, 1), 3);
  assert.equal(stepPhotoZoom(4, 1), 4);
  assert.equal(stepPhotoZoom(3, -1), 2);
  assert.equal(stepPhotoZoom(1, -1), 1);
});

test("from a pinch zoom, + goes to the next whole step above", () => {
  assert.equal(stepPhotoZoom(1.6, 1), 2);
  assert.equal(stepPhotoZoom(1.6, -1), 1);
});

test("tap cycles up then back to fit", () => {
  assert.equal(cyclePhotoZoom(1), 2);
  assert.equal(cyclePhotoZoom(4), 1);
});

test("pinch follows finger distance and clamps", () => {
  assert.equal(pinchPhotoZoom(1, 100, 200), 2);
  assert.equal(pinchPhotoZoom(2, 100, 400), 4);
  assert.equal(pinchPhotoZoom(2, 100, 10), 1);
  assert.equal(pinchPhotoZoom(2, 0, 100), 2);
});

test("pan is locked at fit and bounded when zoomed", () => {
  assert.equal(clampPhotoPan(80, 1, 400), 0);
  assert.equal(clampPhotoPan(80, 2, 400), 80);
  assert.equal(clampPhotoPan(999, 2, 400), 200);
  assert.equal(clampPhotoPan(-999, 4, 400), -600);
  assert.equal(clampPhotoZoom(Number.NaN), 1);
});
