"""Сборка спрайт-листа из картинок temp: вырезает фон (BiRefNet), обрезает по содержимому,
уменьшает ВСЕ кадры одним масштабом (по первому кадру = высота отображения), склеивает в ряд.
Кадры выровнены по низу (ноги) и по центру ячейки; ширина ячейки — целое число пикселей.

Пример (житель: [стоит, шаг левой, шаг правой], высота в игре 160):
  python scripts/make_sheet.py -o src/assets/img/units/villager/villager_left.png --height 160 \\
      src/assets/img/temp/villager_left.png src/assets/img/temp/walk_left_a.png src/assets/img/temp/walk_left_b.png

Животные (кадр = рамка объекта, один масштаб на все ракурсы):
  python scripts/make_sheet.py --measure <все кадры всех ракурсов>      -> max (w, h)
  k = min(cellW / max_w, cellH / max_h)
  python scripts/make_sheet.py -o .../walk_left.png --cell 150x100 --scale k <кадры ракурса>

--no-cut — не вырезать фон (исходники уже прозрачные). --union — кадры cutout на общем холсте: общая рамка, туловище не прыгает.
"""
import argparse
import io
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generate_image as g  # noqa: E402


def cut(host, src):
    name = g.upload_image(host, str(src))
    wf = {"i1": {"class_type": "LoadImage", "inputs": {"image": name}},
          "7": {"class_type": "PreviewImage", "inputs": {"images": ["i1", 0]}}}
    g.add_bg_removal(wf)
    pid = g.http_json(f"{host}/prompt", {"prompt": wf})["prompt_id"]
    while True:
        hist = g.http_json(f"{host}/history/{pid}")
        if pid in hist:
            imgs = [im for o in hist[pid]["outputs"].values() for im in o.get("images", [])]
            if imgs:
                break
            if hist[pid].get("status", {}).get("status_str") == "error":
                raise SystemExit(hist[pid]["status"])
        time.sleep(1)
    im = imgs[0]
    q = urllib.parse.urlencode({"filename": im["filename"], "subfolder": im.get("subfolder", ""),
                                "type": im.get("type", "temp")})
    return Image.open(io.BytesIO(urllib.request.urlopen(f"{host}/view?{q}").read())).convert("RGBA")


def main():
    p = argparse.ArgumentParser(description="Спрайт-лист из кадров с общим масштабом")
    p.add_argument("frames", nargs="+", type=Path, help="кадры по порядку; первый задаёт масштаб")
    p.add_argument("-o", "--out", type=Path, help="куда сохранить лист (не нужен с --measure)")
    p.add_argument("--height", type=int, help="высота первого кадра в игре, px (масштаб всех кадров)")
    p.add_argument("--scale", type=float, help="явный масштаб всех кадров (вместо --height)")
    p.add_argument("--cell", type=g.parse_size, help="фиксированный размер кадра WxH (рамка объекта в игре), "
                                                    "содержимое по низу и центру; без --height/--scale — вписать")
    p.add_argument("--measure", action="store_true", help="только напечатать размеры кадров после вырезки")
    p.add_argument("--no-cut", action="store_true", help="не вырезать фон")
    p.add_argument("--union", action="store_true", help="кадры на общем холсте (cutout): обрезать всех по общей рамке, "
                                                       "чтобы туловище не прыгало между кадрами")
    p.add_argument("--host", default="http://127.0.0.1:8188")
    a = p.parse_args()

    raw = []
    for f in a.frames:
        img = Image.open(f).convert("RGBA") if a.no_cut else cut(a.host, f)
        img.putalpha(img.split()[3].point(lambda v: 0 if v < 40 else v))
        raw.append(img)
    if a.union:
        boxes = [im.getbbox() for im in raw]
        box = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
        raw = [im.crop(box) for im in raw]
    else:
        raw = [im.crop(im.getbbox()) for im in raw]
    if a.measure:
        for f, im in zip(a.frames, raw):
            print(f, im.size)
        print("max", (max(im.width for im in raw), max(im.height for im in raw)))
        return
    if a.scale:
        k = a.scale
    elif a.height:
        k = a.height / raw[0].height
    elif a.cell:
        k = min(min(a.cell[0] / im.width, a.cell[1] / im.height) for im in raw)
    else:
        raise SystemExit("нужен --height, --scale или --cell")
    if not a.out:
        raise SystemExit("нужен -o")
    fr = [im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS) for im in raw]
    if a.cell:
        fw, fh = a.cell
        over = [f.size for f in fr if f.width > fw or f.height > fh]
        if over:
            print("ВНИМАНИЕ: кадры больше ячейки, будут обрезаны:", over)
    else:
        fw = max(f.width for f in fr)
        fh = max(f.height for f in fr)
    sheet = Image.new("RGBA", (fw * len(fr), fh), (0, 0, 0, 0))
    for i, f in enumerate(fr):
        cell = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
        cell.alpha_composite(f.crop((0, 0, min(f.width, fw), min(f.height, fh))) if (f.width > fw or f.height > fh) else f,
                             (max(0, (fw - f.width) // 2), max(0, fh - f.height)))
        sheet.alpha_composite(cell, (i * fw, 0))
    a.out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(a.out, optimize=True)
    print(a.out, sheet.size, "кадр", (fw, fh), "масштаб %.4f" % k, f"{a.out.stat().st_size // 1024} КБ")

if __name__ == "__main__":
    main()
