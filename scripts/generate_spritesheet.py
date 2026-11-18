"""Генерация спрайт-листа анимации (кадры в один ряд) через локальный ComfyUI.

Размер генерации: высота = --height, ширина = --frames * --height.

Примеры:
  python scripts/generate_spritesheet.py "soldier in green uniform walking, side view"
  python scripts/generate_spritesheet.py "soldier walking, side view" -f 6 -t --frame-size 128
  python scripts/generate_spritesheet.py            # спросит промт в консоли

Использует функции из generate_image.py (та же модель, -t/-c/-N работают так же).
"""
import argparse
import random
import sys
import time
import urllib.error
from pathlib import Path

import generate_image as gi

SHEET_PROMPT = ("character sprite sheet, {n} frames of {anim} animation in a single horizontal row, "
                "same character in every frame, {view}, evenly spaced, same size, consistent design")
SHEET_NEGATIVE = "different characters, overlapping figures, multiple rows, grid, text, numbers, frame borders"


def main():
    p = argparse.ArgumentParser(description="Спрайт-лист анимации через ComfyUI")
    p.add_argument("prompt", nargs="?", help="описание персонажа (если не указан — спросит)")
    p.add_argument("-f", "--frames", type=int, default=4, help="количество кадров (по умолчанию 4)")
    p.add_argument("-H", "--height", type=int, default=512,
                   help="высота генерации = размер кадра, кратно 8 (по умолчанию 512)")
    p.add_argument("--anim", default="walk cycle", help="вид анимации для промта (по умолчанию walk cycle)")
    p.add_argument("--view", default="side view", help="ракурс для промта (по умолчанию side view)")
    p.add_argument("--frame-size", type=int,
                   help="уменьшить результат до кадров этого размера, например 128 -> ширина frames*128")
    p.add_argument("-N", "--negative", default=gi.DEFAULT_NEGATIVE, help="негативный промт, заменяет стандартный")
    p.add_argument("-c", "--clean", action="store_true", help="промт без фона и тени, фон НЕ вырезается")
    p.add_argument("-t", "--transparent", action="store_true", help="вырезать фон -> прозрачный PNG (включает -c)")
    p.add_argument("-n", "--count", type=int, default=1, help="сколько листов")
    p.add_argument("--seed", type=int, help="seed (по умолчанию случайный)")
    p.add_argument("--steps", type=int, default=6)
    p.add_argument("--cfg", type=float, default=2.0)
    p.add_argument("--sampler", default="dpmpp_sde")
    p.add_argument("--scheduler", default="karras")
    p.add_argument("-o", "--out", type=Path, default=gi.DEFAULT_OUT)
    p.add_argument("--name", help="имя файла без расширения")
    p.add_argument("--checkpoint", default=gi.DEFAULT_CKPT)
    p.add_argument("--host", default="http://127.0.0.1:8188")
    p.add_argument("--timeout", type=int, default=600)
    a = p.parse_args()

    if a.height % 8:
        sys.exit("Высота должна быть кратна 8.")
    if a.frames < 2:
        sys.exit("Кадров должно быть минимум 2.")
    a.width = a.frames * a.height
    if a.width > 4096:
        sys.exit(f"Ширина {a.width} слишком большая. Уменьшите --frames или --height.")
    a.resize = (a.frames * a.frame_size, a.frame_size) if a.frame_size else None

    if not a.prompt:
        a.prompt = input("Промт: ").strip()
        if not a.prompt:
            sys.exit("Пустой промт.")
    a.host = a.host.rstrip("/")
    a.prompt = f"{SHEET_PROMPT.format(n=a.frames, anim=a.anim, view=a.view)}, {a.prompt}"
    a.negative = f"{a.negative}, {SHEET_NEGATIVE}"
    if a.clean or a.transparent:
        a.prompt = f"{a.prompt}, {gi.CLEAN_PROMPT}"
        a.negative = f"{a.negative}, {gi.CLEAN_NEGATIVE}"

    try:
        gi.http_json(f"{a.host}/system_stats", timeout=5)
    except (urllib.error.URLError, OSError):
        sys.exit(f"ComfyUI не отвечает на {a.host}. Запустите ComfyUI Desktop.")

    out_dir = a.out if a.out.is_absolute() else (Path.cwd() / a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = a.name or f"sheet_{gi.slugify(a.anim, 20)}"
    seed = a.seed if a.seed is not None else random.randint(0, 2**32 - 1)

    print(f"Промт:    {a.prompt}")
    print(f"Негатив:  {a.negative}")
    print(f"Размер:   {a.width}x{a.height} ({a.frames} кадров по {a.height}px)"
          + (f" -> {a.resize[0]}x{a.resize[1]}" if a.resize else ""))
    print(f"Фон:      {'вырезается (прозрачный PNG)' if a.transparent else 'не вырезается'}")
    for i in range(a.count):
        s = seed + i
        t0 = time.time()
        path = gi.generate_one(a, s, out_dir, stem)
        print(f"[{i + 1}/{a.count}] seed={s}  {time.time() - t0:.1f}s  ->  {path}")


if __name__ == "__main__":
    main()
