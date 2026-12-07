"""Картинка строения в игру: белый фон -> прозрачный (заливка от краёв), обрезка по содержимому,
уменьшение до ширины отображения (displayWidth), PNG optimize.

python scripts/make_building.py <исходник.png> -o src/assets/img/buildings/<...>.png --width 340
"""
import argparse
from collections import deque

from PIL import Image, ImageChops, ImageFilter


def white_to_alpha(im: Image.Image, thr: int) -> Image.Image:
    """Почти белые пиксели, связанные с краем картинки, — прозрачные (белое внутри объекта остаётся)."""
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    bg = bytearray(w * h)

    def is_white(x, y):
        r, g, b, a = px[x, y]
        return a < 16 or (r >= thr and g >= thr and b >= thr)

    q = deque()
    for x in range(w):
        q.append((x, 0)); q.append((x, h - 1))
    for y in range(h):
        q.append((0, y)); q.append((w - 1, y))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if bg[i] or not is_white(x, y):
            continue
        bg[i] = 1
        if x > 0: q.append((x - 1, y))
        if x < w - 1: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y < h - 1: q.append((x, y + 1))
    mask = Image.frombytes("L", (w, h), bytes(0 if v else 255 for v in bg))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))  # убрать белую кайму
    a = ImageChops.multiply(im.getchannel("A"), mask)
    im.putalpha(a)
    return im


def main():
    p = argparse.ArgumentParser()
    p.add_argument("src")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--width", type=int, required=True, help="ширина картинки на карте (displayWidth)")
    p.add_argument("--thr", type=int, default=235, help="порог «белого» фона")
    a = p.parse_args()
    im = white_to_alpha(Image.open(a.src), a.thr)
    im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox())
    h = round(im.height * a.width / im.width)
    im = im.resize((a.width, h), Image.LANCZOS)
    im.save(a.out, optimize=True)
    print(f"{a.out}: {im.width}x{im.height}")


if __name__ == "__main__":
    main()
