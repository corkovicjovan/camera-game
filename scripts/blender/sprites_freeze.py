"""Art for Freeze Dance (src/modes/freeze): an icy snowflake for the menu card and the freeze effects."""
import math

from render_sprites import *


def a_snowflake():
    sc = reset()
    ice = mat("ice", "#E6F9FF", rough=0.12, metal=0.1, coat=1.0, emit=0.3)
    core = mat("core", "#8FE3FF", rough=0.1, metal=0.2, coat=1.0, emit=0.35)
    # Three long bars make the six arms
    for k in range(3):
        rbox(f"arm{k}", (0.22, 0.2, 2.0), (0, 0, 0), ice, width=0.08, rot=(0, k * math.pi / 3, 0))
    # Two pairs of side branches on every arm, pointing outward
    for k in range(6):
        a = k * math.pi / 3
        for d, length in ((0.48, 0.42), (0.76, 0.3)):
            for side in (-1, 1):
                b = a + side * math.pi / 3
                x = math.sin(a) * d + math.sin(b) * length / 2
                z = math.cos(a) * d + math.cos(b) * length / 2
                rbox(f"branch{k}{d}{side}", (0.16, 0.16, length), (x, 0, z), ice, width=0.06, rot=(0, b, 0))
    disc("core", 0.26, 0.3, (0, -0.05, 0), core, bevel=0.08)

    # Sparkles around the flake
    glow = mat("spark", "#FFFFFF", rough=0.3, emit=1.2)
    for i, (x, z, s) in enumerate([(-0.95, 0.8, 0.22), (0.98, -0.7, 0.18)]):
        slab(f"spark{i}", star_pts(s, s * 0.35, n=4, smooth=3, r=0.2), 0.04, 0.04, glow, loc=(x, -1.2, z))

    fit_camera(sc, fill=0.94)
    render(sc, "snowflake")


ASSETS = {"snowflake": a_snowflake}
