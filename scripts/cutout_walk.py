"""Анимация ходьбы из одной картинки персонажа (cutout-анимация).

Картинка режется на части по прямоугольникам из rig-файла (JSON), ноги вращаются
вокруг бедра и колена, корпус покачивается. На выходе спрайт-лист:
высота = --size, ширина = кадры * --size, плюс GIF для просмотра.

Пример:
  python scripts/cutout_walk.py scripts/rigs/soldier.json -f 8 --size 256

Формат rig-файла (координаты в пикселях исходной картинки):
{
  "image": "src/assets/img/temp/side_soldier_1.png",
  "parts": {                      # часть -> список прямоугольников [x1, y1, x2, y2]
    "body": [[...]], "back_thigh": [[...]], "back_shin": [[...]],
    "front_thigh": [[...]], "front_shin": [[...]]
  },
  "pivots": {                     # шарниры [x, y]
    "back_hip": [..], "back_knee": [..], "front_hip": [..], "front_knee": [..]
  },
  "rest": {"back": 0, "front": 0} # поправка угла ноги в покое, градусы (+ = вперёд)
}
"""
import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = PROJECT_ROOT / "src" / "assets" / "img" / "temp"


def cut(src, rects):
    """Вырезает из src пиксели внутри прямоугольников, остальное прозрачное."""
    mask = Image.new("L", src.size, 0)
    d = ImageDraw.Draw(mask)
    for x1, y1, x2, y2 in rects:
        d.rectangle([x1, y1, x2 - 1, y2 - 1], fill=255)
    part = src.copy()
    part.putalpha(ImageChops.multiply(src.getchannel("A"), mask))
    return part


def rotate(img, angle, center):
    """Поворот вокруг точки; angle > 0 — против часовой на экране (нога уходит вперёд/вправо)."""
    return img.rotate(angle, resample=Image.BICUBIC, center=tuple(center))


def leg(thigh, shin, hip, knee, thigh_angle, knee_angle):
    out = Image.new("RGBA", thigh.size, (0, 0, 0, 0))
    out.alpha_composite(rotate(shin, knee_angle, knee))   # голень под бедром
    out.alpha_composite(thigh)
    return rotate(out, thigh_angle, hip)


def darken(img, k):
    r, g, b, a = img.split()
    r, g, b = (ch.point(lambda v: int(v * k)) for ch in (r, g, b))
    return Image.merge("RGBA", (r, g, b, a))


def main():
    p = argparse.ArgumentParser(description="Cutout-анимация ходьбы в спрайт-лист")
    p.add_argument("rig", type=Path, help="rig-файл JSON")
    p.add_argument("-f", "--frames", type=int, default=8, help="кадров в цикле (по умолчанию 8)")
    p.add_argument("--size", type=int, default=256, help="размер кадра в пикселях (по умолчанию 256)")
    p.add_argument("--swing", type=float, default=18, help="размах ног, градусы (по умолчанию 18)")
    p.add_argument("--knee", type=float, default=25, help="сгиб колена при шаге, градусы (по умолчанию 25)")
    p.add_argument("--bob", type=float, default=8, help="подпрыгивание корпуса, px исходника (по умолчанию 8)")
    p.add_argument("--back-shade", type=float, default=0.8, help="затемнение дальней ноги, 1 = без")
    p.add_argument("--fps", type=int, default=10, help="скорость GIF-превью")
    p.add_argument("-o", "--out", type=Path, default=DEFAULT_OUT)
    p.add_argument("--name", help="имя файла (по умолчанию <rig>_walk)")
    a = p.parse_args()

    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    img_path = Path(rig["image"])
    if not img_path.is_absolute():
        img_path = PROJECT_ROOT / img_path
    src = Image.open(img_path).convert("RGBA")
    parts = {k: cut(src, v) for k, v in rig["parts"].items()}
    pv = rig["pivots"]
    rest = rig.get("rest", {"back": 0, "front": 0})
    parts["back_thigh"] = darken(parts["back_thigh"], a.back_shade)
    parts["back_shin"] = darken(parts["back_shin"], a.back_shade)

    frames = []
    for i in range(a.frames):
        ph = 2 * math.pi * i / a.frames
        canvas = Image.new("RGBA", src.size, (0, 0, 0, 0))
        for side, shift in (("back", math.pi), ("front", 0.0)):
            t = ph + shift
            thigh_a = rest[side] + a.swing * math.sin(t)
            knee_a = -a.knee * max(0.0, math.cos(t))      # колено гнётся, пока нога идёт вперёд
            canvas.alpha_composite(leg(parts[f"{side}_thigh"], parts[f"{side}_shin"],
                                       pv[f"{side}_hip"], pv[f"{side}_knee"], thigh_a, knee_a))
        canvas.alpha_composite(parts["body"])
        dy = -round(a.bob * abs(math.cos(ph)))             # выше всего, когда ноги проходят друг мимо друга
        shifted = Image.new("RGBA", src.size, (0, 0, 0, 0))
        shifted.alpha_composite(canvas, (0, dy) if dy >= 0 else (0, 0), (0, 0) if dy >= 0 else (0, -dy))
        frames.append(shifted)

    # общая рамка для всех кадров, чтобы персонаж не «прыгал» внутри клетки
    boxes = [f.getbbox() for f in frames if f.getbbox()]
    x1 = min(b[0] for b in boxes); y1 = min(b[1] for b in boxes)
    x2 = max(b[2] for b in boxes); y2 = max(b[3] for b in boxes)
    side_len = max(x2 - x1, y2 - y1)
    cx = (x1 + x2) // 2
    box = (cx - side_len // 2, y2 - side_len, cx - side_len // 2 + side_len, y2)  # ноги у нижнего края

    cells = [f.crop(box).resize((a.size, a.size), Image.LANCZOS) for f in frames]
    sheet = Image.new("RGBA", (a.size * a.frames, a.size), (0, 0, 0, 0))
    for i, c in enumerate(cells):
        sheet.alpha_composite(c, (i * a.size, 0))

    out_dir = a.out if a.out.is_absolute() else Path.cwd() / a.out
    out_dir.mkdir(parents=True, exist_ok=True)
    name = a.name or f"{a.rig.stem}_walk"
    sheet_path = out_dir / f"{name}.png"
    gif_path = out_dir / f"{name}_preview.gif"
    sheet.save(sheet_path)
    gif_frames = []
    for c in cells:
        bg = Image.new("RGBA", c.size, (255, 255, 255, 255))
        bg.alpha_composite(c)
        gif_frames.append(bg.convert("RGB"))
    gif_frames[0].save(gif_path, save_all=True, append_images=gif_frames[1:],
                       duration=int(1000 / a.fps), loop=0)
    print(f"Спрайт-лист: {sheet_path}  ({sheet.width}x{sheet.height}, {a.frames} кадров по {a.size}px)")
    print(f"Превью GIF:  {gif_path}")


if __name__ == "__main__":
    sys.exit(main())
