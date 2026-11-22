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


def register_shift(ref, img, r=30):
    """Сдвиг кадра img (dx, dy), при котором его силуэт лучше всего совпадает с ref (ноги внизу на одной линии)."""
    ra = np.array(ref.getchannel("A")) > 100
    ia = np.array(img.getchannel("A")) > 100
    H = max(ra.shape[0], ia.shape[0]) + 2 * r
    W = max(ra.shape[1], ia.shape[1]) + 2 * r
    base = np.zeros((H, W), bool)
    base[H - r - ra.shape[0]:H - r, r:r + ra.shape[1]] = ra
    best = (-1, 0, 0)
    for dy in range(-r // 3, r // 3 + 1):
        for dx in range(-r, r + 1):
            canvas = np.zeros((H, W), bool)
            y0 = H - r - ia.shape[0] + dy
            x0 = r + dx
            if y0 < 0 or x0 < 0 or y0 + ia.shape[0] > H or x0 + ia.shape[1] > W:
                continue
            canvas[y0:y0 + ia.shape[0], x0:x0 + ia.shape[1]] = ia
            iou = (canvas & base).sum() / max(1, (canvas | base).sum())
            if iou > best[0]:
                best = (iou, dx, dy)
    return best[1], best[2]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("frames", nargs="+", type=Path)
    p.add_argument("-o", "--out", type=Path, required=True)
    p.add_argument("--scale", type=float, default=0.178)
    p.add_argument("--feet", type=float, default=0.12, help="доля высоты фигуры снизу, по которой ищется центр стоп")
    p.add_argument("--whole", type=str, default="", help="номера кадров (через запятую, с 0), где центр — по всей фигуре (лежит)")
    p.add_argument("--fix", type=str, default="", help="поправка масштаба по кадрам через запятую (Qwen рисует фигуру то крупнее, то мельче; подгонять по капюшону)")
    p.add_argument("--register", action="store_true", help="выравнивать кадры по совпадению силуэта с первым кадром (тело не прыгает), а не по стопам")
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
    if a.register:
        # первый кадр — по стопам, остальные — сдвиг по силуэту относительно первого (нижние края на одной линии + dy)
        ref, rfx = items[0]
        reg = [(ref, rfx, 0)]
        for im, fx in items[1:]:
            dx, dy = register_shift(ref, im)
            reg.append((im, rfx - dx, dy))
        items = [(im, fx) for im, fx, _ in reg]
        dys = [dy for _, _, dy in reg]
    else:
        dys = [0] * len(items)
    half = max(max(fx, im.width - fx) for im, fx in items)
    cw = int(np.ceil(half * 2)) + 2
    pad = max([0] + [-d for d in dys])
    ch = max(im.height + max(0, d) for (im, _), d in zip(items, dys)) + pad
    sheet = Image.new("RGBA", (cw * len(items), ch), (0, 0, 0, 0))
    for i, ((im, fx), dy) in enumerate(zip(items, dys)):
        sheet.alpha_composite(im, (int(round(cw * i + cw / 2 - fx)), ch - pad - im.height + dy if dy <= 0 else ch - im.height - pad + dy))
    a.out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(a.out, optimize=True)
    print(a.out, sheet.size, "cell", (cw, ch))


if __name__ == "__main__":
    main()
