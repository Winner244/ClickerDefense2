"""Переставить одну ногу в готовом кадре (cutout): нужен, когда Qwen «замораживает» ногу во всех кадрах.

Нога вырезается многоугольником, поворачивается в бедре (swing) и сгибается в колене (knee),
затем рисуется поверх туловища (ближняя) или за ним (--far). Результат — PNG на белом фоне,
дальше собирается в лист обычным make_sheet.py.

Rig (JSON, координаты в пикселях исходника):
{
  "image": "src/assets/img/temp/deer_frontleft_1.png",
  "poly": [[x, y], ...], "hip": [x, y], "knee": [x, y],
  "stub": 20, "blend": 24,
  "poses": {"lift": {"swing": 15, "knee": -60}}   # swing > 0 — копыто влево; knee > 0 — голень по часовой
}

Пример:
  python scripts/pose_leg.py scripts/rigs/deer_frontleft_leg.json --debug
  python scripts/pose_leg.py scripts/rigs/deer_frontleft_leg.json      # -> temp/<имя rig>_<поза>.png
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cutout_quadruped as cq  # noqa: E402


def main():
    p = argparse.ArgumentParser(description="Переставить одну ногу в кадре")
    p.add_argument("rig", type=Path)
    p.add_argument("--debug", action="store_true", help="только картинка с контуром и шарнирами")
    a = p.parse_args()
    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    leg = {"poly": rig["poly"], "hip": rig["hip"], "knee": rig["knee"], "near": not rig.get("far", False)}
    full = {"image": rig["image"], "cut": rig.get("cut", True), "legs": {"leg": leg},
            "stub": rig.get("stub", 20), "blend": rig.get("blend", 24)}
    src = cq.load_source(full)
    name = a.rig.stem
    if a.debug:
        out = cq.DEFAULT_OUT / f"{name}_debug.png"
        cq.debug_image(src, full, out)
        return
    body, legs = cq.split(src, full)
    upper, lower = cq.split_leg(legs["leg"], leg["knee"])
    for pose, v in rig["poses"].items():
        piece = Image.new("RGBA", src.size, (0, 0, 0, 0))
        piece.alpha_composite(cq.rotate_about(lower, v.get("knee", 0), leg["knee"]))
        piece.alpha_composite(upper)
        piece = cq.rotate_about(piece, v.get("swing", 0), leg["hip"])
        if v.get("shear"):
            # сдвиг вдоль оси туловища (ракурс три четверти): нога не отрывается от плеча
            ax, ay = rig.get("axis", [-0.82, -0.58])
            piece = cq.shear_about(piece, leg["hip"][1], ax * v["shear"], ay * v["shear"])
        dy = v.get("lift", 0)
        if dy:
            moved = Image.new("RGBA", src.size, (0, 0, 0, 0))
            moved.alpha_composite(piece, (0, -dy))
            piece = moved
        frame = Image.new("RGBA", src.size, (255, 255, 255, 255))
        if rig.get("far"):
            frame.alpha_composite(piece)
            frame.alpha_composite(body)
        else:
            frame.alpha_composite(body)
            frame.alpha_composite(piece)
        out = cq.DEFAULT_OUT / f"{name}_{pose}.png"
        frame.convert("RGB").save(out)
        print(out)


if __name__ == "__main__":
    main()
