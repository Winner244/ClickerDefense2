"""Рисует иконки солнца и луны для индикатора дня/ночи (40x40, без лица).

  python scripts/make_sun_moon.py            # пишет в src/assets/img/temp/sun_new.png, moon_new.png
  python scripts/make_sun_moon.py --apply    # пишет в src/assets/img/ui/sun.png, moon.png
"""
import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT_TEMP = ROOT / "src" / "assets" / "img" / "temp"
OUT_UI = ROOT / "src" / "assets" / "img" / "ui"

FINAL = 40
SS = 16
N = FINAL * SS
C = N / 2


def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def radial(cx, cy, r, stops):
    """Радиальный градиент: stops = [(t, '#hex'), ...], t от 0 (центр) до 1 (радиус r)."""
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    t = np.clip(np.hypot(xx - cx, yy - cy) / r, 0, 1)
    out = np.zeros((N, N, 3), np.float32)
    ts = [s[0] for s in stops]
    for ch in range(3):
        out[..., ch] = np.interp(t, ts, [hexc(s[1])[ch] for s in stops])
    return Image.fromarray(out.astype(np.uint8), "RGB")


def with_mask(rgb, mask):
    img = rgb.convert("RGBA")
    img.putalpha(mask)
    return img


def outline(mask, width, color):
    grown = mask.filter(ImageFilter.MaxFilter(width * 2 + 1))
    ring = ImageChops.subtract(grown, mask)
    img = Image.new("RGBA", (N, N), color + (0,))
    img.putalpha(ring)
    return img


def sun_v2():
    """Вариант 2: круг + острые лучи."""
    ray_mask = Image.new("L", (N, N), 0)
    d = ImageDraw.Draw(ray_mask)
    n_rays = 14
    r_in = N * 0.30
    for i in range(n_rays):
        a = 2 * math.pi * i / n_rays - math.pi / 2
        long_ray = i % 2 == 0
        r_out = N * (0.485 if long_ray else 0.43)
        half = 0.19 if long_ray else 0.17
        p = [(C + r_in * math.cos(a - half), C + r_in * math.sin(a - half)),
             (C + r_out * math.cos(a), C + r_out * math.sin(a)),
             (C + r_in * math.cos(a + half), C + r_in * math.sin(a + half))]
        d.polygon(p, fill=255)

    disc_mask = Image.new("L", (N, N), 0)
    r_disc = N * 0.33
    ImageDraw.Draw(disc_mask).ellipse([C - r_disc, C - r_disc, C + r_disc, C + r_disc], fill=255)

    rays_rgb = radial(C, C, N * 0.5, [(0.0, "#FFC21A"), (0.6, "#FFA200"), (1.0, "#F27A00")])
    disc_rgb = radial(C - r_disc * 0.3, C - r_disc * 0.35, r_disc * 1.45,
                      [(0.0, "#FFF08A"), (0.35, "#FFD93A"), (0.75, "#FFB410"), (1.0, "#F58C00")])

    img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    both = ImageChops.lighter(ray_mask, disc_mask)
    img.alpha_composite(outline(both, int(SS * 0.7), (214, 108, 0)))
    img.alpha_composite(with_mask(rays_rgb, ray_mask))
    img.alpha_composite(outline(disc_mask, int(SS * 0.5), (230, 120, 0)))
    img.alpha_composite(with_mask(disc_rgb, disc_mask))

    hl = Image.new("L", (N, N), 0)
    ImageDraw.Draw(hl).ellipse([C - r_disc * 0.62, C - r_disc * 0.78, C - r_disc * 0.05, C - r_disc * 0.38], fill=190)
    hl = hl.filter(ImageFilter.GaussianBlur(SS * 0.9))
    hl = ImageChops.multiply(hl, disc_mask)
    white = Image.new("RGBA", (N, N), (255, 255, 235, 0))
    white.putalpha(hl)
    img.alpha_composite(white)
    return img


def sun_unified(n=12, r_base=0.34, r_tip=0.47, power=1.6, rot=-math.pi / 2, kind="wave", peak=0.75):
    """Цельное солнце: один силуэт, лучи плавно вырастают из диска.

    kind: wave — симметричная волна; swirl — асимметричная «пила» (закрутка);
          petal — круглые лепестки с острыми стыками."""
    pts = []
    steps = 1440
    for i in range(steps):
        a = 2 * math.pi * i / steps
        if kind == "swirl":
            t = (n * (a - rot) / (2 * math.pi)) % 1.0
            f = t / peak if t < peak else (1 - t) / (1 - peak)
            f = f * f * (3 - 2 * f)
            wave = f ** power
        elif kind == "petal":
            wave = abs(math.cos(n * (a - rot) / 2)) ** power
        else:
            wave = (0.5 + 0.5 * math.cos(n * (a - rot))) ** power
        r = N * (r_base + (r_tip - r_base) * wave)
        pts.append((C + r * math.cos(a), C + r * math.sin(a)))
    shape = Image.new("L", (N, N), 0)
    ImageDraw.Draw(shape).polygon(pts, fill=255)
    shape = shape.filter(ImageFilter.GaussianBlur(SS * 0.55)).point(lambda v: 255 if v > 127 else int(v * 2))

    body = radial(C - N * 0.07, C - N * 0.09, N * 0.55,
                  [(0.0, "#FFF08A"), (0.25, "#FFDD3C"), (0.6, "#FFB812"), (1.0, "#F58A00")])

    img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    img.alpha_composite(outline(shape, int(SS * 0.7), (214, 108, 0)))
    img.alpha_composite(with_mask(body, shape))

    ring = Image.new("L", (N, N), 0)
    rr = N * (r_base - 0.015)
    ImageDraw.Draw(ring).ellipse([C - rr, C - rr, C + rr, C + rr], outline=255, width=int(SS * 0.5))
    ring = ring.filter(ImageFilter.GaussianBlur(SS * 0.5)).point(lambda v: int(v * 0.22))
    ring = ImageChops.multiply(ring, shape)
    ring_img = Image.new("RGBA", (N, N), (230, 110, 0, 0))
    ring_img.putalpha(ring)
    img.alpha_composite(ring_img)

    hl = Image.new("L", (N, N), 0)
    r_d = N * r_base
    ImageDraw.Draw(hl).ellipse([C - r_d * 0.66, C - r_d * 0.8, C - r_d * 0.06, C - r_d * 0.38], fill=190)
    hl = ImageChops.multiply(hl.filter(ImageFilter.GaussianBlur(SS * 0.9)), shape)
    white = Image.new("RGBA", (N, N), (255, 255, 235, 0))
    white.putalpha(hl)
    img.alpha_composite(white)
    return img


SUN_VARIANTS = {
    "a": dict(n=12, r_base=0.34, r_tip=0.47, power=1.6),
    "b": dict(n=10, r_base=0.35, r_tip=0.47, power=1.0),
    "c": dict(n=8, r_base=0.37, r_tip=0.47, power=0.8),
    "d": dict(n=12, r_base=0.30, r_tip=0.48, power=2.6),
    "e": dict(n=9, r_base=0.31, r_tip=0.48, power=2.0),
    "f": dict(n=16, r_base=0.33, r_tip=0.48, power=3.2),
    "g": dict(kind="petal", n=20, r_base=0.33, r_tip=0.48, power=0.7),
    "h": dict(kind="swirl", n=11, r_base=0.33, r_tip=0.48, power=1.0, peak=0.8),
    "i": dict(kind="swirl", n=14, r_base=0.34, r_tip=0.48, power=1.3, peak=0.85),
}


def moon():
    cx, cy = C + N * 0.02, C
    r_out = N * 0.37
    outer = Image.new("L", (N, N), 0)
    ImageDraw.Draw(outer).ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=255)
    off = (N * 0.17, -N * 0.10)
    r_cut = N * 0.31
    cut = Image.new("L", (N, N), 0)
    ImageDraw.Draw(cut).ellipse([cx + off[0] - r_cut, cy + off[1] - r_cut,
                                 cx + off[0] + r_cut, cy + off[1] + r_cut], fill=255)
    crescent = ImageChops.subtract(outer, cut)
    crescent = crescent.filter(ImageFilter.GaussianBlur(SS * 0.25))

    glow_a = crescent.filter(ImageFilter.MaxFilter(SS * 2 + 1)).filter(ImageFilter.GaussianBlur(SS * 2.6))
    glow_a = glow_a.point(lambda v: int(v * 0.85))
    glow = Image.new("RGBA", (N, N), (190, 215, 255, 0))
    glow.putalpha(glow_a)

    body = radial(cx - r_out * 0.55, cy - r_out * 0.3, r_out * 1.7,
                  [(0.0, "#FFFFFF"), (0.35, "#F4F8FF"), (0.7, "#D9E6FA"), (1.0, "#B9CCEB")])

    img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    img.alpha_composite(glow)
    img.alpha_composite(outline(crescent, int(SS * 0.6), (143, 168, 214)))
    img.alpha_composite(with_mask(body, crescent))

    craters = Image.new("L", (N, N), 0)
    cd = ImageDraw.Draw(craters)
    for (px, py, pr) in [(-0.285, 0.10, 0.03), (-0.20, 0.23, 0.022), (-0.31, -0.10, 0.018)]:
        x, y, r = C + N * px, C + N * py, N * pr
        cd.ellipse([x - r, y - r, x + r, y + r], fill=120)
    craters = ImageChops.multiply(craters.filter(ImageFilter.GaussianBlur(SS * 0.35)), crescent)
    tint = Image.new("RGBA", (N, N), (120, 150, 200, 0))
    tint.putalpha(craters)
    img.alpha_composite(tint)
    return img


def finish(img):
    return img.resize((FINAL, FINAL), Image.LANCZOS)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--apply", action="store_true", help="записать в src/assets/img/ui")
    p.add_argument("--sun", default="v2", help="какое солнце: v2 или вариант цельного (a, b, c)")
    a = p.parse_args()
    out = OUT_UI if a.apply else OUT_TEMP
    suffix = "" if a.apply else "_new"
    out.mkdir(parents=True, exist_ok=True)
    if a.sun == "v2":
        sun_fn = sun_v2
    else:
        sun_fn = lambda: sun_unified(**SUN_VARIANTS[a.sun])
    for name, fn in (("sun", sun_fn), ("moon", moon)):
        small = finish(fn())
        path = out / f"{name}{suffix}.png"
        small.save(path, optimize=True)
        big = small.resize((480, 480), Image.NEAREST)
        bg = Image.new("RGBA", big.size, (40, 55, 80, 255))
        bg.alpha_composite(big)
        bg.save(OUT_TEMP / f"{name}_new_preview.png")
        print(path)
    if not a.apply:
        cell = 320
        shown = ["g", "h", "i"]
        sheet = Image.new("RGBA", (3 * cell, cell), (40, 55, 80, 255))
        for i, k in enumerate(SUN_VARIANTS):
            small = finish(sun_unified(**SUN_VARIANTS[k]))
            small.save(OUT_TEMP / f"sun_{k}.png", optimize=True)
            if k in shown:
                big = small.resize((cell, cell), Image.NEAREST)
                sheet.alpha_composite(big, (shown.index(k) * cell, 0))
        sheet.save(OUT_TEMP / "sun_variants.png")


if __name__ == "__main__":
    main()
