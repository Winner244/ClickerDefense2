"""
Сборка картинок частокола из одного кола (прозрачный PNG, кол стоит вертикально).

    python scripts/make_palisade.py <кол.png> [--stake-h 130] [--stake-w 24]

Результат: src/assets/img/buildings/palisade/palisade_h.png (стена поперёк экрана, 176 px в ширину)
и palisade_v.png (стена вдоль экрана: колья уходят вверх, основание 1x4 клетки).
Колья немного разной высоты и оттенка, ряд стянут двумя жердями (поперёк) — чтобы стена не выглядела штампом.
"""
import argparse
import os
import random

from PIL import Image, ImageEnhance, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'assets', 'img', 'buildings', 'palisade')
CELL = 40


def prep_stake(im, sharpen):
    """Только самый крупный объект картинки (Qwen/SDXL дорисовывают рядом поленья), по желанию — заострённая верхушка"""
    import numpy as np
    from scipy import ndimage
    a = np.array(im.getchannel('A')) > 20
    lab, n = ndimage.label(a)
    if n > 1:
        sizes = ndimage.sum(a, lab, range(1, n + 1))
        keep = lab == (1 + int(np.argmax(sizes)))
        alpha = np.array(im.getchannel('A'))
        alpha[~keep] = 0
        im.putalpha(Image.fromarray(alpha))
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox())
    if sharpen:
        from PIL import ImageChops
        w, h = im.size
        tip = int(w * 1.3)
        mask = Image.new('L', (w, h), 0)
        ImageDraw.Draw(mask).polygon([(0, tip), (w * 0.5, 0), (w, tip), (w, h), (0, h)], fill=255)
        im.putalpha(ImageChops.multiply(im.getchannel('A'), mask))
        face = Image.new('L', (w, h), 0)
        ImageDraw.Draw(face).polygon([(0, tip), (w * 0.5, 0), (w * 0.45, tip * 1.1)], fill=255)
        light = ImageEnhance.Brightness(im.convert('RGB')).enhance(1.35)
        rgb = Image.composite(light, im.convert('RGB'), face)
        rgb.putalpha(im.getchannel('A'))
        im = rgb
    return im


def load_stake(path, stake_h, stake_w, sharpen=False):
    im = prep_stake(Image.open(path).convert('RGBA'), sharpen)
    im = im.resize((stake_w, stake_h), Image.LANCZOS)
    # тон как у смотровой вышки (средний цвет ~ 88, 69, 52): приглушаем рыжину и затемняем
    rgb = ImageEnhance.Color(im.convert('RGB')).enhance(0.62)
    rgb = ImageEnhance.Brightness(rgb).enhance(0.74)
    rgb.putalpha(im.getchannel('A'))
    return rgb


def variant(stake, rnd):
    """Кол чуть другой высоты и яркости"""
    k = rnd.uniform(0.9, 1.04)
    s = stake.resize((stake.width, max(1, round(stake.height * k))), Image.LANCZOS)
    rgb = ImageEnhance.Brightness(s.convert('RGB')).enhance(rnd.uniform(0.88, 1.08))
    rgb.putalpha(s.getchannel('A'))
    return rgb


def rail(draw, x0, y0, x1, y1, w):
    """Поперечная жердь: тёмный контур, светлая середина"""
    draw.line([(x0, y0), (x1, y1)], fill=(58, 38, 22, 255), width=w + 2)
    draw.line([(x0, y0), (x1, y1)], fill=(122, 86, 52, 255), width=w)
    draw.line([(x0, y0 - w // 3), (x1, y1 - w // 3)], fill=(150, 110, 70, 255), width=max(1, w // 3))


def make_h(stake, width, rnd, rails=True):
    n = 8
    step = (width - stake.width) / (n - 1)
    h = stake.height + 10
    out = Image.new('RGBA', (width, h))
    base = h - 4  # низ кольев
    stakes = [variant(stake, rnd) for _ in range(n)]
    for i, s in enumerate(stakes):
        out.alpha_composite(s, (round(i * step), base - s.height + rnd.randint(0, 3)))
    d = ImageDraw.Draw(out)
    for frac in ((0.38, 0.72) if rails else ()):
        y = round(base - stake.height * (1 - frac))
        rail(d, 2, y, width - 2, y, 6)
    return out


def make_v(stake, width, length, rnd, rails=True):
    n = 7
    step = length / n
    h = round(length + stake.height + 6)
    out = Image.new('RGBA', (width, h))
    x = (width - stake.width) // 2
    # от дальнего (верх экрана) к ближнему: ближние колья перекрывают дальние
    tops = []
    for i in range(n):
        s = variant(stake, rnd)
        base = round(h - 4 - (n - 1 - i) * step)
        tops.append(base - s.height)
        # дальние колья темнее (в тени ближних), под каждым — тень на предыдущем
        k = 0.8 + 0.2 * i / (n - 1)
        rgb = ImageEnhance.Brightness(s.convert('RGB')).enhance(k)
        rgb.putalpha(s.getchannel('A'))
        sx = x + rnd.randint(-1, 1)
        shadow = Image.new('RGBA', s.size, (20, 12, 6, 0))
        shadow.putalpha(s.getchannel('A').point(lambda v: v * 90 // 255))
        out.alpha_composite(shadow, (sx, base - s.height - 4))
        out.alpha_composite(rgb, (sx, base - s.height))
    # жерди вдоль стены: видны сбоку на кольях
    d = ImageDraw.Draw(out)
    for frac in ((0.38, 0.72) if rails else ()):
        y0 = round(h - 4 - (n - 1) * step - stake.height * (1 - frac))
        y1 = round(h - 4 - stake.height * (1 - frac))
        rail(d, x + stake.width - 3, y0, x + stake.width - 3, y1, 4)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stake')
    ap.add_argument('--stake-h', type=int, default=130)
    ap.add_argument('--stake-w', type=int, default=24)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--out', default=OUT, help='папка (для вариантов на выбор — src/assets/img/temp)')
    ap.add_argument('--sharpen', action='store_true', help='заострить верхушку кола (если на картинке он тупой)')
    ap.add_argument('--no-rails', action='store_true', help='без поперечных жердей')
    ap.add_argument('--suffix', default='', help='добавка к имени файлов: palisade_h<suffix>.png')
    a = ap.parse_args()
    stake = load_stake(a.stake, a.stake_h, a.stake_w, a.sharpen)
    os.makedirs(a.out, exist_ok=True)
    h = make_h(stake, 176, random.Random(a.seed), not a.no_rails)
    h.save(os.path.join(a.out, f'palisade_h{a.suffix}.png'), optimize=True)
    v = make_v(stake, 62, CELL * 4 - 10, random.Random(a.seed + 1), not a.no_rails)
    v.save(os.path.join(a.out, f'palisade_v{a.suffix}.png'), optimize=True)
    print('palisade_h', h.size, 'palisade_v', v.size)


if __name__ == '__main__':
    main()
