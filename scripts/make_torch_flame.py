"""Факел: статичная основа + спрайт-лист огня: разные по высоте, наклону и изгибу кадры (в игре идут в случайном порядке).
python scripts/make_torch_flame.py <исходник.png> --split <y среза в px исходника> --height <высота в игре>
"""
import argparse, math, os
import numpy as np
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument('src')
p.add_argument('--split', type=int, required=True, help='строка исходника (после обрезки по альфе), выше — огонь')
p.add_argument('--height', type=int, default=180)
p.add_argument('--frames', type=int, default=16)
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

MX, MY = 44, 90  # поля под наклон и вытягивание (px исходника)
frames = []
yy, xx = np.mgrid[0:fh + MY, 0:W + 2 * MX].astype(np.float32)
rng = np.random.default_rng(7)


def spread(lo, hi):
    """Значения равномерно по диапазону в случайном порядке: кадры сильно отличаются друг от друга"""
    return rng.permutation(np.linspace(lo, hi, a.frames))


STRETCH = spread(0.78, 1.32)   # высота пламени: от низкого и пышного до длинного языка
LEAN = spread(-1, 1) * 16      # наклон кончика влево/вправо
CURL = spread(-1, 1) * 11      # загиб самого кончика
WAVE = rng.uniform(2, 8, a.frames)
WAVE_PHASE = rng.uniform(0, 2 * math.pi, a.frames)
BRIGHT = rng.uniform(0.94, 1.1, a.frames)
for k in range(a.frames):
    sy = STRETCH[k]
    sx = 1 + (1.06 - sy) * 0.35        # низкое пламя шире, высокое уже
    # координата в огне: низ огня (fh) неподвижен
    oy = (yy - MY)                      # 0..fh+.. в кадре
    fy = fh - (fh - oy) / sy            # обратное вытягивание вокруг низа
    h = np.clip((fh - fy) / fh, 0, 1)   # 0 у основания, 1 у кончика
    sway = (LEAN[k] * h ** 1.5 + CURL[k] * h ** 3
            + WAVE[k] * np.sin(fy * 0.035 + WAVE_PHASE[k]) * h)
    cx = W / 2
    fx = cx + (xx - MX - cx - sway) / sx
    xi = np.clip(fx, 0, W - 1.001); yi = np.clip(fy, 0, fh - 1.001)
    x0 = xi.astype(int); y0 = yi.astype(int); dx = xi - x0; dy = yi - y0
    def g(yv, xv): return flame[yv, xv]
    out = (g(y0, x0) * ((1 - dx) * (1 - dy))[..., None] + g(y0, x0 + 1) * (dx * (1 - dy))[..., None]
           + g(y0 + 1, x0) * ((1 - dx) * dy)[..., None] + g(y0 + 1, x0 + 1) * (dx * dy)[..., None])
    inside = (fx >= 0) & (fx <= W - 1) & (fy >= 0) & (fy <= fh - 1)
    out[~inside] = 0
    b = BRIGHT[k]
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
