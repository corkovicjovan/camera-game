"""Procedural Blender sprite renderer for the camera game.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
      --python scripts/blender/render_sprites.py [-- name1 name2 ...]

Builds every asset from primitives, curves and metaballs (no external models or
textures) and writes transparent WebP files to src/assets/sprites/.

A game adds its own art in scripts/blender/sprites_<game>.py: that file starts with
`from render_sprites import *` (for the helpers) and defines an ASSETS dict of
sprite name -> function. This script finds those files by itself.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "..", "src", "assets", "sprites"))
FONT = "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"
TAU = math.tau


# ---------------------------------------------------------------- helpers

def srgb(h):
    """Hex sRGB -> linear RGB tuple."""
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def reset(res_x=256, res_y=256):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.eevee.taa_render_samples = 64
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    # "Standard" keeps the candy colours as authored; lighting is kept below clipping instead.
    sc.view_settings.view_transform = "Standard"
    s = sc.render.image_settings
    s.file_format = "WEBP"
    s.color_mode = "RGBA"
    s.quality = 90

    # Gradient world: bright sky above, warm dark floor below (gives metals something to reflect).
    world = bpy.data.worlds.new("World")
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.10, 0.08, 0.07, 1)
    ramp.color_ramp.elements[1].position = 0.6
    ramp.color_ramp.elements[1].color = (0.85, 0.9, 1.0, 1)
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.45

    add_sun("key", (-1.0, -1.3, 1.4), 2.4, 0.3)
    add_sun("fill", (1.3, -1.0, 0.1), 0.7, 0.6)
    add_sun("rim", (0.5, 1.6, 1.1), 2.5, 0.2)
    return sc


def add_sun(name, toward_light, strength, angle):
    ld = bpy.data.lights.new(name, "SUN")
    ld.energy = strength
    ld.angle = angle
    ob = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(ob)
    ob.rotation_euler = Vector(toward_light).normalized().to_track_quat("Z", "Y").to_euler()
    return ob


def mat(name, color, rough=0.3, metal=0.0, coat=0.7, coat_rough=0.06,
        emit=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    c = srgb(color) if isinstance(color, str) else color
    p.inputs["Base Color"].default_value = (*c, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = coat_rough
    if emit:
        p.inputs["Emission Color"].default_value = (*c, 1)
        p.inputs["Emission Strength"].default_value = emit
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


def halo_mat(color, strength=1.6, inner=0.55, peak=0.9):
    """Soft radial glow on a camera-facing plane: opaque-ish at `inner`, fading to 0 at the edge."""
    m = bpy.data.materials.new("halo")
    m.use_nodes = True
    nt = m.node_tree
    n, ln = nt.nodes, nt.links
    n.clear()
    out = n.new("ShaderNodeOutputMaterial")
    tc = n.new("ShaderNodeTexCoord")
    vl = n.new("ShaderNodeVectorMath")
    vl.operation = "LENGTH"
    mr = n.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = inner
    mr.inputs["From Max"].default_value = 1.0
    mr.inputs["To Min"].default_value = peak
    mr.inputs["To Max"].default_value = 0.0
    pw = n.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 1.8
    tr = n.new("ShaderNodeBsdfTransparent")
    em = n.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*srgb(color), 1)
    em.inputs["Strength"].default_value = strength
    mix = n.new("ShaderNodeMixShader")
    ln.new(tc.outputs["Object"], vl.inputs[0])
    ln.new(vl.outputs["Value"], mr.inputs["Value"])
    ln.new(mr.outputs["Result"], pw.inputs[0])
    ln.new(pw.outputs["Value"], mix.inputs["Fac"])
    ln.new(tr.outputs[0], mix.inputs[1])
    ln.new(em.outputs[0], mix.inputs[2])
    ln.new(mix.outputs[0], out.inputs["Surface"])
    m.surface_render_method = "BLENDED"
    return m


def stripe_mat(c1, c2, freq):
    m = mat("stripes", c1, rough=0.25, coat=0.8)
    nt = m.node_tree
    n, ln = nt.nodes, nt.links
    p = n["Principled BSDF"]
    tc = n.new("ShaderNodeTexCoord")
    sep = n.new("ShaderNodeSeparateXYZ")
    add = n.new("ShaderNodeMath")
    add.operation = "ADD"
    mul = n.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = freq
    fr = n.new("ShaderNodeMath")
    fr.operation = "FRACT"
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].color = (*srgb(c1), 1)
    ramp.color_ramp.elements[1].position = 0.5
    ramp.color_ramp.elements[1].color = (*srgb(c2), 1)
    ln.new(tc.outputs["Object"], sep.inputs[0])
    ln.new(sep.outputs["X"], add.inputs[0])
    ln.new(sep.outputs["Z"], add.inputs[1])
    ln.new(add.outputs[0], mul.inputs[0])
    ln.new(mul.outputs[0], fr.inputs[0])
    ln.new(fr.outputs[0], ramp.inputs["Fac"])
    ln.new(ramp.outputs["Color"], p.inputs["Base Color"])
    return m


def link(ob, material=None):
    bpy.context.collection.objects.link(ob)
    if material is not None:
        ob.data.materials.append(material)
    return ob


def chaikin(pts, iters=4, r=0.25):
    for _ in range(iters):
        new = []
        n = len(pts)
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]
            new.append((a[0] * (1 - r) + b[0] * r, a[1] * (1 - r) + b[1] * r))
            new.append((a[0] * r + b[0] * (1 - r), a[1] * r + b[1] * (1 - r)))
        pts = new
    return pts


def slab(name, pts, extrude, bevel, material, loc=(0, 0, 0), res=8):
    """Closed 2D outline (x, up) -> puffy bevelled slab facing the camera (-Y)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, (x, y) in zip(sp.points, pts):
        p.co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    sp.use_smooth = True
    ob = link(bpy.data.objects.new(name, cu), material)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = loc
    return ob


def tube(name, pts3, radius, material, caps=True):
    """Open poly path (x, up) swept with a round profile, facing the camera."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 8
    cu.use_fill_caps = caps
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts3) - 1)
    for p, (x, y) in zip(sp.points, pts3):
        p.co = (x, y, 0, 1)
    sp.use_smooth = True
    ob = link(bpy.data.objects.new(name, cu), material)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    return ob


def rbox(name, size, loc, material, width=0.08, rot=(0, 0, 0), seg=6):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.data.transform(Matrix.Diagonal((*size, 1)))
    md = ob.modifiers.new("bevel", "BEVEL")
    md.width = width
    md.segments = seg
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(material)
    return ob


def disc(name, radius, depth, loc, material, bevel=0.1):
    """Cylinder whose flat face looks at the camera."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=radius, depth=depth,
                                        location=loc, rotation=(math.pi / 2, 0, 0))
    ob = bpy.context.active_object
    ob.name = name
    md = ob.modifiers.new("bevel", "BEVEL")
    md.width = bevel
    md.segments = 6
    md.limit_method = "ANGLE"
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(material)
    return ob


def sphere(name, loc, scale, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1,
                                         location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = scale
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(material)
    return ob


def star_pts(r_out=1.0, r_in=0.5, n=5, smooth=4, r=0.22):
    pts = []
    for i in range(n * 2):
        a = math.pi / 2 + i * math.pi / n
        rr = r_out if i % 2 == 0 else r_in
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    return chaikin(pts, smooth, r)


def heart_pts(scale=1.0, n=40):
    # Coarse samples + Chaikin rounding: the top cusp would otherwise spike the curve bevel.
    pts = []
    for i in range(n):
        t = i / n * TAU
        x = 16 * math.sin(t) * abs(math.sin(t)) ** 1.3  # blunter bottom tip than sin^3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x / 17 * scale, (y + 2.5) / 17 * scale))
    return chaikin(pts, 4, 0.25)


def fit_camera(sc, fill=0.85, skip=()):
    dg = bpy.context.evaluated_depsgraph_get()
    xs, zs = [], []
    for ob in sc.objects:
        if ob.type in {"CAMERA", "LIGHT"} or ob.name in skip:
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            w = mw @ v.co
            xs.append(w.x)
            zs.append(w.z)
        ev.to_mesh_clear()
    cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
    w, h = max(xs) - min(xs), max(zs) - min(zs)
    aspect = sc.render.resolution_x / sc.render.resolution_y
    scale = max(w, h * aspect) / fill
    make_camera(sc, (cx, -30, cz), scale)


def make_camera(sc, loc, ortho_scale):
    cd = bpy.data.cameras.new("cam")
    cd.type = "ORTHO"
    cd.ortho_scale = ortho_scale
    cd.clip_end = 100
    cam = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam


def render(sc, name):
    os.makedirs(OUT, exist_ok=True)
    sc.render.filepath = os.path.join(OUT, name + ".webp")
    bpy.ops.render.render(write_still=True)
    print("wrote", sc.render.filepath)


# ---------------------------------------------------------------- assets

def a_star():
    sc = reset()
    slab("star", star_pts(1.0, 0.52), 0.12, 0.26, mat("gold", "#FFC51C", rough=0.28))
    fit_camera(sc)
    render(sc, "star")


def a_heart():
    sc = reset()
    slab("heart", heart_pts(), 0.12, 0.22, mat("pink", "#FF4FA3", rough=0.28))
    fit_camera(sc)
    render(sc, "heart")


def a_storm():
    sc = reset()
    mb = bpy.data.metaballs.new("cloud")
    mb.resolution = 0.05
    mb.render_resolution = 0.025
    for x, z, r in [(-0.75, -0.05, 0.62), (-0.2, 0.3, 0.78), (0.45, 0.2, 0.7),
                    (0.9, -0.08, 0.55), (0.1, -0.2, 0.7), (-0.45, -0.25, 0.55),
                    (0.6, -0.25, 0.55)]:
        e = mb.elements.new()
        e.co = (x, 0, z)
        e.radius = r
    cloud = link(bpy.data.objects.new("cloud", mb), mat("cloud", "#6A5F86", rough=0.4, coat=0.5))
    cloud.scale = (1, 0.6, 1)
    bolt = [(0.12, 0.0), (-0.28, -0.55), (-0.04, -0.55), (-0.22, -1.05),
            (0.32, -0.38), (0.07, -0.38), (0.3, 0.0)]
    slab("bolt", chaikin(bolt, 2, 0.12), 0.05, 0.06,
         mat("bolt", "#FFD21F", rough=0.3, emit=0.6), loc=(0.1, 0.0, -0.25))
    white = mat("eye", "#FFFFFF", rough=0.2)
    dark = mat("pupil", "#2A2238", rough=0.2)
    for sx in (-1, 1):
        sphere("eye", (0.28 * sx, -0.48, 0.05), (0.15, 0.06, 0.15), white)
        sphere("pupil", (0.25 * sx, -0.54, 0.02), (0.075, 0.04, 0.075), dark)
        rbox("brow", (0.3, 0.06, 0.07), (0.3 * sx, -0.52, 0.27), dark,
             width=0.03, rot=(0, -0.38 * sx, 0))
    # small frown
    frown = [(-0.13 + 0.26 * i / 20, -0.22 + 0.07 * math.sin(math.pi * i / 20)) for i in range(21)]
    t = tube("frown", frown, 0.03, dark)
    t.location = (0, -0.52, 0)
    fit_camera(sc)
    render(sc, "storm")


def a_x():
    sc = reset()
    red = mat("red", "#F2333A", rough=0.28)
    for s in (1, -1):
        rbox("bar", (2.2, 0.55, 0.55), (0, 0, 0), red, width=0.2, rot=(0, s * math.pi / 4, 0))
    fit_camera(sc)
    render(sc, "x")


def badge(theme, face, halo_col):
    """Shared power-up bubble: glossy disc, coloured ring, soft halo behind."""
    disc("badge", 1.0, 0.3, (0, 0.2, 0), mat("face", face, rough=0.3, coat=1.0))
    bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.13,
                                     major_segments=96, minor_segments=24,
                                     location=(0, 0.05, 0), rotation=(math.pi / 2, 0, 0))
    ring = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    ring.data.materials.append(mat("ring", theme, rough=0.25, coat=1.0))
    bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 1.0, 0), rotation=(math.pi / 2, 0, 0))
    h = bpy.context.active_object
    h.name = "halo"
    h.scale = (1.45, 1.45, 1)
    h.data.materials.append(halo_mat(halo_col))


def a_magnet():
    sc = reset()
    badge("#E8343C", "#FFF1E8", "#FF5A5A")
    red = mat("red", "#E8343C", rough=0.28)
    silver = mat("silver", "#E3E8EF", rough=0.2, coat=1.0)
    R, top = 0.33, 0.32
    pts = [(-R, top)] + [(R * math.cos(a), R * math.sin(a) - 0.05)
                         for a in [math.pi + i * math.pi / 24 for i in range(25)]] + [(R, top)]
    for o in (tube("magnet", pts, 0.16, red),
              tube("tipL", [(-R, top), (-R, top + 0.22)], 0.165, silver),
              tube("tipR", [(R, top), (R, top + 0.22)], 0.165, silver)):
        o.location = (0, -0.4, -0.08)
    fit_camera(sc, fill=0.97)
    render(sc, "pu-magnet")


def a_shield():
    sc = reset()
    badge("#2F7BF0", "#EAF3FF", "#4A9BFF")
    # clockwise: top edge (slight dip), right side curving into the bottom point, mirrored left side
    top = [(-0.8 + 1.6 * i / 10, 0.8 - 0.1 * math.sin(math.pi * i / 10)) for i in range(11)]
    right = [(0.8 * math.cos(t * math.pi / 2), 0.25 - 1.25 * t ** 1.3)
             for t in (i / 24 for i in range(25))]
    left = [(-x, y) for x, y in reversed(right[1:-1])]
    outline = chaikin(top + right + left, 2, 0.15)
    sh = slab("shield", outline, 0.08, 0.1, mat("blue", "#2F7BF0", rough=0.25), loc=(0, -0.35, 0.06))
    sh.scale = (0.68, 0.68, 1)
    inner = slab("inner", outline, 0.05, 0.05, mat("lblue", "#9CCBFF", rough=0.25), loc=(0, -0.5, 0.09))
    inner.scale = (0.42, 0.42, 1)
    fit_camera(sc, fill=0.97)
    render(sc, "pu-shield")


def a_slowmo():
    sc = reset()
    badge("#8A3FE0", "#F3EAFF", "#A65BFF")
    before = {ob.name for ob in sc.objects}
    purple = mat("purple", "#8A3FE0", rough=0.25)
    glass = mat("glass", "#D9C6FF", rough=0.05, coat=1.0, alpha=0.35)
    sand = mat("sand", "#FFB61E", rough=0.4, coat=0.3, emit=0.6)
    y = -0.5
    for z in (0.72, -0.72):
        rbox("cap", (1.05, 0.5, 0.17), (0, y, z), purple, width=0.07)
    for x in (-0.46, 0.46):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.055, depth=1.4, location=(x, y - 0.12, 0))
        bpy.ops.object.shade_smooth()
        bpy.context.active_object.data.materials.append(purple)
    for z in (0.33, -0.33):
        sphere("bulb", (0, y, z), (0.36, 0.36, 0.38), glass)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.3, radius2=0.0, depth=0.36, location=(0, y, -0.5))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(sand)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.0, radius2=0.22, depth=0.22, location=(0, y, 0.16))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(sand)
    for ob in sc.objects:  # shrink the hourglass so it sits inside the ring
        if ob.name not in before:
            ob.location.x *= 0.84
            ob.location.z *= 0.84
            ob.scale *= 0.84
    fit_camera(sc, fill=0.97)
    render(sc, "pu-slowmo")


def a_double():
    sc = reset()
    badge("#FF8A00", "#FFB21E", "#FFB000")
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = "2x"
    if os.path.exists(FONT):
        cu.font = bpy.data.fonts.load(FONT)
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.1
    cu.bevel_depth = 0.035
    cu.bevel_resolution = 4
    t = link(bpy.data.objects.new("txt", cu), mat("txt", "#FFFFFF", rough=0.2))
    t.rotation_euler = (math.pi / 2, 0, 0)
    t.location = (0, -0.3, 0.0)
    t.scale = (1.05, 1.05, 1.05)
    fit_camera(sc, fill=0.97)
    render(sc, "pu-double")


def a_coin():
    sc = reset()
    gold = mat("gold", "#FFD02A", rough=0.25, metal=0.3, coat=0.8)
    dgold = mat("dgold", "#F5A800", rough=0.28, metal=0.3, coat=0.8)
    disc("coin", 1.0, 0.25, (0, 0, 0), dgold, bevel=0.06)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.93, minor_radius=0.1, major_segments=96,
                                     minor_segments=24, location=(0, -0.12, 0),
                                     rotation=(math.pi / 2, 0, 0))
    bpy.ops.object.shade_smooth()
    bpy.context.active_object.data.materials.append(gold)
    slab("star", star_pts(0.55, 0.27, smooth=3, r=0.2), 0.04, 0.08, gold, loc=(0, -0.13, -0.02))
    fit_camera(sc)
    render(sc, "coin")


def a_gem():
    sc = reset()
    n = 8
    verts, faces = [(0, 0, 0.55)], []
    for i in range(n):
        a = i / n * TAU
        verts.append((0.55 * math.cos(a), 0.55 * math.sin(a), 0.55))
    for i in range(n):
        a = (i + 0.5) / n * TAU
        verts.append((1.0 * math.cos(a), 1.0 * math.sin(a), 0.18))
    verts.append((0, 0, -1.0))
    T, G, C = 1, 1 + n, 1 + 2 * n
    for i in range(n):
        j = (i + 1) % n
        faces.append((0, T + i, T + j))
        faces.append((T + i, G + i, T + j))
        faces.append((T + j, G + i, G + j))
        faces.append((G + i, C, G + j))
    me = bpy.data.meshes.new("gem")
    me.from_pydata(verts, [], faces)
    me.update()
    ob = link(bpy.data.objects.new("gem", me), mat("gem", "#E83FD0", rough=0.06, coat=1.0, emit=0.35))
    ob.rotation_euler = (0.32, 0, 0.15)
    ob.scale = (1, 1, 0.95)
    fit_camera(sc)
    render(sc, "gem")


def a_barrier():
    sc = reset()
    stripes = stripe_mat("#EE2B35", "#FFFFFF", 2.6)
    white = mat("white", "#F7F4F0", rough=0.3)
    red = mat("red", "#EE2B35", rough=0.28)
    rbox("bar", (2.3, 0.28, 0.42), (0, 0, 0.62), stripes, width=0.12)
    for x in (-0.85, 0.85):
        rbox("leg", (0.18, 0.18, 0.75), (x, 0.05, 0.22), white, width=0.07)
        rbox("foot", (0.5, 0.45, 0.14), (x, 0.05, -0.15), red, width=0.06)
    fit_camera(sc)
    render(sc, "barrier")


def a_rock():
    sc = reset()
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1)
    ob = bpy.context.active_object
    tex = bpy.data.textures.new("n", "CLOUDS")
    tex.noise_scale = 0.75
    d = ob.modifiers.new("disp", "DISPLACE")
    d.texture = tex
    d.strength = 0.3
    ob.scale = (1.2, 0.9, 0.82)
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(mat("rock", "#9C8470", rough=0.55, coat=0.25, coat_rough=0.2))
    fit_camera(sc)
    render(sc, "rock")


def a_hills():
    sc = reset(2048, 512)
    W = 8.0

    def prof(x, base, terms):
        return base + sum(a * math.sin(TAU * k * x / W + ph) for a, k, ph in terms)

    layers = [
        ("back", 2.0, "#BDEBC8", -0.05, [(0.22, 2, 0.4), (0.1, 5, 1.3)]),
        ("mid", 1.0, "#86D98F", -0.35, [(0.17, 3, 2.1), (0.07, 7, 0.2)]),
        ("front", 0.0, "#B4E25A", -0.62, [(0.12, 4, 0.8), (0.05, 9, 2.6)]),
    ]
    xs = [-W / 2 - 0.8 + i * 0.04 for i in range(int((W + 1.6) / 0.04) + 1)]
    for name, y, col, base, terms in layers:
        pts = [(x, prof(x, base, terms)) for x in xs] + [(xs[-1], -1.6), (xs[0], -1.6)]
        slab(name, list(reversed(pts)), 0.25, 0.14, mat(name, col, rough=0.45, coat=0.35, coat_rough=0.15),
             loc=(0, y, 0), res=6)
    stick = mat("stick", "#FFF6EA", rough=0.4)
    tops = ["#FF7EB6", "#FFD23F", "#FF9A5A", "#FF7EB6", "#C78BFF"]
    trees = [(-2.6, 0), (1.4, 0), (-0.9, 1), (2.75, 1), (0.3, 0)]
    for (x, li), c in zip(trees, tops):
        name, y, _, base, terms = layers[li]
        gz = prof(x, base, terms) + 0.1
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.03, depth=0.4,
                                            location=(x, y - 0.45, gz + 0.2))
        bpy.ops.object.shade_smooth()
        bpy.context.active_object.data.materials.append(stick)
        sphere("pop", (x, y - 0.45, gz + 0.48), (0.16, 0.16, 0.16), mat("pop", c, rough=0.25))
    make_camera(sc, (0, -30, 0), W)
    render(sc, "hills")


ASSETS = {
    "star": a_star, "heart": a_heart, "storm": a_storm, "x": a_x,
    "pu-magnet": a_magnet, "pu-shield": a_shield, "pu-slowmo": a_slowmo, "pu-double": a_double,
    "coin": a_coin, "gem": a_gem, "barrier": a_barrier, "rock": a_rock, "hills": a_hills,
}


def load_game_assets():
    """Adds the ASSETS of every scripts/blender/sprites_*.py file."""
    import glob
    import importlib
    sys.path.insert(0, HERE)
    for path in sorted(glob.glob(os.path.join(HERE, "sprites_*.py"))):
        ASSETS.update(importlib.import_module(os.path.basename(path)[:-3]).ASSETS)


if __name__ == "__main__":
    load_game_assets()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for key in argv or ASSETS:
        ASSETS[key]()
