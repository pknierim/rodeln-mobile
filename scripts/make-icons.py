"""Draws the app icon (mountain + sled run on night navy) and iOS splash screens with Pillow.

Usage: python3 -I scripts/make-icons.py public
Writes favicon.svg, pwa-192x192.png, pwa-512x512.png, maskable-icon-512x512.png,
apple-touch-icon-180x180.png and splash/*.png into the given directory.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else 'public'
NAVY, NAVY2, ICE, SNOW, GREEN = (11, 22, 40), (22, 48, 90), (124, 196, 245), (255, 255, 255), (14, 159, 110)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16305A"/><stop offset="1" stop-color="#0B1628"/></linearGradient></defs>
<rect width="64" height="64" rx="14" fill="url(#g)"/>
<path d="M6 50 L25 20 L33 31 L40 23 L58 50 Z" fill="#FFFFFF"/>
<path d="M25 20 L29 26 L26 25 L23 28 L21 26 Z M40 23 L44 29 L41 28 L38 30 Z" fill="#C9DDF0"/>
<path d="M27 24 C 36 30, 20 36, 31 42 S 40 48, 36 54" fill="none" stroke="#7CC4F5" stroke-width="4" stroke-linecap="round"/>
<circle cx="36" cy="54" r="4" fill="#0E9F6E" stroke="#FFFFFF" stroke-width="2"/>
</svg>
"""


def bezier(p0, p1, p2, p3, n=40):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append((u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
                    u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]))
    return pts


def mark(size, pad=0.0, radius=0.22):
    """Draw the icon at `size` px. `pad` shrinks the motif (for maskable safe zone)."""
    S = size * 4  # supersample
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    bg = Image.new('RGBA', (S, S))
    for y in range(S):  # vertical gradient
        t = y / S
        c = tuple(int(NAVY2[i] * (1 - t) + NAVY[i] * t) for i in range(3))
        ImageDraw.Draw(bg).line([(0, y), (S, y)], fill=c + (255,))
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * radius), fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    k = S / 64 * (1 - pad)
    o = S * pad / 2
    P = lambda x, y: (o + x * k, o + y * k)
    d.polygon([P(6, 50), P(25, 20), P(33, 31), P(40, 23), P(58, 50)], fill=SNOW)
    d.polygon([P(25, 20), P(29, 26), P(26, 25), P(23, 28), P(21, 26)], fill=(201, 221, 240))
    d.polygon([P(40, 23), P(44, 29), P(41, 28), P(38, 30)], fill=(201, 221, 240))
    run = bezier(P(27, 24), P(36, 30), P(20, 36), P(31, 42), 400) + bezier(P(31, 42), P(42, 48), P(40, 48), P(36, 54), 400)[1:]
    w = 2 * k  # stroke radius: stamp discs along the curve for a smooth, round line
    for x, y in run:
        d.ellipse([x - w, y - w, x + w, y + w], fill=ICE)
    r = 4 * k
    cx, cy = P(36, 54)
    d.ellipse([cx - r - 2 * k, cy - r - 2 * k, cx + r + 2 * k, cy + r + 2 * k], fill=SNOW)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GREEN)
    return img.resize((size, size), Image.LANCZOS)


def splash(w, h, path):
    img = Image.new('RGB', (w, h), NAVY)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=tuple(int(NAVY2[i] * (1 - t) * 0.6 + NAVY[i] * (0.4 + 0.6 * t)) for i in range(3)))
    s = int(min(w, h) * 0.28)
    ic = mark(s)
    img.paste(ic, ((w - s) // 2, int(h * 0.42 - s / 2)), ic)
    try:
        f = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', int(s * 0.26))
        tw = d.textlength('Rodeln', font=f)
        d.text(((w - tw) / 2, h * 0.42 + s * 0.62), 'Rodeln', font=f, fill=SNOW)
    except OSError:
        pass
    img.save(path, optimize=True)


os.makedirs(os.path.join(OUT, 'splash'), exist_ok=True)
open(os.path.join(OUT, 'favicon.svg'), 'w').write(SVG)
mark(192).save(os.path.join(OUT, 'pwa-192x192.png'), optimize=True)
mark(512).save(os.path.join(OUT, 'pwa-512x512.png'), optimize=True)
full = mark(512, pad=0.22, radius=0)  # maskable: full-bleed background, motif inside the 80 % safe zone
full.save(os.path.join(OUT, 'maskable-icon-512x512.png'), optimize=True)
ap = mark(180, radius=0)
ap.convert('RGB').save(os.path.join(OUT, 'apple-touch-icon-180x180.png'), optimize=True)
# iOS splash screens (portrait): iPhone SE, 13/14, 15/16 Pro, Pro Max, iPad
for w, h in [(750, 1334), (1170, 2532), (1179, 2556), (1290, 2796), (1320, 2868), (1668, 2388), (2048, 2732)]:
    splash(w, h, os.path.join(OUT, 'splash', f'splash-{w}x{h}.png'))
print('icons and splash screens written to', OUT)
