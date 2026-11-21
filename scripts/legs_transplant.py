"""Ноги из кадров Qwen под корпус и руки cutout (rig cutout_quadruped.py).

Скриптовые ноги (сдвиг/растяжение) выглядят неестественно, а у Qwen ноги в шаге живые, но корпус дёргается.
Здесь: корпус и руки — из rig (с покачиванием motion), ноги — из кадра Qwen.
Кадр Qwen совмещается с картинкой «стоит» по туловищу (подбор масштаба и сдвига по совпадению альфы
выше бёдер), ноги берутся ниже линии --cut (по умолчанию — самое верхнее бедро rig) с плавным переходом
и только в полосе ног по X (руки Qwen не попадают). Ноги рисуются под корпусом.

  python scripts/legs_transplant.py scripts/rigs/villager_front.json --name vt_front \
      --a src/assets/img/temp/vw_front_a_1_cut.png --b src/assets/img/temp/vwm_front_1_cut.png --mirror-b
  -> temp/vt_front_s.png, _a.png, _b.png (общий холст, как cutout_biped3.py); с --ha/--hb ещё _ha.png, _hb.png (полшага)
"""
import argparse
import copy
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cutout_quadruped as cq  # noqa: E402


def load_cut(rig):
    cut_path = cq.PROJECT_ROOT / (str(Path(rig["image"]).with_suffix("")) + "_cut.png")
    if cut_path.exists():
        img = Image.open(cut_path).convert("RGBA")
        img.putalpha(img.getchannel("A").point(lambda v: 0 if v < 40 else v))
        return img
    img = cq.load_source(rig)
    img.save(cut_path)
    return img


def register(stand, frame, cut_y, step=4):
    """Масштаб и сдвиг кадра Qwen, при которых туловище (выше cut_y) совпадает с «стоит». Поиск на уменьшенных картинках."""
    w, h = stand.size
    sa = np.array(stand.getchannel("A").resize((w // step, h // step))) > 100
    sa[cut_y // step:] = False
    best = None
    for s in np.arange(0.86, 1.16, 0.01):
        fw, fh = int(frame.width * s / step), int(frame.height * s / step)
        fa = np.array(frame.getchannel("A").resize((fw, fh))) > 100
        # центр туловища: совмещаем верх фигуры и центр по X, затем уточняем перебором
        ys, xs = np.where(sa)
        fys, fxs = np.where(fa)
        dx0 = int(xs.mean() - fxs[fys < fys.min() + (ys.max() - ys.min())].mean())
        dy0 = int(ys.min() - fys.min())
        for dy in range(dy0 - 6, dy0 + 7):
            for dx in range(dx0 - 8, dx0 + 9):
                canvas = np.zeros_like(sa)
                y0, x0 = max(0, dy), max(0, dx)
                y1, x1 = min(sa.shape[0], dy + fh), min(sa.shape[1], dx + fw)
                if y1 <= y0 or x1 <= x0:
                    continue
                canvas[y0:y1, x0:x1] = fa[y0 - dy:y1 - dy, x0 - dx:x1 - dx]
                canvas[cut_y // step:] = False
                inter = (canvas & sa).sum()
                union = (canvas | sa).sum()
                iou = inter / max(1, union)
                if best is None or iou > best[0]:
                    best = (iou, s, dx * step, dy * step)
    return best


def place(frame, size, s, dx, dy):
    f = frame.resize((round(frame.width * s), round(frame.height * s)), Image.LANCZOS)
    big = Image.new("RGBA", (size[0] + 2000, size[1] + 2000), (0, 0, 0, 0))
    big.alpha_composite(f, (dx + 1000, dy + 1000))
    return big.crop((1000, 1000, 1000 + size[0], 1000 + size[1]))


def legs_layer(placed, cut_y, x0, x1, blend, keep_x=None):
    a = np.array(placed.getchannel("A")).astype(np.float32)
    h, w = a.shape
    rows = np.arange(h)[:, None].astype(np.float32)
    cols = np.arange(w)[None, :].astype(np.float32)
    wy = np.clip((rows - (cut_y - blend)) / blend, 0, 1)  # к линии бёдер ноги уже непрозрачные — без щели
    wx = np.clip((cols - x0) / 10, 0, 1) * np.clip((x1 - cols) / 10, 0, 1)
    res = a * wy * wx
    # кисти Qwen ниже линии бёдер — отдельные куски сбоку от ног: оставляем крупные области (ноги)
    # и любые куски над ногами по X (носок задней ноги, выглядывающий из-за передней)
    from scipy import ndimage
    labels, n = ndimage.label(res > 60)
    if n > 1:
        idx = range(1, n + 1)
        sizes = ndimage.sum(np.ones_like(res), labels, idx)
        cx = [c[1] for c in ndimage.center_of_mass(np.ones_like(res), labels, idx)]
        ok = [i for i in range(n) if sizes[i] >= sizes.max() * 0.25 or (keep_x and keep_x[0] <= cx[i] <= keep_x[1])]
        keep = np.isin(labels, 1 + np.array(ok, dtype=int))
        keep = ndimage.binary_dilation(keep, iterations=3)
        res = res * keep
    out = placed.copy()
    out.putalpha(Image.fromarray(res.astype(np.uint8)))
    return out


def poly_union(size, polys, grow=0):
    from PIL import ImageDraw, ImageFilter
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    for poly in polys:
        d.polygon([tuple(p) for p in poly], fill=255)
    if grow:
        m = m.filter(ImageFilter.MaxFilter(grow * 2 + 1))
    return np.array(m) > 0


def drop_arms(legs, arm_mask):
    """Кисти рук Qwen в слое ног (часто висят над ногами) — убрать в зоне рук исходника, где нет ног."""
    a = np.array(legs.getchannel("A"))
    a[arm_mask] = 0
    out = legs.copy()
    out.putalpha(Image.fromarray(a))
    return out


def swap_legs(legs, legs_rig, body):
    """Шаг b из шага a: ноги меняются местами (левая часть слоя ног уходит на место правой ноги и наоборот).
    Для ракурсов, где Qwen всегда отводит назад одну и ту же ногу. Ближняя нога (near в rig) рисуется поверх."""
    (n1, l1), (n2, l2) = sorted(legs_rig.items(), key=lambda kv: kv[1]["hip"][0])
    split_x = (max(p[0] for p in l1["poly"]) + min(p[0] for p in l2["poly"])) // 2
    a = np.array(legs)
    left = a.copy(); left[:, split_x:] = 0
    right = a.copy(); right[:, :split_x] = 0
    w = a.shape[1]
    # сдвиг — по фактическому положению верха ног в кадре (полоса чуть ниже бёдер), а не по бёдрам rig
    hip_y = max(l1["hip"][1], l2["hip"][1])
    band = slice(hip_y + 20, hip_y + 90)

    def center(arr):
        ys, xs = np.where(arr[band, :, 3] > 100)
        return xs.mean()
    dx = int(round(center(right) - center(left)))
    # край туники Qwen выше бёдер при сдвиге даёт полоски — оставляем только ноги
    top = min(l1["hip"][1], l2["hip"][1])
    left[:top] = 0
    right[:top] = 0
    # у бёдер ноги не шире туники корпуса (иначе торчит сдвинутый край туники Qwen)
    ba = np.array(body.getchannel("A"))[top - 5] > 100
    bxs = np.where(ba)[0]
    moved_left = np.zeros_like(a); moved_left[:, dx:] = left[:, :w - dx]     # левая нога -> на место правой
    moved_right = np.zeros_like(a); moved_right[:, :w - dx] = right[:, dx:]  # правая нога -> на место левой
    if len(bxs):
        for arr in (moved_left, moved_right):
            arr[top:top + 45, :bxs[0]] = 0
            arr[top:top + 45, bxs[-1]:] = 0
    out = Image.new("RGBA", legs.size, (0, 0, 0, 0))
    # снизу — та, что окажется на месте дальней ноги
    if l1.get("near"):
        out.alpha_composite(Image.fromarray(moved_left)); out.alpha_composite(Image.fromarray(moved_right))
    else:
        out.alpha_composite(Image.fromarray(moved_right)); out.alpha_composite(Image.fromarray(moved_left))
    return out


def soften_hem(body, legs_rig, fade):
    """Низ корпуса над ногами (полоса fade px ниже бедра) плавно растворяется в ногах Qwen под ним, без прямого среза."""
    from PIL import ImageDraw
    a = np.array(body.getchannel("A")).astype(np.float32)
    h, w = a.shape
    rows = np.arange(h)[:, None].astype(np.float32)
    for leg in legs_rig.values():
        m = Image.new("L", body.size, 0)
        ImageDraw.Draw(m).polygon([tuple(p) for p in leg["poly"]], fill=255)
        mm = np.array(m) > 0
        hip = leg["hip"][1]
        k = np.clip((hip + fade - rows) / fade, 0, 1)  # ниже бедра, где ноги Qwen уже непрозрачные
        a = np.where(mm, a * np.broadcast_to(k, a.shape), a)
    out = body.copy()
    out.putalpha(Image.fromarray(a.astype(np.uint8)))
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("rig", type=Path)
    p.add_argument("--name", required=True)
    p.add_argument("--a", type=Path, required=True, help="кадр Qwen для шага a (вырезанный фон)")
    p.add_argument("--b", type=Path, help="кадр Qwen для шага b (или --b-swap)")
    p.add_argument("--b-swap", action="store_true", help="шаг b — ноги шага a, поменянные местами")
    p.add_argument("--ha", type=Path, help="кадр Qwen полшага перед шагом a (необязательно) -> _ha.png")
    p.add_argument("--hb", type=Path, help="кадр Qwen полшага перед шагом b -> _hb.png")
    p.add_argument("--mirror-ha", action="store_true")
    p.add_argument("--mirror-hb", action="store_true")
    p.add_argument("--mirror-a", action="store_true", help="кадр сгенерирован от отражённого исходника — отразить обратно")
    p.add_argument("--mirror-b", action="store_true")
    p.add_argument("--cut", type=int, help="линия, ниже которой ноги берутся из Qwen (px исходника)")
    p.add_argument("--blend", type=int, default=30)
    p.add_argument("--pad-x", type=int, default=90, help="запас полосы ног по X за контурами ног rig")
    p.add_argument("--lag", type=float, default=0.08)
    p.add_argument("--stub", type=int, default=0, help="обрубок исходных ног ниже бедра, px")
    p.add_argument("--arm-grow", type=int, default=25, help="запас зоны рук, где из кадра Qwen убираются кисти, px")
    p.add_argument("--hem", type=int, default=28, help="плавный переход низа корпуса в ноги Qwen, px")
    p.add_argument("--swap-arms", action="store_true", help="руки в противофазе к ногам Qwen: поменять фазы рук местами")
    a = p.parse_args()

    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    src = load_cut(rig)
    rig_c = dict(rig, cut=False)
    legs_rig = {k: v for k, v in rig["legs"].items() if k.startswith("leg")}
    cut_y = a.cut or min(l["hip"][1] for l in legs_rig.values())
    xs = [pt[0] for l in legs_rig.values() for pt in l["poly"]]
    x0, x1 = min(xs) - a.pad_x, max(xs) + a.pad_x

    ground = src.getbbox()[3]
    # обрубок исходных ног (stub) не нужен — под туникой будут ноги Qwen, иначе виден прямой срез
    rig_c["stub"] = a.stub + a.hem  # корпус до бедра + полоса перехода, дальше стирается
    body, parts = cq.split(src, rig_c)
    body = soften_hem(body, legs_rig, a.hem)
    arms_polys = [l["poly"] for k, l in rig["legs"].items() if not k.startswith("leg")]
    arm_mask = poly_union(src.size, arms_polys, a.arm_grow) & ~poly_union(src.size, [l["poly"] for l in legs_rig.values()])
    arms_rig = copy.deepcopy(rig_c)
    arms_rig["legs"] = {k: v for k, v in rig_c["legs"].items() if not k.startswith("leg")}
    still = copy.deepcopy(arms_rig)
    still.pop("motion", None)
    for l in still["legs"].values():
        l["swing"] = 0
    still["swing"] = 0

    # «стоит» — исходные ноги как есть
    stand = cq.render(body, parts, dict(still, legs={**still["legs"], **{k: dict(v, swing=0, knee_bend=0, knee_shorten=0) for k, v in legs_rig.items()}}), 0.0)

    half_rig = copy.deepcopy(arms_rig)  # полшага: руки и опускание корпуса на половину
    for l in half_rig["legs"].values():
        l["swing"] = l.get("swing", half_rig.get("swing", 18)) * 0.5
    if half_rig.get("motion"):
        half_rig["motion"]["bob"] = half_rig["motion"].get("bob", 0) * 0.5

    frames = [stand]
    jobs = [(a.a, a.mirror_a, 0.75 + a.lag, arms_rig), (a.b, a.mirror_b, 0.25 + a.lag, arms_rig)]
    if a.ha and a.hb:
        jobs += [(a.ha, a.mirror_ha, 0.75 + a.lag, half_rig), (a.hb, a.mirror_hb, 0.25 + a.lag, half_rig)]
    if a.b_swap:
        jobs[1] = ("swap", False, 0.25 + a.lag, arms_rig)
    legs_a = None
    for path, mirror, t, upper_rig in jobs:
        if path == "swap":
            legs = swap_legs(legs_a, legs_rig, body)
            upper = cq.render(body, {k: v for k, v in parts.items() if not k.startswith("leg")}, upper_rig, t if not a.swap_arms else t + 0.5)
            f = Image.new("RGBA", src.size, (0, 0, 0, 0))
            f.alpha_composite(legs)
            f.alpha_composite(upper)
            frames.append(f)
            print("b: ноги из шага a поменяны местами")
            continue
        q = Image.open(path).convert("RGBA")
        if mirror:
            q = ImageOps.mirror(q)
        iou, s, dx, dy = register(src, q, cut_y)
        print(path.name, "iou %.3f scale %.2f dx %d dy %d" % (iou, s, dx, dy))
        legs = legs_layer(place(q, src.size, s, dx, dy), cut_y, x0, x1, a.blend, keep_x=(min(xs), max(xs)))
        legs = drop_arms(legs, arm_mask)
        # длина ног: опорная стопа на той же земле, что у «стоит» (растяжение только по вертикали от линии бёдер)
        lb = legs.getbbox()[3]
        k = (ground - cut_y) / max(1, lb - cut_y)
        if 0.85 < k < 1.2 and abs(k - 1) > 0.01:
            lh = legs.height
            legs = legs.transform(legs.size, Image.AFFINE, (1, 0, 0, 0, 1 / k, cut_y - cut_y / k), resample=Image.BICUBIC)
        print("   legs stretch %.3f" % k)
        if legs_a is None:
            legs_a = legs
        tt = t if not a.swap_arms else t + 0.5
        upper = cq.render(body, {k: v for k, v in parts.items() if not k.startswith("leg")}, upper_rig, tt)
        f = Image.new("RGBA", src.size, (0, 0, 0, 0))
        f.alpha_composite(legs)
        f.alpha_composite(upper)
        frames.append(f)

    box = None
    for f in frames:
        b = f.getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    for f, k in zip(frames, ["s", "a", "b", "ha", "hb"]):
        f.crop(box).save(cq.DEFAULT_OUT / f"{a.name}_{k}.png")
    print("->", cq.DEFAULT_OUT / f"{a.name}_[sab].png")


if __name__ == "__main__":
    main()
