"""Выпад мечом из одного кадра: рука с мечом вырезается куском и поворачивается вокруг плеча.

Корпус, камера, рука и меч во всех кадрах одни и те же (Qwen при перегенерации менял руку и размер меча).
Рука рисуется за корпусом: плечо прячется под капюшон, щели у корня не видно.

python scripts/sword_lunge_cutout.py src/assets/img/temp/top2_full_cut.png --arm 527,255,1010,230,1010,432,530,432,518,345,521,320,525,290 \
    --pivot 514,316 --angles 62,30,0 --scale 0.185 -o src/assets/img/units/villager/act_sword_front.png
(исходник top2_full — кадр Qwen «рука с мечом вытянута вправо», без фона)
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


def nums(s, kind=float):
    return [kind(v) for v in s.split(",")]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("src", type=Path, help="кадр без фона (рука вытянута вбок)")
    p.add_argument("--arm", required=True, help="многоугольник руки с мечом x1,y1,x2,y2,... (пиксели исходника)")
    p.add_argument("--pivot", required=True, help="плечо x,y — центр поворота")
    p.add_argument("--angles", required=True, help="углы кадров, градусы по часовой (вниз), 0 — как в исходнике")
    p.add_argument("--scale", type=float, default=1.0)
    p.add_argument("-o", "--out", type=Path, required=True)
    p.add_argument("--debug", type=Path, help="кадры крупно, для проверки")
    a = p.parse_args()

    src = Image.open(a.src).convert("RGBA")
    src.putalpha(src.getchannel("A").point(lambda v: 0 if v < 40 else v))
    mask = Image.new("L", src.size, 0)
    ImageDraw.Draw(mask).polygon(nums(a.arm), fill=255)
    arm = Image.new("RGBA", src.size)
    arm.paste(src, (0, 0), mask)
    body = src.copy()
    body.paste((0, 0, 0, 0), (0, 0), mask)

    px, py = nums(a.pivot)
    frames = []
    for ang in nums(a.angles):
        # PIL rotate — против часовой; поворот руки вниз (по часовой на экране) = отрицательный угол
        rot = arm.rotate(-ang, resample=Image.BICUBIC, center=(px, py))
        f = Image.new("RGBA", src.size)
        f.alpha_composite(rot)
        f.alpha_composite(body)
        frames.append(f)

    # общая рамка по всем кадрам, ноги (низ) на месте, корпус не двигается
    boxes = [f.getbbox() for f in frames]
    l, t = min(b[0] for b in boxes), min(b[1] for b in boxes)
    r, b = max(b[2] for b in boxes), max(b[3] for b in boxes)
    # ячейка симметрична относительно ног: житель рисуется центром кадра в точке ног
    al = np.array(body.getchannel("A"))
    rows = np.where(al.max(1) > 128)[0]
    cols = np.where(al[rows[-1] - 40:rows[-1]].max(0) > 128)[0]
    feet = (cols.min() + cols.max()) / 2
    half = max(feet - l, r - feet)
    l, r = int(feet - half), int(np.ceil(feet + half))
    if a.debug:
        sheet = Image.new("RGBA", ((r - l) * len(frames), b - t), (90, 110, 80, 255))
        for i, f in enumerate(frames):
            sheet.alpha_composite(f.crop((l, t, r, b)), (i * (r - l), 0))
        sheet.save(a.debug)
    cw = round((r - l) * a.scale)
    ch = round((b - t) * a.scale)
    out = Image.new("RGBA", (cw * len(frames), ch))
    for i, f in enumerate(frames):
        out.paste(f.crop((l, t, r, b)).resize((cw, ch), Image.LANCZOS), (i * cw, 0))
    out.save(a.out, optimize=True)
    print(a.out, out.size, "cell", (cw, ch))


if __name__ == "__main__":
    main()
