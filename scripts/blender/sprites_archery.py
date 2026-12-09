"""Bow Hero art: a target, balloons, an apple, a scarecrow, a bow and the menu card.

The camera looks along +Y, so the front of an object faces -Y and up is +Z.
Sprite names start with "archery-" so they do not clash with other games.
"""
from render_sprites import *  # noqa: F401,F403

# Ring colors from the outside in. The game draws hits with the same radii.
RINGS = ["#F7F4EE", "#3A3D5C", "#3FA9F5", "#F2414B", "#FFD23F"]


def target_face(z=0.0, y=0.0):
    """Face-on target, radius 1, centered on (0, y, z)."""
    straw = mat("straw", "#E8C27A", rough=0.7, coat=0.1)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.04, minor_radius=0.1, major_segments=96,
                                     minor_segments=20, location=(0, y, z),
                                     rotation=(math.pi / 2, 0, 0))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(straw)
    disc("back", 1.02, 0.18, (0, y + 0.08, z), straw, bevel=0.04)
    for i, color in enumerate(RINGS):
        r = 1.0 - i * 0.2
        disc("ring%d" % i, r, 0.04, (0, y - 0.02 - i * 0.012, z),
             mat("r%d" % i, color, rough=0.35, coat=0.5), bevel=0.008)


def a_target():
    # Bigger than most sprites: the slow-motion camera flies up close to it
    sc = reset(512, 512)
    target_face()
    fit_camera(sc, fill=0.96)
    render(sc, "archery-target")


def balloon(name, color, out):
    sc = reset()
    mb = bpy.data.metaballs.new(name)
    mb.resolution = 0.04
    mb.render_resolution = 0.02
    for z, r in [(0.2, 1.05), (-0.2, 0.9), (-0.62, 0.42)]:
        e = mb.elements.new()
        e.co = (0, 0, z)
        e.radius = r
    m = mat(name, color, rough=0.12, coat=1.0, emit=0.25 if name == "gold" else 0.0)
    link(bpy.data.objects.new(name, mb), m)
    sphere("knot", (0, 0, -0.9), (0.11, 0.11, 0.09), m)
    sphere("shine", (-0.34, -0.66, 0.48), (0.08, 0.04, 0.14), mat("shine", "#FFFFFF", emit=0.6, rough=0.1), rot=(0.2, 0, 0.4))
    fit_camera(sc, fill=0.9)
    render(sc, out)


def a_balloon_red():
    balloon("red", "#F2414B", "archery-balloon-red")


def a_balloon_blue():
    balloon("blue", "#3FA9F5", "archery-balloon-blue")


def a_balloon_gold():
    balloon("gold", "#FFDA3A", "archery-balloon-gold")


def a_apple():
    sc = reset()
    mb = bpy.data.metaballs.new("apple")
    mb.resolution = 0.04
    mb.render_resolution = 0.02
    for x, z, r in [(-0.32, 0.12, 0.95), (0.32, 0.12, 0.95), (0, -0.25, 0.95)]:
        e = mb.elements.new()
        e.co = (x, 0, z)
        e.radius = r
    link(bpy.data.objects.new("apple", mb), mat("apple", "#F0303A", rough=0.25, coat=1.0))
    brown = mat("stem", "#7A4A23", rough=0.6, coat=0.2)
    t = tube("stem", [(0, 0.55), (0.04, 0.8), (0.12, 1.0)], 0.06, brown)
    t.location = (0, -0.1, 0)
    lf = slab("leaf", [(0, 0), (0.18, 0.2), (0.22, 0.42), (0.12, 0.58), (0, 0.62), (-0.1, 0.4), (-0.12, 0.2)],
              0.03, 0.03, mat("leaf", "#3DBB4A", rough=0.35), loc=(0.12, -0.2, 0.82), res=4)
    lf.rotation_euler = (math.pi / 2, -1.1, 0)
    fit_camera(sc, fill=0.9)
    render(sc, "archery-apple")


def a_scarecrow():
    sc = reset()
    wood = mat("wood", "#9A6638", rough=0.6, coat=0.2)
    shirt = mat("shirt", "#3FA9F5", rough=0.5, coat=0.2)
    patch = mat("patch", "#F2414B", rough=0.5, coat=0.2)
    sack = mat("sack", "#E6C98F", rough=0.7, coat=0.1)
    straw = mat("straw", "#FFD23F", rough=0.6, coat=0.2)
    hat = mat("hat", "#6E5A3C", rough=0.55, coat=0.2)
    ink = mat("ink", "#2B2D5B", rough=0.4)
    # Post and cross bar
    rbox("post", (0.16, 0.16, 3.0), (0, 0.2, -0.6), wood, width=0.04)
    rbox("bar", (2.2, 0.14, 0.14), (0, 0.15, 0.45), wood, width=0.04)
    # Shirt: body and sleeves
    rbox("body", (0.95, 0.4, 1.05), (0, 0, 0.1), shirt, width=0.15)
    rbox("sleeves", (2.0, 0.34, 0.32), (0, 0, 0.45), shirt, width=0.12)
    rbox("patch", (0.26, 0.05, 0.26), (0.22, -0.22, -0.05), patch, width=0.04, rot=(0, 0.3, 0))
    # Straw sticking out of sleeves and the shirt
    for side in (-1, 1):
        for k in range(5):
            a = (k - 2) * 0.28
            tube("st", [(side * 1.0, 0.45), (side * (1.0 + 0.3 * math.cos(a)), 0.45 + 0.3 * math.sin(a))], 0.035, straw)
    for k in range(6):
        x = -0.35 + k * 0.14
        tube("sb", [(x, -0.42), (x + (k - 2.5) * 0.04, -0.72)], 0.035, straw)
    # Sack head with a smile
    sphere("head", (0, 0, 1.12), (0.48, 0.42, 0.5), sack)
    for x in (-0.17, 0.17):
        sphere("eye", (x, -0.4, 1.2), (0.07, 0.04, 0.07), ink)
    smile = tube("smile", [(-0.2, 1.0), (-0.1, 0.94), (0, 0.92), (0.1, 0.94), (0.2, 1.0)], 0.025, ink)
    smile.location = (0, -0.43, 0)
    # Straw hat, flat on top so the apple can sit there
    disc("brim", 0.72, 0.07, (0, 0, 1.52), hat, bevel=0.03).rotation_euler = (0, 0, 0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.38, depth=0.36, location=(0, 0, 1.72))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(hat)
    fit_camera(sc, fill=0.92)
    render(sc, "archery-scarecrow")


def a_bow():
    sc = reset()
    wood = mat("bowwood", "#C9733A", rough=0.35, coat=0.8)
    grip = mat("grip", "#2B2D5B", rough=0.5, coat=0.3)
    gold = mat("tip", "#FFD23F", rough=0.25, metal=0.3, coat=0.8)
    # Recurve limb, drawn as one tube: tips curl forward (toward +x here, away from the archer)
    pts = []
    n = 40
    for i in range(n + 1):
        t = i / n * 2 - 1           # -1 bottom tip .. 1 top tip
        x = -0.55 * (1 - t * t) + 0.18 * max(0, abs(t) - 0.75) / 0.25
        pts.append((x, t * 2.0))
    limb = tube("limb", pts, 0.09, wood)
    for p, (x, z) in zip(limb.data.splines[0].points, pts):
        p.radius = 1.3 - 0.75 * abs(z / 2.0)
    rbox("grip", (0.26, 0.26, 0.6), (-0.55, 0, 0), grip, width=0.1)
    for z in (-2.0, 2.0):
        sphere("tipcap", (0.18, 0, z), (0.09, 0.09, 0.09), gold)
    fit_camera(sc, fill=0.92)
    render(sc, "archery-bow")


def a_card():
    sc = reset()
    target_face()
    shaft = mat("shaft", "#FFF4E0", rough=0.4, coat=0.5)
    fletch = mat("fletch", "#FF5DC8", rough=0.4, coat=0.5)
    fletch2 = mat("fletch2", "#3DDC97", rough=0.4, coat=0.5)
    for (x, z, f) in [(0.05, 0.08, fletch), (-0.42, -0.33, fletch2)]:
        # Arrow sticks out toward the camera and a bit to the right
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.045, depth=1.6,
                                            location=(x + 0.35, -0.75, z + 0.3),
                                            rotation=(math.pi / 2 - 0.45, 0, 0.5))
        bpy.ops.object.shade_smooth()
        ob = bpy.context.active_object
        ob.data.materials.append(shaft)
        tip = Vector((0, 0, 0.8))
        end = ob.matrix_world @ Vector((0, 0, 0.8))
        for k in range(3):
            fl = slab("fl", [(0, 0), (0.22, 0.08), (0.22, 0.42), (0, 0.3)], 0.01, 0.02, f,
                      loc=tuple(end), res=3)
            fl.rotation_euler = (math.pi / 2 - 0.45, k * TAU / 3, 0.5)
        del tip
    fit_camera(sc, fill=0.9)
    render(sc, "archery-card")


ASSETS = {
    "archery-target": a_target,
    "archery-balloon-red": a_balloon_red,
    "archery-balloon-blue": a_balloon_blue,
    "archery-balloon-gold": a_balloon_gold,
    "archery-apple": a_apple,
    "archery-scarecrow": a_scarecrow,
    "archery-bow": a_bow,
    "archery-card": a_card,
}
