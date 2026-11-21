"""Кадры ходьбы двуногого для листа [стоит, шаг левой, шаг правой] из rig cutout_quadruped.py.

Стоит — те же части без размаха (ноги и руки на месте), шаги — фазы t=0.75 и t=0.25 (+ --lag).
Все три кадра на общем холсте и обрезаны общей рамкой (туловище не прыгает).
  python scripts/cutout_biped3.py scripts/rigs/villager_front.json --name vfront
  -> temp/vfront_s.png, vfront_a.png, vfront_b.png
"""
import argparse
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cutout_quadruped as cq  # noqa: E402


def main():
    p = argparse.ArgumentParser()
    p.add_argument("rig", type=Path)
    p.add_argument("--name", required=True)
    p.add_argument("--lag", type=float, default=0.08, help="сдвиг фазы после середины шага: задняя нога уже сгибает колено (пятка поднята)")
    a = p.parse_args()
    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    # вырезанный фон кэшируется рядом с исходником (<имя>_cut.png), чтобы не гонять BiRefNet каждый раз
    cut_path = cq.PROJECT_ROOT / (str(Path(rig["image"]).with_suffix("")) + "_cut.png")
    if rig.get("cut", True) and cut_path.exists():
        rig = dict(rig, image=str(cut_path.relative_to(cq.PROJECT_ROOT)).replace("\\", "/"), cut=False)
        src = cq.load_source(rig)
    else:
        src = cq.load_source(rig)
        if rig.get("cut", True):
            src.save(cut_path)
    body, legs = cq.split(src, rig)
    still = copy.deepcopy(rig)
    still["swing"] = 0
    still["knee_bend"] = 0
    still["knee_shorten"] = 0
    still.pop("motion", None)  # стоит — тело без покачивания
    for leg in still["legs"].values():
        leg["swing"] = 0
        leg["knee_bend"] = 0
        leg["knee_shorten"] = 0
    frames = [cq.render(body, legs, still, 0.0), cq.render(body, legs, rig, 0.75 + a.lag), cq.render(body, legs, rig, 0.25 + a.lag)]
    box = None
    for f in frames:
        b = f.getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    for f, k in zip(frames, "sab"):
        f.crop(box).save(cq.DEFAULT_OUT / f"{a.name}_{k}.png")
    print("->", cq.DEFAULT_OUT / f"{a.name}_[sab].png", frames[0].crop(box).size)


if __name__ == "__main__":
    main()
