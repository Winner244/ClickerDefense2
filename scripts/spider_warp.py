"""Ходьба многоногого существа (паук из дыма) плавной деформацией одной картинки — без нарезки на части.

Каждая нога задаётся ломаной от бедра к кончику (bone). Пиксели вблизи ломаной поворачиваются вокруг бедра
в плоскости земли (камера сверху под 45°: по вертикали сжатие ~0.7), у бедра вес 0 — туловище не двигается.
Швов и дыр нет, что хорошо подходит для размытых дымных ног. Ноги шагают двумя группами (как у пауков:
чередующиеся четвёрки), группа задаётся явно или по порядку ног вокруг туловища.

Пример:
  python scripts/spider_warp.py scripts/rigs/smokespider_frontleft.json --debug
  python scripts/spider_warp.py scripts/rigs/smokespider_frontleft.json --frames 6 --preview

Rig (координаты — пиксели исходника):
{
  "image": "src/assets/img/temp/x.png",
  "cut": false,               # true — вырезать фон BiRefNet (ComfyUI); false — исходник уже прозрачный
  "heading": [-0.7, 0.7],     # направление «вперёд» на экране
  "center": [700, 450],       # центр туловища (для порядка ног и покачивания)
  "squash": 0.7,              # сжатие земли по вертикали на экране
  "swing": 16,                # размах ноги вокруг бедра, градусы в плоскости земли
  "lift": 14,                 # подъём кончика ноги при переносе, px
  "shorten": 0.06,            # укорочение ноги при переносе (нога согнута)
  "bob": 4,                   # покачивание туловища, px (дважды за цикл)
  "pad": 40,                  # поля вокруг, px (чтобы вынесенная нога не обрезалась)
  "turbulence": {             # «кипение» дыма по всему телу, зациклено на цикл шага
    "amp": 12, "scale": 170,  # крупные волны: смещение px и длина волны px
    "fine_amp": 5, "fine_scale": 50,  # мелкая рябь (меняет завитки)
    "core": 0.35, "edge": 1.2,  # множитель смещения: внутри тела core (глаза не плывут), к краю +edge
    "waves": 5, "seed": 7
  },
  "legs": [ {"bone": [[x,y],[x,y],...], "width": 70, "group": 0}, ... ]
}
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = PROJECT_ROOT / "src" / "assets" / "img" / "temp"


def load_source(rig):
    path = PROJECT_ROOT / rig["image"]
    if rig.get("cut", False):
        import make_sheet  # noqa: E402 — BiRefNet через ComfyUI
        img = make_sheet.cut("http://127.0.0.1:8188", path)
        # полупрозрачный мусор вокруг после BiRefNet — при «кипении» превращается в серые кольца
        img.putalpha(img.getchannel("A").point(lambda v: 0 if v < rig.get("alpha_floor", 60) else v))
    else:
        img = Image.open(path).convert("RGBA")
    pad = rig.get("pad", 40)
    out = Image.new("RGBA", (img.width + 2 * pad, img.height + 2 * pad), (0, 0, 0, 0))
    out.alpha_composite(img, (pad, pad))
    return out, pad


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def bone_field(xs, ys, bone, width):
    """Для каждого пикселя: расстояние до ломаной и параметр вдоль неё (0 у бедра, 1 у кончика)."""
    pts = np.array(bone, dtype=np.float32)
    seg = pts[1:] - pts[:-1]
    lens = np.hypot(seg[:, 0], seg[:, 1])
    total = lens.sum()
    best_d = np.full(xs.shape, np.inf, dtype=np.float32)
    best_t = np.zeros(xs.shape, dtype=np.float32)
    acc = 0.0
    for (ax, ay), (sx, sy), L in zip(pts[:-1], seg, lens):
        u = ((xs - ax) * sx + (ys - ay) * sy) / max(L * L, 1e-6)
        uc = np.clip(u, 0, 1)
        d = np.hypot(xs - (ax + sx * uc), ys - (ay + sy * uc))
        t = (acc + u * L) / total  # без обрезки: за кончиком t > 1
        better = d < best_d
        best_d = np.where(better, d, best_d)
        best_t = np.where(better, t, best_t)
        acc += L
    return best_d, best_t


def leg_weights(size, rig, pad):
    """
    Маски ног: пиксель достаётся ближайшей ноге (по d/width), если ближе width. Края чуть размыты (feather).
    Возвращает (маски ног для отрисовки, маска «убрать из туловища»): у бедра (t < fixed) нога остаётся
    и в туловище — перекрытие вместо дыры.
    """
    from PIL import ImageFilter
    w, h = size
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    rel, ts = [], []
    for leg in rig["legs"]:
        bone = [[x + pad, y + pad] for x, y in leg["bone"]]
        width = leg.get("width", rig.get("width", 70))
        d, t = bone_field(xs, ys, bone, width)
        rel.append(d / width)
        ts.append(t)
    rel = np.stack(rel)
    nearest = np.argmin(rel, axis=0)
    feather = rig.get("feather", 3)
    masks, erase = [], np.zeros((h, w), dtype=np.float32)
    for i, leg in enumerate(rig["legs"]):
        m = ((nearest == i) & (rel[i] < 1) & (ts[i] > 0)).astype(np.uint8) * 255
        m = np.array(Image.fromarray(m).filter(ImageFilter.GaussianBlur(feather)), dtype=np.float32) / 255
        masks.append(m)
        fixed = leg.get("fixed", rig.get("fixed", 0.2))
        e = ((nearest == i) & (rel[i] < 1) & (ts[i] > fixed)).astype(np.uint8) * 255
        e = np.array(Image.fromarray(e).filter(ImageFilter.GaussianBlur(feather * 2)), dtype=np.float32) / 255
        erase = np.maximum(erase, e)
    return masks, erase


def assign_groups(rig):
    legs = rig["legs"]
    if all("group" in l for l in legs):
        return [l["group"] for l in legs]
    cx, cy = rig["center"]
    ang = [math.atan2(l["bone"][-1][1] - cy, l["bone"][-1][0] - cx) for l in legs]
    order = sorted(range(len(legs)), key=lambda i: ang[i])
    groups = [0] * len(legs)
    for k, i in enumerate(order):
        groups[i] = k % 2
    return groups


def forward_sign(leg, rig):
    """+1, если поворот ноги на +угол (в плоскости земли) уводит кончик вперёд по heading."""
    hx, hy = leg["bone"][0]
    tx, ty = leg["bone"][-1]
    k = rig.get("squash", 0.7)
    gx, gy = tx - hx, (ty - hy) / k
    a = math.radians(5)
    nx, ny = gx * math.cos(a) - gy * math.sin(a), gx * math.sin(a) + gy * math.cos(a)
    dx, dy = nx - gx, (ny - gy) * k
    fx, fy = rig["heading"]
    return 1 if dx * fx + dy * fy >= 0 else -1


def leg_affine(leg, rig, pad, t, g):
    """Обратная аффинная матрица (для PIL) ноги в фазе t: поворот вокруг бедра в плоскости земли,
    укорочение и подъём кончика при переносе."""
    k = rig.get("squash", 0.7)
    a = 2 * math.pi * (t + 0.5 * g)
    swing = math.radians(leg.get("swing", rig.get("swing", 12))) * math.sin(a) * forward_sign(leg, rig)
    lift = max(0.0, math.cos(a))  # нога переносится вперёд (угол растёт) — она в воздухе
    hx, hy = leg["bone"][0][0] + pad, leg["bone"][0][1] + pad
    tx, ty = leg["bone"][-1][0] + pad, leg["bone"][-1][1] + pad
    scale = 1 - leg.get("shorten", rig.get("shorten", 0.06)) * lift
    up = leg.get("lift", rig.get("lift", 14)) * lift
    # прямое: P' = H + S^-1 R S (P - H) * scale + (0, -up); S = diag(1, 1/k)
    c, s = math.cos(swing), math.sin(swing)
    m = np.array([[c, -s * k], [s / k, c]]) * scale
    off = np.array([hx, hy - up]) - m @ np.array([hx, hy])
    inv = np.linalg.inv(m)
    inv_off = -inv @ off
    return (inv[0, 0], inv[0, 1], inv_off[0], inv[1, 0], inv[1, 1], inv_off[1])


def render(src, rig, pad, masks, erase, groups, t):
    w, h = src.size
    src_a = np.array(src.getchannel("A"), dtype=np.float32)
    body = src.copy()
    body.putalpha(Image.fromarray((src_a * (1 - erase)).astype(np.uint8)))
    bob = int(round(rig.get("bob", 4) * abs(math.sin(2 * math.pi * t))))
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    frame.alpha_composite(body, (0, -bob))
    for leg, wgt, g in zip(rig["legs"], masks, groups):
        piece = src.copy()
        piece.putalpha(Image.fromarray((src_a * wgt).astype(np.uint8)))
        moved = piece.transform((w, h), Image.AFFINE, leg_affine(leg, rig, pad, t, g), resample=Image.BICUBIC)
        frame.alpha_composite(moved)
    return turbulence(frame, rig, t)


def turbulence(frame, rig, t):
    """
    Дым «кипит»: смещение пикселей суммой синусоид с разными направлениями и фазами.
    Временная частота у каждой волны целая (1 или 2 за цикл) — анимация зациклена без рывка.
    """
    cfg = rig.get("turbulence")
    if not cfg:
        return frame
    from PIL import ImageFilter
    w, h = frame.size
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    rng = np.random.default_rng(cfg.get("seed", 7))
    dx = np.zeros((h, w), dtype=np.float32)
    dy = np.zeros((h, w), dtype=np.float32)
    for amp, scale in ((cfg.get("amp", 12), cfg.get("scale", 170)), (cfg.get("fine_amp", 5), cfg.get("fine_scale", 50))):
        n = cfg.get("waves", 5)
        for field in (dx, dy):
            for _ in range(n):
                th = rng.uniform(0, 2 * math.pi)
                k = 2 * math.pi / (scale * rng.uniform(0.7, 1.3))
                freq = int(rng.integers(1, 3)) * (1 if rng.random() < 0.5 else -1)
                ph = rng.uniform(0, 2 * math.pi)
                field += (amp / math.sqrt(n)) * np.sin(k * (xs * math.cos(th) + ys * math.sin(th)) + 2 * math.pi * freq * t + ph)
    # край фигуры (там, где плотность дыма меньше) колышется сильнее
    a = np.array(frame.getchannel("A").filter(ImageFilter.GaussianBlur(25)), dtype=np.float32) / 255
    wgt = cfg.get("core", 0.35) + cfg.get("edge", 1.5) * (1 - np.clip(a * 1.4, 0, 1))
    sx, sy = xs + dx * wgt, ys + dy * wgt
    arr = np.array(frame, dtype=np.float32)
    al = arr[..., 3:4] / 255.0
    pre = np.concatenate([arr[..., :3] * al, arr[..., 3:4]], axis=2)
    out = np.empty_like(pre)
    for ch in range(4):
        out[..., ch] = ndimage.map_coordinates(pre[..., ch], [sy, sx], order=1, mode="constant", cval=0)
    aa = out[..., 3:4]
    rgb = np.where(aa > 0.5, out[..., :3] / np.maximum(aa / 255.0, 1e-3), 0)
    res = np.concatenate([np.clip(rgb, 0, 255), np.clip(aa, 0, 255)], axis=2).astype(np.uint8)
    return Image.fromarray(res, "RGBA")


def front_legs(rig):
    """Передние ноги — кончик смотрит по направлению взгляда (heading)."""
    cx, cy = rig["center"]
    fx, fy = rig["heading"]
    res = []
    for leg in rig["legs"]:
        tx, ty = leg["bone"][-1]
        vx, vy = tx - cx, ty - cy
        n = math.hypot(vx, vy) or 1
        res.append((vx * fx + vy * fy) / n > rig.get("attack_front_dot", 0.25))
    return res


def attack_curves(t):
    """Подъём передних ног (0..1), угол (доля: <0 — назад к телу, >0 — удар вперёд) и выпад корпуса (0..1)."""
    def sm(x):
        x = min(1.0, max(0.0, x))
        return x * x * (3 - 2 * x)
    if t < 0.45:  # замах: ноги поднимаются и отводятся
        return sm(t / 0.4), -0.6 * sm(t / 0.4), -0.25 * sm(t / 0.4)
    if t < 0.62:  # удар: ноги резко вниз и вперёд, корпус бросается вперёд
        k = sm((t - 0.45) / 0.12)
        return 1 - k, -0.6 + 1.6 * k, -0.25 + 1.25 * k
    k = sm((t - 0.62) / 0.38)  # возврат
    return 0.0, 1.0 - k, 1.0 - k


def render_attack(src, rig, pad, masks, erase, t):
    w, h = src.size
    src_a = np.array(src.getchannel("A"), dtype=np.float32)
    lift, ang, lunge = attack_curves(t)
    fx, fy = rig["heading"]
    lx, ly = fx * rig.get("lunge", 32) * lunge, fy * rig.get("lunge", 32) * lunge * rig.get("squash", 0.7)
    body = src.copy()
    body.putalpha(Image.fromarray((src_a * (1 - erase)).astype(np.uint8)))
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    is_front = front_legs(rig)
    k = rig.get("squash", 0.7)
    for leg, wgt, front in zip(rig["legs"], masks, is_front):
        if front:
            continue
        piece = src.copy()
        piece.putalpha(Image.fromarray((src_a * wgt).astype(np.uint8)))
        frame.alpha_composite(piece)  # задние ноги стоят на месте
    frame.alpha_composite(body, (int(round(lx)), int(round(ly))))
    for leg, wgt, front in zip(rig["legs"], masks, is_front):
        if not front:
            continue
        piece = src.copy()
        piece.putalpha(Image.fromarray((src_a * wgt).astype(np.uint8)))
        hx, hy = leg["bone"][0][0] + pad, leg["bone"][0][1] + pad
        swing = math.radians(rig.get("attack_swing", 18)) * ang * forward_sign(leg, rig)
        up = rig.get("attack_lift", 75) * lift
        c, s_ = math.cos(swing), math.sin(swing)
        m = np.array([[c, -s_ * k], [s_ / k, c]]) * (1 - 0.1 * lift)
        off = np.array([hx + lx, hy + ly - up]) - m @ np.array([hx, hy])
        inv = np.linalg.inv(m)
        inv_off = -inv @ off
        moved = piece.transform((w, h), Image.AFFINE, (inv[0, 0], inv[0, 1], inv_off[0], inv[1, 0], inv[1, 1], inv_off[1]),
                                resample=Image.BICUBIC)
        frame.alpha_composite(moved)
    return turbulence(frame, rig, t)


def debug_image(src, rig, pad, groups, out):
    img = Image.new("RGBA", src.size, (255, 255, 255, 255))
    img.alpha_composite(src)
    d = ImageDraw.Draw(img)
    colors = [(255, 40, 40), (40, 120, 255)]
    for i, (leg, g) in enumerate(zip(rig["legs"], groups)):
        pts = [(x + pad, y + pad) for x, y in leg["bone"]]
        d.line(pts, fill=colors[g], width=5)
        x, y = pts[0]
        d.ellipse([x - 9, y - 9, x + 9, y + 9], outline=colors[g], width=4)
        d.text((pts[-1][0] + 8, pts[-1][1]), str(i), fill=colors[g])
    cx, cy = rig["center"]
    d.ellipse([cx + pad - 6, cy + pad - 6, cx + pad + 6, cy + pad + 6], fill=(0, 200, 0))
    fx, fy = rig["heading"]
    d.line([(cx + pad, cy + pad), (cx + pad + fx * 120, cy + pad + fy * 120)], fill=(0, 200, 0), width=5)
    img.convert("RGB").save(out)
    print("debug:", out)


def main():
    p = argparse.ArgumentParser(description="Ходьба многоногого существа деформацией картинки")
    p.add_argument("rig", type=Path)
    p.add_argument("--frames", type=int, default=6)
    p.add_argument("--name", help="префикс выходных файлов (по умолчанию — имя rig-файла)")
    p.add_argument("--preview", action="store_true", help="GIF и лист кадров на белом фоне")
    p.add_argument("--preview-width", type=int, default=400)
    p.add_argument("--frame-ms", type=int, default=90)
    p.add_argument("--debug", action="store_true", help="только картинка с костями ног")
    p.add_argument("--idle", action="store_true", help="стоит на месте: ноги не двигаются, дым «кипит» (имя <rig>_idle)")
    p.add_argument("--attack", action="store_true", help="атака: передние ноги замах и удар вперёд, выпад корпуса (имя <rig>_attack)")
    a = p.parse_args()

    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    name = a.name or a.rig.stem + ("_idle" if a.idle else "_attack" if a.attack else "")
    if a.idle:
        rig.update({"swing": 0, "lift": 0, "shorten": 0, "bob": 0})
        for leg in rig["legs"]:
            for k in ("swing", "lift", "shorten"):
                leg.pop(k, None)
    src, pad = load_source(rig)
    groups = assign_groups(rig)
    if a.debug:
        debug_image(src, rig, pad, groups, DEFAULT_OUT / f"{name}_rig_debug.png")
        return

    masks, erase = leg_weights(src.size, rig, pad)
    if a.attack:
        frames = [render_attack(src, rig, pad, masks, erase, i / a.frames) for i in range(a.frames)]
    else:
        frames = [render(src, rig, pad, masks, erase, groups, i / a.frames) for i in range(a.frames)]
    box = None
    for f in frames:
        b = f.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    frames = [f.crop(box) for f in frames]
    # где кадр лежит в исходнике (с учётом полей) — чтобы листы разных анимаций совместить точно
    (DEFAULT_OUT / f"{name}_box.json").write_text(json.dumps({"left": box[0] - pad, "top": box[1] - pad}), encoding="utf-8")
    for old in DEFAULT_OUT.glob(f"{name}_f[0-9]*.png"):
        old.unlink()
    for i, f in enumerate(frames):
        f.save(DEFAULT_OUT / f"{name}_f{i}.png", optimize=True)
    print("frames:", len(frames), "size:", frames[0].size, "->", DEFAULT_OUT / f"{name}_f*.png")

    if a.preview:
        kx = a.preview_width / frames[0].width
        size = (a.preview_width, int(frames[0].height * kx))
        flat = []
        for f in frames:
            bg = Image.new("RGBA", f.size, (255, 255, 255, 255))
            bg.alpha_composite(f)
            flat.append(bg.convert("RGB").resize(size, Image.LANCZOS))
        gif = DEFAULT_OUT / f"{name}_preview.gif"
        flat[0].save(gif, save_all=True, append_images=flat[1:], duration=a.frame_ms, loop=0)
        strip = Image.new("RGB", (size[0] * len(flat), size[1]), (255, 255, 255))
        for i, f in enumerate(flat):
            strip.paste(f, (i * size[0], 0))
        strip.save(DEFAULT_OUT / f"{name}_preview.png")
        print("preview:", gif)


if __name__ == "__main__":
    main()
