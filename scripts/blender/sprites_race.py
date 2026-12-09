"""Sprint Race art: a track hurdle, a gold trophy and the menu card (trophy with a blue and a pink shoe).

The hurdle stands on the bottom edge of its image, so the game can put that edge on the track.
"""
from render_sprites import *


def turn(sc, angle):
    """Turns every object around the vertical axis, for a three-quarter view."""
    for ob in sc.objects:
        if ob.type not in {"CAMERA", "LIGHT"}:
            ob.matrix_world = Matrix.Rotation(angle, 4, "Z") @ ob.matrix_world


def a_hurdle():
    sc = reset(256, 256)
    white = mat("white", "#F7F4F0", rough=0.3)
    red = mat("red", "#EE2B35", rough=0.28)
    W, H = 2.2, 1.6
    rbox("bar", (W, 0.2, 0.34), (0, 0, H - 0.17), stripe_mat("#EE2B35", "#FFFFFF", 2.4), width=0.09)
    for x in (-W / 2 + 0.12, W / 2 - 0.12):
        rbox("post", (0.14, 0.14, H - 0.3), (x, 0.05, (H - 0.3) / 2 + 0.05), white, width=0.06)
        rbox("foot", (0.2, 0.9, 0.12), (x, 0.3, 0.06), red, width=0.05)
    turn(sc, -0.5)
    # Frame so the feet touch the bottom edge of the image
    dg = bpy.context.evaluated_depsgraph_get()
    xs, zs = [], []
    for ob in sc.objects:
        if ob.type in {"CAMERA", "LIGHT"}:
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            w = ev.matrix_world @ v.co
            xs.append(w.x)
            zs.append(w.z)
        ev.to_mesh_clear()
    size = max(max(xs) - min(xs), max(zs) - min(zs)) * 1.04
    make_camera(sc, ((min(xs) + max(xs)) / 2, -30, min(zs) + size / 2 - 0.01), size)
    render(sc, "race-hurdle")


def trophy(loc=(0, 0, 0), size=1.0):
    gold = mat("gold", "#FFC83A", rough=0.18, metal=0.85, coat=1.0, emit=0.12)
    dark = mat("base", "#3A3F7A", rough=0.3, coat=0.8)
    parts = []
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.7, location=(0, 0, 1.25))
    cup = bpy.context.active_object
    for v in cup.data.vertices:
        if v.co.z > 0:
            v.co.z *= 0.25
        v.co.x *= 1.0
    bpy.ops.object.shade_smooth()
    cup.data.materials.append(gold)
    parts.append(cup)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.7, depth=0.5, location=(0, 0, 1.5))
    rim = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    rim.data.materials.append(gold)
    parts.append(rim)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.12, radius2=0.3, depth=0.55, location=(0, 0, 0.42))
    stem = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    stem.data.materials.append(gold)
    parts.append(stem)
    parts.append(rbox("base", (1.0, 0.7, 0.3), (0, 0, 0.0), dark, width=0.08))
    parts.append(rbox("plate", (0.6, 0.04, 0.16), (0, -0.36, 0.0), gold, width=0.03))
    for s in (-1, 1):
        pts = [(s * (0.62 + 0.34 * math.sin(a) - 0.14 * a / math.pi), 1.62 - 0.7 * a / math.pi)
               for a in [math.pi * i / 16 for i in range(17)]]
        h = tube("handle", pts, 0.07, gold)
        parts.append(h)
    white = mat("white", "#FFFFFF", rough=0.25, emit=0.6)
    s = slab("star", star_pts(0.26, 0.12, smooth=3, r=0.2), 0.03, 0.03, white, loc=(0, -0.72, 1.32))
    parts.append(s)
    root = bpy.data.objects.new("trophy", None)
    bpy.context.collection.objects.link(root)
    for p in parts:
        p.parent = root
    root.location = loc
    root.scale = (size, size, size)
    return root


def shoe(color, loc, flip=1, rot=0.0):
    paint = mat("shoe", color, rough=0.3, coat=1.0)
    white = mat("white", "#FFFFFF", rough=0.3)
    upper = [(-0.55, -0.1), (0.55, -0.1), (0.68, 0.0), (0.6, 0.14), (0.25, 0.22), (0.05, 0.42),
             (-0.15, 0.58), (-0.45, 0.6), (-0.6, 0.44), (-0.62, 0.15)]
    sole = [(-0.66, -0.28), (0.72, -0.28), (0.8, -0.14), (0.72, -0.05), (-0.66, -0.05), (-0.72, -0.16)]
    upper = [(x * flip, y) for x, y in upper]
    sole = [(x * flip, y) for x, y in sole]
    if flip < 0:
        upper.reverse()
        sole.reverse()
    root = bpy.data.objects.new("shoe", None)
    bpy.context.collection.objects.link(root)
    for ob in (slab("upper", chaikin(upper, 3, 0.22), 0.18, 0.08, paint, loc=(0, 0, 0)),
               slab("sole", chaikin(sole, 2, 0.2), 0.2, 0.05, white, loc=(0, -0.02, 0))):
        ob.parent = root
    stripe = tube("stripe", [(-0.42 * flip, 0.12), (-0.05 * flip, 0.02), (0.38 * flip, 0.1)], 0.045, white)
    stripe.location = (0, -0.26, 0)
    stripe.parent = root
    root.location = loc
    root.rotation_euler = (0, rot, 0)
    return root


def empties(sc):
    return {ob.name for ob in sc.objects if ob.type == "EMPTY"}


def a_trophy():
    sc = reset()
    trophy()
    fit_camera(sc, fill=0.9, skip=empties(sc))
    render(sc, "race-trophy")


def a_card():
    sc = reset()
    trophy(loc=(0, 0.4, 0.1))
    shoe("#3D96FF", (-1.0, -0.6, 0.0), flip=1, rot=0.25)
    shoe("#FF6FAE", (1.0, -0.6, 0.0), flip=-1, rot=-0.25)
    fit_camera(sc, fill=0.92, skip=empties(sc))
    render(sc, "race-card")


ASSETS = {
    "race-hurdle": a_hurdle,
    "race-trophy": a_trophy,
    "race-card": a_card,
}
