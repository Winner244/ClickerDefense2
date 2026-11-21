"""Галоп «к нам» / «от нас» из частей: туловище (с хвостом) неподвижно и только покачивается,
ноги вытягиваются к камере (stretch > 1 — копыто ниже) и поджимаются (fold < 1 — голень складывается к колену).

Rig (координаты в пикселях исходника):
{
  "image": "src/assets/img/temp/deer_front.png",
  "legs": {"left": {"poly": [...], "hip": [x, y], "knee": [x, y]}, ...},
  "stub": 20, "blend": 24,
  "frames": [
    {"body_dy": 0, "legs": {"left": {"stretch": 1.1, "fold": 1.0}, "right": {...}}},
    ...
  ]
}
Пример:
  python scripts/gallop_front.py scripts/rigs/deer_front_gallop.json --debug
  python scripts/gallop_front.py scripts/rigs/deer_front_gallop.json   # -> temp/<имя>_f*.png
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cutout_quadruped as cq  # noqa: E402


def vscale(img, s, cy):
    """Растянуть/сжать по вертикали относительно линии y = cy."""
    return img.transform(img.size, Image.AFFINE, (1, 0, 0, 0, 1 / s, cy - cy / s), resample=Image.BICUBIC)


def main():
    p = argparse.ArgumentParser(description="Галоп к нам/от нас из частей")
    p.add_argument("rig", type=Path)
    p.add_argument("--debug", action="store_true")
    a = p.parse_args()
    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    legs_rig = {n: dict(l, near=True) for n, l in rig["legs"].items()}
    full = {"image": rig["image"], "cut": True, "legs": legs_rig, "stub": rig.get("stub", 20),
            "blend": rig.get("blend", 24), "erase_grow": rig.get("erase_grow", 9)}
    src = cq.load_source(full)
    name = a.rig.stem
    if a.debug:
        cq.debug_image(src, full, cq.DEFAULT_OUT / f"{name}_debug.png")
        return
    body, legs = cq.split(src, full)
    frames = []
    for fr in rig["frames"]:
        dy = fr.get("body_dy", 0)
        frame = Image.new("RGBA", src.size, (0, 0, 0, 0))
        for n, leg in legs_rig.items():
            v = fr["legs"].get(n, {})
            upper, lower = cq.split_leg(legs[n], leg["knee"])
            fold = v.get("fold", 1.0)
            if fold != 1.0:
                lower = vscale(lower, fold, leg["knee"][1])
            piece = Image.new("RGBA", src.size, (0, 0, 0, 0))
            piece.alpha_composite(lower)
            piece.alpha_composite(upper)
            st = v.get("stretch", 1.0)
            if st != 1.0:
                piece = vscale(piece, st, leg["hip"][1])
            frame.alpha_composite(piece, (v.get("dx", 0), dy))
        frame.alpha_composite(body, (0, dy))
        # ноги рисуются под туловищем (перед грудью у вида к нам их перекрывает только шея — верх ноги в обрубке)
        frames.append(frame)
    box = None
    for f in frames:
        b = f.getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    for i, f in enumerate(frames):
        out = cq.DEFAULT_OUT / f"{name}_f{i}.png"
        f.crop(box).save(out, optimize=True)
    print("frames:", len(frames), "box:", box)


if __name__ == "__main__":
    main()
