"""Generate app icons (shuttlecock on #1d58b0). Dev-only; outputs are committed.
Usage: python scripts/icons.py   (needs Pillow)"""
import math, os
from PIL import Image, ImageDraw

BLUE = (29, 88, 176, 255)
WHITE = (255, 255, 255, 255)
CORAL = (239, 90, 60, 255)
LINE = (29, 88, 176, 255)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SS = 4  # supersampling


def rot(pts, ang, k, size):
    c = 50.0
    a = math.radians(ang)
    out = []
    for x, y in pts:
        dx, dy = (x - c) * k, (y - c) * k
        X = c + dx * math.cos(a) - dy * math.sin(a)
        Y = c + dx * math.sin(a) + dy * math.cos(a)
        out.append(((X - 5 * k) * size / 100, (Y + 4 * k) * size / 100))
    return out


def ellipse_pts(cx, cy, rx, ry, a0=0, a1=360, n=72):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def glyph(d, size, k, ang=35):
    R = lambda p: rot(p, ang, k, size)
    lw = max(1, int(size * k * 0.018))
    # skirt (feathers)
    skirt = [(29, 26)] + ellipse_pts(50, 26, 21, 5, 180, 360)[1:-1] + [(71, 26), (57.5, 64), (42.5, 64)]
    d.polygon(R(skirt), fill=WHITE)
    # skirt top rim (inner, darker)
    d.polygon(R(ellipse_pts(50, 26, 21, 5)), fill=(214, 228, 248, 255))
    # feather shafts
    for t in (-1, -0.5, 0, 0.5, 1):
        d.line(R([(50 + 7 * t, 64), (50 + 20 * t, 29 + 3 * (abs(t) ** 2) * -0.6)]), fill=LINE, width=lw)
    # binding band
    for y in (49, 53):
        w = 21 - (21 - 7.5) * (y - 26) / 38
        d.line(R([(50 - w, y), (50 + w, y)]), fill=LINE, width=lw)
    # cork
    cork = [(42.5, 63)] + [(42.5, 67)] + ellipse_pts(50, 67, 7.5, 8, 180, 0)[::-1][1:-1] + [(57.5, 67), (57.5, 63)]
    cork = [(42.5, 63), (57.5, 63), (57.5, 67)] + ellipse_pts(50, 67, 7.5, 8, 0, 180)[1:] + [(42.5, 63)]
    d.polygon(R(cork), fill=CORAL)
    d.line(R([(42.5, 64), (57.5, 64)]), fill=WHITE, width=lw)


def make(px, mode, k):
    S = px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if mode == "square":
        d.rectangle([0, 0, S, S], fill=BLUE)
    elif mode == "rounded":
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=BLUE)
    elif mode == "circle":
        d.ellipse([0, 0, S - 1, S - 1], fill=BLUE)
    glyph(d, S, k)
    return im.resize((px, px), Image.LANCZOS)


def save(im, *path):
    p = os.path.join(ROOT, *path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p, optimize=True)


save(make(192, "rounded", 1.0), "src", "icons", "icon-192.png")
save(make(512, "rounded", 1.0), "src", "icons", "icon-512.png")
save(make(512, "square", 0.78), "src", "icons", "maskable-512.png")
save(make(180, "square", 0.9), "src", "icons", "apple-touch-icon.png")
save(make(64, "rounded", 1.05), "src", "icons", "favicon.png")

res = os.path.join("android", "app", "src", "main", "res")
for name, px in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
    save(make(px, "rounded", 1.0), res, "mipmap-" + name, "ic_launcher.png")
    save(make(px, "circle", 0.95), res, "mipmap-" + name, "ic_launcher_round.png")
    fg = int(px * 108 / 48)
    save(make(fg, "none", 0.82), res, "mipmap-" + name, "ic_launcher_foreground.png")
print("icons ok")
