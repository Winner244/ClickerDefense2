"""Раскраска 3D-модели проекцией картинок (спереди / сбоку / сзади) — запускать через Blender.

Цвет пишется в вершины (атрибут Col): у моделей Hunyuan3D сотни тысяч вершин, для спрайтов этого хватает.
Каждая вершина берёт цвет из видов, откуда она видна (луч до камеры не перекрыт), с весом по углу нормали.

  blender -b --python scripts/blender_project_texture.py -- --mesh T/villager_3d.glb ^
      --view T/villager_flat_front.png:0:0 --view T/villager_front.png:0:45 --view T/villager_left.png:90:45 ^
      --view T/villager_right.png:-90:45 --view T/villager_back.png:180:45 --view T/villager_backleft.png:135:45 ^
      --out T/villager_3d_color.glb --preview T/villager_3d_color.png

Картинки: персонаж в полный рост на белом или прозрачном фоне, ортографический вид.
Совмещение с моделью — по рамке фигуры (высота проекции модели = высота фигуры). Оси модели: Z вверх, лицо к -Y.
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--mesh", required=True)
    p.add_argument("--view", action="append", required=True,
                   help="картинка:поворот:наклон[:вес]. Поворот камеры: 0 спереди, 90 слева от персонажа "
                        "(он смотрит влево), -90 справа, 180 сзади, 135 сзади-слева. Наклон: 0 на уровне глаз, 45 игровая камера")
    p.add_argument("--out", required=True)
    p.add_argument("--preview")
    p.add_argument("--emission", type=float, default=0.7, help="доля собственного цвета (запечённый свет картинок)")
    p.add_argument("--debug", action="store_true", help="раскрасить по виду-источнику")
    p.add_argument("--power", type=float, default=2.0, help="резкость перехода между видами")
    a = p.parse_args(argv)
    a.mesh, a.out = os.path.abspath(a.mesh), os.path.abspath(a.out)
    a.preview = a.preview and os.path.abspath(a.preview)
    return a


def parse_view(spec):
    parts = spec.split(":")
    nums = []
    while parts and len(nums) < 3:
        try:
            float(parts[-1])
        except ValueError:
            break
        nums.insert(0, parts.pop())
    if len(nums) == 2:
        nums.append("1")
    return ":".join(parts), float(nums[0]), float(nums[1]), float(nums[2])


def load_image(path):
    """RGBA float [h, w, 4], строка 0 — верх картинки. Белый фон -> прозрачный, края залиты цветом соседей."""
    img = bpy.data.images.load(os.path.abspath(path))
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1].copy()
    rgb, a = px[..., :3], px[..., 3]
    mask = (a > 0.5) & (rgb.min(-1) < 0.94)
    # сжимаем маску на 2 px (на краю смешано с белым фоном) и заливаем фон ближайшим цветом
    m = mask.copy()
    for _ in range(2):
        m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
    col = np.where(m[..., None], rgb, 0)
    filled = m.astype(np.float32)
    for _ in range(40):
        acc = np.zeros_like(col)
        cnt = np.zeros_like(filled)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(np.roll(col * filled[..., None], dy, 0), dx, 1)
            cnt += np.roll(np.roll(filled, dy, 0), dx, 1)
        new = (filled == 0) & (cnt > 0)
        col[new] = acc[new] / cnt[new][:, None]
        filled[new] = 1
    ys, xs = np.nonzero(mask)
    bbox = (xs.min(), xs.max(), ys.min(), ys.max())
    return col, bbox


def sample(img, u, v):
    """Билинейная выборка; u, v — пиксели (float)."""
    h, w = img.shape[:2]
    u = np.clip(u, 0, w - 1.001)
    v = np.clip(v, 0, h - 1.001)
    x0, y0 = u.astype(int), v.astype(int)
    fx, fy = (u - x0)[:, None], (v - y0)[:, None]
    c00, c10 = img[y0, x0], img[y0, x0 + 1]
    c01, c11 = img[y0 + 1, x0], img[y0 + 1, x0 + 1]
    return (c00 * (1 - fx) + c10 * fx) * (1 - fy) + (c01 * (1 - fx) + c11 * fx) * fy


def main():
    a = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=a.mesh)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.context.view_layer.objects.active = meshes[0]
    for o in meshes:
        o.select_set(True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # нормали у Hunyuan3D местами вывернуты внутрь (руки чернеют, проекция не попадает) — выравниваем наружу
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()   # иначе экспорт glTF разбивает вершины по треугольникам (файл ×6)
    me = obj.data
    me.update()

    n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(n, 3)
    no = np.empty(n * 3, dtype=np.float32)
    me.vertices.foreach_get("normal", no)
    no = no.reshape(n, 3)
    zmin, zmax = co[:, 2].min(), co[:, 2].max()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(obj, depsgraph)
    eps = (zmax - zmin) * 0.002

    acc = np.zeros((n, 3), dtype=np.float64)
    wsum = np.zeros(n, dtype=np.float64)
    best_w = np.zeros(n)
    best_k = np.full(n, -1)
    for spec in a.view:
        path, yaw, elev, weight = parse_view(spec)
        img, (bx0, bx1, by0, by1) = load_image(path)
        yr, er = math.radians(float(yaw)), math.radians(float(elev))
        # направление на камеру, ось «вправо» и «вверх» на картинке
        d = np.array([math.sin(yr) * math.cos(er), -math.cos(yr) * math.cos(er), math.sin(er)], np.float32)
        right = np.array([math.cos(yr), math.sin(yr), 0], np.float32)
        up = np.cross(d, right)
        # видимость: луч от вершины к камере ничего не задевает
        vis = np.zeros(n, dtype=bool)
        dv = Vector(d.tolist())
        for i in range(n):
            if no[i] @ d <= -0.05:
                continue
            hit = bvh.ray_cast(Vector(co[i].tolist()) + dv * eps, dv)
            vis[i] = hit[0] is None
        # совмещение по рамке: высота проекции модели = высота фигуры на картинке
        hu, hv = co @ right, co @ up
        s = (by1 - by0) / (hv.max() - hv.min())
        u = (hu - (hu.min() + hu.max()) / 2) * s + (bx0 + bx1) / 2
        v = (hv.max() - hv) * s + by0
        w = (np.clip(no @ d, 0, 1) + 0.05) ** a.power * vis * float(weight)
        smp = sample(img, u, v)
        w = w * (smp.min(1) < 0.9)   # белый фон (вне фигуры на картинке) не брать — иначе белые пятна
        acc += smp * w[:, None]
        k = len([x for x in a.view[:a.view.index(spec)]])
        better = w > best_w
        best_w[better], best_k[better] = w[better], k
        wsum += w
        print(f"{path} -> {d.tolist()}: видно {vis.sum()} из {n}")

    col = np.zeros((n, 3))
    ok = wsum > 1e-6
    col[ok] = acc[ok] / wsum[ok, None]
    # невидимые ни с одного вида — цвет соседей по рёбрам
    ev = np.empty(len(me.edges) * 2, dtype=np.int32)
    me.edges.foreach_get("vertices", ev)
    ev = ev.reshape(-1, 2)
    for _ in range(200):
        if ok.all():
            break
        good = ok[ev[:, 0]] != ok[ev[:, 1]]
        e = ev[good]
        src = np.where(ok[e[:, 0]], e[:, 0], e[:, 1])
        dst = np.where(ok[e[:, 0]], e[:, 1], e[:, 0])
        col[dst] = col[src]
        ok[dst] = True
    print(f"без вида: {(wsum <= 1e-6).sum()} вершин, залиты соседями")
    if a.debug:   # цвет = вид с наибольшим весом, чёрный — ни одного
        pal = np.array([[1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]], float)
        col = np.where(best_k[:, None] >= 0, pal[best_k % 7], 0.0)
    outward = (((co - co.mean(0)) * no).sum(1) > 0).mean()
    print(f"нормали наружу: {outward:.0%}")

    attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    rgba = np.concatenate([col, np.ones((n, 1))], 1).astype(np.float32)
    # картинки в sRGB, атрибут — линейный
    lin = np.where(rgba[:, :3] <= 0.04045, rgba[:, :3] / 12.92, ((rgba[:, :3] + 0.055) / 1.055) ** 2.4)
    rgba[:, :3] = lin
    attr.data.foreach_set("color", rgba.ravel())

    mat = bpy.data.materials.new("Projected")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    ca = nt.nodes.new("ShaderNodeVertexColor")
    ca.layer_name = "Col"
    nt.links.new(ca.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.9
    # свет и тени уже нарисованы на картинках — основную яркость даёт свечение цвета, свет сцены лишь подчёркивает объём
    nt.links.new(ca.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = a.emission
    me.materials.clear()
    me.materials.append(mat)

    bpy.ops.export_scene.gltf(filepath=a.out, export_format="GLB", use_selection=False)
    print("сохранено", a.out)
    if a.preview:
        render_preview(obj, a.preview, zmin, zmax)


def render_preview(obj, path, zmin, zmax):
    """4 ракурса игровой камерой (сверху под 45°): к нам, вниз-влево, влево, от нас."""
    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            continue
    scene.render.film_transparent = True
    scene.render.resolution_x = 512
    scene.render.resolution_y = 640
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.3
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 1.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = (zmax - zmin) * 1.35
    scene.collection.objects.link(cam)
    scene.camera = cam
    center = Vector((0, 0, (zmin + zmax) / 2))
    frames = []
    for i, yaw in enumerate((0, 45, 90, 180)):   # 0 — камера спереди (-Y), 90 — слева от персонажа (+X)
        r = 10
        yr = math.radians(yaw)
        dirv = Vector((math.sin(yr) * math.cos(math.radians(45)), -math.cos(yr) * math.cos(math.radians(45)),
                       math.sin(math.radians(45))))
        cam.location = center + dirv * r
        cam.rotation_euler = (-dirv).to_track_quat("-Z", "Y").to_euler()
        p = path.replace(".png", f"_{i}.png")
        scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        frames.append(p)
    # склейка в один файл
    imgs = [bpy.data.images.load(f) for f in frames]
    w, h = imgs[0].size
    out = np.zeros((h, w * len(imgs), 4), dtype=np.float32)
    for k, im in enumerate(imgs):
        out[:, k * w:(k + 1) * w] = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
    sheet = bpy.data.images.new("sheet", w * len(imgs), h, alpha=True)
    sheet.pixels = out.ravel()
    sheet.filepath_raw = path
    sheet.file_format = "PNG"
    sheet.save()
    print("превью", path)


if __name__ == "__main__":
    main()
