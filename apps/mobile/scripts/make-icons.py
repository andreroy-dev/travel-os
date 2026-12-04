"""Draws the Travel OS app icon (K3 concept A: compass ring with the AI spark) into assets/images.

Run from apps/mobile:  python3 scripts/make-icons.py   (needs Pillow)
"""
from PIL import Image, ImageDraw

TEAL, FOREST, CREAM, CORAL, SAGE = (23, 107, 97), (36, 59, 54), (245, 245, 237), (255, 138, 101), (144, 185, 165)
SS = 4  # supersampling for smooth edges


def star(d, c, r, fill, k=0.1):
    pts = []
    corners = [(0, -r), (r, 0), (0, r), (-r, 0)]
    for i in range(4):
        a, b = corners[i], corners[(i + 1) % 4]
        ctrl = (a[0] * 0 + b[0] * 0 + (a[0] + b[0]) * k, (a[1] + b[1]) * k)
        for s in range(0, 21):
            t = s / 20
            x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * ctrl[0] + t**2 * b[0]
            y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * ctrl[1] + t**2 * b[1]
            pts.append((c + x, c + y))
    d.polygon(pts, fill=fill)


def mark(size, ring, spark, scale=1.0, bg=None):
    n = size * SS
    img = Image.new("RGBA", (n, n), bg or (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = n / 2
    u = n * scale
    r, w, tick = 0.32 * u, 0.03 * u, 0.40 * u
    d.ellipse([c - r, c - r, c + r, c + r], outline=ring, width=round(w))
    for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        d.line([c + dx * (r - w), c + dy * (r - w), c + dx * tick, c + dy * tick], fill=ring, width=round(w))
    star(d, c, 0.24 * u, spark)
    return img.resize((size, size), Image.LANCZOS)


out = "assets/images/"
mark(1024, CREAM, CORAL, bg=TEAL).convert("RGB").save(out + "icon.png")
Image.new("RGBA", (512, 512), TEAL).save(out + "android-icon-background.png")
mark(512, CREAM, CORAL, scale=0.66).save(out + "android-icon-foreground.png")  # inside the adaptive safe zone
mark(432, (0, 0, 0, 255), (0, 0, 0, 255), scale=0.66).save(out + "android-icon-monochrome.png")
mark(1024, CREAM, CORAL, scale=0.8).save(out + "splash-icon.png")
mark(48, CREAM, CORAL, bg=TEAL).save(out + "favicon.png")
