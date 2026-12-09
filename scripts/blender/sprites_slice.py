"""Super Slice art: six fruits and a grumpy bomb.

The camera looks along +Y, so the front of an object faces -Y and up is +Z.
Sprite names start with "slice-" so they do not clash with other games.
"""
from render_sprites import *  # noqa: F401,F403


def wave_mat(name, c1, c2, scale, distortion, direction="X", rough=0.3):
    """Two-colour wobbly bands, e.g. watermelon stripes."""
    m = mat(name, c1, rough=rough, coat=0.8)
    nt = m.node_tree
    n, ln = nt.nodes, nt.links
    p = n["Principled BSDF"]
    tc = n.new("ShaderNodeTexCoord")
    wave = n.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = direction
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = distortion
    wave.inputs["Detail"].default_value = 2
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].color = (*srgb(c1), 1)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (*srgb(c2), 1)
    ln.new(tc.outputs["Object"], wave.inputs["Vector"])
    ln.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    ln.new(ramp.outputs["Color"], p.inputs["Base Color"])
    return m


def bumpy(m, scale, strength):
    """Adds small noise bumps, e.g. orange peel."""
    nt = m.node_tree
    n, ln = nt.nodes, nt.links
    p = n["Principled BSDF"]
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    ln.new(noise.outputs["Fac"], bump.inputs["Height"])
    ln.new(bump.outputs["Normal"], p.inputs["Normal"])
    return m


def diamond_mat(c1, c2, scale):
    """Pineapple skin: a checker pattern turned 45 degrees."""
    m = mat("pine", c1, rough=0.35, coat=0.6)
    nt = m.node_tree
    n, ln = nt.nodes, nt.links
    p = n["Principled BSDF"]
    tc = n.new("ShaderNodeTexCoord")
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, math.pi / 4, 0)
    ch = n.new("ShaderNodeTexChecker")
    ch.inputs["Color1"].default_value = (*srgb(c1), 1)
    ch.inputs["Color2"].default_value = (*srgb(c2), 1)
    ch.inputs["Scale"].default_value = scale
    ln.new(tc.outputs["Object"], mp.inputs["Vector"])
    ln.new(mp.outputs["Vector"], ch.inputs["Vector"])
    ln.new(ch.outputs["Color"], p.inputs["Base Color"])
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    ln.new(ch.outputs["Fac"], bump.inputs["Height"])
    ln.new(bump.outputs["Normal"], p.inputs["Normal"])
    return m


def leaf_pts(length=1.0, width=0.4, n=24):
    """Pointed leaf outline along +y, base at the origin."""
    right = [(width * math.sin(math.pi * i / n) ** 0.9, length * i / n) for i in range(n + 1)]
    left = [(-x, y) for x, y in reversed(right[1:-1])]
    return right + left


def leaf(name, length, width, loc, angle, material, depth=0.03):
    ob = slab(name, leaf_pts(length, width), depth, 0.03, material, loc=loc, res=4)
    ob.rotation_euler = (math.pi / 2, angle, 0)
    return ob


def a_watermelon():
    sc = reset()
    body = sphere("melon", (0, 0, 0), (1.25, 0.95, 0.95),
                  wave_mat("melon", "#1E8A3A", "#7ED957", 2.2, 3.5, "Z"), rot=(0, -0.35, 0))
    body.name = "melon"
    fit_camera(sc)
    render(sc, "slice-watermelon")


def a_orange():
    sc = reset()
    sphere("orange", (0, 0, 0), (1, 1, 0.96),
           bumpy(mat("orange", "#FF8A1C", rough=0.45, coat=0.6), 60, 0.25))
    sphere("nub", (0, -0.05, 0.95), (0.09, 0.09, 0.06), mat("nub", "#6B8E23", rough=0.5))
    leaf("leaf", 0.6, 0.22, (0.05, -0.2, 0.92), -1.0, mat("leaf", "#3DBB4A", rough=0.35))
    fit_camera(sc)
    render(sc, "slice-orange")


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
    t = tube("stem", [(0, 0.55), (0.04, 0.8), (0.12, 1.0)], 0.05, brown)
    t.location = (0, -0.1, 0)
    leaf("leaf", 0.55, 0.2, (0.12, -0.15, 0.85), -1.2, mat("leaf", "#3DBB4A", rough=0.35))
    fit_camera(sc)
    render(sc, "slice-apple")


def a_banana():
    sc = reset()
    yellow = mat("banana", "#FFD93B", rough=0.35, coat=0.8)
    pts = []
    for i in range(25):
        a = math.pi * (1.15 + 0.7 * i / 24)
        pts.append((1.3 * math.cos(a), 1.3 * math.sin(a) + 1.0))
    t = tube("banana", pts, 0.3, yellow)
    # Thicker in the middle, thin at the ends
    t.data.splines[0].use_smooth = True
    for k, p in enumerate(t.data.splines[0].points):
        s = math.sin(math.pi * k / 24)
        p.radius = 0.35 + 0.75 * s
    brown = mat("tip", "#6B4423", rough=0.6, coat=0.2)
    sphere("tipA", (*_xz(pts[0]), ), (0.11, 0.11, 0.11), brown)
    stem_end = pts[-1]
    t2 = tube("stem", [stem_end, (stem_end[0] + 0.12, stem_end[1] + 0.22)], 0.09, mat("stem", "#9C8A3A", rough=0.5))
    t2.location = (0, 0, 0)
    sphere("tipB", _xz((stem_end[0] + 0.12, stem_end[1] + 0.22)), (0.1, 0.1, 0.1), brown)
    fit_camera(sc)
    render(sc, "slice-banana")


def _xz(p):
    return (p[0], 0, p[1])


def a_pineapple():
    sc = reset()
    sphere("pine", (0, 0, -0.15), (0.85, 0.85, 1.0), diamond_mat("#F2A71B", "#D9821A", 6.0))
    green = mat("crown", "#2FA34A", rough=0.35)
    dark = mat("crown2", "#1F7A37", rough=0.35)
    for i, a in enumerate([-0.75, -0.4, 0.0, 0.4, 0.75]):
        length = 1.35 - abs(a) * 0.55
        leaf("crown", length, 0.2, (0, -0.05 - 0.01 * i, 0.72), a, dark if i % 2 else green, depth=0.04)
    fit_camera(sc)
    render(sc, "slice-pineapple")


def a_strawberry():
    sc = reset()
    outline = []
    for i in range(48):
        t = i / 48 * TAU
        x = math.sin(t)
        y = math.cos(t)
        # Wide shoulders on top, a round point at the bottom
        w = 0.95 * (0.4 + 0.6 * (y + 1) / 2) ** 0.9
        outline.append((x * w * 1.05, y * 1.0))
    red = mat("berry", "#F23A4E", rough=0.3, coat=1.0)
    slab("berry", chaikin(outline, 2, 0.25), 0.25, 0.42, red)
    seed = mat("seed", "#FFE36B", rough=0.3)
    for row in range(5):
        z = 0.55 - row * 0.32
        half = 0.62 * (0.4 + 0.6 * (z + 1) / 2) ** 0.9
        count = 4 if row % 2 == 0 else 3
        for k in range(count):
            x = -half + (k + (0.5 if row % 2 else 0.25)) * (2 * half / count)
            if abs(x) > half * 0.9:
                continue
            sphere("seed", (x, -0.68, z), (0.045, 0.03, 0.07), seed)
    green = mat("cap", "#2FB34A", rough=0.35)
    for a in [-1.3, -0.65, 0.0, 0.65, 1.3]:
        leaf("cap", 0.5, 0.17, (0, -0.72, 0.92), math.pi + a, green, depth=0.04)
    sphere("stalk", (0, -0.7, 1.0), (0.07, 0.07, 0.12), green)
    fit_camera(sc)
    render(sc, "slice-strawberry")


def a_bomb():
    sc = reset()
    sphere("bomb", (0, 0, 0), (1, 1, 1), mat("bomb", "#3B2F63", rough=0.25, coat=1.0))
    rbox("cap", (0.5, 0.5, 0.28), (0, 0, 0.98), mat("cap", "#B9BED0", rough=0.25, metal=0.6),
         width=0.08)
    fuse = mat("fuse", "#C89B5A", rough=0.7, coat=0.1)
    t = tube("fuse", [(0, 1.05), (0.1, 1.3), (0.28, 1.45), (0.45, 1.5)], 0.06, fuse)
    t.location = (0, -0.05, 0)
    white = mat("eye", "#FFFFFF", rough=0.2)
    dark = mat("pupil", "#1C1530", rough=0.2)
    for sx in (-1, 1):
        sphere("eye", (0.33 * sx, -0.9, 0.12), (0.2, 0.08, 0.22), white)
        sphere("pupil", (0.3 * sx, -0.97, 0.08), (0.09, 0.05, 0.1), dark)
        rbox("brow", (0.36, 0.08, 0.08), (0.34 * sx, -0.9, 0.42), mat("brow", "#FF5D8F", rough=0.3),
             width=0.035, rot=(0, -0.4 * sx, 0))
    frown = [(-0.2 + 0.4 * i / 20, -0.35 + 0.1 * math.sin(math.pi * i / 20)) for i in range(21)]
    f = tube("frown", frown, 0.05, mat("mouth", "#FF5D8F", rough=0.3))
    f.location = (0, -0.97, 0)
    sphere("shine", (-0.42, -0.72, 0.5), (0.16, 0.05, 0.1), mat("shine", "#FFFFFF", rough=0.1, emit=0.4),
           rot=(0, 0.6, 0))
    fit_camera(sc)
    render(sc, "slice-bomb")


ASSETS = {
    "slice-watermelon": a_watermelon,
    "slice-orange": a_orange,
    "slice-apple": a_apple,
    "slice-banana": a_banana,
    "slice-pineapple": a_pineapple,
    "slice-strawberry": a_strawberry,
    "slice-bomb": a_bomb,
}
