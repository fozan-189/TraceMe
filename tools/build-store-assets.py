#!/usr/bin/env python3
"""Compose Chrome Web Store promo images from the processed logo (run tools/build-icons.py first).
Outputs store/promo-small-440x280.png, store/promo-marquee-1400x560.png and, if store/screenshots/popup.png
exists, store/screenshots/popup-1280x800.png (popup framed on a branded 1280x800 canvas)."""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = os.path.join(ROOT, "store")
logo = Image.open(os.path.join(ROOT, "icons", "logo-256.png")).convert("RGBA")

def bg(w, h):
    img = Image.new("RGB", (w, h), (4, 7, 22))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=(int(6 + 10 * t), int(10 + 18 * t), int(34 + 40 * t)))
    glow = Image.new("RGB", (w, h), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([w * 0.55, -h * 0.4, w * 1.2, h * 0.7], fill=(30, 70, 190))
    gd.ellipse([-w * 0.2, h * 0.5, w * 0.35, h * 1.3], fill=(90, 50, 170))
    glow = glow.filter(ImageFilter.GaussianBlur(min(w, h) // 3))
    return Image.blend(img, Image.composite(glow, img, Image.new("L", (w, h), 255)), 0.55).convert("RGBA")

def font(size, bold=True):
    for p in ["/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc", "/Library/Fonts/Arial.ttf"]:
        if os.path.exists(p):
            try: return ImageFont.truetype(p, size)
            except Exception: pass
    return ImageFont.load_default()

def tile(w, h, logo_px, name_px, tag_px, name):
    img = bg(w, h)
    lg = logo.resize((logo_px, logo_px), Image.LANCZOS)
    d = ImageDraw.Draw(img)
    fn, ft = font(name_px), font(tag_px)
    nw = d.textlength("TraceMe", font=fn)
    tw = d.textlength("Your Data. Your Trail.", font=ft)
    gap = int(logo_px * 0.12)
    block_w = logo_px + gap + max(nw, tw)
    x0 = int((w - block_w) / 2); y0 = int((h - logo_px) / 2)
    img.alpha_composite(lg, (x0, y0))
    tx = x0 + logo_px + gap
    d.text((tx, y0 + logo_px * 0.2), "TraceMe", font=fn, fill=(232, 237, 255))
    d.text((tx, y0 + logo_px * 0.2 + name_px * 1.25), "Your Data. Your Trail.", font=ft, fill=(141, 155, 199))
    img.convert("RGB").save(os.path.join(S, name), optimize=True)

os.makedirs(S, exist_ok=True)
tile(440, 280, 110, 40, 17, "promo-small-440x280.png")
tile(1400, 560, 260, 96, 38, "promo-marquee-1400x560.png")
pop = os.path.join(S, "screenshots", "popup.png")
if os.path.exists(pop):
    c = bg(1280, 800); p = Image.open(pop).convert("RGBA")
    c.alpha_composite(p, ((1280 - p.width) // 2, (800 - p.height) // 2))
    c.convert("RGB").save(os.path.join(S, "screenshots", "popup-1280x800.png"), optimize=True)
print("store assets written")
