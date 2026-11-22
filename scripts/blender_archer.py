"""Лучник из модели, сгенерированной по кадру-эталону (Hunyuan3D из act_bow_front_a): поза, лук, стрела и тетива
уже в сетке. Рендер игровой камерой (сверху 45°) под нужные повороты, кадры [прицел, выстрел]:
в «выстреле» стрела и натянутая тетива вырезаются из сетки, между концами лука — прямая тетива.

  blender -b --python scripts/blender_archer.py -- --mesh models3d/villager/archer_color.glb ^
      --rig scripts/rigs/archer_3d.json --name archer --views down=45,up=270,right=315

Кадры: src/assets/img/temp/<name>_<ракурс>_<0|1>.png. Точки стрелы и лука — в rig JSON (координаты Blender).
"""
import argparse
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "src", "assets", "img", "temp"))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--mesh", required=True)
    p.add_argument("--rig", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--views", required=True, help="имя=поворот камеры через запятую")
    p.add_argument("--res", type=int, default=520)
    p.add_argument("--emission", type=float, default=1.0)
    p.add_argument("--sun", type=float, default=0.5)
    p.add_argument("--min-part", type=int, default=300, help="удалить оторванные кусочки сетки меньше стольких вершин")
    a = p.parse_args(argv)
    a.mesh, a.rig = os.path.abspath(a.mesh), os.path.abspath(a.rig)
    return a


def seg_dist(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1), t


def srgb_mat(name, rgb, emission):
    lin = [((c / 255 + 0.055) / 1.055) ** 2.4 for c in rgb]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Emission Color"].default_value = (*lin, 1)
    b.inputs["Emission Strength"].default_value = emission
    return m


def main():
    a = parse_args()
    rig = json.load(open(a.rig, encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=a.mesh)
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = obj.data

    # оторванные кусочки (шум Hunyuan) — убрать, иначе крапинки вокруг фигуры
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    seen, small = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        comp, stack = [], [v]
        seen.add(v.index)
        while stack:
            x = stack.pop()
            comp.append(x)
            for e in x.link_edges:
                o = e.other_vert(x)
                if o.index not in seen:
                    seen.add(o.index)
                    stack.append(o)
        if len(comp) < a.min_part:
            small += comp
    bmesh.ops.delete(bm, geom=small, context="VERTS")
    bm.to_mesh(me)
    bm.free()
    print(f"убрано кусочков: {len(small)} вершин")

    # материал: цвет вершин как есть (свет запечён в картинку)
    mat = bpy.data.materials.new("VC")
    mat.use_nodes = True
    nt = mat.node_tree
    b = nt.nodes["Principled BSDF"]
    ca = nt.nodes.new("ShaderNodeVertexColor")
    ca.layer_name = me.color_attributes[0].name
    nt.links.new(ca.outputs[0], b.inputs["Base Color"])
    nt.links.new(ca.outputs[0], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = a.emission
    me.materials.clear()
    me.materials.append(mat)

    # копия для «выстрела»: без стрелы и натянутой тетивы
    rel = obj.copy()
    rel.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(rel)
    tip, nock = np.array(rig["arrow_tip"]), np.array(rig["arrow_nock"])
    top, bot = np.array(rig["string_top"]), np.array(rig["string_bottom"])
    keep = [np.array(p) for p in rig.get("keep", [])]
    bm = bmesh.new()
    bm.from_mesh(rel.data)
    co = np.array([v.co[:] for v in bm.verts])
    d_ar, _ = seg_dist(co, nock, tip)
    # натянутая тетива — вершины у найденных тонких нитей (archer_strands.npy)
    from mathutils.kdtree import KDTree
    strands = np.load(os.path.join(os.path.dirname(a.mesh), rig["strands"]))
    kd = KDTree(len(strands))
    for i, p_ in enumerate(strands):
        kd.insert(p_.tolist(), i)
    kd.balance()
    near_strand = np.array([kd.find(c.tolist())[2] < rig["strand_r"] for c in co])
    kill = (d_ar < rig["arrow_r"]) | near_strand
    for kp in keep:   # кисти и хват лука не трогать
        kill &= np.linalg.norm(co - kp, axis=1) > rig["keep_r"]
    bmesh.ops.delete(bm, geom=[v for v, k in zip(bm.verts, kill) if k], context="VERTS")
    bm.to_mesh(rel.data)
    bm.free()
    print(f"выстрел: вырезано {int(kill.sum())} вершин стрелы и тетивы")
    cu = bpy.data.curves.new("string", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = rig.get("string_width", 0.004)
    sp = cu.splines.new("POLY")
    sp.points.add(1)
    sp.points[0].co = (*top, 1)
    sp.points[1].co = (*bot, 1)
    string = bpy.data.objects.new("string", cu)
    bpy.context.scene.collection.objects.link(string)
    cu.materials.append(srgb_mat("string", rig.get("string_color", (40, 36, 34)), a.emission))

    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = a.res
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("W")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = a.sun
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.4
    sc.collection.objects.link(cam)
    sc.camera = cam
    e = math.radians(45)
    for spec in a.views.split(","):
        view, yaw = spec.split("=")
        yr = math.radians(float(yaw))
        d = Vector((math.sin(yr) * math.cos(e), -math.cos(yr) * math.cos(e), math.sin(e)))
        cam.location = d * 10
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        sun.rotation_euler = cam.rotation_euler.copy()
        sun.rotation_euler.rotate_axis("Y", math.radians(-35))
        sun.rotation_euler.rotate_axis("X", math.radians(-25))
        for k, (show, hide) in enumerate(((obj, (rel, string)), (rel, (obj,)))):
            show.hide_render = False
            if k == 1:
                string.hide_render = False
            for h in hide:
                h.hide_render = True
            sc.render.filepath = os.path.join(OUT, f"{a.name}_{view}_{k}.png")
            bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{a.name}.blend"))
    print("готово", a.name)


if __name__ == "__main__":
    main()
