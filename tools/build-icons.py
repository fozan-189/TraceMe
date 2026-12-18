#!/usr/bin/env python3
"""
Build TraceMe icon assets from the official logo.

Input : brand/traceme-logo.png  (the official artwork, square, dark background)
        Falls back to brand/logo-interim.png if the official file is missing (interim stand-in only).
Output: icons/icon16.png, icon32.png, icon48.png, icon128.png  (transparent background)
        icons/logo-256.png   (transparent, used inside the popup/dashboard UI)
        store/icon-128-store.png (same as icon128, for the Chrome Web Store listing)

The dark background is removed by treating brightness as opacity, which keeps the logo's own glow
and gradients. The artwork is cropped to its visible bounds and re-centred with a small margin so
it stays readable at 16x16. Proportions are preserved (uniform scale only).

Requires: Pillow, numpy.   Usage: python3 tools/build-icons.py
"""
import os
import sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OFFICIAL = os.path.join(ROOT, "brand", "traceme-logo.png")
INTERIM = os.path.join(ROOT, "brand", "logo-interim.png")
SIZES = [16, 32, 48, 128]


def key_out_background(img):
    """Return RGBA where brightness over the dark background becomes alpha."""
    rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
    bg = np.percentile(rgb.reshape(-1, 3), 2, axis=0)            # estimated background colour
    d = np.clip(rgb - bg, 0, None)
    peak = d.max(axis=2)
    alpha = np.clip(peak / 70.0, 0, 1)                           # fully opaque once clearly brighter than bg
    safe = np.maximum(alpha, 1e-3)[..., None]
    col = np.clip(d / (safe * 1.0), 0, 255)
    # un-premultiply but keep colours inside the original range
    col = np.minimum(col, rgb)
    col = np.where(alpha[..., None] > 0.98, rgb, col)
    out = np.dstack([col, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out)


def crop_square(rgba, margin_ratio):
    a = np.asarray(rgba)[..., 3]
    ys, xs = np.where(a > 40)
    if len(xs) == 0:
        raise SystemExit("Logo appears empty after background removal.")
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    side = max(x1 - x0, y1 - y0) + 1
    pad = int(side * margin_ratio)
    side_p = side + 2 * pad
    canvas = Image.new("RGBA", (side_p, side_p), (0, 0, 0, 0))
    canvas.paste(rgba.crop((x0, y0, x1 + 1, y1 + 1)), (pad + (side - (x1 - x0 + 1)) // 2, pad + (side - (y1 - y0 + 1)) // 2))
    return canvas


def main():
    src = OFFICIAL if os.path.exists(OFFICIAL) else INTERIM
    if not os.path.exists(src):
        sys.exit("No logo found. Save the official logo as brand/traceme-logo.png")
    official = src == OFFICIAL
    print(("Using OFFICIAL logo: " if official else "WARNING - using INTERIM stand-in: ") + os.path.relpath(src, ROOT))
    img = Image.open(src)
    base = key_out_background(img)
    os.makedirs(os.path.join(ROOT, "icons"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "store"), exist_ok=True)
    for size in SIZES:
        margin = 0.02 if size <= 32 else (0.0 if size == 128 else 0.06)    # less padding on tiny sizes so the mark stays large
        sq = crop_square(base, margin)
        if size == 128:   # Chrome Web Store guidance: 96px artwork + 16px transparent padding per side
            out = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
            out.paste(sq.resize((96, 96), Image.LANCZOS), (16, 16))
        else:
            out = sq.resize((size, size), Image.LANCZOS)
        out.save(os.path.join(ROOT, "icons", "icon%d.png" % size), optimize=True)
    crop_square(base, 0.04).resize((256, 256), Image.LANCZOS).save(os.path.join(ROOT, "icons", "logo-256.png"), optimize=True)
    Image.open(os.path.join(ROOT, "icons", "icon128.png")).save(os.path.join(ROOT, "store", "icon-128-store.png"), optimize=True)
    print("Wrote icons/icon{16,32,48,128}.png, icons/logo-256.png, store/icon-128-store.png")


if __name__ == "__main__":
    main()
