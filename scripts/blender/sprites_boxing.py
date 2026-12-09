"""Robot Boxing art: three friendly robots, their foam gloves, the player's glove and the menu card.

The camera looks along +Y, so the front of an object faces -Y and up is +Z.
Every robot uses the same framing (ROBOT_FRAME world units across the square image,
centered on z = 0), so the game knows where the face, shoulders and waist are:
see ROBOT in src/modes/boxing/BoxingRenderer.ts. The arms and the eyes are drawn by
the game, so the face screen is left blank.
"""
from render_sprites import *  # noqa: F401,F403

ROBOT_FRAME = 5.0

ROBOTS = {
    "boxing-robot-1": ("#4FD8B0", "antenna"),
    "boxing-robot-2": ("#FF9A3C", "ears"),
    "boxing-robot-3": ("#9B6BFF", "crest"),
}
GLOVES = {
    "boxing-glove-1": "#4FA3FF",
    "boxing-glove-2": "#B57BFF",
    "boxing-glove-3": "#FFD23F",
}


def robot(color, style, y=0.0):
    body = mat("body", color, rough=0.3, coat=0.9)
    metal = mat("metal", "#D9DEE8", rough=0.25, metal=0.6, coat=0.6)
    screen = mat("screen", "#1E2340", rough=0.12, coat=1.0)
    light = mat("light", "#FFF3A0", rough=0.2, emit=1.2)
    white = mat("white", "#FFFFFF", rough=0.3)

    # Waist and torso
    rbox("waist", (1.7, 1.1, 0.45), (0, y + 0.05, -2.0), metal, width=0.18)
    rbox("torso", (2.2, 1.3, 1.75), (0, y, -1.0), body, width=0.45)
    disc("heart", 0.32, 0.12, (0, y - 0.66, -0.85), light, bevel=0.06)
    for sx in (-1, 1):
        sphere("button", (0.62 * sx, y - 0.64, -1.45), (0.1, 0.06, 0.1), white)
    # Shoulder balls: the game draws the arms from here
    for sx in (-1, 1):
        sphere("shoulder", (1.2 * sx, y, -0.35), (0.36, 0.36, 0.36), metal)
    # Neck and head
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.28, depth=0.5, location=(0, y, 0.05))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(metal)
    rbox("head", (1.8, 1.4, 1.45), (0, y, 1.0), body, width=0.42)
    rbox("screen", (1.38, 0.2, 1.04), (0, y - 0.64, 1.0), screen, width=0.2)
    for sx in (-1, 1):
        disc("bolt", 0.2, 0.2, (0.95 * sx, y, 1.0), metal, bevel=0.05).rotation_euler = (0, math.pi / 2, 0)

    if style == "antenna":
        tube("stick", [(0, 1.7), (0, 2.15)], 0.05, metal).location = (0, y, 0)
        sphere("tip", (0, y, 2.25), (0.17, 0.17, 0.17), mat("tip", "#FF5D8F", rough=0.2, emit=0.5))
    elif style == "ears":
        for sx in (-1, 1):
            tube("stick", [(0.55 * sx, 1.68), (0.75 * sx, 2.08)], 0.05, metal).location = (0, y, 0)
            sphere("tip", (0.78 * sx, y, 2.15), (0.15, 0.15, 0.15), mat("tip", "#FFD23F", rough=0.2, emit=0.5))
    else:
        crest = mat("crest", "#FFD23F", rough=0.25, coat=0.9)
        for i, (x, h) in enumerate([(-0.45, 0.32), (0, 0.5), (0.45, 0.32)]):
            bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.2, radius2=0.04, depth=h,
                                            location=(x, y, 1.68 + h / 2))
            ob = bpy.context.active_object
            md = ob.modifiers.new("bevel", "BEVEL")
            md.width = 0.04
            md.segments = 4
            bpy.ops.object.shade_smooth()
            ob.data.materials.append(crest)


def glove(color, loc=(0, 0, 0), scale=1.0, rot=(0, 0, 0), back=False):
    """Puffy foam glove, knuckles to the camera, cuff at the bottom. Returns the parent empty."""
    root = bpy.data.objects.new("glove", None)
    bpy.context.collection.objects.link(root)
    foam = mat("foam", color, rough=0.35, coat=0.8)
    cuff = mat("cuff", "#FFFFFF", rough=0.4, coat=0.5)
    parts = [
        sphere("mitt", (0, 0, 0.12), (0.95, 0.85, 1.0), foam),
        sphere("thumb", (0.78, -0.15, -0.18), (0.32, 0.32, 0.5), foam, rot=(0, -0.5, 0)),
    ]
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.62, depth=0.55, location=(0, 0.05, -0.95))
    c = bpy.context.active_object
    md = c.modifiers.new("bevel", "BEVEL")
    md.width = 0.15
    md.segments = 5
    bpy.ops.object.shade_smooth()
    c.data.materials.append(cuff)
    parts.append(c)
    stripe = mat("stripe", "#FFFFFF", rough=0.3)
    if back:
        parts.append(rbox("stripe", (0.22, 0.2, 0.9), (0, -0.78, 0.2), stripe, width=0.1))
    else:
        parts.append(sphere("shine", (-0.32, -0.72, 0.45), (0.22, 0.08, 0.15), mat("shine", "#FFFFFF", rough=0.1, emit=0.4)))
    for p in parts:
        p.parent = root
    root.location = loc
    root.scale = (scale, scale, scale)
    root.rotation_euler = rot
    return root


def robot_asset(name, color, style):
    def build():
        sc = reset(512, 512)
        robot(color, style)
        make_camera(sc, (0, -30, 0), ROBOT_FRAME)
        render(sc, name)
    return build


def glove_asset(name, color, back=False):
    def build():
        sc = reset(256, 256)
        glove(color, back=back)
        make_camera(sc, (0, -30, -0.15), 2.7)
        render(sc, name)
    return build


def a_card():
    sc = reset(512, 512)
    robot("#4FD8B0", "antenna", y=1.5)
    glove("#FF4F5E", loc=(-1.35, -1.5, -1.3), scale=0.95, rot=(0, 0.35, 0), back=True)
    g = glove("#FF4F5E", loc=(1.35, -1.5, -1.3), scale=0.95, rot=(0, -0.35, 0), back=True)
    robot("#4FD8B0", "antenna", y=1.5)
    eye = mat("eye", "#7FF5FF", rough=0.2, emit=2.0)
    for sx in (-1, 1):
        sphere("eye", (0.33 * sx, 1.5 - 0.76, 1.05), (0.14, 0.04, 0.2), eye)
    make_camera(sc, (0, -30, -0.05), 5.3)
    render(sc, "boxing-card")


ASSETS = {name: robot_asset(name, color, style) for name, (color, style) in ROBOTS.items()}
ASSETS.update({name: glove_asset(name, color) for name, color in GLOVES.items()})
ASSETS["boxing-glove-player"] = glove_asset("boxing-glove-player", "#FF4F5E", back=True)
ASSETS["boxing-card"] = a_card
