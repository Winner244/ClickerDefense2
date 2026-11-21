"""Анимация ходьбы четвероногого из частей (cutout): туловище неподвижно, ноги вращаются в бедре и колене.

Исходник — животное в профиль (мордой влево), стоит, все 4 ноги видны и не перекрывают друг друга.
Ноги вырезаются многоугольниками из rig-файла; дальние ноги рисуются за туловищем, ближние — поверх.
Туловище остаётся одной картинкой во всех кадрах, поэтому не «уезжает» вбок, а положения ног задаются углами.

Пример:
  python scripts/cutout_quadruped.py scripts/rigs/deer_left.json --frames 8 --preview
  python scripts/cutout_quadruped.py scripts/rigs/deer_left.json --debug    # картинка с контурами частей и шарнирами

Rig-файл (координаты в пикселях исходника):
{
  "image": "src/assets/img/temp/deer_stand_left.png",
  "cut": true,                       # вырезать фон BiRefNet (нужен ComfyUI); false — исходник уже прозрачный
  "legs": {
    "front_near": {
      "poly": [[x, y], ...],         # контур ноги от места крепления (чуть выше брюха) до копыта
      "hip": [x, y],                 # шарнир плеча/бедра (верх ноги)
      "knee": [x, y],                # шарнир колена (запястья у передних, скакательного у задних)
      "near": true,                  # ближняя нога — поверх туловища; дальняя — за ним
      "phase": 0.0,                  # фаза в цикле (0..1); диагональные пары — одинаковая фаза
      "knee_dir": 1                  # куда сгибается колено при подъёме: 1 — копыто назад, -1 — вперёд
    }, ...
  },
  "swing": 18,                       # размах ноги в бедре, градусы (вперёд/назад)
  "knee_bend": 35,                   # сгиб колена при переносе ноги, градусы
  "bob": 3,                          # покачивание туловища вверх-вниз, px исходника
  "blend": 24                        # высота мягкого перехода верха ноги в туловище, px
}
"""
import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = PROJECT_ROOT / "src" / "assets" / "img" / "temp"


def load_source(rig):
    path = PROJECT_ROOT / rig["image"]
    if rig.get("cut", True):
        import make_sheet  # noqa: E402 — BiRefNet через ComfyUI
        img = make_sheet.cut("http://127.0.0.1:8188", path)
    else:
        img = Image.open(path).convert("RGBA")
    img.putalpha(img.getchannel("A").point(lambda v: 0 if v < 40 else v))
    return img


def poly_mask(size, poly):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
    return m


def split(src, rig):
    """Туловище (без ног) и вырезанные ноги. Верх ноги плавно растворяется, чтобы шов не был виден."""
    blend = rig.get("blend", 24)
    src = recolor_legs(src, rig)
    body_alpha = src.getchannel("A").copy()
    legs = {}
    for name, leg in rig["legs"].items():
        m = poly_mask(src.size, leg["poly"])
        hip_y = leg["hip"][1]
        top = min(p[1] for p in leg["poly"])
        # прозрачность ноги: сверху (выше бедра) плавно 0 -> 1, чтобы переход в туловище был мягким
        grad = Image.new("L", src.size, 0)
        gd = ImageDraw.Draw(grad)
        for y in range(src.size[1]):
            if y >= hip_y:
                v = 255
            elif y <= top:
                v = 0
            else:
                v = int(255 * min(1, (y - top) / max(1, min(blend, hip_y - top))))
            gd.line([(0, y), (src.size[0], y)], fill=v)
        leg_alpha = Image.composite(src.getchannel("A"), Image.new("L", src.size, 0), m)
        leg_alpha = Image.composite(leg_alpha, Image.new("L", src.size, 0), grad)
        piece = src.copy()
        piece.putalpha(leg_alpha)
        legs[name] = piece
        # из туловища убираем ногу ниже бедра + stub: обрубок у бедра остаётся в туловище,
        # чтобы при повороте ноги у брюха не появлялась дыра
        below = Image.new("L", src.size, 0)
        ImageDraw.Draw(below).rectangle([0, hip_y + rig.get("stub", 20), src.size[0], src.size[1]], fill=255)
        erase = Image.composite(m, Image.new("L", src.size, 0), below).filter(ImageFilter.MaxFilter(leg.get("erase_grow", rig.get("erase_grow", 5))))
        body_alpha = Image.composite(Image.new("L", src.size, 0), body_alpha, erase)
    body = src.copy()
    body.putalpha(keep_main_component(body_alpha))
    return body, legs


def recolor_legs(src, rig):
    """
    Подгонка цвета ног прямо в исходнике (до нарезки, чтобы обрубок в туловище и нога совпадали):
    нога, которую модель перекрасила (например, в чёрный), берёт цвет ноги из color_like.
    Выше бедра + color_from цвет исходный, к бедру + color_fade плавно переходит в новый.
    """
    out = src.copy()
    for name, leg in rig["legs"].items():
        like = leg.get("color_like")
        if not like:
            continue
        m = poly_mask(src.size, leg["poly"])
        piece = src.copy()
        piece.putalpha(Image.composite(src.getchannel("A"), Image.new("L", src.size, 0), m))
        ref = src.copy()
        ref.putalpha(Image.composite(src.getchannel("A"), Image.new("L", src.size, 0),
                                     poly_mask(src.size, rig["legs"][like]["poly"])))
        hip_y = leg["hip"][1]
        colored = match_color(piece, ref, leg.get("tone", 1.0),
                              from_y=hip_y + leg.get("color_from", 0), full_y=hip_y + leg.get("color_fade", 80),
                              rig_dark_from=leg.get("keep_dark", 12),
                              hoof_y=max(p[1] for p in leg["poly"]) - leg.get("hoof", 45))
        colored.putalpha(src.getchannel("A"))
        out = Image.composite(colored, out, m)
    return out


def match_color(piece, ref, tone=1.0, from_y=0, full_y=0, rig_dark_from=12, hoof_y=None):
    """
    Перенос цвета: среднее и разброс каналов RGB ноги подгоняются под ногу-образец; tone < 1 — темнее.
    Сверху (до from_y) цвет исходный — как у туловища, к full_y плавно переходит в новый.
    """
    import numpy as np
    src = np.array(piece.convert("RGB"), dtype=np.float32)
    a = np.array(piece.getchannel("A"))
    r = np.array(ref.convert("RGB"), dtype=np.float32)
    ra = np.array(ref.getchannel("A"))
    rows = np.arange(a.shape[0])[:, None]
    # статистика — только по шерсти ноги (без копыт и контура)
    sm = (a > 200) & (rows >= full_y) & (src.mean(axis=2) > rig_dark_from + 10)
    rm = (ra > 200) & (rows >= full_y) & (r.mean(axis=2) > rig_dark_from + 30)
    out = src.copy()
    for c in range(3):
        # умножение канала: средний цвет шерсти ноги -> средний цвет образца (тени и блики сохраняются)
        gain = min(3.0, r[..., c][rm].mean() / max(1.0, src[..., c][sm].mean()))
        out[..., c] = src[..., c] * gain * tone
    w = np.clip((rows - from_y) / max(1, full_y - from_y), 0, 1)[..., None].astype(np.float32)
    # контур (почти чёрное) не перекрашиваем
    lum = src.mean(axis=2, keepdims=True)
    w = w * np.clip((lum - rig_dark_from) / 8, 0, 1)
    # копыта (низ ноги) не перекрашиваем
    if hoof_y is not None:
        w = w * np.clip((hoof_y - rows) / 12, 0, 1)[..., None]
    out = src * (1 - w) + out * w
    out = np.clip(out, 0, 255).astype(np.uint8)
    res = Image.fromarray(out, "RGB").convert("RGBA")
    res.putalpha(piece.getchannel("A"))
    return res


def keep_main_component(alpha):
    """Убрать из туловища мелкие оторванные куски (остатки контура ног)."""
    import numpy as np
    from scipy import ndimage
    a = np.array(alpha)
    labels, n = ndimage.label(a > 20)
    if n <= 1:
        return alpha
    sizes = ndimage.sum(np.ones_like(a), labels, range(1, n + 1))
    main = 1 + int(np.argmax(sizes))
    a[labels != main] = 0
    return Image.fromarray(a)


def split_leg(piece, knee):
    """Нога -> (бедро, голень) по горизонтали через колено, с перекрытием, чтобы не было щели."""
    w, h = piece.size
    upper = piece.copy()
    lower = piece.copy()
    ky = int(knee[1])
    ua = upper.getchannel("A")
    ImageDraw.Draw(ua).rectangle([0, ky + 4, w, h], fill=0)
    upper.putalpha(ua)
    la = lower.getchannel("A")
    ImageDraw.Draw(la).rectangle([0, 0, w, ky - 4], fill=0)
    lower.putalpha(la)
    return upper, lower


def rotate_about(img, angle, center):
    # PIL: angle > 0 — против часовой; у нас «вперёд» = влево (животное смотрит влево) = по часовой
    return img.rotate(-angle, resample=Image.BICUBIC, center=tuple(center))


def leg_frame(piece, leg, t, rig):
    """Нога в фазе t: бедро качается синусом, колено сгибается, пока нога переносится вперёд."""
    a = 2 * math.pi * (t + leg.get("phase", 0))
    swing = leg.get("swing", rig.get("swing", 18)) * math.sin(a)  # >0 — нога вынесена вперёд (влево)
    # перенос вперёд — когда угол растёт (cos > 0): нога в воздухе, колено согнуто
    lift = max(0.0, math.cos(a))
    knee = leg.get("knee_bend", rig.get("knee_bend", 35)) * lift * leg.get("knee_dir", 1)
    upper, lower = split_leg(piece, leg["knee"])
    if rig.get("axis"):
        return leg_frame_axis(upper, lower, leg, a, lift, rig)
    # ракурс в три четверти: согнутая голень уходит назад «вглубь» — укорачиваем её к колену,
    # чтобы нога не ломалась вбок (knee_shorten — доля укорочения при полном сгибе)
    shorten = leg.get("knee_shorten", rig.get("knee_shorten", 0)) * lift
    if shorten > 0:
        s = 1 - shorten
        ky = leg["knee"][1]
        lower = lower.transform(lower.size, Image.AFFINE, (1, 0, 0, 0, 1 / s, ky - ky / s), resample=Image.BICUBIC)
    out = Image.new("RGBA", piece.size, (0, 0, 0, 0))
    # копыто назад при сгибе = поворот голени против часовой (вправо) => «вперёд»-угол отрицательный
    out.alpha_composite(rotate_about(lower, -knee, leg["knee"]))
    out.alpha_composite(upper)
    return rotate_about(out, swing, leg["hip"])


def shear_about(img, cy, sx, sy):
    """Сдвиг точек ниже линии y = cy вдоль (sx, sy) пропорционально расстоянию до неё:
    X = x + sx*(y-cy), Y = cy + (1+sy)*(y-cy). Нога «качается» по направлению (sx, sy), а не поворачивается."""
    k = 1 + sy
    return img.transform(img.size, Image.AFFINE, (1, -sx / k, sx * cy / k, 0, 1 / k, cy - cy / k),
                         resample=Image.BICUBIC)


def leg_frame_axis(upper, lower, leg, a, lift, rig):
    """
    Ракурс в три четверти: нога ходит вдоль туловища. axis — направление «вперёд» на экране
    (проекция направления движения на землю, напр. вниз-влево [-0.82, 0.58]).
    Вынос вперёд — копыто смещается по axis; сгиб колена — голень уходит назад (против axis) и вверх.
    """
    ax, ay = rig["axis"]
    swing = math.sin(math.radians(leg.get("swing", rig.get("swing", 18)))) * math.sin(a)
    bend = math.sin(math.radians(leg.get("knee_bend", rig.get("knee_bend", 35)))) * lift * leg.get("knee_dir", 1)
    ky = leg["knee"][1]
    # голень: назад вдоль оси + укорочение (подъём копыта)
    shorten = leg.get("knee_shorten", rig.get("knee_shorten", 0.3)) * lift
    lower = shear_about(lower, ky, -ax * bend, -ay * bend - shorten)
    out = Image.new("RGBA", upper.size, (0, 0, 0, 0))
    out.alpha_composite(lower)
    out.alpha_composite(upper)
    return shear_about(out, leg["hip"][1], ax * swing, ay * swing)


def smoothstep(x):
    import numpy as np
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def animate_body(body, rig, t):
    """
    Живое туловище одной картинкой (без швов): плавная деформация вокруг шарниров.
    rig["motion"]:
      bob      — подъём/опускание корпуса, px (дважды за цикл: каждая диагональная пара ног)
      bob_phase— сдвиг фазы подпрыгивания (доли цикла)
      tilt     — наклон корпуса вперёд/назад, градусы, pivot — "tilt_pivot"
      head     — {pivot, amp, freq, lag, x0, x1, y0, y1}: кивок головы; вес 1 левее x0 и выше y0, 0 правее x1 / ниже y1
      tail     — {pivot, amp, freq, lag, x0, x1[, y0, y1]}: покачивание хвоста; вес 0 левее x0, 1 правее x1
                 (хвост слева от туловища — поменять местами x0/x1); y0/y1 — то же по вертикали (0 выше y0, 1 ниже y1)
    Углы положительные — по часовой стрелке на экране.
    """
    import numpy as np
    from scipy import ndimage
    m = rig.get("motion")
    w, h = body.size
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    sx, sy = xs.copy(), ys.copy()  # откуда брать исходный пиксель для каждого выходного (обратное отображение)

    def rotate(px, py, ang_deg, weight):
        nonlocal sx, sy
        a = -math.radians(ang_deg) * weight
        dx, dy = sx - px, sy - py
        sx, sy = px + dx * np.cos(a) - dy * np.sin(a), py + dx * np.sin(a) + dy * np.cos(a)

    if m:
        tail = m.get("tail")
        if tail:
            wt = smoothstep((xs - tail["x0"]) / (tail["x1"] - tail["x0"]))
            if "y0" in tail:
                wt = wt * smoothstep((ys - tail["y0"]) / (tail["y1"] - tail["y0"]))
            ang = tail["amp"] * math.sin(2 * math.pi * (tail.get("freq", 1) * t + tail.get("lag", 0)))
            rotate(tail["pivot"][0], tail["pivot"][1], ang, wt)
        head = m.get("head")
        if head:
            wx = 1 - smoothstep((xs - head["x0"]) / (head["x1"] - head["x0"]))
            wy = 1 - smoothstep((ys - head["y0"]) / (head["y1"] - head["y0"]))
            ang = head["amp"] * math.sin(2 * math.pi * (head.get("freq", 2) * t + head.get("lag", 0)))
            rotate(head["pivot"][0], head["pivot"][1], ang, wx * wy)
        if m.get("tilt"):
            ang = m["tilt"] * math.sin(2 * math.pi * (t + m.get("tilt_lag", 0)))
            rotate(m["tilt_pivot"][0], m["tilt_pivot"][1], ang, np.ones_like(xs))
        bob = m.get("bob", 0) * abs(math.sin(2 * math.pi * (t + m.get("bob_phase", 0))))
        sy = sy - bob
    arr = np.array(body, dtype=np.float32)
    a = arr[..., 3:4] / 255.0
    pre = np.concatenate([arr[..., :3] * a, arr[..., 3:4]], axis=2)
    out = np.empty_like(pre)
    for c in range(4):
        out[..., c] = ndimage.map_coordinates(pre[..., c], [sy, sx], order=1, mode="constant", cval=0)
    al = out[..., 3:4]
    rgb = np.where(al > 0.5, out[..., :3] / np.maximum(al / 255.0, 1e-3), 0)
    res = np.concatenate([np.clip(rgb, 0, 255), np.clip(al, 0, 255)], axis=2).astype(np.uint8)
    return Image.fromarray(res, "RGBA")


def render(body, legs, rig, t):
    w, h = body.size
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    far = [n for n, l in rig["legs"].items() if not l.get("near")]
    near = [n for n, l in rig["legs"].items() if l.get("near")]
    for n in far:
        frame.alpha_composite(leg_frame(legs[n], rig["legs"][n], t, rig))
    if rig.get("motion"):
        shifted = animate_body(body, rig, t)
    else:
        bob = rig.get("bob", 3) * abs(math.sin(2 * math.pi * t))  # туловище чуть ниже, когда ноги расставлены
        shifted = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        shifted.alpha_composite(body, (0, int(round(bob))))
    frame.alpha_composite(shifted)
    for n in near:
        frame.alpha_composite(leg_frame(legs[n], rig["legs"][n], t, rig))
    return frame


def debug_image(src, rig, out):
    img = Image.new("RGBA", src.size, (255, 255, 255, 255))
    img.alpha_composite(src)
    d = ImageDraw.Draw(img)
    colors = {"front_near": (255, 0, 0), "front_far": (255, 160, 0), "back_near": (0, 90, 255), "back_far": (0, 200, 200)}
    for n, leg in rig["legs"].items():
        c = colors.get(n, (255, 0, 255))
        d.line([tuple(p) for p in leg["poly"]] + [tuple(leg["poly"][0])], fill=c, width=3)
        for key in ("hip", "knee"):
            x, y = leg[key]
            d.ellipse([x - 7, y - 7, x + 7, y + 7], outline=c, width=3)
    img.convert("RGB").save(out)
    print("debug:", out)


def main():
    p = argparse.ArgumentParser(description="Ходьба четвероногого из частей")
    p.add_argument("rig", type=Path)
    p.add_argument("--frames", type=int, default=8)
    p.add_argument("--name", help="префикс выходных файлов (по умолчанию — имя rig-файла)")
    p.add_argument("--preview", action="store_true", help="GIF и лист кадров на белом фоне для просмотра")
    p.add_argument("--preview-width", type=int, default=360)
    p.add_argument("--frame-ms", type=int, default=140)
    p.add_argument("--debug", action="store_true", help="только картинка с контурами ног и шарнирами")
    a = p.parse_args()

    rig = json.loads(a.rig.read_text(encoding="utf-8"))
    name = a.name or a.rig.stem
    src = load_source(rig)
    if a.debug:
        debug_image(src, rig, DEFAULT_OUT / f"{name}_rig_debug.png")
        return

    body, legs = split(src, rig)
    frames = [render(body, legs, rig, i / a.frames) for i in range(a.frames)]
    # общая рамка по всем кадрам
    box = None
    for f in frames:
        b = f.getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    frames = [f.crop(box) for f in frames]
    for i, f in enumerate(frames):
        f.save(DEFAULT_OUT / f"{name}_f{i}.png", optimize=True)
    print("frames:", len(frames), "size:", frames[0].size, "->", DEFAULT_OUT / f"{name}_f*.png")

    if a.preview:
        k = a.preview_width / frames[0].width
        size = (a.preview_width, int(frames[0].height * k))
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
        strip.save(DEFAULT_OUT / f"{name}_preview_strip.png")
        print("preview:", gif)


if __name__ == "__main__":
    main()
