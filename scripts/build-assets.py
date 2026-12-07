#!/usr/bin/env python3
"""Build the web assets from the supplied source files in assets/source/.

- 18 colour crewmates: palette swap of the supplied red crewmate. Only the red
  body pixels are replaced, the outline, visor and highlight are untouched.
  Body/shadow colours were sampled from the supplied crewmate sheet.
- Hats: cut out of the supplied hats sheet, white background made transparent.
- Font: Impostograph converted to woff2 (ttf kept as fallback).
- Favicon / app icons from the supplied red crewmate.

Requires: pip install pillow fonttools brotli
Run from the repo root: python3 scripts/build-assets.py
"""
from __future__ import annotations

import json
import shutil
from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "source"
OUT = ROOT / "public" / "assets"

# Sampled from assets/source/crewmates-sheet.webp (body, shadow). Keep in sync
# with src/lib/colours.ts (scripts check this, see tests).
PALETTE: dict[str, tuple[str, str]] = {
    "red": ("#C41414", "#7C0C34"),
    "blue": ("#142CD4", "#0C148C"),
    "green": ("#14842C", "#0C4C2C"),
    "pink": ("#EC54BC", "#AC2CAC"),
    "orange": ("#F47C0C", "#B43C14"),
    "yellow": ("#F4F454", "#C48C24"),
    "black": ("#3C4C4C", "#1C1C24"),
    "white": ("#D4E4F4", "#8494BC"),
    "purple": ("#6C34BC", "#2C1C8C"),
    "brown": ("#744C1C", "#5C2414"),
    "cyan": ("#3CE4DC", "#24ACBC"),
    "lime": ("#54EC3C", "#14AC44"),
    "maroon": ("#6C2C3C", "#3C141C"),
    "rose": ("#ECC4D4", "#D494B4"),
    "banana": ("#FCFCBC", "#D4BC8C"),
    "gray": ("#8494A4", "#445464"),
    "tan": ("#9C9C8C", "#544444"),
    "coral": ("#EC747C", "#B44464"),
}

SRC_MAIN_R = 255  # body tone in the supplied red crewmate (#ff0805)
SRC_SHADOW_R = 205  # shadow tone (#cd0001)


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def recolour(src: Image.Image, body: str, shadow: str) -> Image.Image:
    body_c, shadow_c = hex_rgb(body), hex_rgb(shadow)
    im = src.copy()
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Red-dominant pixels are the body (including anti-aliased edges
            # that blend into the black outline).
            if r - max(g, b) < 40:
                continue
            if r >= SRC_SHADOW_R:
                t = (r - SRC_SHADOW_R) / (SRC_MAIN_R - SRC_SHADOW_R)
                c = lerp(shadow_c, body_c, min(1.0, t))
            else:
                k = r / SRC_SHADOW_R
                c = tuple(round(v * k) for v in shadow_c)
            px[x, y] = (*c, a)
    return im


def build_crewmates() -> None:
    out = OUT / "crewmates"
    out.mkdir(parents=True, exist_ok=True)
    src = Image.open(SRC / "crewmate-red.webp").convert("RGBA")
    src = src.crop(src.getbbox())
    target_h = 480
    src = src.resize((round(src.width * target_h / src.height), target_h), Image.LANCZOS)
    for name, (body, shadow) in PALETTE.items():
        recolour(src, body, shadow).save(out / f"{name}.webp", "WEBP", quality=90, method=6)
    (out / "palette.json").write_text(json.dumps(PALETTE, indent=2) + "\n")
    print(f"crewmates: {len(PALETTE)} written")


def build_hats() -> None:
    out = OUT / "hats"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    im = Image.open(SRC / "hats-sheet.jpg").convert("RGB")
    w, h = im.size
    px = im.load()

    def is_bg(p):
        return min(p) > 232

    # Background = near-white pixels connected to the image border.
    bg = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        q.extend([(x, 0), (x, h - 1)])
    for y in range(h):
        q.extend([(0, y), (w - 1, y)])
    while q:
        x, y = q.popleft()
        if not (0 <= x < w and 0 <= y < h) or bg[y][x] or not is_bg(px[x, y]):
            continue
        bg[y][x] = True
        q.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])

    # Connected components of foreground = hats (merge small fragments by grid cell).
    seen = [[False] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if bg[y][x] or seen[y][x]:
                continue
            stack, pts = [(x, y)], []
            seen[y][x] = True
            while stack:
                cx, cy = stack.pop()
                pts.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not bg[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            comps.append((len(pts), min(xs), min(ys), max(xs), max(ys)))

    cols, rows = 6, 6
    cells: dict[tuple[int, int], list[int]] = {}
    for n, x0, y0, x1, y1 in comps:
        if n < 15:
            continue
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        key = (int(cy / (h / rows)), int(cx / (w / cols)))
        box = cells.get(key)
        cells[key] = [x0, y0, x1, y1] if box is None else [
            min(box[0], x0), min(box[1], y0), max(box[2], x1), max(box[3], y1)]

    rgba = im.convert("RGBA")
    rp = rgba.load()
    for y in range(h):
        for x in range(w):
            if bg[y][x]:
                rp[x, y] = (255, 255, 255, 0)
    count = 0
    for (r, c), (x0, y0, x1, y1) in sorted(cells.items()):
        hat = rgba.crop((x0 - 1, y0 - 1, x1 + 2, y1 + 2))
        hat.save(out / f"hat-{r * cols + c + 1:02d}.webp", "WEBP", quality=92, lossless=False)
        count += 1
    print(f"hats: {count} written")


def build_font() -> None:
    from fontTools.ttLib import TTFont

    out = OUT / "fonts"
    out.mkdir(parents=True, exist_ok=True)
    shutil.copy(SRC / "Impostograph-Regular.ttf", out / "Impostograph-Regular.ttf")
    f = TTFont(SRC / "Impostograph-Regular.ttf")
    f.flavor = "woff2"
    f.save(out / "Impostograph-Regular.woff2")
    print("font: woff2 written")


def build_icons() -> None:
    src = Image.open(SRC / "crewmate-red.webp").convert("RGBA")
    src = src.crop(src.getbbox())
    icons = ROOT / "public" / "icons"
    icons.mkdir(parents=True, exist_ok=True)

    def square(size: int, pad: float, bg: tuple | None) -> Image.Image:
        canvas = Image.new("RGBA", (size, size), bg or (0, 0, 0, 0))
        inner = int(size * (1 - 2 * pad))
        scale = inner / max(src.size)
        art = src.resize((round(src.width * scale), round(src.height * scale)), Image.LANCZOS)
        canvas.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
        return canvas

    navy = (11, 14, 31, 255)
    square(32, 0.02, None).save(ROOT / "public" / "favicon.png")
    square(180, 0.14, navy).convert("RGB").save(icons / "apple-touch-icon.png")
    square(192, 0.12, navy).save(icons / "icon-192.png")
    square(512, 0.12, navy).save(icons / "icon-512.png")
    square(512, 0.22, navy).save(icons / "icon-maskable-512.png")
    print("icons written")


if __name__ == "__main__":
    build_crewmates()
    build_hats()
    build_font()
    build_icons()
