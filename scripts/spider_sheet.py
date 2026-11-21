"""Сборка листов ходьбы паука из дыма (кадры scripts/spider_warp.py) в игровой размер.

Все ракурсы — в одну общую ячейку (игра рисует кадр высотой объекта; узкий кадр растянулся бы по ширине).
Каждый ракурс масштабируется к одной площади фигуры (--area, корень из площади непрозрачного в px игры),
центр масс фигуры ставится в центр ячейки — при смене направления паук не прыгает.
Кадры уменьшаются по одному и склеиваются в ряд, PNG-палитра 256 цветов с optimize=True.

  python scripts/spider_sheet.py --area 90 -o src/assets/img/monsters/smokespider
"""
import argparse
import glob
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

TEMP = Path(__file__).resolve().parent.parent / "src" / "assets" / "img" / "temp"
VIEWS = ["left", "frontleft", "front", "backleft", "back"]


def frames_of(prefix):
    files = glob.glob(str(TEMP / f"{prefix}_f[0-9]*.png"))
    files.sort(key=lambda f: int(Path(f).stem.rsplit("_f", 1)[1]))
    return [Image.open(f).convert("RGBA") for f in files]


def box_of(prefix):
    b = json.loads((TEMP / f"{prefix}_box.json").read_text(encoding="utf-8"))
    return b["left"], b["top"]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--prefix", default="smokespider")
    p.add_argument("--area", type=float, default=90, help="корень из площади фигуры в игре, px")
    p.add_argument("--kinds", default="walk,idle", help="анимации: walk — <prefix>_<view>_f*, idle — <prefix>_<view>_idle_f*")
    p.add_argument("-o", "--out", type=Path, required=True)
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    kinds = a.kinds.split(",")

    # масштаб и центр масс (в координатах исходника) — по первому кадру ходьбы; у всех анимаций ракурса общие
    views = {}
    for v in VIEWS:
        f0 = frames_of(f"{a.prefix}_{v}")[0]
        bx, by = box_of(f"{a.prefix}_{v}")
        alpha = np.array(f0.getchannel("A")) > 128
        s = a.area / math.sqrt(alpha.sum())
        ys, xs = np.nonzero(alpha)
        views[v] = (s, xs.mean() + bx, ys.mean() + by)

    def suffix(kind):
        return "" if kind == "walk" else "_" + kind

    # ячейка: вмещает все кадры всех анимаций, центр масс — в центре
    half_w = half_h = 0.0
    for v, (s, cx, cy) in views.items():
        for kind in kinds:
            pre = f"{a.prefix}_{v}{suffix(kind)}"
            f = frames_of(pre)[0]
            bx, by = box_of(pre)
            half_w = max(half_w, (cx - bx) * s, (bx + f.width - cx) * s)
            half_h = max(half_h, (cy - by) * s, (by + f.height - cy) * s)
    cw, ch = int(math.ceil(half_w * 2)) + 2, int(math.ceil(half_h * 2)) + 2
    print("cell:", cw, "x", ch)
    for v, (s, cx, cy) in views.items():
        for kind in kinds:
            pre = f"{a.prefix}_{v}{suffix(kind)}"
            fr = frames_of(pre)
            bx, by = box_of(pre)
            size = (max(1, round(fr[0].width * s)), max(1, round(fr[0].height * s)))
            ox, oy = round(cw / 2 - (cx - bx) * s), round(ch / 2 - (cy - by) * s)
            sheet = Image.new("RGBA", (cw * len(fr), ch), (0, 0, 0, 0))
            for i, f in enumerate(fr):
                cell = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
                cell.alpha_composite(f.resize(size, Image.LANCZOS), (ox, oy))
                sheet.alpha_composite(cell, (i * cw, 0))
            path = a.out / f"{kind}_{v}.png"
            # почти монохромный дым: палитра 256 цветов (красные глаза сохраняются) — лист в ~5 раз легче
            sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(path, optimize=True)
            print(kind, v, "scale", round(s, 4), "frames", len(fr), "->", path, f"{path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
