"""3D-модель (только форма, без текстуры) из картинки через Hunyuan3D-2 во встроенных нодах ComfyUI.

Исходник — персонаж прямо спереди, на белом или прозрачном фоне (например villager_flat_front.png).
Результат — .glb в src/assets/img/temp.

  python scripts/hunyuan3d_shape.py src/assets/img/temp/villager_flat_front.png --name villager

Нужна модель ComfyUI: checkpoints/hunyuan3d-dit-v2.safetensors
(tencent/Hunyuan3D-2, hunyuan3d-dit-v2-0/model.fp16.safetensors).
"""
import argparse
import random
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from generate_image import http_json, upload_image, unique_path  # noqa: E402

OUT_DIR = Path(__file__).resolve().parent.parent / "src" / "assets" / "img" / "temp"


def square_copy(path):
    """Дополняет картинку белыми полями до квадрата: CLIP Vision ужимает в квадрат, и вытянутый персонаж
    иначе получается толстым (модель вдвое шире)."""
    from PIL import Image
    im = Image.open(path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    side = int(max(im.size) * 1.1)
    sq = Image.new("RGB", (side, side), (255, 255, 255))
    sq.paste(bg.convert("RGB"), ((side - im.width) // 2, (side - im.height) // 2))
    out = OUT_DIR / f"_{Path(path).stem}_square.png"
    sq.save(out)
    return out


def build_workflow(image_name, seed, steps, cfg, octree, threshold, prefix):
    return {
        "1": {"class_type": "ImageOnlyCheckpointLoader", "inputs": {"ckpt_name": "hunyuan3d-dit-v2.safetensors"}},
        "2": {"class_type": "LoadImage", "inputs": {"image": image_name}},
        "3": {"class_type": "CLIPVisionEncode", "inputs": {"clip_vision": ["1", 1], "image": ["2", 0], "crop": "none"}},
        "4": {"class_type": "Hunyuan3Dv2Conditioning", "inputs": {"clip_vision_output": ["3", 0]}},
        "5": {"class_type": "EmptyLatentHunyuan3Dv2", "inputs": {"resolution": 3072, "batch_size": 1}},
        "6": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["1", 0], "shift": 1.0}},
        "7": {"class_type": "KSampler", "inputs": {
            "model": ["6", 0], "positive": ["4", 0], "negative": ["4", 1], "latent_image": ["5", 0],
            "seed": seed, "steps": steps, "cfg": cfg, "sampler_name": "euler", "scheduler": "normal", "denoise": 1.0}},
        "8": {"class_type": "VAEDecodeHunyuan3D", "inputs": {
            "samples": ["7", 0], "vae": ["1", 2], "num_chunks": 8000, "octree_resolution": octree}},
        "9": {"class_type": "VoxelToMesh", "inputs": {"voxel": ["8", 0], "algorithm": "surface net", "threshold": threshold}},
        "10": {"class_type": "SaveGLB", "inputs": {"mesh": ["9", 0], "filename_prefix": prefix}},
    }


def main():
    p = argparse.ArgumentParser(description="Hunyuan3D-2: картинка -> форма .glb")
    p.add_argument("image")
    p.add_argument("--name", required=True)
    p.add_argument("--seed", type=int, default=None)
    p.add_argument("--steps", type=int, default=30)
    p.add_argument("--cfg", type=float, default=5.0)
    p.add_argument("--octree", type=int, default=256, help="детализация сетки: 256 обычно, 384-512 точнее и медленнее")
    p.add_argument("--threshold", type=float, default=0.6)
    p.add_argument("--host", default="http://127.0.0.1:8188")
    p.add_argument("--timeout", type=int, default=1800)
    a = p.parse_args()

    seed = a.seed if a.seed is not None else random.randint(0, 2**31)
    wf = build_workflow(upload_image(a.host, square_copy(a.image)), seed, a.steps, a.cfg, a.octree, a.threshold, f"3d/{a.name}")
    resp = http_json(f"{a.host}/prompt", {"prompt": wf})
    if resp.get("node_errors"):
        sys.exit(f"Ошибка в workflow: {resp['node_errors']}")
    pid = resp["prompt_id"]
    t0 = time.time()
    while time.time() - t0 < a.timeout:
        hist = http_json(f"{a.host}/history/{pid}")
        if pid in hist:
            entry = hist[pid]
            st = entry.get("status", {})
            if st.get("status_str") == "error":
                sys.exit(f"ComfyUI вернул ошибку: {st.get('messages')}")
            files = [f for out in entry.get("outputs", {}).values() for v in out.values()
                     if isinstance(v, list) for f in v if isinstance(f, dict) and "filename" in f]
            if files:
                f = files[0]
                q = urllib.parse.urlencode({"filename": f["filename"], "subfolder": f.get("subfolder", ""),
                                            "type": f.get("type", "output")})
                with urllib.request.urlopen(f"{a.host}/view?{q}", timeout=120) as r:
                    data = r.read()
                path = unique_path(OUT_DIR, f"{a.name}_3d").with_suffix(".glb")
                path.write_bytes(data)
                print(f"{path} ({len(data) // 1024} КБ, seed {seed}, {time.time() - t0:.0f} с)")
                return
            if st.get("completed"):
                sys.exit(f"Готово, но файла нет в выводе: {entry.get('outputs')}")
        time.sleep(2)
    sys.exit(f"Не дождался результата за {a.timeout} с")


if __name__ == "__main__":
    main()
