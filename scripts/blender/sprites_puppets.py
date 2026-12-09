"""Puppet Show art: the snacks, the stinky sock and the menu card.

The puppets themselves are drawn in the game, because their mouths and eyes move.
The camera looks along +Y, so the front of an object faces -Y and up is +Z.
Sprite names start with "puppets-" so they do not clash with other games.
"""
import random

from render_sprites import *  # noqa: F401,F403


def cone(name, loc, radius, depth, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=radius, radius2=0.0, depth=depth,
                                    location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(material)
    return ob


def torus(name, loc, major, minor, material):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=96,
                                     minor_segments=32, location=loc, rotation=(math.pi / 2, 0, 0))
    ob = bpy.context.active_object
    ob.name = name
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(material)
    return ob


def googly_eye(x, z, size, y=-0.3, look=(0.0, 0.0)):
    """A white eye with a dark pupil and a small shine, looking toward `look` (x, z)."""
    white = mat("eye", "#FFFFFF", rough=0.2)
    dark = mat("pupil", "#1C1530", rough=0.2)
    shine = mat("shine", "#FFFFFF", rough=0.1, emit=0.6)
    sphere("eye", (x, y, z), (size, size * 0.5, size), white)
    px, pz = x + look[0] * size * 0.45, z + look[1] * size * 0.45
    sphere("pupil", (px, y - size * 0.42, pz), (size * 0.5, size * 0.2, size * 0.5), dark)
    sphere("shine", (px - size * 0.16, y - size * 0.55, pz + size * 0.18), (size * 0.14, size * 0.06, size * 0.14), shine)


def chocolate_cookie(name, base="#D9A05B", chip="#4A2A16"):
    dough = mat("dough", base, rough=0.55, coat=0.2)
    bumpy_disc = disc(name, 1.0, 0.28, (0, 0, 0), dough, bevel=0.12)
    noise = bumpy_disc.modifiers.new("wobble", "DISPLACE")
    tex = bpy.data.textures.new("crumb", "CLOUDS")
    tex.noise_scale = 0.35
    noise.texture = tex
    noise.strength = 0.06
    choc = mat("chip", chip, rough=0.3, coat=0.6)
    rnd = random.Random(4)
    for x, z in [(-0.45, 0.4), (0.3, 0.5), (0.55, -0.1), (-0.1, -0.05), (-0.55, -0.35),
                 (0.15, -0.55), (0.0, 0.8), (-0.75, 0.05), (0.7, 0.3)]:
        s = 0.11 + rnd.random() * 0.05
        sphere("chip", (x, -0.15, z), (s, s * 0.6, s * 0.85), choc, rot=(0, rnd.random() * 3, 0))


def a_cookie():
    sc = reset()
    chocolate_cookie("cookie")
    fit_camera(sc)
    render(sc, "puppets-cookie")


def a_cherry():
    sc = reset()
    red = mat("cherry", "#E8203A", rough=0.2, coat=1.0)
    stem = mat("stem", "#5C8A2A", rough=0.5, coat=0.2)
    for x, z, r in [(-0.5, -0.45, 0.6), (0.5, -0.35, 0.6)]:
        sphere("cherry", (x, 0, z), (r, r, r * 0.95), red)
        sphere("dimple", (x, -r * 0.92, z + r * 0.75), (0.12, 0.05, 0.05), mat("dimple", "#A0102A", rough=0.4))
        sphere("shine", (x - 0.22, -r * 0.85, z + 0.2), (0.13, 0.05, 0.08), mat("shine", "#FFFFFF", rough=0.1, emit=0.5),
               rot=(0, 0.6, 0))
    t = tube("stem", [(-0.45, 0.1), (-0.25, 0.6), (0.05, 1.0)], 0.05, stem)
    t.location = (0, 0.05, 0)
    t = tube("stem", [(0.45, 0.2), (0.3, 0.65), (0.05, 1.0)], 0.05, stem)
    t.location = (0, 0.05, 0)
    leaf = slab("leaf", chaikin([(0, 0), (0.25, 0.12), (0.6, 0.1), (0.3, -0.1)], 3, 0.25), 0.02, 0.03,
                mat("leaf", "#3DBB4A", rough=0.35), loc=(0.05, -0.02, 0.98))
    leaf.rotation_euler = (math.pi / 2, -0.3, 0)
    fit_camera(sc)
    render(sc, "puppets-cherry")


def a_donut():
    sc = reset()
    torus("dough", (0, 0, 0), 0.72, 0.4, mat("dough", "#E3A35B", rough=0.5, coat=0.2))
    icing = torus("icing", (0, -0.1, 0), 0.72, 0.37, mat("icing", "#FF7EB6", rough=0.2, coat=0.9))
    icing.scale = (1.0, 0.9, 1.0)
    colors = ["#FFFFFF", "#FFD23F", "#4FA3FF", "#3DDC97", "#B57BFF"]
    rnd = random.Random(7)
    for i in range(34):
        a = rnd.random() * TAU
        b = math.radians(55 + rnd.random() * 70)
        rr = 0.72 + 0.37 * math.cos(b) * (1 if rnd.random() < 0.5 else -0.6)
        x, z = rr * math.cos(a), rr * math.sin(a)
        y = -0.1 - 0.36 * math.sin(b) - 0.02
        rbox("sprinkle", (0.16, 0.05, 0.05), (x, y, z), mat("spr", colors[i % len(colors)], rough=0.3),
             width=0.02, rot=(0, rnd.random() * math.pi, 0))
    fit_camera(sc)
    render(sc, "puppets-donut")


def a_candy():
    sc = reset()
    body = sphere("candy", (0, 0, 0), (0.62, 0.45, 0.55), stripe_mat("#FF5D8F", "#FFFFFF", 3.2))
    body.rotation_euler = (0, 0.0, 0)
    wrap = mat("wrap", "#FFD23F", rough=0.25, coat=0.9)
    for sx in (-1, 1):
        pts = [(0, 0.08), (0.55, 0.45), (0.62, 0.2), (0.5, 0.0), (0.62, -0.2), (0.55, -0.45), (0, -0.08)]
        pts = [(sx * x, z) for x, z in pts]
        if sx < 0:
            pts.reverse()
        s = slab("wrap", chaikin(pts, 2, 0.2), 0.05, 0.08, wrap)
        s.location = (sx * 0.5, 0, 0)
    fit_camera(sc)
    render(sc, "puppets-candy")


def a_fish():
    sc = reset()
    outline = []
    for i in range(40):
        t = i / 40 * TAU
        outline.append((math.cos(t) * 0.85, math.sin(t) * 0.55 * (1 - 0.25 * math.cos(t))))
    teal = mat("fish", "#3FB6E8", rough=0.25, coat=0.9)
    slab("body", chaikin(outline, 1, 0.25), 0.2, 0.3, teal)
    tail = slab("tail", chaikin([(0.7, 0), (1.35, 0.5), (1.2, 0), (1.35, -0.5)], 3, 0.22), 0.05, 0.1,
                mat("tail", "#FF9F3D", rough=0.3, coat=0.8))
    tail.location = (0, 0.05, 0)
    fin = slab("fin", chaikin([(-0.1, 0.45), (0.25, 0.85), (0.4, 0.45)], 3, 0.22), 0.04, 0.07,
               mat("fin", "#FF9F3D", rough=0.3, coat=0.8))
    fin.location = (0, 0.05, 0)
    for k in range(3):
        x = 0.05 + k * 0.2
        arc = [(x + 0.06 * math.sin(math.pi * i / 10), -0.3 + 0.6 * i / 10) for i in range(11)]
        t = tube("stripe", arc, 0.035, mat("stripe", "#FFFFFF", rough=0.3))
        t.location = (0, -0.48, 0)
    googly_eye(-0.45, 0.12, 0.17, y=-0.42, look=(-0.6, 0.2))
    smile = [(-0.78 + 0.2 * i / 12, -0.12 - 0.07 * math.sin(math.pi * i / 12)) for i in range(13)]
    t = tube("smile", smile, 0.03, mat("mouth", "#1C1530", rough=0.3))
    t.location = (0, -0.48, 0)
    fit_camera(sc)
    render(sc, "puppets-fish")


def a_gold():
    sc = reset()
    gold = mat("gold", "#FFD02A", rough=0.2, metal=0.45, coat=0.9)
    dgold = mat("dgold", "#F5A800", rough=0.25, metal=0.45, coat=0.9)
    slab("star", star_pts(1.0, 0.55, smooth=3, r=0.22), 0.18, 0.16, dgold)
    slab("inner", star_pts(0.62, 0.34, smooth=3, r=0.22), 0.05, 0.1, gold, loc=(0, -0.22, 0.0))
    googly_eye(-0.16, 0.08, 0.11, y=-0.34, look=(0.2, 0.3))
    googly_eye(0.16, 0.08, 0.11, y=-0.34, look=(0.2, 0.3))
    smile = [(-0.14 + 0.28 * i / 12, -0.12 - 0.06 * math.sin(math.pi * i / 12)) for i in range(13)]
    t = tube("smile", smile, 0.03, mat("mouth", "#7A3A00", rough=0.3))
    t.location = (0, -0.36, 0)
    fit_camera(sc)
    render(sc, "puppets-gold")


def a_sock():
    """The yucky thing: an old green sock with a silly face."""
    sc = reset()
    pts = [(-0.32, 0.95), (0.32, 0.95), (0.32, -0.05), (0.9, -0.3), (1.08, -0.6), (0.9, -0.92),
           (0.0, -0.95), (-0.32, -0.62)]
    olive = mat("sock", "#8FA33A", rough=0.75, coat=0.0)
    slab("sock", chaikin(pts, 3, 0.25), 0.22, 0.22, olive)
    cuff = mat("cuff", "#F4F1E0", rough=0.7, coat=0.0)
    red = mat("stripe", "#D94040", rough=0.7, coat=0.0)
    brown = mat("patch", "#7A5A2A", rough=0.8, coat=0.0)
    rbox("cuff", (0.8, 0.6, 0.36), (0.0, -0.2, 0.85), cuff, width=0.12)
    for z in (0.78, 0.92):
        rbox("stripe", (0.82, 0.62, 0.06), (0.0, -0.21, z), red, width=0.03)
    sphere("patch", (0.65, -0.42, -0.6), (0.2, 0.05, 0.16), brown)
    sphere("hole", (-0.12, -0.42, -0.7), (0.1, 0.04, 0.08), mat("hole", "#2B2D1A", rough=0.9))
    googly_eye(-0.15, 0.22, 0.15, y=-0.42, look=(0.6, 0.4))
    googly_eye(0.15, 0.26, 0.12, y=-0.42, look=(-0.6, -0.3))
    tongue = sphere("tongue", (0.02, -0.45, -0.08), (0.12, 0.04, 0.16), mat("tongue", "#FF7EB6", rough=0.3))
    tongue.rotation_euler = (0, 0.3, 0)
    smile = [(-0.15 + 0.3 * i / 12, 0.03 * math.sin(math.pi * i / 6)) for i in range(13)]
    t = tube("mouth", smile, 0.03, mat("mouth", "#2B2D1A", rough=0.3))
    t.location = (0, -0.44, 0.0)
    fit_camera(sc)
    render(sc, "puppets-sock")


def puppet_head(color, dark, loc, scale, open_angle):
    """A sock puppet dragon head: two jaws opening around a hinge at the back, facing +x."""
    x0, z0 = loc
    body = mat("felt", color, rough=0.85, coat=0.0)
    belly = mat("belly", dark, rough=0.85, coat=0.0)
    mouth = mat("mouth", "#7A1530", rough=0.5)
    hinge = (x0 - 0.6 * scale, z0 - 0.05 * scale)

    def place(ob, angle):
        """Turns an object around the hinge (positive opens upward)."""
        dx, dz = ob.location.x - hinge[0], ob.location.z - hinge[1]
        c, s = math.cos(angle), math.sin(angle)
        ob.location.x = hinge[0] + dx * c - dz * s
        ob.location.z = hinge[1] + dx * s + dz * c
        ob.rotation_euler = (ob.rotation_euler[0], ob.rotation_euler[1] - angle, ob.rotation_euler[2])
        return ob

    up = open_angle * 0.4
    down = -open_angle * 0.6
    sphere("throat", (x0 + 0.05 * scale, 0.1, z0 - 0.08 * scale), (0.85 * scale, 0.5 * scale, 0.45 * scale), mouth)
    sphere("cheek", (x0 - 0.5 * scale, 0.05, z0 - 0.05 * scale), (0.6 * scale, 0.62 * scale, 0.55 * scale), body)
    place(sphere("upper", (x0, 0, z0 + 0.25 * scale), (1.05 * scale, 0.8 * scale, 0.62 * scale), body), up)
    place(sphere("snout", (x0 + 0.6 * scale, -0.05, z0 + 0.12 * scale), (0.6 * scale, 0.6 * scale, 0.38 * scale), body), up)
    place(sphere("jaw", (x0 + 0.05 * scale, 0, z0 - 0.3 * scale), (1.0 * scale, 0.65 * scale, 0.3 * scale), belly), down)
    place(sphere("tongue", (x0 + 0.35 * scale, -0.3, z0 - 0.22 * scale), (0.45 * scale, 0.3 * scale, 0.1 * scale),
                 mat("tongue", "#FF6F91", rough=0.4)), down)
    tooth = mat("tooth", "#FFFFFF", rough=0.2)
    for k in range(3):
        c = cone("tooth", (x0 + (0.35 + 0.3 * k) * scale, -0.25, z0 - 0.08 * scale), 0.09 * scale, 0.22 * scale,
                 tooth, rot=(math.pi, 0, 0))
        place(c, up)
    spike = mat("spike", "#FF9F1C", rough=0.4, coat=0.5)
    for k, (sx, sz, a) in enumerate([(-0.75, 0.55, 0.7), (-0.35, 0.85, 0.35), (0.1, 0.9, 0.0)]):
        c = cone("spike", (x0 + sx * scale, 0.1, z0 + sz * scale), 0.2 * scale, 0.45 * scale, spike, rot=(0, -a, 0))
        place(c, up)
    for sx in (-0.05, 0.35):
        e = sphere("eyeball", (x0 + sx * scale, -0.45 * scale, z0 + 0.62 * scale), (0.24 * scale, 0.2 * scale, 0.26 * scale),
                   mat("eye", "#FFFFFF", rough=0.2))
        place(e, up)
        p = sphere("pupil", (x0 + (sx + 0.08) * scale, -0.62 * scale, z0 + 0.62 * scale),
                   (0.11 * scale, 0.06 * scale, 0.13 * scale), mat("pupil", "#1C1530", rough=0.2))
        place(p, up)
    for sx in (0.95, 1.05):
        n = sphere("nostril", (x0 + sx * scale, -0.45 * scale, z0 + 0.32 * scale), (0.05 * scale, 0.03 * scale, 0.04 * scale),
                   mat("nostril", "#1F6B2A", rough=0.6))
        place(n, up)
    return hinge


def a_card():
    sc = reset(512, 512)
    green = "#4CC94F"
    stripe = stripe_mat(green, "#3AA43E", 2.2)
    sleeve = [(-1.0, -3.4), (-0.95, -2.2), (-0.75, -1.2), (-0.45, -0.3)]
    tube("sleeve", sleeve, 0.62, stripe)
    puppet_head(green, "#9BE07A", (0.0, 0.0), 1.0, 0.55)
    chocolate_cookie("cookie")
    for ob in list(sc.collection.objects):
        if ob.name.startswith(("cookie", "chip")):
            ob.location = (ob.location.x * 0.42 + 1.55, ob.location.y * 0.42 - 0.6, ob.location.z * 0.42 + 0.15)
            ob.scale = tuple(v * 0.42 for v in ob.scale)
    make_camera(sc, (0.35, -30, -0.55), 4.1)
    render(sc, "puppets-card")


ASSETS = {
    "puppets-cookie": a_cookie,
    "puppets-cherry": a_cherry,
    "puppets-donut": a_donut,
    "puppets-candy": a_candy,
    "puppets-fish": a_fish,
    "puppets-gold": a_gold,
    "puppets-sock": a_sock,
    "puppets-card": a_card,
}
