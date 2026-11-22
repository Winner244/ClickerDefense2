"""Редактирование картинки по текстовой инструкции через локальный ComfyUI (Qwen-Image-Edit-2511).

Хорошо подходит для поворотов персонажа, смены позы, правок одежды при сохранении внешности.

Примеры:
  python scripts/edit_image.py hero.png "Rotate the character to face left, side profile view"
  python scripts/edit_image.py hero.png "Show the character from behind" -n 3 -t
  python scripts/edit_image.py hero.png "Make the hood green" --no-lightning --steps 30

Нужны модели в ComfyUI:
  diffusion_models/qwen_image_edit_2511_fp8mixed.safetensors
  text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors
  vae/qwen_image_vae.safetensors
  loras/Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors  (быстрый режим, 4 шага)
"""
import argparse
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generate_image as g  # noqa: E402

UNET = "qwen_image_edit_2511_fp8mixed.safetensors"
CLIP = "qwen_2.5_vl_7b_fp8_scaled.safetensors"
VAE = "qwen_image_vae.safetensors"
LIGHTNING_LORA = "Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors"


def build_workflow(a, image_name, seed, ref_name=None):
    model = ["u1", 0]
    wf = {
        "u1": {"class_type": "UNETLoader", "inputs": {"unet_name": UNET, "weight_dtype": "default"}},
        "c1": {"class_type": "CLIPLoader", "inputs": {"clip_name": CLIP, "type": "qwen_image"}},
        "v1": {"class_type": "VAELoader", "inputs": {"vae_name": VAE}},
        "i1": {"class_type": "LoadImage", "inputs": {"image": image_name}},
        "i2": {"class_type": "ImageScaleToTotalPixels",
               "inputs": {"image": ["i1", 0], "upscale_method": "lanczos", "megapixels": a.megapixels,
                          "resolution_steps": 16}},
        "i3": {"class_type": "VAEEncode", "inputs": {"pixels": ["i2", 0], "vae": ["v1", 0]}},
        "p1": {"class_type": "TextEncodeQwenImageEditPlus",
               "inputs": {"clip": ["c1", 0], "prompt": a.prompt, "vae": ["v1", 0], "image1": ["i2", 0],
                          **({"image2": ["r2", 0]} if ref_name else {})}},
        "p2": {"class_type": "FluxKontextMultiReferenceLatentMethod",
               "inputs": {"conditioning": ["p1", 0], "reference_latents_method": "index_timestep_zero"}},
        "n1": {"class_type": "TextEncodeQwenImageEditPlus",
               "inputs": {"clip": ["c1", 0], "prompt": a.negative, "vae": ["v1", 0], "image1": ["i2", 0],
                          **({"image2": ["r2", 0]} if ref_name else {})}},
        "n2": {"class_type": "FluxKontextMultiReferenceLatentMethod",
               "inputs": {"conditioning": ["n1", 0], "reference_latents_method": "index_timestep_zero"}},
    }
    if ref_name:   # вторая картинка (image2) — образец внешности; результат по размеру первой
        wf["r1"] = {"class_type": "LoadImage", "inputs": {"image": ref_name}}
        wf["r2"] = {"class_type": "ImageScaleToTotalPixels",
                    "inputs": {"image": ["r1", 0], "upscale_method": "lanczos", "megapixels": a.megapixels,
                               "resolution_steps": 16}}
    if a.lightning:
        wf["l1"] = {"class_type": "LoraLoaderModelOnly",
                    "inputs": {"model": model, "lora_name": LIGHTNING_LORA, "strength_model": 1.0}}
        model = ["l1", 0]
    wf["m1"] = {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": model, "shift": 3.1}}
    wf["m2"] = {"class_type": "CFGNorm", "inputs": {"model": ["m1", 0], "strength": 1.0}}
    wf["5"] = {"class_type": "KSampler", "inputs": {
        "model": ["m2", 0], "positive": ["p2", 0], "negative": ["n2", 0], "latent_image": ["i3", 0],
        "seed": seed, "steps": a.steps, "cfg": a.cfg, "sampler_name": "euler", "scheduler": "simple",
        "denoise": 1.0}}
    wf["6"] = {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["v1", 0]}}
    wf["7"] = {"class_type": "PreviewImage", "inputs": {"images": ["6", 0]}}
    return wf


def run(a, wf):
    resp = g.http_json(f"{a.host}/prompt", {"prompt": wf})
    if resp.get("node_errors"):
        raise RuntimeError(f"Ошибка в workflow: {resp['node_errors']}")
    pid = resp["prompt_id"]
    deadline = time.time() + a.timeout
    while time.time() < deadline:
        hist = g.http_json(f"{a.host}/history/{pid}")
        if pid in hist:
            entry = hist[pid]
            if entry.get("status", {}).get("status_str") == "error":
                raise RuntimeError(f"ComfyUI вернул ошибку: {entry['status'].get('messages')}")
            images = [img for out in entry.get("outputs", {}).values() for img in out.get("images", [])]
            if images:
                img = images[0]
                q = urllib.parse.urlencode({"filename": img["filename"], "subfolder": img.get("subfolder", ""),
                                            "type": img.get("type", "temp")})
                with urllib.request.urlopen(f"{a.host}/view?{q}", timeout=60) as r:
                    return r.read()
        time.sleep(1)
    raise TimeoutError(f"Не дождался результата за {a.timeout} с")


def main():
    p = argparse.ArgumentParser(description="Правка картинки по инструкции (Qwen-Image-Edit) в папку проекта")
    p.add_argument("image", type=Path, help="исходная картинка")
    p.add_argument("prompt", help="инструкция на английском, например 'Rotate the character to face left'")
    p.add_argument("--ref", type=Path, help="вторая картинка (image2): образец внешности, в промте — «image 2»")
    p.add_argument("-N", "--negative", default="", help="негативный промт")
    p.add_argument("-n", "--count", type=int, default=1, help="сколько вариантов")
    p.add_argument("-t", "--transparent", action="store_true", help="вырезать фон BiRefNet -> прозрачный PNG")
    p.add_argument("--resize", type=g.parse_size, help="уменьшить результат, например 256x256")
    p.add_argument("--no-lightning", dest="lightning", action="store_false",
                   help="без Lightning LoRA (медленнее, используйте --steps 30-40 и --cfg 4)")
    p.add_argument("--steps", type=int, help="шаги (по умолчанию 4 с Lightning, 30 без)")
    p.add_argument("--cfg", type=float, help="CFG (по умолчанию 1 с Lightning, 4 без)")
    p.add_argument("--megapixels", type=float, default=1.0, help="размер обработки, Мп")
    p.add_argument("--seed", type=int)
    p.add_argument("-o", "--out", type=Path, default=g.DEFAULT_OUT, help=f"папка (по умолчанию {g.DEFAULT_OUT})")
    p.add_argument("--name", help="имя файла без расширения (по умолчанию из промта)")
    p.add_argument("--host", default="http://127.0.0.1:8188")
    p.add_argument("--timeout", type=int, default=900)
    a = p.parse_args()

    a.steps = a.steps or (4 if a.lightning else 30)
    a.cfg = a.cfg if a.cfg is not None else (1.0 if a.lightning else 4.0)
    a.host = a.host.rstrip("/")
    try:
        g.http_json(f"{a.host}/system_stats", timeout=5)
    except (urllib.error.URLError, OSError):
        sys.exit(f"ComfyUI не отвечает на {a.host}. Запустите ComfyUI Desktop.")

    out_dir = a.out if a.out.is_absolute() else (Path.cwd() / a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = a.name or g.slugify(a.prompt)
    seed = a.seed if a.seed is not None else random.randint(0, 2**32 - 1)
    image_name = g.upload_image(a.host, a.image)
    ref_name = g.upload_image(a.host, a.ref) if a.ref else None

    for i in range(a.count):
        s = seed + i
        t0 = time.time()
        wf = build_workflow(a, image_name, s, ref_name)
        if a.transparent:
            g.add_bg_removal(wf)
        data = run(a, wf)
        if a.resize:
            data = g.resize_png(data, a.resize)
        path = g.unique_path(out_dir, stem)
        path.write_bytes(data)
        print(f"[{i + 1}/{a.count}] seed={s}  {time.time() - t0:.1f}s  ->  {path}")


if __name__ == "__main__":
    main()
