"""Bowling Party art: a candy bowling pin, glossy balls for Blue and Pink, and the menu card.

The pin and the balls are framed the same way every time, so the game can scale them
with one rule: the pin stands on the bottom edge and fills the sprite height, the ball
fills the sprite.
"""
from render_sprites import *

# Pin outline as (height, radius) in inches, from a real ten-pin (15 in tall).
PIN_PROFILE = [
    (0.0, 0.0), (0.0, 1.0), (0.75, 1.6), (2.25, 2.1), (4.5, 2.38), (6.5, 2.12),
    (8.5, 1.38), (10.0, 0.94), (11.5, 1.06), (12.75, 1.27), (13.9, 1.05),
    (14.6, 0.6), (15.0, 0.0),
]
PIN_SCALE = 1 / 15
STRIPES = ((9.0, 9.55), (10.15, 10.7))


def pin(loc=(0, 0, 0), size=1.0, tilt=0.0):
    white = mat("pin", "#FFFDF8", rough=0.18, coat=1.0, coat_rough=0.03)
    red = mat("stripe", "#F0304A", rough=0.2, coat=1.0, coat_rough=0.03)
    # Smooth the outline, then sweep it around the up axis
    # Catmull-Rom through the outline points, so the silhouette has no corners
    P = [PIN_PROFILE[0]] + PIN_PROFILE + [PIN_PROFILE[-1]]
    pts = []
    for k in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[k - 1], P[k], P[k + 1], P[k + 2]
        for i in range(12):
            t = i / 12
            pts.append(tuple(0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t
                                    + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t
                                    + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t ** 3)
                             for c in (0, 1)))
    pts.append(PIN_PROFILE[-1])
    pts = [(z, max(0.0, r)) for z, r in pts]
    seg = 64
    verts, faces, mats = [], [], []
    for z, r in pts:
        for j in range(seg):
            a = j / seg * TAU
            verts.append((math.cos(a) * r * PIN_SCALE, math.sin(a) * r * PIN_SCALE, z * PIN_SCALE))
    for k in range(len(pts) - 1):
        zm = (pts[k][0] + pts[k + 1][0]) / 2
        striped = any(a <= zm <= b for a, b in STRIPES)
        for j in range(seg):
            a, b = k * seg + j, k * seg + (j + 1) % seg
            faces.append((a, b, b + seg, a + seg))
            mats.append(1 if striped else 0)
    me = bpy.data.meshes.new("pin")
    me.from_pydata(verts, [], faces)
    me.update()
    for poly, m in zip(me.polygons, mats):
        poly.material_index = m
        poly.use_smooth = True
    ob = link(bpy.data.objects.new("pin", me))
    ob.data.materials.append(white)
    ob.data.materials.append(red)
    ob.scale = (size, size, size)
    ob.location = loc
    ob.rotation_euler = (0, tilt, 0)
    return ob


def ball(color, loc=(0, 0, 0), size=1.0, holes=False):
    m = mat("ball", color, rough=0.12, coat=1.0, coat_rough=0.02)
    ob = sphere("ball", loc, (size, size, size), m)
    if holes:
        dark = mat("hole", "#1B1A33", rough=0.5, coat=0.0)
        for x, z in ((-0.22, 0.38), (0.22, 0.38), (0.05, -0.12)):
            d = Vector((x, -1.0, z)).normalized()
            hole = sphere("hole", Vector(loc) + d * size * 0.97, (0.1 * size, 0.1 * size, 0.04 * size), dark)
            hole.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return ob


def a_pin():
    sc = reset()
    pin()
    # Pin is 1 unit tall; frame 1.04 so it stands on the bottom edge with a little head room
    make_camera(sc, (0, -30, 0.5), 1.04)
    render(sc, "bowling-pin")


def plain_ball(name, color):
    def build():
        sc = reset()
        ball(color)
        make_camera(sc, (0, -30, 0), 2.0)
        render(sc, name)
    return build


def a_card():
    sc = reset()
    for x, y, z, t in ((-0.55, 0.6, 0.0, 0.0), (0.05, 0.9, 0.05, 0.0), (0.62, 0.5, 0.0, -0.5)):
        pin((x, y, z), 1.5, t)
    ball("#4FA3FF", (-0.35, -0.6, 0.38), 0.4, holes=True)
    ball("#FF7EB6", (0.42, -0.9, 0.3), 0.32, holes=True)
    fit_camera(sc, fill=0.92)
    render(sc, "bowling-card")


ASSETS = {
    "bowling-pin": a_pin,
    "bowling-ball-blue": plain_ball("bowling-ball-blue", "#3D96FF"),
    "bowling-ball-pink": plain_ball("bowling-ball-pink", "#FF6FAE"),
    "bowling-card": a_card,
}
