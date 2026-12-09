"""Copy Cat art (src/modes/mirror): two cats that strike the same pose, and a photo camera
that shows up when the leader's pose is frozen."""
from render_sprites import *


def cat(color, x, tilt, paw_side):
    """A round cat head with ears, face and one raised paw, centered at (x, 0)."""
    fur = mat("fur", color, rough=0.35, coat=0.6)
    inner = mat("ear", "#FFD3E6", rough=0.4)
    white = mat("white", "#FFFFFF", rough=0.2)
    dark = mat("dark", "#2B2D5B", rough=0.2)
    nose = mat("nose", "#FF5D8F", rough=0.25)

    parts = []
    parts.append(sphere("head", (0, 0, 0), (1.0, 0.8, 0.86), fur))
    for s in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.36, radius2=0.04, depth=0.62,
                                        location=(0.56 * s, 0.05, 0.78), rotation=(0, 0.42 * s, 0))
        ear = bpy.context.active_object
        bpy.ops.object.shade_smooth()
        ear.data.materials.append(fur)
        parts.append(ear)
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.22, radius2=0.02, depth=0.4,
                                        location=(0.54 * s, -0.12, 0.74), rotation=(0, 0.42 * s, 0))
        ear_in = bpy.context.active_object
        bpy.ops.object.shade_smooth()
        ear_in.data.materials.append(inner)
        parts.append(ear_in)
        # Big happy eyes with a shine
        parts.append(sphere("eye", (0.34 * s, -0.7, 0.12), (0.17, 0.08, 0.21), dark))
        parts.append(sphere("shine", (0.3 * s, -0.77, 0.2), (0.06, 0.03, 0.06), white))
        # Cheeks
        parts.append(sphere("cheek", (0.56 * s, -0.6, -0.18), (0.13, 0.05, 0.09), inner))
        # Whiskers
        for k in (-1, 1):
            t = tube("whisker", [(0.28 * s, -0.12 + k * 0.05), (0.98 * s, -0.04 + k * 0.14)], 0.018, dark)
            t.location.y = -0.68
            parts.append(t)
    parts.append(sphere("nose", (0, -0.8, -0.08), (0.1, 0.05, 0.07), nose))
    smile = [(-0.16 + 0.32 * i / 20, -0.22 - 0.08 * math.sin(math.pi * i / 20)) for i in range(21)]
    t = tube("smile", smile, 0.025, dark)
    t.location.y = -0.79
    parts.append(t)
    # One paw up, as if waving: the two cats wave with opposite paws, like a mirror
    parts.append(sphere("paw", (1.02 * paw_side, -0.55, -0.32), (0.27, 0.2, 0.3), fur))
    for k in (-1, 0, 1):
        parts.append(sphere("toe", (1.02 * paw_side + k * 0.1, -0.74, -0.22), (0.06, 0.03, 0.06), inner))

    root = bpy.data.objects.new("cat", None)
    bpy.context.collection.objects.link(root)
    for p in parts:
        p.parent = root
    root.location = (x, 0, 0)
    root.rotation_euler = (0, tilt, 0)
    return root


def a_cats():
    sc = reset()
    cat("#4FA3FF", -1.25, 0.12, -1)
    cat("#FF7EB6", 1.25, -0.12, 1)
    fit_camera(sc, fill=0.92, skip=("cat", "cat.001"))
    render(sc, "mirror-cats")


def a_camera():
    sc = reset()
    body = mat("body", "#FF6B6B", rough=0.3, coat=0.9)
    top = mat("top", "#FFE7A8", rough=0.3, coat=0.9)
    dark = mat("dark", "#2B2D5B", rough=0.15, coat=1.0)
    glass = mat("glass", "#6FD3FF", rough=0.05, coat=1.0, emit=0.3)
    white = mat("white", "#FFFFFF", rough=0.2, emit=0.4)
    rbox("body", (2.2, 0.9, 1.5), (0, 0, 0), body, width=0.3)
    rbox("top", (0.8, 0.6, 0.35), (-0.55, 0, 0.85), top, width=0.12)
    rbox("flash", (0.5, 0.2, 0.3), (0.65, -0.42, 0.45), white, width=0.08)
    disc("ring", 0.62, 0.3, (0, -0.5, -0.08), dark, bevel=0.06)
    disc("lens", 0.42, 0.3, (0, -0.58, -0.08), glass, bevel=0.06)
    sphere("shine", (-0.14, -0.74, 0.06), (0.12, 0.04, 0.12), white)
    disc("button", 0.16, 0.2, (0.72, 0, 0.8), dark, bevel=0.04).rotation_euler = (0, 0, 0)
    fit_camera(sc, fill=0.9)
    render(sc, "mirror-camera")


ASSETS = {
    "mirror-cats": a_cats,
    "mirror-camera": a_camera,
}
