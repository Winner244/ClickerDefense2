"""Скелет + цикл ходьбы для 3D-модели двуногого и рендер 5 игровых ракурсов — запускать через Blender.

  blender -b --python scripts/blender_walk.py -- --mesh src/assets/img/temp/villager_3d_color.glb ^
      --rig scripts/rigs/villager_3d.json --name villager3d_walk

Суставы — в rig JSON (x, z в координатах модели, глубина y — по вершинам рядом). Веса считаются по расстоянию
до костей с разделением рук/ног/туловища (автовеса Blender на шумных сетках Hunyuan часто падают), затем сглаживаются.
Кадры: src/assets/img/temp/<name>_<ракурс>_<i>.png, камера сверху 45°, ортографическая, одна для всех ракурсов
(корпус в кадре не выравнивается — покачивание сохраняется). Свет закреплён относительно камеры.
Сохраняет и <name>.blend со скелетом и анимацией.
"""
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_project_texture import load_image, sample  # noqa: E402

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "src", "assets", "img", "temp"))
VIEWS = {"left": 90, "frontLeft": 45, "front": 0, "backLeft": 135, "back": 180}

BONES = [  # имя, голова, хвост, родитель
    ("hips", "hips", "spine", None),
    ("spine", "spine", "chest", "hips"),
    ("chest", "chest", "neck", "spine"),
    ("head", "neck", "head_top", "chest"),
]
for s in ("L", "R"):
    BONES += [
        (f"upper_arm.{s}", f"shoulder.{s}", f"elbow.{s}", "chest"),
        (f"forearm.{s}", f"elbow.{s}", f"wrist.{s}", f"upper_arm.{s}"),
        (f"hand.{s}", f"wrist.{s}", f"hand_end.{s}", f"forearm.{s}"),
        (f"thigh.{s}", f"hip.{s}", f"knee.{s}", "hips"),
        (f"shin.{s}", f"knee.{s}", f"ankle.{s}", f"thigh.{s}"),
        (f"foot.{s}", f"ankle.{s}", f"toe.{s}", f"shin.{s}"),
    ]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--mesh", required=True)
    p.add_argument("--rig", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--frames", type=int, default=8)
    p.add_argument("--views", default=",".join(VIEWS))
    p.add_argument("--thigh", type=float, default=28, help="размах бедра вперёд/назад, градусы")
    p.add_argument("--knee", type=float, default=45, help="сгиб колена при переносе ноги")
    p.add_argument("--narrow", type=float, default=8, help="свести ноги к середине, градусы")
    p.add_argument("--arm", type=float, default=22, help="размах руки")
    p.add_argument("--bob", type=float, default=0.025, help="опускание корпуса в шаге, доля роста")
    p.add_argument("--twist", type=float, default=6, help="поворот таза, градусы")
    p.add_argument("--res", type=int, default=480, help="высота кадра рендера, px")
    p.add_argument("--skin", action="append", default=[],
                   help="ракурс=картинка: перед рендером ракурса перекрасить модель этой 2D-картинкой «стоит», "
                        "снятой той же камерой (движение из 3D, цвет из 2D)")
    p.add_argument("--flow", action="append", default=[], help="ракурс=файл.npy из flow_align.py (совмещение деталей с 2D)")
    p.add_argument("--action", default="walk", choices=["walk", "bow"], help="walk — цикл шага; bow — стрельба из лука [прицел, выстрел]")
    p.add_argument("--bow-aim", default="45,12",
                   help="лук: направление стрелы — поворот от «вперёд» (-Y) к левому боку (+X) и наклон вниз, градусы")
    p.add_argument("--bow-len", type=float, default=0.78, help="лук: длина, доля роста")
    p.add_argument("--bow-grip", type=float, default=0.36, help="лук: хват — доля длины от нижнего конца")
    p.add_argument("--bow-lean", type=float, default=0.2, help="лук: наклон верха к спине")
    p.add_argument("--bow-elbow", default="-1,0,0.35", help="лук: направление плеча тянущей руки в мировых осях (x, y, z)")
    p.add_argument("--bow-head", default="0,30", help="лук: голова — доп. поворот к цели и подъём лица, градусы")
    p.add_argument("--bow-thick", type=float, default=0.032, help="лук: толщина плеча")
    p.add_argument("--bow-hand", default="0.04,0.1,-0.12",
                   help="лук: тянущая рука от шеи — к правому плечу, вперёд к цели, вверх")
    p.add_argument("--bow-cant", type=float, default=40, help="лук: наклон вбок от вертикали, градусы")
    p.add_argument("--bow-turn", type=float, default=50, help="лук: корпус боком к цели, градусы")
    p.add_argument("--legs-3d", default="", help="ракурсы через запятую: ноги не из 2D-кадра, а из 3D-раскраски")
    p.add_argument("--mirror-arm", default="", help="ракурсы через запятую: дальняя рука раскрашивается как ближняя")
    p.add_argument("--emission", type=float, default=0.7, help="доля собственного цвета (свет, запечённый в картинки)")
    p.add_argument("--sun", type=float, default=1.5, help="сила солнца (объём при движении)")
    p.add_argument("--world", type=float, default=0.3, help="рассеянный свет (серый — разбеливает цвет)")
    a = p.parse_args(argv)
    a.bow_hand = [float(v) for v in a.bow_hand.split(",")]
    a.bow_elbow = [float(v) for v in a.bow_elbow.split(",")]
    a.bow_head = [float(v) for v in a.bow_head.split(",")]
    a.mesh, a.rig = os.path.abspath(a.mesh), os.path.abspath(a.rig)
    return a


def seg_dist(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


def recolor(me, cattr, base, co, no, path, d, yr, a, flow=None, mirror_arm=None, legs_from_3d=None):
    """Цвет из 2D-картинки «стоит», снятой камерой d: видимые с камеры вершины берут цвет картинки,
    остальные — прежний цвет модели. Рамка проекции подгоняется под рамку фигуры отдельно по ширине и высоте."""
    img, (bx0, bx1, by0, by1) = load_image(os.path.abspath(path))
    right = np.array([math.cos(yr), math.sin(yr), 0.0])
    up = np.cross(d, right)
    n = len(co)
    bm_ = BVHTree.FromPolygons(co.tolist(), [tuple(p.vertices) for p in me.polygons])
    eps = 0.004
    dv = Vector(d.tolist())
    vis = np.zeros(n, bool)
    facing = no @ d
    for i in np.nonzero(facing > -0.05)[0]:
        vis[i] = bm_.ray_cast(Vector(co[i].tolist()) + dv * eps, dv)[0] is None
    hu, hv = co @ right, co @ up
    u = (hu - hu.min()) / (hu.max() - hu.min()) * (bx1 - bx0) + bx0
    v = (hv.max() - hv) / (hv.max() - hv.min()) * (by1 - by0) + by0
    if flow:   # точное совмещение деталей с 2D (scripts/flow_align.py)
        f = sample(np.load(os.path.abspath(flow)), u, v)
        u, v = u + f[:, 0], v + f[:, 1]
    col = sample(img, u, v)
    lin = np.where(col <= 0.04045, col / 12.92, ((col + 0.055) / 1.055) ** 2.4)
    alpha = (vis * np.clip(facing / 0.2, 0, 1))[:, None]
    if legs_from_3d is not None:
        # ноги на 2D-кадре «стоит» в шаге (не там, где у модели) — рисунок ботинок лёг бы мимо ног;
        # ниже подола ноги берут прежний 3D-цвет
        alpha *= (1 - ramp(legs_from_3d - co[:, 2], 0, 0.06))[:, None]
    if mirror_arm is not None:
        # дальняя рука на 2D закрыта телом — берёт раскраску ближней (перчатка, кожа, рукав) по зеркалу x
        from mathutils.kdtree import KDTree
        x, z = co[:, 0], co[:, 2]
        ax = np.abs(x)
        arm = ((ax > mirror_arm["arm_min_x"]) & (z > mirror_arm["arm_bottom_z"]) & (z < mirror_arm["arm_split_z"]))             | ((ax > mirror_arm["shoulder_x"]) & (z >= mirror_arm["arm_split_z"]) & (z < mirror_arm["shoulder_z"]))
        far_s = -np.sign(math.sin(yr))
        near = np.nonzero(arm & (x * far_s < 0))[0]
        far = np.nonzero(arm & (x * far_s > 0))[0]
        kd = KDTree(len(near))
        for k, i in enumerate(near):
            kd.insert(co[i].tolist(), k)
        kd.balance()
        src = np.array([near[kd.find((-co[i, 0], co[i, 1], co[i, 2]))[1]] for i in far])
        lin[far] = lin[src]
        alpha[far] = alpha[src]
        print(f"дальняя рука: {len(far)} вершин раскрашены как ближняя")
    if cattr.domain == "CORNER":   # цвет по углам треугольников: значения вершин -> углы
        lv = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", lv)
        alpha, lin = alpha[lv], lin[lv]
    out = base.copy()
    out[:, :3] = base[:, :3] * (1 - alpha) + lin * alpha
    cattr.data.foreach_set("color", out.ravel())
    print(f"{path}: цвет из 2D у {vis.sum()} вершин")


def ramp(v, a, b):
    """0 при v<=a, 1 при v>=b (плавно)."""
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def slim(co, sl):
    """Худее торс и ноги, руки не трогать. Грудь и плечи срослись с руками — там только глубина (y);
    живот/талия (между ними и руками зазор) — ширина и глубина; ноги — к оси каждой ноги."""
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    ax = np.abs(x)
    # торс по глубине: к средней линии cy
    t_w = ramp(z, sl["torso_z"][0], sl["torso_z"][0] + 0.1) * (1 - ramp(z, sl["torso_z"][1] - 0.1, sl["torso_z"][1]))
    t_w *= 1 - ramp(ax, sl["chest_hw"], sl["chest_hw"] + 0.04)
    belly = (z < sl["belly_top"] + 0.07) & (ax < sl["belly_hw"])
    t_w = np.where(belly, ramp(z, sl["torso_z"][0], sl["torso_z"][0] + 0.1), t_w)
    y[:] = y + (sl["cy"] + (y - sl["cy"]) * sl["torso_depth"] - y) * t_w
    # живот и талия по ширине (выше — грудь срослась с руками)
    b_w = belly * ramp(z, sl["torso_z"][0], sl["torso_z"][0] + 0.1) * (1 - ramp(z, sl["belly_top"], sl["belly_top"] + 0.07))
    x[:] = x + (x * sl["belly_width"] - x) * b_w
    # ноги: к оси ноги (центр сечения ноги на этой высоте), стопы слабее
    leg = (z < sl["leg_top"]) & ~((ax > sl["belly_hw"]) & (z > sl["leg_top"] - 0.1))
    l_w = leg * (1 - ramp(z, sl["leg_top"] - 0.1, sl["leg_top"]))
    l_w *= 1 - (1 - sl["foot_keep"]) * (1 - ramp(z, sl["ankle_z"] - 0.06, sl["ankle_z"]))
    for sx in (1, -1):
        side = leg & (sx * x > 0)
        zs = z[side]
        bins = np.round(zs / 0.02).astype(int)
        for b in np.unique(bins):
            idx = np.nonzero(side)[0][bins == b]
            cx = (x[idx].min() + x[idx].max()) / 2
            cyl = (y[idx].min() + y[idx].max()) / 2
            w = l_w[idx]
            x[idx] += (cx + (x[idx] - cx) * sl["leg"] - x[idx]) * w
            y[idx] += (cyl + (y[idx] - cyl) * sl["leg"] - y[idx]) * w
    print("похудел: торс, живот, ноги")


BOW_COLORS = {"bow": (150, 96, 56), "grip": (58, 40, 30), "string": (42, 38, 36),
              "arrow": (132, 92, 56), "head": (52, 52, 55), "fletch": (150, 140, 120)}   # с игрового листа act_bow_down


def flat_mat(name, rgb, emission):
    lin = [((c / 255 + 0.055) / 1.055) ** 2.4 for c in rgb]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Emission Color"].default_value = (*lin, 1)
    b.inputs["Emission Strength"].default_value = emission
    b.inputs["Roughness"].default_value = 0.8
    return m


def tube(name, pts, radius, mat, taper=False):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for k, (pt, v) in enumerate(zip(sp.points, pts)):
        pt.co = (v.x, v.y, v.z, 1)
        if taper:
            pt.radius = 1.0 - k / (len(pts) - 1)   # наконечник: к острию на нет
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    cu.materials.append(mat)
    return ob


def bow_setup(arm, pose, rot, a, H):
    """Стрельба из лука вперёд (к -Y): кадр 1 — прицел (тетива у подбородка, стрела), кадр 2 — выстрел
    (тетива прямая, стрелы нет, рука ушла назад). Корпус боком к цели, левая рука с луком вытянута к цели,
    правая — двухзвенная IK до подбородка. Лук и стрела — простая геометрия, цвета с игрового листа."""
    sc = bpy.context.scene
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    phi, theta = (math.radians(float(v)) for v in a.bow_aim.split(","))
    A = Vector((math.sin(phi) * math.cos(theta), -math.cos(phi) * math.cos(theta), -math.sin(theta)))
    Ah = Vector((A.x, A.y, 0)).normalized()
    # дерево лука и стрелы — со светом сцены (блик вдоль плеча, как на эталоне), остальное — ровный цвет
    mats = {k: flat_mat(k, c, a.emission * (0.45 if k in ("bow", "arrow", "head") else 1.0)) for k, c in BOW_COLORS.items()}

    def empty(name):
        e = bpy.data.objects.new(name, None)
        sc.collection.objects.link(e)
        return e

    t_aim, t_elbow, t_draw = empty("aimL"), empty("elbowR"), empty("drawR")
    for bname, t in (("upper_arm.L", t_aim), ("forearm.L", t_aim), ("hand.L", t_aim),
                     ("upper_arm.R", t_elbow), ("forearm.R", t_draw), ("hand.R", t_draw)):
        c = pose[bname].constraints.new("DAMPED_TRACK")
        c.target = t
        c.track_axis = "TRACK_Y"
    mw = arm.matrix_world

    def P(b, tail=False):
        pb = pose[b]
        return mw @ (pb.tail if tail else pb.head)

    sets = []
    for fi, release in ((1, False), (2, True)):
        sc.frame_set(fi)
        for pb in pose:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
        rot(pose["hips"], Z, -a.bow_turn * 0.5)            # левое плечо к цели
        rot(pose["chest"], Z, -a.bow_turn * 0.5)
        # голова вдоль стрелы: поворот к цели и чуть вверх — лицо видно камере сверху
        rot(pose["head"], Z, a.bow_turn * 0.9 + a.bow_head[0], X, -a.bow_head[1])
        for s_ in ("L", "R"):
            nar = a.narrow if s_ == "L" else -a.narrow
            rot(pose[f"thigh.{s_}"], X, 0, Y, -nar * 0.4)  # стойка: ноги шире, чем при ходьбе
            rot(pose[f"foot.{s_}"], X, 0, Y, nar * 0.4)
        for pb in pose:
            pb.keyframe_insert("rotation_quaternion", frame=fi)
            pb.keyframe_insert("location", frame=fi)
        bpy.context.view_layer.update()
        SL, SR, neck = P("upper_arm.L"), P("upper_arm.R"), P("head")
        L1, L2 = pose["upper_arm.R"].bone.length, pose["forearm.R"].bone.length
        t_aim.location = SL + A * 3
        # тянущая рука как на эталоне: плечо вверх и в сторону (локоть выше плеча), предплечье к подбородку
        edir = Vector(a.bow_elbow).normalized()   # в мировых осях: -X — к правому боку (на экране влево)
        elbow = SR + edir * L1
        chin = Vector((neck.x, neck.y, neck.z + a.bow_hand[2])) + Ah * a.bow_hand[1] + Ah.cross(Z) * a.bow_hand[0]
        hand = elbow + (chin - elbow).normalized() * L2
        if release:
            hand += -Ah * 0.03
        t_elbow.location, t_draw.location = elbow, hand
        for e in (t_aim, t_elbow, t_draw):
            e.keyframe_insert("location", frame=fi)
        bpy.context.view_layer.update()
        grip = (P("hand.L") + P("hand.L", True)) / 2
        nock = (P("hand.R") + P("hand.R", True)) / 2
        Lb, depth = a.bow_len * H, (0.42 if not release else 0.3) * a.bow_len
        Zp = (Z - A * Z.dot(A) + Y * a.bow_lean).normalized()   # верх лука к спине — на экране лук длиннее
        cant = math.radians(a.bow_cant)
        Zb = Zp * math.cos(cant) + A.cross(Zp).normalized() * math.sin(cant)
        # хват в нижней части лука: верхнее плечо длиннее (доля a.bow_grip от низа); дуга к лучнику, концы загнуты
        lo, hi = -a.bow_grip * Lb, (1 - a.bow_grip) * Lb

        def at(sv, dp=depth):
            t = sv / (hi if sv > 0 else -lo)
            return grip + Zb * sv - A * dp * t * t + A * 0.04 * (max(0.0, abs(t) - 0.8) / 0.2) ** 2

        limb = [at(sv) for sv in np.linspace(lo, hi, 61)]
        objs = [tube(f"bow{fi}", limb, a.bow_thick, mats["bow"])]
        # тёмные кожаные обмотки: хват, верхнее плечо у конца, наконечники-зацепы
        for k, (u0, u1, rad) in enumerate(((-0.07, 0.07, 1.25), (0.8, 0.86, 1.15), (0.97, 1.0, 1.1), (-1.0, -0.96, 1.1))):
            band = [at(u * (hi if u > 0 else -lo)) for u in np.linspace(u0, u1, 6)]
            objs.append(tube(f"band{fi}_{k}", band, a.bow_thick * rad, mats["grip"]))
        top, bot = limb[-1], limb[0]
        objs.append(tube(f"string{fi}", [top, nock, bot] if not release else [top, bot], 0.0035, mats["string"]))
        if not release:
            ad = (grip - nock).normalized()            # стрела от тетивы через хват
            tip = grip + ad * 0.34
            objs.append(tube(f"arrow{fi}", [nock - ad * 0.05, tip], 0.012, mats["arrow"]))
            objs.append(tube(f"head{fi}", [tip, tip + ad * 0.06, tip + ad * 0.13], 0.045, mats["head"], taper=True))
            objs.append(tube(f"fletch{fi}", [nock - ad * 0.04, nock + ad * 0.1], 0.016, mats["fletch"]))
        sets.append((fi, objs))
    for fi, objs in sets:
        for ob in objs:
            for f in (1, 2):
                ob.hide_render = f != fi
                ob.keyframe_insert("hide_render", frame=f)
    sc.frame_end = 2
    print(f"лук: ракурсы рендерятся кадрами [прицел, выстрел]")
    return 2


def main():
    a = parse_args()
    rig = json.load(open(a.rig, encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=a.mesh)
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    me = obj.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(n, 3)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    zmin, zmax = co[:, 2].min(), co[:, 2].max()
    H = zmax - zmin

    # живот выпирает вперёд (Hunyuan достраивает объём по фронтальной картинке): поджать перед торса
    # к линии груди, плавно по высоте и ширине
    fl = rig.get("flatten_front")
    if fl:
        z0, z1 = fl["z"]
        t = np.clip((co[:, 2] - z0) / (z1 - z0), 0, 1)
        fz = np.sin(t * math.pi)                                   # 0 на краях диапазона, 1 в середине
        fx = np.clip(1 - (np.abs(co[:, 0]) - fl["x"]) / 0.08, 0, 1)  # у края по ширине — плавно на нет
        over = np.minimum(co[:, 1] - fl["y_limit"], 0)              # насколько вершина впереди линии
        co[:, 1] -= over * (1 - fl["keep"]) * fz * fx
        me.vertices.foreach_set("co", co.ravel())
        me.update()
        print(f"живот поджат: до {-(over * (1 - fl['keep']) * fz * fx).min():.3f}")

    # поджать торс по направлениям (живот в три четверти): часть, выступающая дальше limit вдоль dir, уходит назад
    for fd in rig.get("flatten_dirs", []):
        dv = np.array([fd["dir"][0], fd["dir"][1], 0.0])
        dv /= np.linalg.norm(dv)
        z0, z1 = fd["z"]
        ax = np.abs(co[:, 0])
        # руки не трогать: ниже — отдельная зона рук, выше пояса руки срослись с телом — там только середина
        torso = ~((ax > rig["arm_min_x"]) & (co[:, 2] < rig["arm_split_z"]))
        torso = torso * np.where(co[:, 2] >= rig["arm_split_z"], 1 - ramp(ax, fd.get("ref_hw", 0.2), fd.get("ref_hw", 0.2) + 0.04), 1.0)
        proj = co @ dv
        band = lambda lo, hi: (torso > 0.5) & (co[:, 2] > lo) & (co[:, 2] < hi)
        chest = proj[band(*fd["ref_z"]) & (np.abs(co[:, 0]) < fd.get("ref_hw", 0.2))].max()   # без плеч и рук
        limit = chest + fd.get("offset", 0.0)
        t = np.clip((co[:, 2] - z0) / (z1 - z0), 0, 1)
        w = np.clip(np.sin(t * math.pi), 0, 1) ** 0.5 * torso
        over = np.maximum(proj - limit, 0)
        print(f"поджатие {fd['dir']}: грудь {chest:.3f}, живот до {proj[band(z0, z1)].max():.3f}, сдвиг до {(over * w).max():.3f}")
        co -= (over * (1 - fd.get("keep", 0.0)) * w)[:, None] * dv
        me.vertices.foreach_set("co", co.ravel())
        me.update()

    sl = rig.get("slim")
    if sl:
        slim(co, sl)
        me.vertices.foreach_set("co", co.ravel())
        me.update()

    # суставы: x, z из разметки (R — зеркально), y — средняя глубина вершин рядом (носок — передний край)
    joints = {}
    for name, (x, z) in rig["joints"].items():
        for side, sx in (("L", 1), ("R", -1)) if name.endswith(".L") else (("", 1),):
            key = name[:-1] + side if side else name
            jx = x * sx
            near = co[(np.abs(co[:, 0] - jx) < 0.06) & (np.abs(co[:, 2] - z) < 0.04)]
            if len(near) == 0:
                jy = 0.0
            elif name.startswith("toe"):
                jy = near[:, 1].min() + 0.03
            else:
                jy = (near[:, 1].min() + near[:, 1].max()) / 2
            joints[key] = Vector((jx, jy, z))

    # скелет
    arm_data = bpy.data.armatures.new("Rig")
    arm = bpy.data.objects.new("Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for bname, h, t, parent in BONES:
        eb = arm_data.edit_bones.new(bname)
        eb.head, eb.tail = joints[h], joints[t]
        eb.align_roll(Vector((0, -1, 0)))
        if parent:
            eb.parent = arm_data.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")

    # веса по расстоянию до костей с масками областей
    x, z = co[:, 0], co[:, 2]
    amx, asz, lsz = rig["arm_min_x"], rig["arm_split_z"], rig["leg_split_z"]
    abz = rig["arm_bottom_z"]
    arm_zone = (z < asz) & (z > abz) & (np.abs(x) > amx)   # кисти и предплечья, отдельно от тела
    # перемычки сетки между кистью/предплечьем и телом (Hunyuan сращивает близкие части) — удалить,
    # иначе при взмахе руки тянутся тёмной дугой
    fv = np.empty(len(me.polygons) * 3, np.int32)
    me.polygons.foreach_get("vertices", fv)
    fv = fv.reshape(-1, 3)
    za = arm_zone[fv]
    bridge = za.any(1) & ~za.all(1) & (z[fv].max(1) < asz - 0.06)
    if bridge.any():
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[int(i)] for i in np.nonzero(bridge)[0]], context="FACES_ONLY")
        bm.to_mesh(me)
        bm.free()
        print(f"удалено перемычек рука-тело: {bridge.sum()} треугольников")
    W = np.zeros((n, len(BONES)))
    for k, (bname, h, t, _) in enumerate(BONES):
        d = seg_dist(co, np.array(joints[h]), np.array(joints[t]))
        if bname.endswith((".L", ".R")):
            sx = 1 if bname.endswith(".L") else -1
            if bname.split(".")[0] in ("upper_arm", "forearm", "hand"):
                allowed = np.where(z < asz, arm_zone & (sx * x > 0), (sx * x > 0.12) & (z > abz))
            else:
                allowed = (z < lsz + rig.get("leg_reach", 0.12)) & (sx * x > -0.03) & ~arm_zone
        else:
            allowed = ~arm_zone & ~(z < lsz - 0.08)
        W[:, k] = np.where(allowed, 1.0 / (d + 0.01) ** 4, 0)
    orphan = W.sum(1) == 0
    if orphan.any():
        print(f"ВНИМАНИЕ: {orphan.sum()} вершин без костей")
    W /= np.maximum(W.sum(1, keepdims=True), 1e-12)
    ev = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", ev)
    ev = ev.reshape(-1, 2)
    ev = ev[~((arm_zone[ev[:, 0]] != arm_zone[ev[:, 1]]) & (z[ev].max(1) < asz - 0.06))]
    for _ in range(4):   # сглаживание по рёбрам: без резких швов на сгибах
        acc = np.zeros_like(W)
        cnt = np.zeros(n)
        np.add.at(acc, ev[:, 0], W[ev[:, 1]])
        np.add.at(acc, ev[:, 1], W[ev[:, 0]])
        np.add.at(cnt, ev[:, 0], 1)
        np.add.at(cnt, ev[:, 1], 1)
        W = 0.5 * W + 0.5 * acc / np.maximum(cnt, 1)[:, None]
    for k, (bname, *_rest) in enumerate(BONES):
        vg = obj.vertex_groups.new(name=bname)
        idx = np.nonzero(W[:, k] > 0.01)[0]
        for i in idx:
            vg.add([int(i)], float(W[i, k]), "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    obj.parent = arm

    # цвет: свечение = запечённый свет картинок (как в blender_project_texture.py)
    if True:
        mat = bpy.data.materials.new("VC")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        ca = nt.nodes.new("ShaderNodeVertexColor")
        ca.layer_name = me.color_attributes[0].name
        nt.links.new(ca.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(ca.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = a.emission
        bsdf.inputs["Roughness"].default_value = 0.9
        me.materials.clear()
        me.materials.append(mat)

    # анимация: повороты в мировых осях (X — вперёд/назад, Z — поворот), перевод в локальные оси кости
    pose = arm.pose.bones
    for pb in pose:
        pb.rotation_mode = "QUATERNION"

    def rot(pb, axis, deg, axis2=None, deg2=0.0):
        """Поворот в мировых осях; второй поворот (axis2) выполняется первым."""
        r = Matrix.Rotation(math.radians(deg), 3, axis)
        if axis2 is not None:
            r = r @ Matrix.Rotation(math.radians(deg2), 3, axis2)
        m = pb.bone.matrix_local.to_3x3()
        pb.rotation_quaternion = (m.inverted() @ r @ m).to_quaternion()

    N = a.frames
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, N
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    if a.action == "bow":
        N = bow_setup(arm, pose, rot, a, H)
    for i in range(N if a.action == "walk" else 0):
        ph = 2 * math.pi * i / N
        for s, off in (("L", 0.0), ("R", math.pi)):
            p = ph + off
            fwd = math.sin(p)                       # 1 — нога впереди
            thigh = -a.thigh * fwd                  # минус = вперёд (лицо к -Y)
            knee = a.knee * max(0.0, math.cos(p)) + 5   # сгиб при переносе (нога идёт вперёд)
            # ноги сведены ближе к середине: бедро поворачивается внутрь вокруг оси Y, стопа — обратно (подошва ровно)
            nar = a.narrow if s == "L" else -a.narrow
            rot(pose[f"thigh.{s}"], X, thigh, Y, nar)
            rot(pose[f"shin.{s}"], X, knee)
            rot(pose[f"foot.{s}"], X, -0.6 * (thigh + knee) * 0.5, Y, -nar)
            arm_a = a.arm * fwd                      # рука против ноги своей стороны
            rot(pose[f"upper_arm.{s}"], X, arm_a)
            rot(pose[f"forearm.{s}"], X, -(8 + 12 * max(0.0, -fwd)))
            rot(pose[f"hand.{s}"], X, 0)
        hp = pose["hips"]
        hp.location = (0, 0, 0)
        # корпус ниже всего при опоре на две ноги (ноги разведены), выше — при переносе
        drop = a.bob * H * math.sin(ph) ** 2
        hp.location = hp.bone.matrix_local.to_3x3().inverted() @ Vector((0, 0, -drop))
        rot(hp, Z, -a.twist * math.sin(ph))
        rot(pose["spine"], X, -3)
        rot(pose["chest"], Z, a.twist * 1.3 * math.sin(ph))
        rot(pose["head"], Z, -a.twist * 0.3 * math.sin(ph))
        for pb in pose:
            pb.keyframe_insert("rotation_quaternion", frame=i + 1)
            pb.keyframe_insert("location", frame=i + 1)

    # кадр N+1 — «стоит»: ноги сведены (narrow), без шага и покачивания
    for pb in (pose if a.action == "walk" else []):
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    if a.action == "walk":
        for s in ("L", "R"):
            nar = a.narrow if s == "L" else -a.narrow
            rot(pose[f"thigh.{s}"], X, 0, Y, nar)
            rot(pose[f"foot.{s}"], X, 0, Y, -nar)
            rot(pose[f"forearm.{s}"], X, -8)
        rot(pose["spine"], X, -3)
        for pb in pose:
            pb.keyframe_insert("rotation_quaternion", frame=N + 1)
            pb.keyframe_insert("location", frame=N + 1)

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{a.name}.blend"))

    # рендер
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.render.film_transparent = True
    sc.render.resolution_x = int(a.res * (1.3 if a.action == "bow" else 0.8))   # лук и стрела шире фигуры
    sc.render.resolution_y = a.res
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("W")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = a.world
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = a.sun
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = H * 1.25 * (1.3 / 0.8 if a.action == "bow" else 1.0)   # ortho_scale — по широкой стороне
    sc.collection.objects.link(cam)
    sc.camera = cam
    center = Vector((0, 0, zmin + H * 0.45))
    e = math.radians(45)
    skins = dict(x.split("=", 1) for x in a.skin)
    flows = dict(x.split("=", 1) for x in a.flow)
    mirror_rig = {"arm_min_x": rig["arm_min_x"], "arm_bottom_z": rig["arm_bottom_z"], "arm_split_z": rig["arm_split_z"],
                  "shoulder_x": rig.get("shoulder_x", 0.22), "shoulder_z": rig.get("shoulder_z", 0.40)}
    cattr = me.color_attributes[0]
    base = np.empty(len(cattr.data) * 4, np.float32)
    cattr.data.foreach_get("color", base)
    base = base.reshape(-1, 4)
    rest = co.copy()   # поза покоя (после правки живота) — проекция по ней
    nrm = np.empty(n * 3, np.float32)
    me.vertices.foreach_get("normal", nrm)
    nrm = nrm.reshape(n, 3)
    for view in a.views.split(","):
        yr = math.radians(VIEWS[view])
        dirv = Vector((math.sin(yr) * math.cos(e), -math.cos(yr) * math.cos(e), math.sin(e)))
        if view in skins:
            recolor(me, cattr, base, rest, nrm, skins[view], np.array(dirv), yr, a, flows.get(view),
                    mirror_rig if view in a.mirror_arm.split(",") else None,
                    rig["leg_split_z"] - 0.06 if view in a.legs_3d.split(",") else None)
        elif skins:
            cattr.data.foreach_set("color", base.ravel())
        cam.location = center + dirv * 10
        cam.rotation_euler = (-dirv).to_track_quat("-Z", "Y").to_euler()
        # свет сверху-слева относительно экрана — одинаково во всех ракурсах
        sun.rotation_euler = cam.rotation_euler.copy()
        sun.rotation_euler.rotate_axis("Y", math.radians(-35))
        sun.rotation_euler.rotate_axis("X", math.radians(-25))
        for i in range(N + 1 if a.action == "walk" else N):
            sc.frame_set(i + 1)
            suffix = "stand" if i == N else str(i)
            sc.render.filepath = os.path.join(OUT, f"{a.name}_{view}_{suffix}.png")
            bpy.ops.render.render(write_still=True)
    print("готово", a.name)


main()
