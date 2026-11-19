"""Ракурсы и кадры движения персонажа/животного через Qwen-Image-Edit (обёртка над edit_image.py).

Генерируем только 5 ракурсов (камера сверху под 45°): left, frontleft, front, backleft, back.
Правая сторона в игре — зеркало левой (right=left, frontright=frontleft, backright=backleft).

Примеры:
  # ракурсы из одной исходной картинки -> temp/villager_left.png, villager_front.png ...
  python scripts/gen_views.py rotate src/assets/img/temp/unit/hero.png --name villager
  python scripts/gen_views.py rotate wolf.png --name wolf --animal --views left,frontleft

  # кадры шага из картинки ракурса -> temp/walk_left_a*.png (левая нога вперёд), walk_left_b*.png (правая)
  python scripts/gen_views.py walk src/assets/img/temp/villager_left.png --name walk_left
  python scripts/gen_views.py walk deer_frontleft.png --name deer_run_frontleft --animal --run

Результаты в src/assets/img/temp (дефолт edit_image.py). Белый фон (на сером модель добавляет свечение).
Затем выбрать удачные варианты и собрать лист: scripts/make_sheet.py.
"""
import argparse
import subprocess
import sys
from pathlib import Path

EDIT = str(Path(__file__).resolve().parent / "edit_image.py")

KEEP = ("Keep exactly the same {who}, same look, same size and proportions, same art style, "
        "same high camera looking down at 45 degrees. Pure white background, no glow, no halo, no shadow.")

VIEWS = {
    "left": "Rotate the {who} to face left, side profile view, camera from above.",
    "frontleft": "Rotate the {who} to face diagonally down-left toward the camera, three-quarter front view, camera from above.",
    "front": "Rotate the {who} to face the camera directly, front view, camera from above.",
    "backleft": "Rotate the {who} so it faces away from the camera diagonally to the upper left, three-quarter rear view, camera from above.",
    "back": "Rotate the {who} so we see its back, rear view, facing away from the camera, camera from above.",
}

STEP_HUMAN = {
    "a": "Make the character {gait} mid-stride: left leg stepping forward, right leg behind, arms relaxed close to the body with a slight natural swing opposite to the legs, hands not spread out. Legs move straight forward and back in line with the body, feet pointing in the walking direction, knees not turned outward.",
    "b": "Make the character {gait} mid-stride: right leg stepping forward, left leg behind, arms relaxed close to the body with a slight natural swing opposite to the legs, hands not spread out. Legs move straight forward and back in line with the body, feet pointing in the walking direction, knees not turned outward.",
}
STEP_ANIMAL = {
    "a": "Make the animal {gait} mid-stride: front left leg and back right leg reaching forward, the other two legs pushing back.",
    "b": "Make the animal {gait} mid-stride: front right leg and back left leg reaching forward, the other two legs pushing back.",
}
GALLOP = {
    "a": "Make the animal galloping at full speed: all legs extended, front legs reaching forward, back legs stretched back.",
    "b": "Make the animal galloping at full speed: all legs gathered under the body, back arched, suspended in the air.",
}


def edit(image, prompt, name, count, seed):
    cmd = [sys.executable, EDIT, str(image), prompt, "--name", name, "-n", str(count)]
    if seed is not None:
        cmd += ["--seed", str(seed)]
    subprocess.run(cmd, check=True)


def main():
    p = argparse.ArgumentParser(description="Ракурсы и кадры шага через Qwen-Image-Edit")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("rotate", help="сгенерировать ракурсы")
    r.add_argument("image", type=Path)
    r.add_argument("--name", required=True, help="префикс имён: <name>_<view>.png")
    r.add_argument("--views", default=",".join(VIEWS), help="через запятую: " + ",".join(VIEWS))
    w = sub.add_parser("walk", help="кадры шага a/b из картинки ракурса")
    w.add_argument("image", type=Path)
    w.add_argument("--name", required=True, help="префикс: <name>_a.png, <name>_b.png")
    w.add_argument("--run", action="store_true", help="бег вместо ходьбы (у животных — галоп)")
    for s in (r, w):
        s.add_argument("--animal", action="store_true", help="четвероногое животное")
        s.add_argument("-n", "--count", type=int, default=3, help="вариантов на кадр")
        s.add_argument("--seed", type=int, default=21)
    a = p.parse_args()

    who = "animal" if a.animal else "character"
    keep = KEEP.format(who=who)
    if a.cmd == "rotate":
        for v in a.views.split(","):
            edit(a.image, VIEWS[v].format(who=who) + " " + keep, f"{a.name}_{v}", a.count, a.seed)
    else:
        keep += " Same facing direction and body orientation."
        steps = (GALLOP if a.run else STEP_ANIMAL) if a.animal else STEP_HUMAN
        gait = "running" if a.run else "walking"
        for i, (k, text) in enumerate(steps.items()):
            edit(a.image, text.format(gait=gait) + " " + keep, f"{a.name}_{k}", a.count, a.seed + i * 10)


if __name__ == "__main__":
    main()
