"""Art for the dance game (src/modes/dance): a glossy disco ball for the menu card."""
import random

from render_sprites import *


def a_disco():
    sc = reset()
    grout = mat("grout", "#3B3F6B", rough=0.6, coat=0.2)
    tiles = [
        mat("silver", "#F4F7FF", rough=0.2, metal=0.15, coat=1.0, emit=0.15),
        mat("pink", "#FF6FB5", rough=0.15, metal=0.3, coat=1.0, emit=0.25),
        mat("cyan", "#4FD8FF", rough=0.15, metal=0.3, coat=1.0, emit=0.25),
        mat("gold", "#FFD23F", rough=0.15, metal=0.3, coat=1.0, emit=0.25),
        mat("lilac", "#B98BFF", rough=0.15, metal=0.3, coat=1.0, emit=0.25),
    ]

    bpy.ops.mesh.primitive_uv_sphere_add(segments=22, ring_count=13, radius=1, location=(0, 0, 0))
    ball = bpy.context.active_object
    ball.name = "ball"
    ball.data.materials.append(grout)
    for m in tiles:
        ball.data.materials.append(m)

    # Inset every face so thin grout lines show between the mirror tiles
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.inset(thickness=0.022, depth=0.012, use_individual=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    rng = random.Random(7)
    for poly in ball.data.polygons:
        if poly.select:
            poly.material_index = 1 if rng.random() < 0.55 else rng.randint(2, len(tiles))
    ball.rotation_euler = (0.25, 0, 0.3)

    # Hanging string and cap
    cap = mat("cap", "#FFD23F", rough=0.25, metal=0.4)
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.16, depth=0.16, location=(0, 0, 1.02))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(cap)
    tube("string", [(0, 1.08), (0, 1.45)], 0.035, mat("string", "#FFF6EA", rough=0.4))

    # Sparkles around the ball
    glow = mat("spark", "#FFF4B0", rough=0.3, emit=1.2)
    for i, (x, z, s) in enumerate([(-1.05, 0.75, 0.3), (1.1, -0.55, 0.26), (0.95, 0.95, 0.18)]):
        slab(f"spark{i}", star_pts(s, s * 0.35, n=4, smooth=3, r=0.2), 0.04, 0.04, glow, loc=(x, -1.2, z))

    fit_camera(sc, fill=0.92)
    render(sc, "disco")


ASSETS = {"disco": a_disco}
