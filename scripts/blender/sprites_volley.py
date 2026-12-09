"""Beach Volley art: two beach balls, a palm tree and the menu card.

The balls fill their sprite edge to edge (radius 1, frame 2.04), so the game draws
them at 2.04 x the ball radius.
"""
from render_sprites import *

BALL_FRAME = 2.04

def beach_ball(colors, cap="#FFFFFF", loc=(0, 0, 0), size=1.0, tilt=(0.9, 0.0, 0.5)):
    """Sphere split into colored wedges between its poles, with white caps, then tilted."""
    mats = [mat("seg%d" % i, c, rough=0.2, coat=1.0, coat_rough=0.05) for i, c in enumerate(colors)]
    cap_mat = mat("cap", cap, rough=0.2, coat=1.0, coat_rough=0.05)
    # Segment count is a multiple of the colors, so wedge edges follow the mesh meridians
    bpy.ops.mesh.primitive_uv_sphere_add(segments=len(colors) * 24, ring_count=64, radius=1, location=(0, 0, 0))
    ob = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    for m in mats + [cap_mat]:
        ob.data.materials.append(m)
    n = len(colors)
    for poly in ob.data.polygons:
        c = poly.center
        if abs(c.z) > 0.94:
            poly.material_index = n
            continue
        ang = math.atan2(c.y, c.x) % TAU
        poly.material_index = int(ang / TAU * n) % n
    ob.scale = (size, size, size)
    ob.location = loc
    ob.rotation_euler = tilt
    return ob


def ball(name, colors):
    def build():
        sc = reset()
        beach_ball(colors)
        make_camera(sc, (0, -30, 0), BALL_FRAME)
        render(sc, name)
    return build


def palm_tree(loc=(0, 0, 0), lean=0.35, height=4.2):
    trunk = mat("trunk", "#B9824A", rough=0.6, coat=0.2)
    ring = mat("ring", "#8E5E30", rough=0.6, coat=0.2)
    leaf = mat("leaf", "#3FBF5A", rough=0.45, coat=0.4)
    dark = mat("leafdark", "#2E9A45", rough=0.45, coat=0.4)
    nut = mat("nut", "#7A4A22", rough=0.4, coat=0.5)
    x0, z0 = loc[0], loc[2]
    spine = [(x0 + lean * (t ** 1.6) * height * 0.35, z0 + t * height) for t in (i / 16 for i in range(17))]
    tube("trunk", spine, 0.2, trunk)
    for i in range(1, 15):
        x, z = spine[i]
        bpy.ops.mesh.primitive_torus_add(major_radius=0.2 - i * 0.004, minor_radius=0.045,
                                         major_segments=32, minor_segments=12, location=(x, -0.02, z))
        bpy.ops.object.shade_smooth()
        bpy.context.active_object.data.materials.append(ring)
    tx, tz = spine[-1]
    for k, (ang, droop, length) in enumerate([(0.25, 0.9, 1.9), (0.9, 0.6, 1.6), (1.6, 0.2, 1.2),
                                               (2.25, 0.6, 1.6), (2.9, 0.9, 1.9), (-0.2, 1.1, 1.5),
                                               (3.35, 1.1, 1.5)]):
        pts_top, pts_bot = [], []
        steps = 18
        for s in range(steps + 1):
            t = s / steps
            px = math.cos(ang) * length * t
            pz = math.sin(ang) * length * t - droop * t * t * length * 0.6
            # Direction of the spine, for the leaf width
            dx = math.cos(ang) * length
            dz = math.sin(ang) * length - 2 * droop * t * length * 0.6
            d = math.hypot(dx, dz)
            nx, nz = -dz / d, dx / d
            w = 0.24 * math.sin(math.pi * min(1, t * 1.15)) + 0.02
            pts_top.append((tx + px + nx * w, tz + pz + nz * w))
            pts_bot.append((tx + px - nx * w, tz + pz - nz * w))
        slab("leaf", pts_top + list(reversed(pts_bot)), 0.02, 0.03,
             leaf if k % 2 == 0 else dark, loc=(0, -0.1 - k * 0.01, 0), res=4)
    for dx, dz in ((-0.14, -0.12), (0.14, -0.1), (0.0, -0.24)):
        sphere("nut", (tx + dx, -0.25, tz + dz), (0.15, 0.15, 0.15), nut)


def a_palm():
    sc = reset(512, 512)
    palm_tree()
    fit_camera(sc, fill=0.95)
    render(sc, "volley-palm")


def a_card():
    sc = reset()
    pole = mat("pole", "#FFFFFF", rough=0.3)
    netm = mat("net", "#2B2D5B", rough=0.5, coat=0.2)
    sand = mat("sand", "#F4D58D", rough=0.7, coat=0.1)
    rbox("sand", (4.2, 1.0, 0.5), (0, 0.4, -1.75), sand, width=0.2)
    for x in (-1.6, 1.6):
        tube("pole", [(x, -1.6), (x, 0.0)], 0.07, pole)
    tube("band", [(-1.6, 0.0), (1.6, 0.0)], 0.07, pole)
    for i in range(1, 8):
        x = -1.6 + i * 0.4
        t = tube("v", [(x, -1.0), (x, 0.0)], 0.022, netm)
        t.location = (0, 0.05, 0)
    for z in (-0.25, -0.5, -0.75, -1.0):
        t = tube("h", [(-1.6, z), (1.6, z)], 0.022, netm)
        t.location = (0, 0.05, 0)
    beach_ball(["#FF5D5D", "#FFD23F", "#4FA3FF", "#FFFFFF", "#3DDC97", "#FF9F1C"],
               loc=(0.35, -0.6, 1.05), size=0.95)
    fit_camera(sc, fill=0.9)
    render(sc, "volley-card")


ASSETS = {
    "volley-ball": ball("volley-ball", ["#FF5D5D", "#FFD23F", "#4FA3FF", "#FFFFFF", "#3DDC97", "#FF9F1C"]),
    "volley-ball-party": ball("volley-ball-party", ["#B57BFF", "#FFD23F", "#FF7EB6", "#FFFFFF", "#7FD1FF", "#FFD23F"]),
    "volley-palm": a_palm,
    "volley-card": a_card,
}
