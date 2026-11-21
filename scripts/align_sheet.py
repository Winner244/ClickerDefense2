"""Выровнять кадры листа по голове (центр верхушки фигуры), а не по рамке кадра.

Руки и ноги в шаге сдвигают рамку, и при центровке по ней корпус дёргается вбок.
Здесь каждый кадр сдвигается так, чтобы центр головы (ширина фигуры на --head-dy px ниже макушки)
был в одной точке; ширина ячейки расширяется под сдвиги. Низ (ноги) не трогается.
  python scripts/align_sheet.py <лист.png> [-o out.png] [--frames 3] [--head-dy 10]
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def head_x(frame, dy):
    a = np.array(frame)[:, :, 3] > 40
    top = np.where(a.any(1))[0][0]
    xs = np.where(a[top + dy])[0]
    return (xs[0] + xs[-1]) / 2


def main():
    p = argparse.ArgumentParser()
    p.add_argument("sheet", type=Path)
    p.add_argument("-o", "--out", type=Path)
    p.add_argument("--frames", type=int, default=3)
    p.add_argument("--head-dy", type=int, default=10)
    a = p.parse_args()
    s = Image.open(a.sheet).convert("RGBA")
    fw = s.width // a.frames
    frames = [s.crop((fw * i, 0, fw * i + fw, s.height)) for i in range(a.frames)]
    hx = [head_x(f, a.head_dy) for f in frames]
    target = sum(hx) / len(hx)
    shifts = [round(target - x) for x in hx]
    pad = max(abs(v) for v in shifts)
    cw = fw + pad * 2
    out = Image.new("RGBA", (cw * a.frames, s.height), (0, 0, 0, 0))
    for i, (f, d) in enumerate(zip(frames, shifts)):
        out.alpha_composite(f, (cw * i + pad + d, 0))
    out.save(a.out or a.sheet, optimize=True)
    print("head x:", [round(x, 1) for x in hx], "shifts:", shifts, "cell:", cw)


if __name__ == "__main__":
    main()
