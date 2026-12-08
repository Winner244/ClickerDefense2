"""Выпад мечом из кусков одного кадра: корпус + рука (поворот вокруг плеча) + меч (поворот вокруг кисти, едет с кистью).

Нужны два кадра без фона, совпадающие по корпусу: стойка с мечом и та же стойка без меча (Qwen «убери меч» —
открывает ноги под клинком). Меч = пиксели, которыми они различаются (вне руки). Кадр 0 — сама стойка.

python scripts/sword_lunge_pieces.py --guard src/assets/img/temp/slash3_front_0guard_cut.png \
    --plate src/assets/img/temp/guard_nosword_cut.png \
    --arm 170,420,232,434,262,450,300,462,314,500,320,610,306,660,296,690,238,694,212,640,170,500 \
    --pad 160,320,340,320,340,478,300,468,262,456,236,442,226,330 --clip 120,400,238,440,240,520,120,560 \
    --shoulder 266,430 --grip 262,618 --arm-angles 0,40,70 --sword-angles 0,-35,-52 \
    --scale 0.185 -o src/assets/img/units/villager/act_sword_front.png
Углы — градусы против часовой на экране (рука висит вниз, 90 — горизонтально вправо).
"""
import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter


def nums(s, kind=float):
    return [kind(v) for v in s.split(",")]


def load(path):
    im = Image.open(path).convert("RGBA")
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 40 else v))
    return im


def expand(im, m):
    out = Image.new("RGBA", (im.width + 2 * m, im.height + 2 * m))
    out.paste(im, (m, m))
    return out


def poly_mask(size, pts):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def masked(src, mask):
    out = Image.new("RGBA", src.size)
    out.paste(src, (0, 0), mask)
    return out


def rot_point(x, y, cx, cy, deg):
    """Поворот точки против часовой на экране (ось y вниз)"""
    r = math.radians(deg)
    dx, dy = x - cx, y - cy
    return cx + dx * math.cos(r) + dy * math.sin(r), cy - dx * math.sin(r) + dy * math.cos(r)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--guard", type=Path, required=True)
    p.add_argument("--plate", type=Path, required=True)
    p.add_argument("--arm", required=True, help="многоугольник руки (плечо→кулак)")
    p.add_argument("--pad", required=True, help="многоугольник наплечника — рисуется поверх руки, прячет корень")
    p.add_argument("--clip", help="многоугольник, где поднятой руки быть не может (край плеча вне корпуса)")
    p.add_argument("--keep", help="многоугольник: часть руки у плеча, которая остаётся в корпусе (иначе на её месте дыра)")
    p.add_argument("--shoulder", required=True)
    p.add_argument("--grip", required=True, help="точка рукояти в кулаке")
    p.add_argument("--hand", help="точка кулака, если меч в стойке не в руке (Qwen положил рядом) — меч переносится в кулак")
    p.add_argument("--behind", action="store_true", help="рука и меч за корпусом (вид со спины: рука вытянута вперёд, от камеры)")
    p.add_argument("--guard-behind", action="store_true", help="в стойке меч за корпусом (вид со спины: клинок перед персонажем)")
    p.add_argument("--arm-angles", required=True)
    p.add_argument("--sword-angles", required=True, help="поворот меча (сверх поворота руки)")
    p.add_argument("--arm-scales", help="укорочение руки по длине в каждом кадре (рука идёт к камере/от камеры)")
    p.add_argument("--flip-sword", action="store_true", help="отразить меч по его оси (рукоять→острие): изгиб лезвия в другую сторону")
    p.add_argument("--scale", type=float, default=1.0)
    p.add_argument("-o", "--out", type=Path, required=True)
    p.add_argument("--debug", type=Path)
    a = p.parse_args()

    guard, plate = load(a.guard), load(a.plate)
    # поля вокруг холста: повёрнутый меч выходит за края исходника и обрезался бы
    m = 500
    guard, plate = [expand(im, m) for im in (guard, plate)]
    size = guard.size
    sh = lambda s: [v + m for v in nums(s)]  # noqa: E731 — координаты исходника → холст с полями
    a.arm, a.pad, a.shoulder, a.grip = sh(a.arm), sh(a.pad), sh(a.shoulder), sh(a.grip)
    a.clip = sh(a.clip) if a.clip else None
    a.keep = sh(a.keep) if a.keep else None
    a.hand = sh(a.hand) if a.hand else a.grip
    arm_m = poly_mask(size, a.arm)
    # меч: заметная разница стойки и подложки вне руки
    diff = np.array(ImageChops.difference(guard, plate).convert("L"))
    ga = np.array(guard.getchannel("A"))
    sword_np = ((diff > 40) & (ga > 0)).astype(np.uint8) * 255
    sword_m = Image.fromarray(sword_np).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    sword_m = ImageChops.subtract(sword_m, arm_m)
    # меч целиком — самый большой связный кусок разницы (без шума по корпусу)
    from scipy import ndimage
    lab, n = ndimage.label(np.array(sword_m) > 0)
    if n:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        # самый большой кусок и крупные части, отрезанные кулаком (рукоять с навершием)
        keep = [i + 1 for i, v in enumerate(sizes) if v >= max(sizes) * 0.04]
        sword_m = Image.fromarray((np.isin(lab, keep) * 255).astype(np.uint8))
    sword = masked(guard, sword_m)
    if a.flip_sword:
        gx0, gy0 = a.grip
        ys, xs = np.nonzero(np.array(sword_m))
        far = np.argmax((xs - gx0) ** 2 + (ys - gy0) ** 2)
        ux, uy = xs[far] - gx0, ys[far] - gy0
        n_ = math.hypot(ux, uy)
        ux, uy = ux / n_, uy / n_
        r00, r01, r11 = ux * ux - uy * uy, 2 * ux * uy, uy * uy - ux * ux
        sword = sword.transform(size, Image.AFFINE, (r00, r01, gx0 - r00 * gx0 - r01 * gy0,
                                                     r01, r11, gy0 - r01 * gx0 - r11 * gy0), Image.BICUBIC)
    arm = masked(guard, arm_m)
    body = plate.copy()
    hole = ImageChops.subtract(arm_m, poly_mask(size, a.keep)) if a.keep else arm_m
    body.paste((0, 0, 0, 0), (0, 0), hole)  # висящей руки нет — она поднята
    pad = masked(plate, poly_mask(size, a.pad))

    sx, sy = a.shoulder
    gx, gy = a.grip
    kx, ky = a.hand
    frames = []
    scales = nums(a.arm_scales) if a.arm_scales else [1.0] * len(nums(a.arm_angles))
    for i, (aa, sa, k) in enumerate(zip(nums(a.arm_angles), nums(a.sword_angles), scales)):
        if i == 0 and aa == 0 and sa == 0 and k == 1 and a.hand == a.grip and not a.flip_sword:
            frames.append(guard)
            continue
        # укорочение руки вдоль висящей руки (вертикаль) от плеча
        hx, hy = rot_point(kx, sy + (ky - sy) * k, sx, sy, aa)
        sw = sword.rotate(aa + sa, resample=Image.BICUBIC, center=(gx, gy),
                          translate=(hx - gx, hy - gy))
        if i == 0:  # низ видимой части меча (за корпусом — без закрытого корпусом)
            vis = sw.getchannel("A")
            if a.guard_behind:
                vis = ImageChops.subtract(vis, body.getchannel("A"))
            sword0_bottom = vis.point(lambda v: 255 if v > 60 else 0).getbbox()[3]
        ka = arm if k == 1 else arm.transform(size, Image.AFFINE, (1, 0, 0, 0, 1 / k, sy - sy / k), Image.BICUBIC)
        ra = ka.rotate(aa, resample=Image.BICUBIC, center=(sx, sy))
        if a.clip and i > 0:
            ra.paste((0, 0, 0, 0), (0, 0), poly_mask(size, a.clip))
        if a.behind and i > 0:
            if a.clip:  # за корпусом: рукоять/навершие не должны торчать сбоку
                sw.paste((0, 0, 0, 0), (0, 0), poly_mask(size, a.clip))
            f = Image.new("RGBA", size)
            f.alpha_composite(sw)
            f.alpha_composite(ra)
            f.alpha_composite(body)
        elif a.guard_behind and i == 0:
            f = Image.new("RGBA", size)
            f.alpha_composite(sw)
            f.alpha_composite(body)
            f.alpha_composite(ra)
            f.alpha_composite(pad)
        else:
            f = body.copy()
            f.alpha_composite(sw)
            f.alpha_composite(ra)
            f.alpha_composite(pad)
        frames.append(f)

    boxes = [f.getbbox() for f in frames]
    l, t = min(b[0] for b in boxes), min(b[1] for b in boxes)
    r, b = max(b[2] for b in boxes), max(b[3] for b in boxes)
    al = np.array(plate.getchannel("A"))
    rows = np.where(al.max(1) > 128)[0]
    cols = np.where(al[rows[-1] - 40:rows[-1]].max(0) > 128)[0]
    feet = (cols.min() + cols.max()) / 2  # житель рисуется центром ячейки в точке ног
    half = max(feet - l, r - feet)
    l, r = int(feet - half), int(math.ceil(feet + half))
    if a.debug:
        dbg = Image.new("RGBA", ((r - l) * len(frames), b - t), (90, 110, 80, 255))
        for i, f in enumerate(frames):
            dbg.alpha_composite(f.crop((l, t, r, b)), (i * (r - l), 0))
        dbg.save(a.debug)
    cw, ch = round((r - l) * a.scale), round((b - t) * a.scale)
    out = Image.new("RGBA", (cw * len(frames), ch))
    for i, f in enumerate(frames):
        out.paste(f.crop((l, t, r, b)).resize((cw, ch), Image.LANCZOS), (i * cw, 0))
    out.save(a.out, optimize=True)
    # клинок ниже ног: низ ячейки не на ногах — отступ вписать в Villager.FOOT_PAD для этого листа
    foot_pad = round((b - (rows[-1] + 1)) * a.scale)
    print(a.out, out.size, "cell", (cw, ch), "отступ под ногами", foot_pad)
    if "sword0_bottom" in locals():
        print("низ меча в стойке выше ног на", round((rows[-1] + 1 - sword0_bottom) * a.scale), "px в игре")


if __name__ == "__main__":
    main()
