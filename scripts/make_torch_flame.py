"""Факел: статичная основа + спрайт-лист анимированного огня (покачивание и вытягивание пламени).
python scripts/make_torch_flame.py <исходник.png> --split <y среза в px исходника> --height <высота в игре>
"""
import argparse, math, os
import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('--split', type=int, required=True, help='строка исходника (после обрезки по альфе), выше — огонь')
p.add_argument('--height', type=int, default=180)
p.add_argument('--frames', type=int, default=8)
p.add_argument('--out', default='src/assets/img/buildings/torch')
a = p.parse_args()

im = Image.open(a.src).convert('RGBA')
im = im.crop(im.split()[3].getbbox())
W, H = im.size
scale = a.height / H
S = a.split
OVER = 14  # огонь заходит на основу (чаша), низ огня совпадает с исходником

src = np.array(im).astype(np.float32)
flame = src[:S + OVER].copy()
fh = flame.shape[0]
# основа: только ниже среза
base = src.copy()
base[:S] = 0

MX, MY = 24, 40  # поля под покачивание и вытягивание (px исходника)
frames = []
yy, xx = np.mgrid[0:fh + MY, 0:W + 2 * MX].astype(np.float32)
for k in range(a.frames):
    t = 2 * math.pi * k / a.frames
    sy = 1 + 0.09 * math.sin(t) + 0.04 * math.sin(2 * t + 1.3)   # вытягивание вверх
    sx = 1 - 0.05 * math.sin(t + 0.4)
    # координата в огне: низ огня (fh) неподвижен
    oy = (yy - MY)                      # 0..fh+.. в кадре
    fy = fh - (fh - oy) / sy            # обратное вытягивание вокруг низа
    h = np.clip((fh - fy) / fh, 0, 1)   # 0 у основания, 1 у кончика
    sway = (10 * np.sin(t + fy * 0.025) + 5 * np.sin(2 * t + fy * 0.06 + 0.7)) * h ** 1.4
    cx = W / 2
    fx = cx + (xx - MX - cx - sway) / sx
    xi = np.clip(fx, 0, W - 1.001); yi = np.clip(fy, 0, fh - 1.001)
    x0 = xi.astype(int); y0 = yi.astype(int); dx = xi - x0; dy = yi - y0
    def g(yv, xv): return flame[yv, xv]
    out = (g(y0, x0) * ((1 - dx) * (1 - dy))[..., None] + g(y0, x0 + 1) * (dx * (1 - dy))[..., None]
           + g(y0 + 1, x0) * ((1 - dx) * dy)[..., None] + g(y0 + 1, x0 + 1) * (dx * dy)[..., None])
    inside = (fx >= 0) & (fx <= W - 1) & (fy >= 0) & (fy <= fh - 1)
    out[~inside] = 0
    # лёгкое мерцание яркости
    b = 1 + 0.06 * math.sin(3 * t + 0.5)
    out[..., :3] = np.clip(out[..., :3] * b, 0, 255)
    frames.append(Image.fromarray(out.astype(np.uint8), 'RGBA'))

# уменьшение покадрово одним масштабом
fw = round((W + 2 * MX) * scale); fhh = round((fh + MY) * scale)
sheet = Image.new('RGBA', (fw * a.frames, fhh))
for i, f in enumerate(frames):
    sheet.paste(f.resize((fw, fhh), Image.LANCZOS), (i * fw, 0))
os.makedirs(a.out, exist_ok=True)
sheet.save(os.path.join(a.out, 'torch_flame.png'), optimize=True)

bw, bh = round(W * scale), a.height
bimg = Image.fromarray(base.astype(np.uint8), 'RGBA').resize((bw, bh), Image.LANCZOS)
bimg.save(os.path.join(a.out, 'torch_base.png'), optimize=True)
icon = Image.fromarray(src.astype(np.uint8), 'RGBA').resize((bw, bh), Image.LANCZOS)
icon.save(os.path.join(a.out, 'torch.png'), optimize=True)
# параметры для кода: левый верх огня относительно левого верха основы (px игры)
print('base', bw, bh, 'flame frame', fw, fhh, 'frames', a.frames)
print('flame offset x', round(-MX * scale, 2), 'y', round(-MY * scale, 2))
