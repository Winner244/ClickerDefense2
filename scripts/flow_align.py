"""Поле сдвигов между 3D-рендером «стоит» и 2D-кадром того же ракурса (оптический поток OpenCV).

Рендер вписывается в рамку фигуры 2D-кадра (как проекция цвета в blender_walk.py --skin), затем для каждого
пикселя ищется, где та же деталь на 2D-кадре (кромка капюшона, лицо, руки). Результат — .npy [h, w, 2]
в пикселях 2D-кадра: blender_walk.py --flow ракурс=файл сдвигает по нему выборку цвета.

  python scripts/flow_align.py --render temp/villager3d_base_frontLeft_stand.png ^
      --ref temp/_skin2d_front_left.png --out temp/_flow_frontLeft.npy
"""
import argparse

import cv2
import numpy as np
from PIL import Image


def figure(img):
    """RGB на сером фоне и рамка фигуры (непрозрачное и не белое)."""
    a = np.asarray(img.convert("RGBA")).astype(np.float32) / 255
    mask = (a[..., 3] > 0.5) & (a[..., :3].min(-1) < 0.94)
    ys, xs = np.nonzero(mask)
    rgb = a[..., :3] * a[..., 3:] + 0.5 * (1 - a[..., 3:])
    return rgb, mask, (xs.min(), xs.max(), ys.min(), ys.max())


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--render", required=True)
    p.add_argument("--ref", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--max", type=float, default=0.08, help="предел сдвига, доля высоты фигуры")
    p.add_argument("--rows", default="0.3,0.42",
                   help="сдвиг действует от верха до первой доли высоты фигуры, к второй сходит на нет (ниже 2D и 3D слишком разные)")
    p.add_argument("--debug", help="картинка проверки: 2D | рендер | 2D, сдвинутый на рендер")
    a = p.parse_args()

    ref, rmask, (bx0, bx1, by0, by1) = figure(Image.open(a.ref))
    h, w = ref.shape[:2]
    ren = Image.open(a.render).convert("RGBA")
    ren = ren.crop(ren.getbbox()).resize((bx1 - bx0 + 1, by1 - by0 + 1), Image.LANCZOS)
    canvas = Image.new("RGBA", (w, h), (128, 128, 128, 255))
    canvas.alpha_composite(ren, (int(bx0), int(by0)))
    rr = np.asarray(canvas.convert("RGB")).astype(np.float32) / 255

    g1 = cv2.cvtColor((rr * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    g2 = cv2.cvtColor((ref * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    # выровнять яркость/контраст рендера под 2D (свет разный) — иначе поток ловит перепады света
    g1 = cv2.equalizeHist(g1)
    g2 = cv2.equalizeHist(g2)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow = dis.calc(g1, g2, None)                      # g2(p + flow) ≈ g1(p)
    flow = cv2.GaussianBlur(flow, (0, 0), sigmaX=max(2.0, h / 120))
    r0, r1 = (float(t) for t in a.rows.split(","))
    fy = (np.arange(h) - by0) / (by1 - by0)
    wrow = np.clip((r1 - fy) / (r1 - r0), 0, 1)[:, None, None]
    flow = (flow * wrow).astype(np.float32)
    lim = a.max * (by1 - by0)
    mag = np.linalg.norm(flow, axis=-1, keepdims=True)
    flow = flow * np.minimum(1, lim / np.maximum(mag, 1e-6))
    np.save(a.out, flow.astype(np.float32))
    print(f"{a.out}: сдвиг средний {mag.mean():.1f} px, максимум {mag.max():.1f} px (предел {lim:.0f})")

    if a.debug:
        gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        warped = cv2.remap((ref * 255).astype(np.uint8), gx + flow[..., 0], gy + flow[..., 1], cv2.INTER_LINEAR)
        out = np.concatenate([(ref * 255).astype(np.uint8), (rr * 255).astype(np.uint8), warped], 1)
        Image.fromarray(out).save(a.debug)


if __name__ == "__main__":
    main()
