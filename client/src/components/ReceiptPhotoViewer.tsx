import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";

import { ImageUpload } from "@/components/ImageUpload";
import { useTranslation } from "@/lib/i18n";
import { PHOTO_ZOOM_MAX, PHOTO_ZOOM_MIN, clampPhotoPan, cyclePhotoZoom, pinchPhotoZoom, stepPhotoZoom } from "@shared/photoZoom";

const UPLOAD_MAX_DIM = 1600;
const UPLOAD_QUALITY = 0.85;

interface Props { src: string; name: string; onClose: () => void; onReplace?: (dataUrl: string) => void }

// A receipt / invoice photo full screen: tap it (or + / −) to zoom in, pinch or drag to move, and, for a line
// that can be changed, replace it with a clearer photo.
// Zoom is a CSS transform, NOT a wider <img>: the mobile stylesheet caps img at max-width:100% !important,
// which silently ate the old width zoom on phones (PC had no such rule, so + worked there and not on phone).
export function ReceiptPhotoViewer({ src, name, onClose, onReplace }: Props) {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(PHOTO_ZOOM_MIN);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isReplacing, setIsReplacing] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; startPan: { x: number; y: number }; startZoom: number; startDistance: number; moved: boolean; at: number } | null>(null);

  const applyZoom = (next: number) => {
    setZoom(next);
    if (next <= PHOTO_ZOOM_MIN) setPan({ x: 0, y: 0 });
    else {
      const frame = frameRef.current;
      if (frame) setPan((p) => ({ x: clampPhotoPan(p.x, next, frame.clientWidth), y: clampPhotoPan(p.y, next, frame.clientHeight) }));
    }
  };

  const distanceOf = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = {
      startX: e.clientX, startY: e.clientY, startPan: pan, startZoom: zoom,
      startDistance: distanceOf(), moved: pointers.current.size > 1, at: Date.now(),
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const frame = frameRef.current;
    if (pointers.current.size >= 2 && g.startDistance > 0) {
      g.moved = true;
      applyZoom(pinchPhotoZoom(g.startZoom, g.startDistance, distanceOf()));
    } else if (pointers.current.size === 1) {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (Math.hypot(dx, dy) > 8) g.moved = true;
      if (g.moved && zoom > PHOTO_ZOOM_MIN && frame) {
        setPan({ x: clampPhotoPan(g.startPan.x + dx, zoom, frame.clientWidth), y: clampPhotoPan(g.startPan.y + dy, zoom, frame.clientHeight) });
      }
    }
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const wasTap = pointers.current.size === 1 && g && !g.moved && Date.now() - g.at < 400;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else if (g) { // one finger of a pinch lifted: re-anchor so the photo does not jump
      const [only] = [...pointers.current.values()];
      gesture.current = { ...g, startX: only.x, startY: only.y, startPan: pan, startZoom: zoom, startDistance: 0, moved: true };
    }
    if (wasTap) applyZoom(cyclePhotoZoom(zoom));
  };

  const button = "relative z-10 min-h-[48px] min-w-[48px] touch-manipulation select-none rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white active:bg-white/25";
  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col gap-2 bg-black/95 p-3 text-white" role="dialog" aria-label={name}>
      <div
        ref={frameRef}
        className="relative min-h-0 flex-1 touch-none overflow-hidden rounded-xl"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <img
          src={src}
          alt={name}
          draggable={false}
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          className={`h-full w-full select-none object-contain ${zoom < PHOTO_ZOOM_MAX ? "cursor-zoom-in" : "cursor-zoom-out"}`}
        />
      </div>
      <p className="text-center text-[11px] text-white/60">{t("ar.photoHint")}</p>
      {isReplacing && onReplace && <ImageUpload value="" onChange={(url) => { if (url) { onReplace(url); setIsReplacing(false); } }} label={t("admin.rcpt.photo")} output="jpeg" maxDim={UPLOAD_MAX_DIM} quality={UPLOAD_QUALITY} />}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 pb-[env(safe-area-inset-bottom)]">
        <button type="button" onClick={() => applyZoom(stepPhotoZoom(zoom, -1))} disabled={zoom <= PHOTO_ZOOM_MIN} aria-label={t("ar.zoomOut")} className={button + " flex items-center justify-center disabled:opacity-40"}><Minus className="h-5 w-5" /></button>
        <button type="button" onClick={() => applyZoom(PHOTO_ZOOM_MIN)} className={button}>{t("ar.fit")}</button>
        <button type="button" onClick={() => applyZoom(stepPhotoZoom(zoom, 1))} disabled={zoom >= PHOTO_ZOOM_MAX} aria-label={t("ar.zoomIn")} className={button + " flex items-center justify-center disabled:opacity-40"}><Plus className="h-5 w-5" /></button>
        {onReplace && <button type="button" onClick={() => setIsReplacing(!isReplacing)} className={button + " border-amber-400/50 text-amber-200"}>{t("ar.replacePhoto")}</button>}
        <button type="button" onClick={onClose} className={button}>{t("admin.c.close")}</button>
      </div>
    </div>, document.body);
}
