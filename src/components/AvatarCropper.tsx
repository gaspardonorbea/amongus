import { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { clampCrop, drawRect, MAX_ZOOM, MIN_ZOOM, zoomAt, type CropState } from "../lib/crop";

const FRAME = 288; // CSS px of the on-screen editor
const OUTPUT = 512; // exported avatar size
const MAX_BYTES = 500 * 1024; // stay under the server's 512 KB limit

type Source = { img: CanvasImageSource; w: number; h: number };

async function loadSource(file: File): Promise<Source> {
  if ("createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { img: bmp, w: bmp.width, h: bmp.height };
    } catch {
      /* fall back below (e.g. HEIC on some browsers) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((r) => canvas.toBlob(r, type, q));
}

/** Export 512x512; WebP when the browser can encode it, JPEG otherwise. */
export async function exportCrop(src: Source, s: CropState): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = OUTPUT;
  c.height = OUTPUT;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#05060f";
  ctx.fillRect(0, 0, OUTPUT, OUTPUT);
  const { dx, dy, dw, dh } = drawRect(s, src.w, src.h, FRAME, OUTPUT);
  ctx.drawImage(src.img, dx, dy, dw, dh);
  for (const q of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    let blob = await toBlob(c, "image/webp", q);
    if (!blob || blob.type !== "image/webp") blob = await toBlob(c, "image/jpeg", q);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("De foto kon niet klein genoeg gemaakt worden.");
}

export function AvatarCropper({ file, onDone, onCancel }: {
  file: File;
  onDone: (blob: Blob) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<Source | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setError(null);
    loadSource(file)
      .then((s) => {
        if (cancelled) return;
        if (s.w < 64 || s.h < 64) setError("Die foto is te klein. Gebruik er een van minstens 64×64 pixels.");
        else {
          setSrc(s);
          setCrop({ zoom: 1, x: 0, y: 0 });
        }
      })
      .catch(() => !cancelled && setError("Dit bestand kon niet als foto geopend worden. Probeer een JPEG, PNG of WebP."));
    return () => {
      cancelled = true;
    };
  }, [file]);

  const update = useCallback((next: CropState) => {
    if (src) setCrop(clampCrop(next, src.w, src.h, FRAME));
  }, [src]);

  // Draw the preview (crisp on high-DPI screens).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !src) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = FRAME * dpr;
    c.height = FRAME * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, FRAME, FRAME);
    const { dx, dy, dw, dh } = drawRect(crop, src.w, src.h, FRAME, FRAME);
    ctx.drawImage(src.img, dx, dy, dw, dh);
  }, [crop, src]);

  // Wheel zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left - rect.width / 2;
      const py = e.clientY - rect.top - rect.height / 2;
      setCrop((s) => {
        if (!src) return s;
        const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s.zoom * Math.exp(-e.deltaY * 0.0015)));
        return clampCrop(zoomAt(s, z, px, py), src.w, src.h, FRAME);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [src]);

  function onPointerDown(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: crop.zoom };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !src) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      update({ ...crop, zoom: pinch.current.zoom * (d / pinch.current.dist) });
    } else if (pointers.current.size === 1) {
      update({ ...crop, x: crop.x + (next.x - prev.x), y: crop.y + (next.y - prev.y) });
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }
  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 30 : 8;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      update({ ...crop, x: crop.x + moves[e.key][0], y: crop.y + moves[e.key][1] });
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      update({ ...crop, zoom: crop.zoom * 1.1 });
    } else if (e.key === "-") {
      e.preventDefault();
      update({ ...crop, zoom: crop.zoom / 1.1 });
    }
  }

  async function confirm() {
    if (!src) return;
    setBusy(true);
    try {
      onDone(await exportCrop(src, crop));
    } catch (e) {
      setError(e instanceof Error ? e.message : "De foto kon niet verwerkt worden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card grid gap-5 p-4 sm:p-5" data-testid="avatar-cropper">
      <div className="flex flex-col items-center gap-4">
        <div
          ref={frameRef}
          className="relative cursor-grab touch-none overflow-hidden rounded-2xl border-2 border-black bg-void active:cursor-grabbing"
          style={{ width: FRAME, height: FRAME, maxWidth: "100%" }}
          tabIndex={0}
          role="application"
          aria-label="Bijsnijgebied. Sleep of gebruik de pijltjestoetsen om de foto te verschuiven, plus en min om te zoomen."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          <canvas ref={canvasRef} style={{ width: FRAME, height: FRAME }} className="block" />
          {/* Circular mask: darken outside the circle. */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: "radial-gradient(circle at center, transparent 0 49.5%, rgb(5 6 15 / 0.72) 50%)",
            }}
            aria-hidden
          />
          <div className="pointer-events-none absolute inset-0 m-auto rounded-full border-2 border-cyan/80" aria-hidden />
          {!src && !error && (
            <div className="absolute inset-0 grid place-items-center text-ink-soft">Foto laden…</div>
          )}
        </div>

        <div className="flex w-full max-w-[288px] items-center gap-3">
          <button type="button" className="btn btn-ghost btn-sm !px-2.5" onClick={() => update({ ...crop, zoom: crop.zoom / 1.2 })} aria-label="Uitzoomen" disabled={!src}>
            <Minus size={18} aria-hidden />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            onChange={(e) => update({ ...crop, zoom: Number(e.target.value) })}
            className="w-full accent-[var(--color-cyan)]"
            aria-label="Zoom"
            disabled={!src}
          />
          <button type="button" className="btn btn-ghost btn-sm !px-2.5" onClick={() => update({ ...crop, zoom: crop.zoom * 1.2 })} aria-label="Inzoomen" disabled={!src}>
            <Plus size={18} aria-hidden />
          </button>
          <button type="button" className="btn btn-ghost btn-sm !px-2.5" onClick={() => update({ zoom: 1, x: 0, y: 0 })} aria-label="Herstellen" disabled={!src}>
            <RotateCcw size={18} aria-hidden />
          </button>
        </div>
        <p className="text-center text-sm text-ink-mute">Sleep om te verschuiven. Knijp, scrol of gebruik de schuifbalk om te zoomen.</p>
      </div>

      {error && <p role="alert" className="text-center font-medium text-red-hot">{error}</p>}

      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Annuleren</button>
        <button type="button" className="btn btn-cyan" onClick={confirm} disabled={!src || busy}>
          {busy ? "Bezig…" : "Deze foto gebruiken"}
        </button>
      </div>
    </div>
  );
}
