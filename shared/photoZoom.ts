// Zoom maths for the receipt photo viewer. The viewer scales with a CSS transform, never by widening the
// <img>: the mobile stylesheet caps every img at max-width:100% !important, which silently ate the old
// width-based zoom on phones while PC (no media query) worked.
export const PHOTO_ZOOM_MIN = 1;
export const PHOTO_ZOOM_MAX = 4;
export const PHOTO_ZOOM_STEPS = [1, 2, 3, 4];

export function clampPhotoZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return PHOTO_ZOOM_MIN;
  return Math.min(PHOTO_ZOOM_MAX, Math.max(PHOTO_ZOOM_MIN, zoom));
}

/** + / − buttons: move to the next whole step (from a pinch zoom, + goes up to the next step above). */
export function stepPhotoZoom(zoom: number, direction: 1 | -1): number {
  const current = clampPhotoZoom(zoom);
  if (direction > 0) return PHOTO_ZOOM_STEPS.find((step) => step > current + 0.001) ?? PHOTO_ZOOM_MAX;
  return [...PHOTO_ZOOM_STEPS].reverse().find((step) => step < current - 0.001) ?? PHOTO_ZOOM_MIN;
}

/** Tap on the photo cycles 1 → 2 → 3 → 4 → back to fit. */
export function cyclePhotoZoom(zoom: number): number {
  return zoom >= PHOTO_ZOOM_MAX - 0.001 ? PHOTO_ZOOM_MIN : stepPhotoZoom(zoom, 1);
}

/** Two-finger pinch: scale follows the finger distance ratio from where the pinch started. */
export function pinchPhotoZoom(startZoom: number, startDistance: number, distance: number): number {
  if (startDistance <= 0 || distance <= 0) return clampPhotoZoom(startZoom);
  return clampPhotoZoom(startZoom * (distance / startDistance));
}

/** Keep the photo from being dragged off screen: at fit there is nowhere to pan. */
export function clampPhotoPan(offset: number, zoom: number, viewportSize: number): number {
  const max = Math.max(0, ((clampPhotoZoom(zoom) - 1) * viewportSize) / 2);
  return Math.min(max, Math.max(-max, offset));
}
