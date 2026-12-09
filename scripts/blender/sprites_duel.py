"""Balloon Battle art: glossy party balloons, a golden one, an ice one and a spiky one.

Every balloon sprite is framed the same way (see balloon_camera), so the game can
draw them all with one size rule.
"""
from render_sprites import *

# Balloon body: a sphere stretched up and pinched toward the knot.
STRETCH = 1.18
# Fixed framing for all balloons, so the body is the same size in every sprite.
FRAME = 3.0
FRAME_Z = -0.12


def balloon(color, loc=(0, 0, 0), size=1.0, rough=0.22, metal=0.0, emit=0.0, tilt=0.0):
    m = mat("balloon", color, rough=rough, metal=metal, coat=1.0, coat_rough=0.04, emit=emit)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1, location=(0, 0, 0))
    ob = bpy.context.active_object
    for v in ob.data.vertices:
        z = v.co.z
        pinch = 1 - 0.32 * max(0.0, -z) ** 2
        v.co.x *= pinch
        v.co.y *= pinch
        v.co.z = z * STRETCH
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(m)
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.16, radius2=0.04, depth=0.18,
                                    location=(0, 0, -STRETCH - 0.04))
    knot = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    knot.data.materials.append(m)
    knot.parent = ob
    ob.scale = (size, size, size)
    ob.location = loc
    ob.rotation_euler = (0, tilt, 0)
    return ob


def balloon_camera(sc):
    make_camera(sc, (0, -30, FRAME_Z), FRAME)


def plain(name, color):
    def build():
        sc = reset()
        balloon(color)
        balloon_camera(sc)
        render(sc, name)
    return build


def a_gold():
    sc = reset()
    balloon("#FFC83A", rough=0.16, metal=0.0, emit=0.3)
    white = mat("white", "#FFFFFF", rough=0.25, emit=0.3)
    slab("star", star_pts(0.42, 0.2, smooth=3, r=0.2), 0.05, 0.06, white, loc=(0, -1.02, 0.05))
    balloon_camera(sc)
    render(sc, "balloon-gold")


def a_ice():
    sc = reset()
    balloon("#8FE3FF", rough=0.12, emit=0.15)
    white = mat("white", "#FFFFFF", rough=0.2, emit=0.4)
    arm = 0.5
    for i in range(6):
        a = i / 6 * TAU
        cx, cz = math.cos(a), math.sin(a)
        t = tube("arm", [(0, 0), (cx * arm, cz * arm)], 0.045, white)
        t.location = (0, -1.0, 0.05)
        for s in (-1, 1):
            b = a + s * 0.7
            bx, bz = cx * arm * 0.55, cz * arm * 0.55
            t = tube("twig", [(bx, bz), (bx + math.cos(b) * 0.18, bz + math.sin(b) * 0.18)], 0.035, white)
            t.location = (0, -1.0, 0.05)
    balloon_camera(sc)
    render(sc, "balloon-ice")


def a_spiky():
    sc = reset()
    body = mat("body", "#6E4FA8", rough=0.3, coat=0.8)
    tip = mat("tip", "#F4F0FF", rough=0.25)
    sphere("ball", (0, 0, 0), (0.86, 0.86, 0.86), body)
    n = 56
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - y * y)
        d = Vector((math.cos(golden * i) * r, y, math.sin(golden * i) * r))
        if d.y < -0.62:  # keep the face clear
            continue
        bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.17, radius2=0.0, depth=0.42,
                                        location=d * 0.98)
        cone = bpy.context.active_object
        cone.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        bpy.ops.object.shade_smooth()
        cone.data.materials.append(tip)
    white = mat("eye", "#FFFFFF", rough=0.2)
    dark = mat("pupil", "#1E1630", rough=0.2)
    for sx in (-1, 1):
        sphere("eye", (0.26 * sx, -0.78, 0.12), (0.17, 0.07, 0.17), white)
        sphere("pupil", (0.23 * sx, -0.85, 0.08), (0.08, 0.04, 0.08), dark)
        rbox("brow", (0.3, 0.06, 0.07), (0.28 * sx, -0.84, 0.36), dark,
             width=0.03, rot=(0, -0.45 * sx, 0))
    frown = [(-0.15 + 0.3 * i / 20, -0.28 + 0.08 * math.sin(math.pi * i / 20)) for i in range(21)]
    t = tube("frown", frown, 0.035, dark)
    t.location = (0, -0.86, 0)
    make_camera(sc, (0, -30, 0), FRAME)
    render(sc, "balloon-spiky")


def a_duo():
    sc = reset()
    string = mat("string", "#FFFFFF", rough=0.4)
    balloon("#4FA3FF", loc=(-0.62, 0.3, 0.25), size=0.95, tilt=0.18)
    balloon("#FF7EB6", loc=(0.62, 0, 0.0), size=1.0, tilt=-0.15)
    for x0, z0, x1 in ((-0.42, -0.85, 0.0), (0.45, -1.12, 0.0)):
        pts = [(x0 + (x1 - x0) * t + 0.08 * math.sin(t * 9), z0 + (-2.1 - z0) * t)
               for t in (i / 20 for i in range(21))]
        tube("string", pts, 0.025, string)
    fit_camera(sc, fill=0.9)
    render(sc, "balloon-duo")


ASSETS = {
    "balloon-blue": plain("balloon-blue", "#3D96FF"),
    "balloon-pink": plain("balloon-pink", "#FF6FAE"),
    "balloon-green": plain("balloon-green", "#3DDC97"),
    "balloon-orange": plain("balloon-orange", "#FF8A1C"),
    "balloon-purple": plain("balloon-purple", "#B57BFF"),
    "balloon-gold": a_gold,
    "balloon-ice": a_ice,
    "balloon-spiky": a_spiky,
    "balloon-duo": a_duo,
}
