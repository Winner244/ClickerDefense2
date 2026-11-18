"""Генерация картинок через локальный ComfyUI (DreamShaperXL_Lightning).

Примеры:
  python scripts/generate_image.py "wooden defense tower, game asset"
  python scripts/generate_image.py "red apple icon" -n 4 --resize 200x200 --name apple
  python scripts/generate_image.py "soldier, game style" -c                   # без тени, белый фон
  python scripts/generate_image.py "soldier, game style" -t --resize 200x200   # прозрачный фон
  python scripts/generate_image.py "soldier" -N "blurry, text, helmet"        # свой негативный промт
  python scripts/generate_image.py            # спросит промт в консоли

Генерировать лучше в 1024x1024 и уменьшать через --resize (нужен Pillow).
Требуется запущенный ComfyUI (по умолчанию http://127.0.0.1:8188).
"""
import argparse
import io
import json
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = PROJECT_ROOT / "src" / "assets" / "img" / "temp"
DEFAULT_NEGATIVE = "blurry, lowres, text, watermark, signature, jpeg artifacts"

# --clean: просим модель рисовать без фона и тени
# --transparent: --clean + вырезаем фон BiRefNet
BG_REMOVAL_MODEL = "birefnet.safetensors"
CLEAN_PROMPT = "isolated on pure white background, no shadow, no ground"
CLEAN_NEGATIVE = ("shadow, cast shadow, drop shadow, ground, floor, grass, terrain, scenery, "
                  "gradient background, vignette")

DEFAULT_CKPT = "DreamShaperXL_Lightning.safetensors"


def http_json(url, data=None, timeout=30):
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def build_workflow(a, seed):
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": a.checkpoint}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": a.prompt}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["1", 1], "text": a.negative}},
        "4": {"class_type": "EmptyLatentImage",
              "inputs": {"width": a.width, "height": a.height, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0],
            "seed": seed, "steps": a.steps, "cfg": a.cfg,
            "sampler_name": a.sampler, "scheduler": a.scheduler, "denoise": 1.0}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        # PreviewImage пишет во временную папку ComfyUI (чистится при его перезапуске),
        # а не в output — результат забираем по API и сохраняем только в проект.
        "7": {"class_type": "PreviewImage", "inputs": {"images": ["6", 0]}},
    }


def add_bg_removal(wf):
    """Вставляет удаление фона между VAEDecode и сохранением (результат — RGBA)."""
    save_id = next(k for k, v in wf.items() if v["class_type"] == "PreviewImage")
    decoded = wf[save_id]["inputs"]["images"]
    wf["bg1"] = {"class_type": "LoadBackgroundRemovalModel", "inputs": {"bg_removal_name": BG_REMOVAL_MODEL}}
    wf["bg2"] = {"class_type": "RemoveBackground", "inputs": {"bg_removal_model": ["bg1", 0], "image": decoded}}
    # JoinImageWithAlpha сам инвертирует маску, а RemoveBackground отдаёт маску объекта — инвертируем заранее
    wf["bg3"] = {"class_type": "InvertMask", "inputs": {"mask": ["bg2", 0]}}
    wf["bg4"] = {"class_type": "JoinImageWithAlpha", "inputs": {"image": decoded, "alpha": ["bg3", 0]}}
    wf[save_id]["inputs"]["images"] = ["bg4", 0]
    return wf


def slugify(text, limit=40):
    s = re.sub(r"[^a-zA-Z0-9]+", "_", text).strip("_").lower()
    return (s[:limit].rstrip("_") or "image")


def unique_path(folder, stem):
    p = folder / f"{stem}.png"
    i = 1
    while p.exists():
        p = folder / f"{stem}_{i}.png"
        i += 1
    return p


def parse_size(text):
    m = re.fullmatch(r"(\d+)[xх*](\d+)", text.strip().lower())
    if not m:
        raise argparse.ArgumentTypeError("формат: ШИРИНАxВЫСОТА, например 200x200")
    return int(m.group(1)), int(m.group(2))


def resize_png(data, size):
    try:
        from PIL import Image
    except ImportError:
        sys.exit("Для --resize нужен Pillow: python -m pip install pillow")
    img = Image.open(io.BytesIO(data))
    img = img.resize(size, Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def upload_image(host, path):
    """Загружает картинку в ComfyUI (input), возвращает имя для LoadImage."""
    boundary = "----cdboundary" + str(random.randint(0, 10**9))
    data = Path(path).read_bytes()
    crlf = chr(13) + chr(10)
    head = (f"--{boundary}{crlf}Content-Disposition: form-data; name=\"image\"; filename=\"{Path(path).name}\"{crlf}"
            f"Content-Type: image/png{crlf}{crlf}").encode()
    tail = (f"{crlf}--{boundary}{crlf}Content-Disposition: form-data; name=\"overwrite\"{crlf}{crlf}true{crlf}"
            f"--{boundary}--{crlf}").encode()
    body = head + data + tail
    req = urllib.request.Request(f"{host}/upload/image", data=body,
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())["name"]


def add_img2img(wf, image_name, denoise):
    """Заменяет пустой латент на закодированную картинку (img2img)."""
    wf["i1"] = {"class_type": "LoadImage", "inputs": {"image": image_name}}
    wf["i2"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["i1", 0], "vae": ["1", 2]}}
    wf["5"]["inputs"]["latent_image"] = ["i2", 0]
    wf["5"]["inputs"]["denoise"] = denoise
    del wf["4"]
    return wf


def generate_one(a, seed, out_dir, stem):
    wf = build_workflow(a, seed)
    if getattr(a, "init", None):
        add_img2img(wf, upload_image(a.host, a.init), a.denoise)
    if a.transparent:
        add_bg_removal(wf)
    resp = http_json(f"{a.host}/prompt", {"prompt": wf})
    if resp.get("node_errors"):
        raise RuntimeError(f"Ошибка в workflow: {resp['node_errors']}")
    pid = resp["prompt_id"]

    deadline = time.time() + a.timeout
    while time.time() < deadline:
        hist = http_json(f"{a.host}/history/{pid}")
        if pid in hist:
            entry = hist[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI вернул ошибку: {status.get('messages')}")
            images = [img for out in entry.get("outputs", {}).values() for img in out.get("images", [])]
            if images:
                img = images[0]
                q = urllib.parse.urlencode({"filename": img["filename"],
                                            "subfolder": img.get("subfolder", ""),
                                            "type": img.get("type", "output")})
                with urllib.request.urlopen(f"{a.host}/view?{q}", timeout=60) as r:
                    data = r.read()
                if a.resize:
                    data = resize_png(data, a.resize)
                path = unique_path(out_dir, stem)
                path.write_bytes(data)
                return path
        time.sleep(1)
    raise TimeoutError(f"Не дождался результата за {a.timeout} с")


def main():
    p = argparse.ArgumentParser(description="Генерация картинок через ComfyUI в папку проекта")
    p.add_argument("prompt", nargs="?", help="промт (если не указан — спросит)")
    p.add_argument("-N", "--negative", default=DEFAULT_NEGATIVE,
                   help=f"негативный промт, заменяет стандартный (\"{DEFAULT_NEGATIVE}\")")
    p.add_argument("-n", "--count", type=int, default=1, help="сколько картинок")
    p.add_argument("-W", "--width", type=int, default=1024, help="ширина генерации, кратно 8")
    p.add_argument("-H", "--height", type=int, default=1024, help="высота генерации, кратно 8")
    p.add_argument("--resize", type=parse_size, help="уменьшить результат, например 200x200")
    p.add_argument("-c", "--clean", action="store_true",
                   help="промт без фона и тени (белый фон), фон НЕ вырезается")
    p.add_argument("-t", "--transparent", action="store_true",
                   help="вырезать фон BiRefNet -> прозрачный PNG (включает --clean)")
    p.add_argument("--init", type=Path, help="img2img: исходная картинка (размер генерации берётся из неё)")
    p.add_argument("--denoise", type=float, default=0.6, help="img2img: сила перерисовки 0..1 (по умолчанию 0.6)")
    p.add_argument("--steps", type=int, default=6, help="для Lightning 4-8")
    p.add_argument("--cfg", type=float, default=2.0, help="для Lightning 1.5-2.5")
    p.add_argument("--sampler", default="dpmpp_sde")
    p.add_argument("--scheduler", default="karras")
    p.add_argument("--seed", type=int, help="seed (по умолчанию случайный; при -n увеличивается на 1)")
    p.add_argument("-o", "--out", type=Path, default=DEFAULT_OUT, help=f"папка (по умолчанию {DEFAULT_OUT})")
    p.add_argument("--name", help="имя файла без расширения (по умолчанию из промта)")
    p.add_argument("--checkpoint", default=DEFAULT_CKPT)
    p.add_argument("--host", default="http://127.0.0.1:8188")
    p.add_argument("--timeout", type=int, default=600, help="таймаут на одну картинку, с")
    a = p.parse_args()

    if a.width % 8 or a.height % 8:
        sys.exit("Ширина и высота генерации должны быть кратны 8. Для маленьких картинок используйте --resize.")

    if not a.prompt:
        a.prompt = input("Промт: ").strip()
        if not a.prompt:
            sys.exit("Пустой промт.")
    a.host = a.host.rstrip("/")
    if a.clean or a.transparent:
        a.prompt = f"{a.prompt}, {CLEAN_PROMPT}"
        a.negative = f"{a.negative}, {CLEAN_NEGATIVE}"

    try:
        http_json(f"{a.host}/system_stats", timeout=5)
    except (urllib.error.URLError, OSError):
        sys.exit(f"ComfyUI не отвечает на {a.host}. Запустите ComfyUI Desktop.")

    out_dir = a.out if a.out.is_absolute() else (Path.cwd() / a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = a.name or slugify(a.prompt)
    seed = a.seed if a.seed is not None else random.randint(0, 2**32 - 1)

    print(f"Промт:    {a.prompt}")
    print(f"Негатив:  {a.negative}")
    print(f"Фон:      {'вырезается (прозрачный PNG)' if a.transparent else 'не вырезается'}")
    for i in range(a.count):
        s = seed + i
        t0 = time.time()
        path = generate_one(a, s, out_dir, stem)
        print(f"[{i + 1}/{a.count}] seed={s}  {time.time() - t0:.1f}s  ->  {path}")


if __name__ == "__main__":
    main()
