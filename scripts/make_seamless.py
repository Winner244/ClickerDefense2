"""Делает текстуру бесшовной (tileable) без нейросети.

Исходник смешивается со своей копией, сдвинутой на половину по обеим осям:
в центре — исходник, у краёв — сдвинутая копия (она по краям стыкуется сама с собой).
Смешивание сохраняет контраст (variance-preserving), поэтому зона перехода не мылится.
Подходит для «шумовых» текстур: трава, земля, песок, мох.

Примеры:
  python scripts/make_seamless.py src/assets/img/temp/tex_grass.png --resize 512

Результат сохраняется рядом с исходником: <имя>_seamless.png
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def make_seamless(img: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    shifted = np.roll(img, (h // 2, w // 2), axis=(0, 1))
    # окно: 1 в центре, 0 на краях
    wx = np.sin(np.pi * (np.arange(w) + 0.5) / w) ** 2
    wy = np.sin(np.pi * (np.arange(h) + 0.5) / h) ** 2
    t = np.outer(wy, wx)[..., None]
    mean = img.reshape(-1, img.shape[2]).mean(axis=0)
    mixed = t * (img - mean) + (1 - t) * (shifted - mean)
    mixed /= np.sqrt(t ** 2 + (1 - t) ** 2)
    return np.clip(mixed + mean, 0, 255)


def main():
    p = argparse.ArgumentParser(description="Сделать текстуру бесшовной")
    p.add_argument("image", type=Path)
    p.add_argument("--resize", type=int, help="итоговый размер стороны, например 512")
    a = p.parse_args()

    img = Image.open(a.image).convert("RGB")
    if a.resize:  # уменьшаем до склейки, чтобы ресемплинг не испортил стык
        img = img.resize((a.resize, a.resize), Image.LANCZOS)
    src = np.asarray(img, dtype=np.float64)
    result = Image.fromarray(make_seamless(src).astype(np.uint8))

    out = a.image.with_name(a.image.stem + "_seamless.png")
    result.save(out, optimize=True)
    print(out)


if __name__ == "__main__":
    main()
