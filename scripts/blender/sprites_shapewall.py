"""Shape Wall art (src/modes/shapewall): a soft foam wall with a body-shaped hole, for the menu card."""
import math

from render_sprites import *

# The hole: a kid cheering with arms up in a V and legs apart. (x, up) points on the wall face.
HIP = (0.0, -0.32)
NECK = (0.0, 0.42)
HEAD = (0.0, 0.76)
SHOULDERS = [(-0.2, 0.38), (0.2, 0.38)]
HANDS = [(-0.68, 0.95), (0.68, 0.95)]
FEET = [(-0.36, -1.02), (0.36, -1.02)]
THROUGH = 2.0  # cutter depth, well past the wall thickness


def cutter_bar(name, a, b, radius):
    """A round-ended bar from a to b, straight through the wall: a box and two discs."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dz)
    parts = [rbox(name, (radius * 2, THROUGH, length), ((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2), None,
                  width=0.001, rot=(0, math.atan2(dx, dz), 0), seg=1)]
    for k, (x, z) in enumerate((a, b)):
        parts.append(disc(f"{name}{k}", radius, THROUGH, (x, 0, z), None, bevel=0.001))
    return parts


def a_card():
    sc = reset()
    foam = mat("foam", "#FF8A3D", rough=0.55, coat=0.3)
    wall = rbox("wall", (2.5, 0.42, 2.7), (0, 0, -0.06), foam, width=0.14)

    cutters = []
    cutters += cutter_bar("torso", HIP, NECK, 0.24)
    cutters += cutter_bar("shoulders", SHOULDERS[0], SHOULDERS[1], 0.12)
    for i in range(2):
        cutters += cutter_bar(f"arm{i}", SHOULDERS[i], HANDS[i], 0.11)
        cutters += cutter_bar(f"leg{i}", (HIP[0] + (0.1 if i else -0.1), HIP[1]), FEET[i], 0.12)
    cutters.append(disc("head", 0.22, THROUGH, (HEAD[0], 0, HEAD[1]), None, bevel=0.001))
    for c in cutters:
        md = wall.modifiers.new(f"cut_{c.name}", "BOOLEAN")
        md.operation = "DIFFERENCE"
        md.solver = "EXACT"
        md.object = c
        c.hide_render = True

    # Foam blocks: light stripes across the face
    light = mat("stripe", "#FFB27A", rough=0.5, coat=0.3)
    for k, z in enumerate((-1.0, -0.35, 0.3, 0.95)):
        stripe = rbox(f"stripe{k}", (2.36, 0.02, 0.05), (0, -0.215, z), light, width=0.01, seg=2)
        for c in cutters:
            md = stripe.modifiers.new(f"cut_{c.name}", "BOOLEAN")
            md.operation = "DIFFERENCE"
            md.solver = "EXACT"
            md.object = c

    # Sparkles: the wall is coming!
    glow = mat("spark", "#FFFFFF", rough=0.3, emit=1.2)
    for i, (x, z, s) in enumerate([(-1.35, 1.25, 0.24), (1.38, -0.95, 0.2)]):
        slab(f"spark{i}", star_pts(s, s * 0.35, n=4, smooth=3, r=0.2), 0.04, 0.04, glow, loc=(x, -1.2, z))

    # Turn the wall a little, cutters and all, so the hole shows its depth
    root = bpy.data.objects.new("tilt", None)
    bpy.context.collection.objects.link(root)
    for ob in list(sc.objects):
        if ob.type == "MESH" or ob.name.startswith("stripe"):
            ob.parent = root
    root.rotation_euler = (0, 0, 0.32)
    fit_camera(sc, fill=0.92, skip={"tilt", *(c.name for c in cutters)})
    render(sc, "shapewall-card")


ASSETS = {"shapewall-card": a_card}
