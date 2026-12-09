"""Rainbow Runner art: train fronts, the duck bar, the puppy chaser and the sneakers power-up.

The train fronts and the duck bar fill their image edge to edge, so the game can draw
them straight into the front face of a box in the 3D view.
"""
from render_sprites import *


def front_camera(sc, width, height, center_z):
    """Orthographic camera that frames exactly width x height (Blender units)."""
    sc.render.resolution_x = 256
    sc.render.resolution_y = round(256 * height / width)
    make_camera(sc, (0, -30, center_z), max(width, height))


def train(name, body, stripe):
    sc = reset()
    W, H = 2.3, 3.0
    paint = mat("body", body, rough=0.3, coat=1.0)
    rbox("body", (W, 1.0, H), (0, 0, H / 2), paint, width=0.16)
    rbox("stripe", (W + 0.02, 0.06, 0.24), (0, -0.5, 1.32), mat("stripe", stripe, rough=0.25, coat=1.0), width=0.05)
    glass = mat("glass", "#26336B", rough=0.06, coat=1.0)
    rbox("frame", (1.9, 0.08, 1.06), (0, -0.5, 2.18), mat("frame", "#FFFFFF", rough=0.3), width=0.12)
    rbox("glass", (1.7, 0.1, 0.88), (0, -0.53, 2.18), glass, width=0.12)
    # Shine streak on the glass
    rbox("shine", (0.14, 0.04, 0.7), (-0.45, -0.6, 2.2), mat("shine", "#B9C8FF", rough=0.1, emit=0.4),
         width=0.05, rot=(0, 0.45, 0))
    lamp = mat("lamp", "#FFF3B0", rough=0.1, coat=1.0, emit=2.0)
    rim = mat("rim", "#E6E9F0", rough=0.2, metal=0.4, coat=1.0)
    for x in (-0.68, 0.68):
        disc("rim", 0.25, 0.12, (x, -0.52, 0.78), rim, bevel=0.04)
        disc("lamp", 0.18, 0.12, (x, -0.58, 0.78), lamp, bevel=0.05)
    # Friendly smile between the lamps
    smile = [(0.32 * math.cos(a), 0.9 - 0.16 * math.sin(a))
             for a in [math.pi * (0.15 + 0.7 * i / 16) for i in range(17)]]
    s = tube("smile", smile, 0.05, mat("ink", "#2B2D5B", rough=0.4))
    s.location.y = -0.56
    rbox("bumper", (W - 0.1, 0.35, 0.3), (0, -0.48, 0.17), mat("bumper", "#3A3F5C", rough=0.4), width=0.1)
    front_camera(sc, W, H, H / 2)
    render(sc, name)


def a_train_a():
    train("rr-train-a", "#21B7C9", "#FFD23F")


def a_train_b():
    train("rr-train-b", "#FF8A3D", "#FFFFFF")


def a_bar():
    sc = reset()
    W, H = 2.4, 2.6
    white = mat("white", "#F7F4F0", rough=0.3)
    red = mat("red", "#EE2B35", rough=0.28)
    for x in (-1.1, 1.1):
        rbox("post", (0.2, 0.2, H), (x, 0, H / 2), white, width=0.08)
        rbox("cap", (0.26, 0.26, 0.14), (x, 0, H - 0.07), red, width=0.06)
        rbox("foot", (0.36, 0.36, 0.12), (x, 0, 0.06), red, width=0.05)
    rbox("board", (2.1, 0.24, 0.96), (0, -0.05, 1.92), stripe_mat("#FFD23F", "#2B2D5B", 2.2), width=0.1)
    rbox("panel", (0.92, 0.1, 0.8), (0, -0.2, 1.92), mat("panel", "#FFFFFF", rough=0.3), width=0.12)
    arrow = [(-0.13, 0.28), (0.13, 0.28), (0.13, 0.02), (0.3, 0.02), (0, -0.3), (-0.3, 0.02), (-0.13, 0.02)]
    slab("arrow", chaikin(arrow, 2, 0.12), 0.03, 0.04, red, loc=(0, -0.28, 1.92))
    front_camera(sc, W, H, H / 2)
    render(sc, "rr-bar")


def a_pup():
    sc = reset()
    tan = mat("tan", "#EDB46E", rough=0.45, coat=0.4)
    cream = mat("cream", "#FFF3DE", rough=0.45, coat=0.4)
    brown = mat("brown", "#9A5B30", rough=0.45, coat=0.4)
    ink = mat("ink", "#1E1B2E", rough=0.15, coat=1.0)
    pink = mat("pink", "#FF6F91", rough=0.3, coat=0.8)
    sphere("body", (0, 0.3, 0.6), (0.4, 0.62, 0.38), tan)
    sphere("belly", (0, 0.0, 0.52), (0.3, 0.3, 0.28), cream)
    for x, y, z in ((-0.22, -0.12, 0.22), (0.22, -0.12, 0.3), (-0.22, 0.7, 0.3), (0.22, 0.7, 0.22)):
        sphere("leg", (x, y, z), (0.12, 0.13, 0.24), tan)
        sphere("paw", (x, y - 0.04, z - 0.2), (0.14, 0.16, 0.09), cream)
    tube("tail", [(0, 0), (0.05, 0.25), (0.18, 0.42)], 0.07, tan).location = (0, 0.95, 0.75)
    sphere("head", (0, -0.25, 1.15), (0.45, 0.4, 0.4), tan)
    sphere("muzzle", (0, -0.6, 1.02), (0.24, 0.17, 0.16), cream)
    sphere("nose", (0, -0.76, 1.1), (0.08, 0.06, 0.06), ink)
    sphere("tongue", (0.04, -0.66, 0.88), (0.08, 0.05, 0.1), pink)
    for x in (-0.17, 0.17):
        sphere("eye", (x, -0.58, 1.27), (0.075, 0.05, 0.09), ink)
        sphere("glint", (x - 0.02, -0.63, 1.31), (0.025, 0.02, 0.025), mat("w", "#FFFFFF", emit=1.0))
    sphere("earL", (-0.42, -0.2, 1.08), (0.12, 0.09, 0.3), brown, rot=(0, -0.45, 0))
    sphere("earR", (0.42, -0.2, 1.08), (0.12, 0.09, 0.3), brown, rot=(0, 0.45, 0))
    sphere("patch", (0.2, -0.47, 1.3), (0.14, 0.06, 0.13), brown)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.3, minor_radius=0.05, location=(0, -0.12, 0.82),
                                     rotation=(0.35, 0, 0))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(mat("collar", "#E8343C", rough=0.3, coat=1.0))
    disc("tag", 0.08, 0.03, (0, -0.42, 0.7), mat("gold", "#FFD02A", rough=0.25, metal=0.4), bevel=0.01)
    for ob in sc.objects:
        if ob.type not in {"CAMERA", "LIGHT"}:
            ob.matrix_world = Matrix.Rotation(-0.45, 4, "Z") @ ob.matrix_world
    fit_camera(sc, fill=0.92)
    render(sc, "rr-pup")


def a_sneakers():
    sc = reset()
    badge("#11A89A", "#E6FFFB", "#2FE3D2")
    red = mat("red", "#FF4D6D", rough=0.3, coat=1.0)
    white = mat("white", "#FFFFFF", rough=0.3)
    upper = [(-0.55, -0.1), (0.55, -0.1), (0.68, 0.0), (0.6, 0.14), (0.25, 0.22), (0.05, 0.42),
             (-0.15, 0.58), (-0.45, 0.6), (-0.6, 0.44), (-0.62, 0.15)]
    slab("upper", chaikin(upper, 3, 0.22), 0.18, 0.08, red, loc=(0.04, -0.4, -0.1))
    sole = [(-0.66, -0.28), (0.72, -0.28), (0.8, -0.14), (0.72, -0.05), (-0.66, -0.05), (-0.72, -0.16)]
    slab("sole", chaikin(sole, 2, 0.2), 0.2, 0.05, white, loc=(0.04, -0.42, -0.1))
    tube("swoosh", [(-0.42, 0.12), (-0.05, 0.02), (0.38, 0.1)], 0.045, white).location = (0.04, -0.66, -0.1)
    for i in range(3):
        x, z = 0.08 - i * 0.12, 0.3 + i * 0.1
        tube("lace", [(x - 0.09, z - 0.07), (x + 0.09, z + 0.07)], 0.035, white).location = (0.04, -0.64, -0.1)
    wing = [(-0.55, 0.48), (-1.0, 0.78), (-0.9, 0.62), (-1.05, 0.58), (-0.9, 0.48), (-0.98, 0.38), (-0.6, 0.3)]
    slab("wing", chaikin(wing, 2, 0.2), 0.04, 0.04, mat("wing", "#FFFFFF", rough=0.25, coat=1.0, emit=0.2),
         loc=(0.04, -0.38, -0.1))
    fit_camera(sc, fill=0.97)
    render(sc, "pu-sneakers")


ASSETS = {
    "rr-train-a": a_train_a,
    "rr-train-b": a_train_b,
    "rr-bar": a_bar,
    "rr-pup": a_pup,
    "pu-sneakers": a_sneakers,
}
