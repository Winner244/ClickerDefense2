"""Лист анимации действия жителя (рубка, сбор, лук, гибель...) из кадров Qwen.

Каждый кадр: вырезка фона BiRefNet (кэш <имя>_cut.png рядом), общий масштаб --scale (житель: 0.178 от исходников 1024),
выравнивание по ногам: низ кадра — земля, по X — центр опорных стоп (нижние --feet доли фигуры).
Ячейка одинаковая для всех кадров и симметрична относительно ног — в игре ноги стоят на footX, фигура не прыгает
от того, что топор/лук/рука выходят за туловище.
  python scripts/action_sheet.py -o src/assets/img/units/villager/act_chop.png temp/act_chop_a.png temp/act_chop_b.png
--anchor-x <px> — для кадров, где ноги не внизу (лежит): центр по X берётся по всей фигуре.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_sheet  # noqa: E402


def load_cut(path, host):
    cut = path.with_name(path.stem + "_cut.png")
    if cut.exists():
        img = Image.open(cut).convert("RGBA")
    else:
        img = make_sheet.cut(host, path)
        img.save(cut)
    img.putalpha(img.getchannel("A").point(lambda v: 0 if v < 40 else v))
    return img


def largest_only(img):
    """Оставить только самую крупную связную область (Qwen иногда дорисовывает отдельные предметы — доску, куст)."""
    from scipy import ndimage
    a = np.array(img.getchannel("A"))
    labels, n = ndimage.label(a > 40)
    if n <= 1:
        return img
    sizes = ndimage.sum(np.ones_like(a), labels, range(1, n + 1))
    keep = ndimage.binary_dilation(labels == 1 + int(np.argmax(sizes)), iterations=2)
    out = img.copy()
    out.putalpha(Image.fromarray((a * keep).astype(np.uint8)))
    return out


def feet_x(img, feet, whole):
    a = np.array(img.getchannel("A")) > 100
    rows = np.where(a.any(1))[0]
    top, bot = rows[0], rows[-1]
    if whole:
        ys, xs = np.where(a)
        return xs.mean()
    y0 = int(bot - (bot - top) * feet)
    ys, xs = np.where(a[y0:bot + 1])
    return (xs.min() + xs.max()) / 2


def main():
    p = argparse.ArgumentParser()
    p.add_argument("frames", nargs="+", type=Path)
    p.add_argument("-o", "--out", type=Path, required=True)
    p.add_argument("--scale", type=float, default=0.178)
    p.add_argument("--feet", type=float, default=0.12, help="доля высоты фигуры снизу, по которой ищется центр стоп")
    p.add_argument("--whole", type=str, default="", help="номера кадров (через запятую, с 0), где центр — по всей фигуре (лежит)")
    p.add_argument("--fix", type=str, default="", help="поправка масштаба по кадрам через запятую (Qwen рисует фигуру то крупнее, то мельче; подгонять по капюшону)")
    p.add_argument("--largest", action="store_true", help="убрать отдельные предметы, оставить самую крупную область (фигуру)")
    p.add_argument("--host", default="http://127.0.0.1:8188")
    a = p.parse_args()
    whole = {int(x) for x in a.whole.split(",") if x != ""}
    fix = [float(x) for x in a.fix.split(",")] if a.fix else [1.0] * len(a.frames)

    items = []
    for i, f in enumerate(a.frames):
        img = load_cut(f, a.host)
        if a.largest:
            img = largest_only(img)
        box = img.getbbox()
        img = img.crop(box)
        k = a.scale * fix[i]
        img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
        fx = feet_x(img, a.feet, i in whole)
        items.append((img, fx))
    half = max(max(fx, im.width - fx) for im, fx in items)
    cw = int(np.ceil(half * 2)) + 2
    ch = max(im.height for im, _ in items)
    sheet = Image.new("RGBA", (cw * len(items), ch), (0, 0, 0, 0))
    for i, (im, fx) in enumerate(items):
        sheet.alpha_composite(im, (int(round(cw * i + cw / 2 - fx)), ch - im.height))
    a.out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(a.out, optimize=True)
    print(a.out, sheet.size, "cell", (cw, ch))


if __name__ == "__main__":
    main()
