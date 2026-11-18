"""Превращает картинку «белый силуэт на чёрном фоне» в PNG-силуэт с прозрачным фоном.

  python scripts/silhouette.py <папка_с_исходниками> <папка_результата> [--size 128] [--color fbf6ea]
"""
import argparse, glob, os
from PIL import Image, ImageOps

p = argparse.ArgumentParser()
p.add_argument('src'); p.add_argument('dst')
p.add_argument('--size', type=int, default=128)
p.add_argument('--color', default='fbf6ea')
p.add_argument('--low', type=int, default=60, help='яркость, ниже которой — полностью прозрачно')
p.add_argument('--high', type=int, default=190, help='яркость, выше которой — полностью непрозрачно')
a = p.parse_args()
os.makedirs(a.dst, exist_ok=True)
rgb = tuple(int(a.color[i:i+2], 16) for i in (0, 2, 4))

for f in sorted(glob.glob(os.path.join(a.src, '*.png'))):
    lum = Image.open(f).convert('L')
    # если фон светлый (силуэт тёмный на белом) — инвертируем
    w0, h0 = lum.size
    border = [lum.getpixel((x, y)) for x in range(0, w0, 8) for y in (0, h0 - 1)] +              [lum.getpixel((x, y)) for y in range(0, h0, 8) for x in (0, w0 - 1)]
    if sum(border) / len(border) > 128:
        lum = ImageOps.invert(lum)
    alpha = lum.point(lambda v: 0 if v <= a.low else 255 if v >= a.high else int((v - a.low) * 255 / (a.high - a.low)))
    bbox = alpha.point(lambda v: 255 if v > 20 else 0).getbbox()
    if not bbox:
        continue
    alpha = alpha.crop(bbox)
    w, h = alpha.size; s = max(w, h)
    sq = Image.new('L', (s, s), 0); sq.paste(alpha, ((s - w) // 2, (s - h) // 2))
    sq = sq.resize((a.size, a.size), Image.LANCZOS)
    out = Image.new('RGBA', sq.size, rgb + (0,)); out.putalpha(sq)
    out.save(os.path.join(a.dst, os.path.basename(f)), optimize=True)
    print(os.path.join(a.dst, os.path.basename(f)))
