"""Делает текстуру бесшовной (tileable) без нейросети.

Два способа:
  cut   (по умолчанию) — шов закрывается куском исходника, граница куска идёт по линии
        минимальной разницы (как в texture quilting). Подходит для текстур со структурой:
        камни, брусчатка, доски, листья, трещины — без двоения.
  blend — смешивание со сдвинутой копией с сохранением контраста. Для «шумовых» текстур
        (трава, песок, мох) даёт самый мягкий результат, но на структуре видно двоение.

Примеры:
  python scripts/make_seamless.py src/assets/img/temp/tex_grass.png --resize 512
  python scripts/make_seamless.py stones.png --resize 512 --method cut --band 96

Результат сохраняется рядом с исходником: <имя>_seamless.png
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def make_seamless_blend(img: np.ndarray) -> np.ndarray:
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


def min_cut_path(cost: np.ndarray) -> np.ndarray:
    """Вертикальный путь минимальной стоимости (по строкам, шаг столбца -1/0/+1). Возвращает столбец на строку."""
    h, w = cost.shape
    acc = cost.copy()
    back = np.zeros((h, w), dtype=np.int64)
    for y in range(1, h):
        prev = acc[y - 1]
        left = np.concatenate(([np.inf], prev[:-1]))
        right = np.concatenate((prev[1:], [np.inf]))
        stack = np.stack([left, prev, right])
        choice = np.argmin(stack, axis=0)
        acc[y] += stack[choice, np.arange(w)]
        back[y] = np.arange(w) + choice - 1
    path = np.zeros(h, dtype=np.int64)
    path[-1] = int(np.argmin(acc[-1]))
    for y in range(h - 1, 0, -1):
        path[y - 1] = back[y, path[y]]
    return path


def fix_vertical_seam(img: np.ndarray, band: int, feather: float) -> np.ndarray:
    """Делает картинку бесшовной по X: шов сдвинутой копии в центре закрывается куском исходника."""
    h, w = img.shape[:2]
    shifted = np.roll(img, w // 2, axis=1)  # бесшовна по краям X, шов — в столбце w/2
    center = w // 2
    error = ((img - shifted) ** 2).sum(axis=2)
    # сглаживаем 3×3, чтобы шов шёл по зонам похожести, а не по случайным пикселям
    error = sum(np.roll(error, (dy, dx), axis=(0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9

    left0, right1 = center - band, center + band
    left_path = min_cut_path(error[:, left0:center - 2]) + left0
    right_path = min_cut_path(error[:, center + 2:right1]) + center + 2

    mask = np.zeros((h, w), dtype=np.float32)  # 1 — берём исходник (непрерывный в центре)
    cols = np.arange(w)
    for y in range(h):
        mask[y] = (cols >= left_path[y]) & (cols <= right_path[y])
    if feather:
        mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(feather)),
                          dtype=np.float32) / 255
    mask = mask[..., None]
    return img * mask + shifted * (1 - mask)


def flatten_lighting(img: np.ndarray, radius: float) -> np.ndarray:
    """Убирает крупные перепады яркости/цвета (иначе при повторе видны квадраты плиток)."""
    # крупномасштабная составляющая: уменьшаем до сетки ~radius и плавно растягиваем обратно
    h, w = img.shape[:2]
    cells = max(2, round(w / radius))
    small = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((cells, cells), Image.BOX)
    low = np.asarray(small.resize((w, h), Image.BICUBIC), dtype=np.float64)
    return np.clip(img - low + img.reshape(-1, img.shape[2]).mean(axis=0), 0, 255)


def make_seamless_cut(img: np.ndarray, band: int, feather: float) -> np.ndarray:
    result = fix_vertical_seam(img, band, feather)
    # по Y — то же самое на транспонированной картинке
    result = fix_vertical_seam(result.transpose(1, 0, 2), band, feather).transpose(1, 0, 2)
    return np.clip(result, 0, 255)


def main():
    p = argparse.ArgumentParser(description="Сделать текстуру бесшовной")
    p.add_argument("image", type=Path)
    p.add_argument("--resize", type=int, help="итоговый размер стороны, например 512")
    p.add_argument("--method", choices=["cut", "blend"], default="cut")
    p.add_argument("--band", type=int, help="cut: полуширина зоны поиска шва, px (по умолчанию 1/6 стороны)")
    p.add_argument("--feather", type=float, default=1.5, help="cut: размытие границы куска, px")
    p.add_argument("--no-flatten", action="store_true", help="не выравнивать крупные перепады яркости")
    a = p.parse_args()

    img = Image.open(a.image).convert("RGB")
    if a.resize:  # уменьшаем до склейки, чтобы ресемплинг не испортил стык
        img = img.resize((a.resize, a.resize), Image.LANCZOS)
    src = np.asarray(img, dtype=np.float64)
    if not a.no_flatten:
        src = flatten_lighting(src, src.shape[1] / 6)
    if a.method == "blend":
        result = make_seamless_blend(src)
    else:
        result = make_seamless_cut(src, a.band or src.shape[1] // 6, a.feather)

    out = a.image.with_name(a.image.stem + "_seamless.png")
    Image.fromarray(result.astype(np.uint8)).save(out, optimize=True)
    print(out)


if __name__ == "__main__":
    main()
