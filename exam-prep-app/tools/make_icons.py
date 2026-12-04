#!/usr/bin/env python3
"""Generate the xcool icon and splash set (web + Android).

Run from anywhere:  python3 tools/make_icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
WWW = ROOT / "www"
ANDROID = ROOT / "android/app/src/main/res"

LIME = (201, 240, 75, 255)
INK = (18, 20, 15, 255)
PAPER = (243, 244, 239, 255)


def mark(draw, box, color=INK, width_ratio=0.19):
    """Draw a rounded 'x' mark inside box=(x0, y0, x1, y1)."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    pad = w * 0.26
    lw = max(2, int(w * width_ratio))
    r = lw // 2
    a = (x0 + pad, y0 + pad)
    b = (x1 - pad, y1 - pad)
    draw.line([a, b], fill=color, width=lw)
    draw.line([(b[0], a[1]), (a[0], b[1])], fill=color, width=lw)
    for p in (a, b, (b[0], a[1]), (a[0], b[1])):
        draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)


def icon(size, rounded=True, pad_ratio=0.0, transparent=False):
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0) if transparent else LIME)
    if transparent:
        d = ImageDraw.Draw(im)
        inset = size * pad_ratio
        mark(d, (inset, inset, size - inset, size - inset))
        return im
    d = ImageDraw.Draw(im)
    if rounded:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.235), fill=LIME)
    else:
        d.ellipse([0, 0, size - 1, size - 1], fill=LIME)
    mark(d, (0, 0, size, size))
    return im


def font(size):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def splash(w, h):
    im = Image.new("RGB", (w, h), (243, 244, 239))
    d = ImageDraw.Draw(im)
    # soft lime field
    d.ellipse([-w * 0.45, -h * 0.55, w * 0.7, h * 0.55], fill=(234, 248, 196))
    unit = min(w, h)
    box = unit * 0.30
    cx, cy = w / 2, h / 2 - unit * 0.04
    tile = icon(int(box))
    im.paste(tile, (int(cx - box / 2), int(cy - box / 2)), tile)
    f = font(int(unit * 0.085))
    text = "xcool"
    tw = d.textlength(text, font=f)
    d.text((cx - tw / 2, cy + box * 0.68), text, font=f, fill=INK)
    return im


def main():
    icons = WWW / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    icon(512).save(icons / "icon-512.png")
    icon(192).save(icons / "icon-192.png")
    icon(512, transparent=True, pad_ratio=0.14).save(icons / "icon-maskable-512.png")
    icon(180).save(icons / "apple-touch-icon.png")

    # Android adaptive background
    values = ANDROID / "values"
    values.mkdir(parents=True, exist_ok=True)
    (values / "ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#C9F04B</color>\n</resources>\n',
        encoding="utf-8",
    )
    colors = values / "colors.xml"
    if not colors.exists():
        colors.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            '    <color name="colorPrimary">#12140F</color>\n'
            '    <color name="colorPrimaryDark">#0B0D0A</color>\n'
            '    <color name="colorAccent">#C9F04B</color>\n'
            "</resources>\n",
            encoding="utf-8",
        )

    densities = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
    for name, scale in densities.items():
        folder = ANDROID / f"mipmap-{name}"
        folder.mkdir(parents=True, exist_ok=True)
        size = int(48 * scale)
        icon(size).save(folder / "ic_launcher.png")
        icon(size, rounded=False).save(folder / "ic_launcher_round.png")
        # Adaptive foreground: transparent, mark inside the 66% safe zone.
        icon(int(size * 2.25), transparent=True, pad_ratio=0.30).save(folder / "ic_launcher_foreground.png")

    splash_dir = ANDROID / "drawable"
    splash_dir.mkdir(parents=True, exist_ok=True)
    splash(480, 320).save(splash_dir / "splash.png")
    sizes = {
        "drawable-land-mdpi": (480, 320), "drawable-land-hdpi": (800, 480),
        "drawable-land-xhdpi": (1280, 720), "drawable-land-xxhdpi": (1600, 960),
        "drawable-land-xxxhdpi": (1920, 1280),
        "drawable-port-mdpi": (320, 480), "drawable-port-hdpi": (480, 800),
        "drawable-port-xhdpi": (720, 1280), "drawable-port-xxhdpi": (960, 1600),
        "drawable-port-xxxhdpi": (1280, 1920),
    }
    for folder, (w, h) in sizes.items():
        out = ANDROID / folder
        out.mkdir(parents=True, exist_ok=True)
        splash(w, h).save(out / "splash.png")

    print("icons + splash generated")


if __name__ == "__main__":
    main()
