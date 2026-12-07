// Pure geometry for the avatar crop editor (unit-tested).

export interface CropState {
  /** 1 = image just covers the frame. */
  zoom: number;
  /** Offset of the image centre from the frame centre, in frame pixels. */
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export function baseScale(imgW: number, imgH: number, frame: number): number {
  return frame / Math.min(imgW, imgH);
}

/** Keep zoom in range and the image covering the whole frame. */
export function clampCrop(s: CropState, imgW: number, imgH: number, frame: number): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s.zoom));
  const scale = baseScale(imgW, imgH, frame) * zoom;
  const maxX = Math.max(0, (imgW * scale - frame) / 2);
  const maxY = Math.max(0, (imgH * scale - frame) / 2);
  return {
    zoom,
    x: Math.min(maxX, Math.max(-maxX, s.x)),
    y: Math.min(maxY, Math.max(-maxY, s.y)),
  };
}

/** Zoom around a point (frame coords relative to the centre) so it stays put. */
export function zoomAt(s: CropState, nextZoom: number, px: number, py: number): CropState {
  const k = nextZoom / s.zoom;
  return { zoom: nextZoom, x: px - (px - s.x) * k, y: py - (py - s.y) * k };
}

/** Destination rectangle of the image when drawn into a square of `size`. */
export function drawRect(s: CropState, imgW: number, imgH: number, frame: number, size: number) {
  const f = size / frame;
  const scale = baseScale(imgW, imgH, frame) * s.zoom * f;
  const w = imgW * scale;
  const h = imgH * scale;
  return { dx: size / 2 + s.x * f - w / 2, dy: size / 2 + s.y * f - h / 2, dw: w, dh: h };
}
