"""Спрайт-листы из кадров рендера Blender (blender_walk.py): [стоит, кадры шага 0..N-1] в один ряд.

Все кадры ракурса режутся одной общей рамкой (покачивание корпуса из 3D сохраняется); ниже ног «стоит»
остаётся отступ под ногу, вынесенную к камере (печатается — его нужно учесть при отрисовке),
все ракурсы уменьшаются одним масштабом, каждый кадр отдельно; PNG с optimize=True.

  python scripts/sheet_from_renders.py --name villager3d_skin --scale 0.505 ^
      --map front=src/assets/img/units/villager/villager_front.png ^
      --map frontLeft=src/assets/img/units/villager/villager_front_left.png
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes, label

TEMP = Path(__file__).resolve().parent.parent / "src" / "assets" / "img" / "temp"


def fill_holes(img, color):
    """Сквозные щели внутри фигуры (фон виден между рукой и телом) — залить цветом тени, как на 2D."""
    arr = np.asarray(img).copy()
    solid = arr[..., 3] > 128
    holes = binary_fill_holes(solid) & ~solid
    # только мелкие щели (подмышка, плечо); крупные замкнутые области — промежуток между луком и тетивой
    lab, n = label(holes)
    if n:
        sizes = np.bincount(lab.ravel())
        small = sizes < 0.03 * solid.sum()
        small[0] = False
        holes = small[lab]
    if holes.any():
        arr[holes, :3] = [int(c) for c in color.split(",")]
        arr[holes, 3] = 255
    return Image.fromarray(arr)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", required=True, help="префикс кадров в temp: <name>_<ракурс>_<i>.png и _stand.png")
    p.add_argument("--frames", type=int, default=8)
    p.add_argument("--suffixes", help="кадры через запятую вместо [stand, 0..N-1], например 0,1 (действия)")
    p.add_argument("--scale", type=float, required=True)
    p.add_argument("--no-fill", action="store_true", help="не заливать щели (лук: промежуток между луком и тетивой)")
    p.add_argument("--hole", default="38,24,15", help="цвет тени для сквозных щелей внутри фигуры (между рукой и телом)")
    p.add_argument("--map", action="append", required=True,
                   help="ракурс=путь листа[;эталон[;множитель масштаба]]: эталон — 2D-кадр «стоит», под пропорции которого растянуть по ширине")
    a = p.parse_args()

    for spec in a.map:
        view, out = spec.split("=", 1)
        out, *rest = out.split(";")
        ref = rest[0] if rest else ""
        k = float(rest[1]) if len(rest) > 1 else 1.0   # поправка масштаба ракурса (выглядит крупнее остальных)
        scale = a.scale * k
        names = ([f"{a.name}_{view}_{x}.png" for x in a.suffixes.split(",")] if a.suffixes else
                 [f"{a.name}_{view}_stand.png"] + [f"{a.name}_{view}_{i}.png" for i in range(a.frames)])
        frames = [Image.open(TEMP / n).convert("RGBA") for n in names]
        if not a.no_fill:
            frames = [fill_holes(f, a.hole) for f in frames]
        bb = None
        for f in frames:
            b = f.getbbox()
            bb = b if bb is None else (min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3]))
        sx = 1.0
        if ref:   # ширина под 2D: отношение ширина/высота фигуры «стоит» как у эталона
            rb = Image.open(ref).getbbox()
            sb = frames[0].getbbox()
            sx = ((rb[2] - rb[0]) / (rb[3] - rb[1])) / ((sb[2] - sb[0]) / (sb[3] - sb[1]))
        cw = round((bb[2] - bb[0]) * scale * sx) + 2
        ch = round((bb[3] - bb[1]) * scale)
        sheet = Image.new("RGBA", (cw * len(frames), ch))
        for k, f in enumerate(frames):
            c = f.crop(bb).resize((cw - 2, ch), Image.LANCZOS)
            sheet.alpha_composite(c, (k * cw + 1, 0))
        sheet.save(out, optimize=True)
        # нога, вынесенная к камере, ниже линии ног «стоит» — ячейка ниже ног на pad px (в коде: FOOT_PAD)
        pad = round((bb[3] - frames[0].getbbox()[3]) * scale)
        print(f"{out}: {len(frames)} кадров {cw}x{ch}, отступ под ногами {pad} px, ширина x{sx:.3f}, {Path(out).stat().st_size // 1024} КБ")


if __name__ == "__main__":
    main()
