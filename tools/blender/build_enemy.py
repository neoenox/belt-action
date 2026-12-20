"""Build a stylized delinquent in Blender (headless), render it or export GLB.

Usage:
  blender -b --factory-startup -P build_enemy.py -- <variant> <out> [view] [glb]

variant: grunt | boss
view:    three-quarter | front | side | bust
glb:     when the 4th arg is "glb", export the body parts as GLB to <out> instead
         of rendering a PNG (part_head, part_chest, part_armR, ...)
"""
import bpy
import bmesh
import math
import sys
from mathutils import Vector, Euler, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
VARIANT = argv[0] if len(argv) > 0 else 'grunt'
OUT = argv[1] if len(argv) > 1 else 'enemy.png'
VIEW = argv[2] if len(argv) > 2 else 'three-quarter'
BOSS = VARIANT == 'boss'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------------ materials
def principled(name, color, roughness=0.55, metallic=0.0, spec=0.35):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Specular IOR Level'].default_value = spec
    return mat

SKIN = principled('Skin', (0.75, 0.52, 0.37), 0.50)
FACE = principled('Face', (0.75, 0.52, 0.37), 0.50)
SKIN_SHADE = principled('SkinShade', (0.40, 0.23, 0.17), 0.58)
LIP = principled('Lip', (0.37, 0.21, 0.18), 0.55)
JACKET = principled('Jacket', (0.020, 0.028, 0.070), 0.72)
JACKET_LIGHT = principled('JacketLight', (0.058, 0.074, 0.150), 0.65)
JACKET_DARK = principled('JacketDark', (0.010, 0.014, 0.038), 0.75)
COLLAR = principled('Collar', (0.040, 0.052, 0.110), 0.7)
PANTS = principled('Pants', (0.016, 0.020, 0.045), 0.75)
PANTS_DARK = principled('PantsDark', (0.009, 0.012, 0.028), 0.78)
SHOE = principled('Shoe', (0.010, 0.009, 0.014), 0.30)
SOLE = principled('Sole', (0.085, 0.080, 0.10), 0.6)
GOLD = principled('Gold', (0.85, 0.55, 0.12), 0.28, 0.9)
NAIL = principled('Nail', (0.55, 0.40, 0.34), 0.32)
HAIR = principled('Hair', (0.012, 0.011, 0.020), 0.35)
HAIR_SHINE = principled('HairShine', (0.10, 0.09, 0.14), 0.25)
HAIR_BOSS = principled('HairBoss', (0.88, 0.62, 0.16), 0.30, 0.1)
HAIR_BOSS_HI = principled('HairBossHi', (0.98, 0.80, 0.34), 0.22, 0.1)
BLACK = principled('Black', (0.012, 0.012, 0.016), 0.15, 0.0, 0.7)
WHITE = principled('White', (0.92, 0.88, 0.80), 0.6)
CHAIN = principled('Chain', (0.90, 0.62, 0.16), 0.25, 1.0)
SCAR = principled('Scar', (0.72, 0.36, 0.28), 0.6)
JACKET_FOLD = principled('JacketFold', (0.034, 0.044, 0.098), 0.72)
PANTS_FOLD = principled('PantsFold', (0.026, 0.032, 0.064), 0.75)
STUBBLE = principled('Stubble', (0.47, 0.34, 0.26), 0.60)
SHIRT = principled('Shirt', (0.90, 0.87, 0.80), 0.65)
BROW = principled('Brow', (0.060, 0.042, 0.030), 0.62)

def bump_noise(mat, scale=14.0, strength=0.25, detail=4.0, roughness=0.5):
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    tex.inputs['Roughness'].default_value = roughness
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    nt.links.new(tex.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat

bump_noise(JACKET, 32.0, 0.22, 5.0)
bump_noise(JACKET_LIGHT, 32.0, 0.22, 5.0)
bump_noise(JACKET_FOLD, 32.0, 0.22, 5.0)
bump_noise(PANTS, 28.0, 0.20, 5.0)
bump_noise(PANTS_FOLD, 28.0, 0.20, 5.0)
bump_noise(STUBBLE, 220.0, 0.35, 2.0)
bump_noise(SHOE, 45.0, 0.12, 3.0)
bump_noise(HAIR_BOSS, 60.0, 0.35, 4.0)
bump_noise(HAIR_BOSS_HI, 60.0, 0.30, 4.0)
bump_noise(HAIR, 90.0, 0.30, 3.0)
bump_noise(SKIN, 55.0, 0.06, 3.0)
bump_noise(SKIN_SHADE, 55.0, 0.06, 3.0)

# ------------------------------------------------------------------ helpers
def smooth(obj, level=2):
    obj.data.polygons.foreach_set('use_smooth', [True] * len(obj.data.polygons))
    if level > 0:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = level
        mod.render_levels = level
    return obj

def place(obj, loc, rot=None):
    obj.location = loc
    if rot is not None:
        obj.rotation_euler = rot
    return obj

def _catmull(p0, p1, p2, p3, t):
    return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t * t
                  + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t * t * t)

def _loft_samples(rings, rows_per_span):
    n = len(rings)
    out = []
    for i in range(n - 1):
        p1, p2 = rings[i], rings[i + 1]
        p0 = rings[i - 1] if i > 0 else p1
        p3 = rings[i + 2] if i + 2 < n else p2
        for k in range(rows_per_span):
            t = k / rows_per_span
            out.append(tuple(_catmull(p0[c], p1[c], p2[c], p3[c], t) for c in range(4)))
    out.append(tuple(rings[-1]))
    return out

def add_loft(name, rings, segments=32, mat=None, level=2, cap=True, fold=None, subdiv=4):
    """rings: list of (z, rx, ry, cy) ellipse cross-sections.
    fold(a, z, rx, ry, cy) -> radial offset in metres (cloth wrinkles)."""
    if fold is not None:
        rings = _loft_samples(rings, subdiv)
        segments = max(segments, 48)
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    loops = []
    for z, rx, ry, cy in rings:
        loop = []
        for j in range(segments):
            a = 2 * math.pi * j / segments
            off = fold(a, z, rx, ry, cy) if fold is not None else 0.0
            loop.append(bm.verts.new(((rx + off) * math.cos(a), cy + (ry + off) * math.sin(a), z)))
        loops.append(loop)
    for i in range(len(loops) - 1):
        a, b = loops[i], loops[i + 1]
        for j in range(segments):
            bm.faces.new((a[j], a[(j + 1) % segments], b[(j + 1) % segments], b[j]))
    if cap:
        bm.faces.new(list(reversed(loops[0])))
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return smooth(obj, level)

def add_uv_sphere(name, loc, scale, mat, segments=32, rings=20, rot=(0, 0, 0), level=1):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1.0)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    place(obj, loc, rot)
    obj.scale = scale
    obj.data.materials.append(mat)
    return smooth(obj, level)

def add_box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    place(obj, loc, rot)
    obj.scale = size
    obj.data.materials.append(mat)
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
    return obj

def add_torus(name, loc, major, minor, mat, rot=(0, 0, 0), maj_seg=32, min_seg=10):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for i in range(maj_seg):
        a = 2 * math.pi * i / maj_seg
        for k in range(min_seg):
            b = 2 * math.pi * k / min_seg
            r = major + minor * math.cos(b)
            bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b)))
    bm.verts.ensure_lookup_table()
    for i in range(maj_seg):
        for k in range(min_seg):
            a0 = i * min_seg + k
            b0 = ((i + 1) % maj_seg) * min_seg + k
            c0 = ((i + 1) % maj_seg) * min_seg + (k + 1) % min_seg
            d0 = i * min_seg + (k + 1) % min_seg
            bm.faces.new((bm.verts[a0], bm.verts[b0], bm.verts[c0], bm.verts[d0]))
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    place(obj, loc, rot)
    obj.data.materials.append(mat)
    return smooth(obj, 1)

def add_tube(name, points, radius, mat, resolution=16, cyclic=False):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    curve.resolution_u = resolution
    spline = curve.splines.new('POLY' if cyclic else 'NURBS')
    spline.points.add(len(points) - 1)
    for i, p in enumerate(points):
        spline.points[i].co = (*p, 1)
    spline.use_endpoint_u = True
    curve.use_fill_caps = True
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

# ------------------------------------------------------------------ cloth wrinkle fields
def _unwrap_fold(a, z, a0, z0, a1, z1, amp, width=0.026, period=0.058, r=0.165):
    """Ridge+valley wrinkle along a segment in unrolled (angle*r, z) cloth space."""
    deg = math.degrees(a)
    u = (((deg - a0) + 180.0) % 360.0 - 180.0) * math.pi / 180.0 * r
    u1 = (((a1 - a0) + 180.0) % 360.0 - 180.0) * math.pi / 180.0 * r
    dx, dz = u1, z1 - z0
    L2 = dx * dx + dz * dz
    t = max(0.0, min(1.0, (u * dx + (z - z0) * dz) / L2))
    cx, cz = dx * t, z0 + dz * t
    dd = math.hypot(u - cx, z - cz)
    env = math.sin(math.pi * t) ** 0.6
    return amp * env * math.cos(2.0 * math.pi * dd / period) * math.exp(-(dd / width) ** 2)

def jacket_fold(a, z, rx, ry, cy):
    front = max(0.0, -math.sin(a))
    back = max(0.0, math.sin(a))
    off = 0.0
    # waist blousing gathers (strongest at the front)
    off += 0.0044 * math.exp(-((z - 1.010) / 0.058) ** 2) * (0.40 + 0.60 * front) \
        * math.sin(2.0 * math.pi * (z - 0.965) / 0.044 + 2.2 * math.sin(2.0 * a + 0.5))
    # lower-back gather
    off += 0.0032 * math.exp(-((z - 0.990) / 0.050) ** 2) * back ** 1.5 \
        * math.sin(2.0 * math.pi * (z - 0.952) / 0.050 + 1.5 * math.sin(a))
    for sg in (-1, 1):
        # armpit -> chest diagonal tension folds (front)
        off += _unwrap_fold(a, z, -90 + sg * 42, 1.305, -90 + sg * 20, 1.135, 0.0038, 0.026, 0.064)
        off += _unwrap_fold(a, z, -90 + sg * 36, 1.230, -90 + sg * 9, 1.065, 0.0030, 0.024, 0.056)
        # shoulder blade -> lower back folds
        off += _unwrap_fold(a, z, 90 - sg * 42, 1.295, 90 - sg * 17, 1.050, 0.0034, 0.026, 0.060)
        off += _unwrap_fold(a, z, 90 - sg * 28, 1.195, 90 - sg * 7, 0.990, 0.0026, 0.024, 0.056)
        # side seam under-arm drag
        off += _unwrap_fold(a, z, sg * 1.0, 1.300, sg * 168.0, 1.060, 0.0024, 0.024, 0.058, 0.165) if False else 0.0
    # keep the collar / shoulder yoke clean
    fade = max(0.0, min(1.0, (1.425 - z) / 0.060))
    return max(-0.0095, min(0.0095, off * fade * 1.28))

def _sleeve_fold(kind):
    r_arc = 0.052
    def fn(a, z, rx, ry, cy):
        front = 0.5 - 0.5 * math.sin(a)
        if kind == 'upper':
            env = math.exp(-((z + 0.232) / 0.070) ** 2)
            off = 0.0040 * env * (0.28 + 0.72 * front) \
                * math.sin(2.0 * math.pi * (z + 0.200) / 0.042 + 1.6 * math.sin(a))
            off += _unwrap_fold(a, z, 25, -0.095, 75, -0.270, 0.0026, 0.022, 0.050, r_arc)
            off += _unwrap_fold(a, z, 155, -0.110, 105, -0.275, 0.0022, 0.022, 0.050, r_arc)
            return max(-0.0075, min(0.0075, off * 1.3))
        env_el = math.exp(-(z / 0.045) ** 2)
        off = 0.0034 * env_el * (0.32 + 0.68 * front) \
            * math.sin(2.0 * math.pi * z / 0.032 + 1.8 * math.sin(a))
        env_cf = math.exp(-((z + 0.195) / 0.042) ** 2)
        off += 0.0026 * env_cf * math.sin(2.0 * math.pi * (z + 0.195) / 0.026 + 1.4 * math.sin(2.0 * a))
        return max(-0.0075, min(0.0075, off * 1.3))
    return fn

def trouser_fold(a, z, rx, ry, cy):
    front = 0.5 - 0.5 * math.sin(a)
    back = 1.0 - front
    off = 0.0
    # knee compression rings (front biased)
    off += 0.0038 * math.exp(-((z - 0.515) / 0.066) ** 2) * (0.28 + 0.72 * front) \
        * math.sin(2.0 * math.pi * (z - 0.500) / 0.038 + 1.8 * math.sin(2.0 * a + 0.3))
    # diagonal knee drag folds
    off += _unwrap_fold(a, z, -55, 0.590, 35, 0.475, 0.0034, 0.024, 0.055, 0.072)
    off += _unwrap_fold(a, z, 60, 0.565, -25, 0.498, 0.0028, 0.022, 0.048, 0.072)
    # back-of-knee smile folds
    for kz in (0.522, 0.480):
        off += 0.0032 * back ** 1.5 \
            * math.exp(-((z - kz - 0.012 * math.cos(a)) / 0.013) ** 2) * (0.75 + 0.25 * math.sin(2.0 * a))
    # ankle stacking gathers
    off += 0.0042 * math.exp(-((z - 0.150) / 0.045) ** 2) * (0.32 + 0.68 * back) \
        * math.sin(2.0 * math.pi * (z - 0.145) / 0.030 + 1.5 * math.sin(a))
    # pressed centre crease down the front
    da = ((math.degrees(a) + 90.0 + 180.0) % 360.0) - 180.0
    off += 0.0032 * math.exp(-(da / 9.0) ** 2) * (0.55 + 0.45 * math.exp(-((z - 0.52) / 0.30) ** 2))
    # thigh drape
    off += 0.0018 * math.sin(3.0 * a + 0.5) * math.exp(-((z - 0.720) / 0.10) ** 2) * front
    return max(-0.0095, min(0.0095, off * 1.3))

# ================================================================== TORSO
add_loft('Jacket', [
    (0.870, 0.168, 0.120, 0.0),     # hem
    (0.960, 0.158, 0.114, 0.0),
    (1.050, 0.142, 0.106, -0.004),  # waist
    (1.180, 0.172, 0.128, -0.006),  # chest
    (1.300, 0.210, 0.140, -0.004),
    (1.365, 0.232, 0.134, 0.0),     # shoulders
    (1.405, 0.196, 0.116, 0.0),
    (1.440, 0.128, 0.096, 0.0),
    (1.465, 0.095, 0.088, 0.0),     # neck base
], mat=JACKET, fold=jacket_fold)

# front placket + edge highlight + hem band + back/side seams
add_box('Placket', (0.0, -0.132, 1.170), (0.034, 0.012, 0.560), JACKET_LIGHT, bevel=0.002)
add_box('PlacketEdge', (0.015, -0.137, 1.170), (0.004, 0.006, 0.555), JACKET_DARK)
add_loft('HemBand', [
    (0.862, 0.168, 0.120, 0.0),
    (0.866, 0.174, 0.126, 0.0),
    (0.892, 0.174, 0.126, 0.0),
    (0.896, 0.166, 0.119, 0.0),
], mat=JACKET_LIGHT, level=1, cap=False)
for ang in (0.0,):
    pass
# The torso cross-section (rx, ry) by height, same control rings as the Jacket
# loft, so the seams sit on the surface instead of hovering at the flanks.
TORSO_RINGS = [
    (0.870, 0.168, 0.120), (0.960, 0.158, 0.114), (1.050, 0.142, 0.106),
    (1.180, 0.172, 0.128), (1.300, 0.210, 0.140), (1.365, 0.232, 0.134),
    (1.405, 0.196, 0.116), (1.440, 0.128, 0.096),
]
def torso_radii(z):
    if z <= TORSO_RINGS[0][0]:
        return TORSO_RINGS[0][1], TORSO_RINGS[0][2]
    for (z0, rx0, ry0), (z1, rx1, ry1) in zip(TORSO_RINGS, TORSO_RINGS[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            return rx0 + (rx1 - rx0) * t, ry0 + (ry1 - ry0) * t
    return TORSO_RINGS[-1][1], TORSO_RINGS[-1][2]

def torso_surf(z, ang_deg, k=1.0):
    rx, ry = torso_radii(z)
    a = math.radians(ang_deg)
    return (rx * k * math.cos(a), ry * k * math.sin(a), z)

for side in (-1, 1):
    side_pts = []
    back_pts = []
    for z in (0.905, 0.965, 1.03, 1.10, 1.18, 1.26, 1.325):
        rx, _ = torso_radii(z)
        side_pts.append((side * rx * 0.975, 0.0, z))
    for z in (0.90, 0.965, 1.03, 1.10, 1.18, 1.26, 1.34):
        rx, ry = torso_radii(z)
        back_pts.append((side * 0.030, ry * math.sqrt(max(0.0, 1.0 - (0.030 / rx) ** 2)) * 0.97, z))
    add_tube(f'SideSeam{side}', side_pts, 0.0032, JACKET_DARK)
    add_tube(f'BackSeam{side}', back_pts, 0.0032, JACKET_DARK)

# Buttons (disc + rim), 5 across the chest
for i in range(5):
    z = 1.315 - i * 0.062
    y = -0.141 - (0.0 if i < 2 else 0.004)
    add_uv_sphere(f'Button{i}', (0.0, y, z), (0.012, 0.006, 0.012), GOLD, 16, 10, level=0)
    add_torus(f'ButtonRim{i}', (0.0, y - 0.001, z), 0.012, 0.0022, GOLD, rot=(math.pi / 2, 0, 0))

# Buttonholes across the placket edge
for i in range(5):
    z = 1.315 - i * 0.062
    y = -0.1405 - (0.0 if i < 2 else 0.004)
    add_box(f'Buttonhole{i}', (-0.011, y, z), (0.016, 0.004, 0.0035), JACKET_DARK, bevel=0.0006)

# Breast welt pocket with flap line + back collar seam
add_box('Pocket', (0.074, -0.133, 1.225), (0.066, 0.008, 0.013), JACKET_LIGHT, rot=(0.05, 0.1, 0.30), bevel=0.002)
add_box('PocketStitch', (0.074, -0.134, 1.238), (0.060, 0.006, 0.003), JACKET_DARK, rot=(0.05, 0.1, 0.30))

# Stand collar + white rim + hook + badge
add_loft('Collar', [
    (1.448, 0.098, 0.090, 0.0),
    (1.486, 0.088, 0.080, 0.0),
    (1.515, 0.080, 0.074, 0.0),
], mat=COLLAR, level=1, cap=False)
add_torus('CollarRim', (0, 0, 1.513), 0.077, 0.0055, WHITE)
add_torus('CollarHook', (0.028, -0.079, 1.474), 0.007, 0.0028, GOLD, rot=(math.pi / 2, 0, 0))
add_torus('CollarBadgeRim', (0.031, -0.070, 1.491), 0.0065, 0.0018, GOLD, rot=(math.pi / 2, 0, 0))
add_uv_sphere('CollarBadge', (0.031, -0.071, 1.491), (0.005, 0.0028, 0.005), GOLD, 12, 8, level=0)

# Chain: actual links along a catenary (alternating 90 degrees)
chain_n = 17
prev = None
for i in range(chain_n + 1):
    t = i / chain_n
    x = -0.128 + 0.256 * t
    z = 1.335 - 0.095 * math.sin(math.pi * t)
    y = -0.139 - 0.018 * math.sin(math.pi * t)
    p = Vector((x, y, z))
    if prev is not None and i < chain_n:
        # midpoint link
        mid = (prev + p) * 0.5
        tan = (p - prev).normalized()
        nrm = Vector((0, -1, 0))
        binrm = tan.cross(nrm).normalized()
        nrm = binrm.cross(tan).normalized()
        if i % 2:
            nrm, binrm = binrm, nrm
        M = Matrix((
            (tan.x, nrm.x, binrm.x, mid.x),
            (tan.y, nrm.y, binrm.y, mid.y),
            (tan.z, nrm.z, binrm.z, mid.z),
            (0, 0, 0, 1),
        ))
        link = add_torus(f'ChainLink{i}', (0, 0, 0), 0.0085, 0.0022, CHAIN, maj_seg=14, min_seg=6)
        link.matrix_world = M @ Matrix.Diagonal((1.4, 0.8, 1.2, 1.0))
    prev = p
# chain clasp on the collar
add_uv_sphere('ChainClaspL', (-0.128, -0.139, 1.335), (0.008, 0.006, 0.008), GOLD, 12, 8, level=0)
add_uv_sphere('ChainClaspR', (0.128, -0.139, 1.335), (0.008, 0.006, 0.008), GOLD, 12, 8, level=0)

# ================================================================== NECK & HEAD
# Thicker, shorter neck with sternocleidomastoid hints and a subtle Adam's apple
add_loft('Neck', [
    (1.462, 0.068, 0.063, -0.002),
    (1.500, 0.063, 0.059, -0.004),
    (1.545, 0.060, 0.056, -0.004),
    (1.590, 0.058, 0.054, -0.001),
    (1.622, 0.054, 0.051, 0.004),
], mat=SKIN)
add_uv_sphere('NeckAdams', (0, -0.053, 1.532), (0.010, 0.009, 0.015), SKIN, 14, 10)
for side in (-1, 1):
    add_tube(f'NeckTendon{side}', [
        (side * 0.054, 0.020, 1.610), (side * 0.044, -0.010, 1.560),
        (side * 0.024, -0.046, 1.506), (side * 0.010, -0.054, 1.480),
    ], 0.0060, SKIN)
    # trapezius slope: blends the collar base into the shoulder cap (kills the shelf)
    add_uv_sphere(f'Trap{side}', (side * 0.094, 0.008, 1.426), (0.094, 0.072, 0.021), JACKET, 28, 18,
                  rot=(0, side * 0.18, 0))

HEAD_Z = 1.672
# Sagittal profile of the skull: (z_rel, half width, front y, back y)
HEAD_PROFILE = [
    (-0.108, 0.012, -0.042, 0.030),
    (-0.102, 0.024, -0.066, 0.036),
    (-0.092, 0.038, -0.083, 0.042),
    (-0.080, 0.050, -0.089, 0.052),
    (-0.066, 0.058, -0.083, 0.062),
    (-0.052, 0.063, -0.080, 0.074),
    (-0.038, 0.066, -0.079, 0.086),
    (-0.022, 0.071, -0.080, 0.095),
    (-0.006, 0.073, -0.081, 0.101),
    (0.010, 0.074, -0.083, 0.104),
    (0.026, 0.075, -0.084, 0.105),
    (0.042, 0.076, -0.083, 0.104),
    (0.058, 0.074, -0.080, 0.101),
    (0.074, 0.069, -0.073, 0.095),
    (0.088, 0.060, -0.062, 0.086),
    (0.098, 0.048, -0.047, 0.074),
    (0.106, 0.033, -0.028, 0.056),
    (0.111, 0.014, -0.006, 0.030),
]

def head_prof(zr):
    P = HEAD_PROFILE
    if zr <= P[0][0]:
        return P[0][1:]
    for a, b in zip(P, P[1:]):
        if zr <= b[0]:
            t = (zr - a[0]) / (b[0] - a[0])
            return (a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t)
    return P[-1][1:]

# Analytic facial sculpt: (amplitude, x center, mirror?, z center, sigma x, sigma z)
# negative = protrude forward (-Y), positive = recess / crease
FEATURES = [
    (-0.0050, 0.0, 0, 0.030, 0.052, 0.011),    # brow ridge
    (-0.0035, 0.0, 0, 0.022, 0.015, 0.009),    # glabella
    (0.0075, 0.033, 1, 0.008, 0.019, 0.012),   # eye sockets
    (-0.0180, 0.0, 0, 0.010, 0.0080, 0.030),   # nose bridge
    (-0.0310, 0.0, 0, -0.023, 0.0115, 0.012),  # nose tip
    (-0.0200, 0.015, 1, -0.028, 0.0080, 0.0085),  # alae
    (0.0060, 0.0085, 1, -0.038, 0.0045, 0.0035),  # nostril dent
    (0.0025, 0.0, 0, -0.044, 0.0032, 0.007),   # philtrum
    (-0.0120, 0.0, 0, -0.053, 0.023, 0.0048),  # upper lip
    (-0.0145, 0.0, 0, -0.067, 0.020, 0.0055),  # lower lip
    (0.0080, 0.0, 0, -0.060, 0.026, 0.0023),   # mouth line
    (0.0040, 0.026, 1, -0.0605, 0.0055, 0.0050),  # mouth corners (scowl)
    (0.0025, 0.023, 1, -0.044, 0.0045, 0.015),  # nasolabial fold
    (-0.0048, 0.047, 1, 0.000, 0.018, 0.013),  # cheekbone
    (0.0022, 0.043, 1, -0.040, 0.014, 0.017),  # cheek hollow
    (-0.0110, 0.0, 0, -0.086, 0.020, 0.012),   # chin
    (0.0035, 0.0, 0, -0.076, 0.014, 0.0038),   # chin crease
    (0.0022, 0.011, 1, -0.020, 0.003, 0.008),  # frown lines
    (0.0028, 0.062, 1, 0.024, 0.010, 0.020),   # temples
]

def feature_disp(x, zr):
    d = 0.0
    for amp, x0, mirrored, zc, sx, sz in FEATURES:
        dx = (abs(x) - x0) if mirrored else (x - x0)
        dz = zr - zc
        d += amp * math.exp(-(dx / sx) ** 2 - (dz / sz) ** 2)
    return d

def head_front_y(x, zr):
    rx, yf, yb = head_prof(zr)
    yc = 0.004
    ryf = max(0.001, yc - yf)
    t = max(-0.985, min(0.985, x / rx))
    sa = -math.sqrt(max(0.0, 1.0 - t * t))
    front = min(1.0, -sa * 1.35)
    return yc + ryf * sa + feature_disp(x, zr) * front

def hairline_zr(y):
    """Hairline height vs local Y: recessed forehead, above ears, down to the nape."""
    pts = [(-0.090, 0.060), (-0.050, 0.058), (-0.020, 0.044),
           (0.015, 0.026), (0.050, 0.016), (0.075, -0.020), (0.095, -0.045)]
    if y <= pts[0][0]:
        return pts[0][1]
    for a, b in zip(pts, pts[1:]):
        if y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return a[1] + (b[1] - a[1]) * t
    return pts[-1][1]

def add_head_sculpt():
    mesh = bpy.data.meshes.new('HeadSculpt')
    bm = bmesh.new()
    ZR0, ZR1 = -0.108, 0.111
    ROWS, SEG = 84, 80
    yc = 0.004
    grid = []
    for i in range(ROWS + 1):
        zr = ZR0 + (ZR1 - ZR0) * i / ROWS
        rx, yf, yb = head_prof(zr)
        ryf = max(0.001, yc - yf)
        ryb = max(0.001, yb - yc)
        row = []
        for j in range(SEG):
            a = 2 * math.pi * j / SEG
            ca, sa = math.cos(a), math.sin(a)
            x = rx * ca
            if sa >= 0:
                y = yc + ryb * sa
            else:
                y = yc - ryf * (-sa)
                front = min(1.0, -sa * 1.35)
                y += feature_disp(x, zr) * front
            row.append(bm.verts.new((x, y, zr)))
        grid.append(row)
    for i in range(ROWS):
        for j in range(SEG):
            bm.faces.new((grid[i][j], grid[i][(j + 1) % SEG],
                          grid[i + 1][(j + 1) % SEG], grid[i + 1][j]))
    top_c = bm.verts.new((0, 0.012, ZR1 + 0.0012))
    bot_c = bm.verts.new((0, -0.004, ZR0 - 0.0008))
    for j in range(SEG):
        bm.faces.new((top_c, grid[ROWS][(j + 1) % SEG], grid[ROWS][j]))
        bm.faces.new((bot_c, grid[0][j], grid[0][(j + 1) % SEG]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('HeadSculpt', mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (0, 0, HEAD_Z)
    mesh.materials.append(FACE)
    return smooth(obj, 1)

add_head_sculpt()

# mouth line + nostrils placed exactly on the sculpted surface
mouth_pts = []
for k in range(13):
    mx = -0.0195 + 0.039 * k / 12
    mzr = -0.0605 - 0.0008 * (abs(mx) / 0.0195) ** 2   # corners turn down a touch
    mouth_pts.append((mx, head_front_y(mx, mzr) - 0.0003, HEAD_Z + mzr))
add_tube('MouthLine', mouth_pts, 0.0011, BROW)
for side in (-1, 1):
    ny = head_front_y(side * 0.0095, -0.0368)
    add_uv_sphere(f'Nostril{side}', (side * 0.0095, ny + 0.0012, HEAD_Z - 0.0368),
                  (0.0042, 0.0040, 0.0022), SKIN_SHADE, 12, 8, rot=(-0.35, 0, 0))

# ears: plate, helix rim, concha bowl, tragus, lobe, earring
for side in (-1, 1):
    add_uv_sphere(f'EarPlate{side}', (side * 0.076, 0.012, HEAD_Z + 0.000),
                  (0.008, 0.022, 0.033), SKIN, 20, 14, rot=(0.05, 0, side * -0.22))
    add_tube(f'EarHelix{side}', [
        (side * 0.0815, -0.006, HEAD_Z + 0.026), (side * 0.0830, 0.008, HEAD_Z + 0.034),
        (side * 0.0830, 0.022, HEAD_Z + 0.025), (side * 0.0830, 0.029, HEAD_Z + 0.006),
        (side * 0.0830, 0.022, HEAD_Z - 0.016), (side * 0.0820, 0.006, HEAD_Z - 0.029),
        (side * 0.0800, -0.003, HEAD_Z - 0.032),
    ], 0.0032, SKIN)
    add_uv_sphere(f'EarConcha{side}', (side * 0.0825, 0.005, HEAD_Z - 0.001),
                  (0.0045, 0.010, 0.015), SKIN_SHADE, 16, 10, rot=(0.05, 0, side * -0.22))
    add_uv_sphere(f'EarTragus{side}', (side * 0.083, -0.008, HEAD_Z - 0.001),
                  (0.004, 0.0045, 0.006), SKIN, 12, 8)
    add_uv_sphere(f'EarLobe{side}', (side * 0.079, 0.002, HEAD_Z - 0.031),
                  (0.006, 0.010, 0.010), SKIN, 14, 10)
    add_torus(f'Earring{side}', (side * 0.082, 0.001, HEAD_Z - 0.042),
              0.010, 0.0026, GOLD, rot=(0, math.pi / 2, 0))

# sleek wayfarer sunglasses: rounded plates (no white glitch bars, curved wrap)
def add_rounded_plate(name, loc, w, h, thick, mat, rot=(0, 0, 0), radius=0.010, n=6):
    r = min(radius, w * 0.5, h * 0.5)
    pts = []
    corners = [(w / 2 - r, h / 2 - r, 0.0), (-(w / 2 - r), h / 2 - r, math.pi / 2),
               (-(w / 2 - r), -(h / 2 - r), math.pi), (w / 2 - r, -(h / 2 - r), 3 * math.pi / 2)]
    for cx, cz, a0 in corners:
        for k in range(n + 1):
            a = a0 + (math.pi / 2) * k / n
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    front = [bm.verts.new((x, -thick / 2, z)) for x, z in pts]
    back = [bm.verts.new((x, thick / 2, z)) for x, z in pts]
    m = len(pts)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(m):
        bm.faces.new((front[i], back[i], back[(i + 1) % m], front[(i + 1) % m]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    place(obj, loc, rot)
    obj.data.materials.append(mat)
    return smooth(obj, 1)

for side in (-1, 1):
    add_rounded_plate(f'LensRim{side}', (side * 0.035, -0.089, HEAD_Z + 0.009),
                      0.062, 0.047, 0.004, BLACK, rot=(0.06, 0, side * -0.20), radius=0.013)
    add_rounded_plate(f'Lens{side}', (side * 0.035, -0.0925, HEAD_Z + 0.009),
                      0.056, 0.041, 0.006, BLACK, rot=(0.06, 0, side * -0.20), radius=0.012)
    add_box(f'Temple{side}', (side * 0.069, -0.034, HEAD_Z + 0.013),
            (0.004, 0.094, 0.008), BLACK, rot=(0, 0, side * -0.245), bevel=0.03)
add_box('Bridge', (0.0, -0.096, HEAD_Z + 0.013), (0.018, 0.006, 0.006), BLACK, bevel=0.3)
add_rounded_plate('LensBrow', (0.0, -0.090, HEAD_Z + 0.029), 0.112, 0.008, 0.007, BLACK,
                  rot=(0.06, 0, 0), radius=0.004)

# eyebrows: low straight scowl lines peeking just above the frames
for side in (-1, 1):
    brow_pts = []
    for k in range(7):
        t = k / 6.0
        bx = side * (0.010 + 0.039 * t)
        bz = HEAD_Z + 0.0400 + 0.0025 * math.sin(math.pi * t) - 0.0025 * t
        brow_pts.append((bx, head_front_y(bx, bz - HEAD_Z) - 0.0006, bz))
    add_tube(f'Brow{side}', brow_pts, 0.0024, BROW, resolution=10)
    add_tube(f'BrowInner{side}', brow_pts[:4], 0.0012, BROW, resolution=8)

if BOSS:
    # pompadour: fitted cap + base volumes + layered swept-back strands
    add_uv_sphere('HairCap', (0, 0.010, 1.690), (0.0795, 0.0955, 0.0965), HAIR_BOSS, 36, 24)
    add_uv_sphere('HairBase', (0, 0.008, HEAD_Z + 0.082), (0.068, 0.090, 0.052), HAIR_BOSS, 28, 18,
                  rot=(math.radians(-22), 0, 0), level=1)
    add_uv_sphere('HairQuiffBase', (0, -0.058, HEAD_Z + 0.062), (0.056, 0.044, 0.040), HAIR_BOSS, 28, 18,
                  rot=(math.radians(18), 0, 0), level=1)

    def flow_pts(x0, lift=1.0, wave=0.0, y_tail=0.185, steps=9, zshift=0.0):
        pts = []
        for k in range(steps + 1):
            t = k / steps
            y = -0.080 + y_tail * t
            env = math.pow(max(0.0, math.sin(math.pi * min(1.0, t * 0.96))), 0.72)
            z = HEAD_Z + 0.048 + (0.122 * lift + zshift) * env - 0.010 * t
            x = x0 * (1.0 + 0.32 * env) + 0.007 * wave * math.sin(5.2 * t + x0 * 55.0)
            pts.append((x, y, z))
        return pts

    prim_x = (-0.066, -0.050, -0.034, -0.017, 0.0, 0.017, 0.034, 0.050, 0.066)
    for i, x0 in enumerate(prim_x):
        rad = 0.0125 - 0.0035 * abs(x0) / 0.066
        lift = 1.0 - 0.12 * (abs(x0) / 0.066) ** 2
        add_tube(f'LockP{i}', flow_pts(x0, lift, 0.5 + 0.3 * (i % 3)), rad, HAIR_BOSS, resolution=9)
    sec = (-0.058, -0.042, -0.025, -0.008, 0.008, 0.025, 0.042, 0.058)
    for i, x0 in enumerate(sec):
        rad = 0.0062 - 0.0012 * abs(x0) / 0.058
        lift = 1.03 - 0.10 * (abs(x0) / 0.058) ** 2
        mat = HAIR_BOSS_HI if i in (1, 4, 6) else HAIR_BOSS
        add_tube(f'LockS{i}', flow_pts(x0 + 0.004, lift, 1.0), rad, mat, resolution=8)
    for r_i, (yy, zz, rr) in enumerate(((-0.083, 0.050, 0.017), (-0.078, 0.068, 0.019), (-0.068, 0.086, 0.016))):
        pts = []
        for k in range(9):
            t = k / 8.0
            xx = -0.060 + 0.120 * t
            arch = math.sin(math.pi * t)
            pts.append((xx, yy - 0.014 * arch, HEAD_Z + zz + 0.012 * arch))
        add_tube(f'QuiffRoll{r_i}', pts, rr, HAIR_BOSS, resolution=12)
    for side in (-1, 1):
        for k, (dy, dz, rad) in enumerate(((-0.018, 0.034, 0.0075), (0.004, 0.030, 0.0082),
                                            (0.026, 0.026, 0.0078), (0.048, 0.020, 0.0068))):
            add_tube(f'TempleLock{side}_{k}', [
                (side * 0.0755, dy - 0.014, HEAD_Z + dz + 0.010),
                (side * 0.0810, dy, HEAD_Z + dz + 0.004),
                (side * 0.0780, dy + 0.022, HEAD_Z + dz - 0.008),
            ], rad, HAIR_BOSS if k % 2 == 0 else HAIR_BOSS_HI, resolution=8)
        add_tube(f'Sideburn{side}', [
            (side * 0.076, -0.024, HEAD_Z + 0.038), (side * 0.079, -0.030, HEAD_Z + 0.006),
            (side * 0.076, -0.038, HEAD_Z - 0.020),
        ], 0.0085, HAIR_BOSS, resolution=10)
else:
    # crown scar (sits on the new forehead surface, above the hairline)
    add_box('Scar', (0.030, -0.0615, HEAD_Z + 0.079), (0.011, 0.036, 0.005), SCAR,
            rot=(0.62, 0.1, 0.22), bevel=0.05)
    for k in range(3):
        add_box(f'ScarStitch{k}', (0.028, -0.0650 - k * 0.0022, HEAD_Z + 0.072 + k * 0.007),
                (0.020, 0.0032, 0.0032), WHITE, rot=(0.62, 0.1, 0.22))

# ================================================================== ARMS with elbow
for side in (-1, 1):
    sx = side
    shoulder = Vector((sx * 0.200, 0.0, 1.350))
    ry = math.radians(-sx * 17)
    rxa = math.radians(-7)
    Ru = Euler((rxa, ry, 0), 'XYZ').to_matrix()
    # deltoid cap blends the sleeve into the torso
    add_uv_sphere(f'Deltoid{side}', shoulder + Vector((-sx * 0.020, 0, -0.002)), (0.054, 0.068, 0.058), JACKET, 26, 18, rot=(rxa, ry, 0))
    # upper sleeve (slimmer, natural taper)
    add_loft(f'UpperSleeve{side}', [
        (0.026, 0.034, 0.036, 0.0),
        (0.000, 0.056, 0.059, 0.0),
        (-0.055, 0.064, 0.067, 0.0),
        (-0.115, 0.061, 0.064, 0.0),
        (-0.185, 0.056, 0.059, 0.0),
        (-0.250, 0.052, 0.055, 0.0),
        (-0.295, 0.050, 0.052, 0.0),
        (-0.315, 0.044, 0.046, 0.0),
    ], mat=JACKET, level=2, fold=_sleeve_fold('upper'))
    upper = bpy.data.objects[f'UpperSleeve{side}']
    upper.matrix_world = Matrix.Translation(shoulder) @ Ru.to_4x4()

    elbow = shoulder + Ru @ Vector((0, 0, -0.300))
    bend = math.radians(-24)
    Rf = Ru @ Euler((bend, 0, 0), 'XYZ').to_matrix()
    add_loft(f'ForearmSleeve{side}', [
        (0.028, 0.040, 0.042, 0.0),
        (0.000, 0.052, 0.054, 0.0),
        (-0.050, 0.056, 0.058, 0.0),
        (-0.120, 0.049, 0.051, 0.0),
        (-0.185, 0.045, 0.047, 0.0),
        (-0.225, 0.046, 0.048, 0.0),
        (-0.238, 0.050, 0.052, 0.0),   # cuff
        (-0.255, 0.043, 0.045, 0.0),
    ], mat=JACKET, level=2, fold=_sleeve_fold('fore'))
    forearm = bpy.data.objects[f'ForearmSleeve{side}']
    forearm.matrix_world = Matrix.Translation(elbow) @ Rf.to_4x4()

    wrist = elbow + Rf @ Vector((0, 0, -0.245))
    band = add_torus(f'CuffBand{side}', (0, 0, 0), 0.046, 0.005, JACKET_LIGHT, maj_seg=24, min_seg=8)
    band.matrix_world = Matrix.Translation(wrist) @ Rf.to_4x4() @ Matrix.Translation((0, 0, 0.015))

    # hand: follows the forearm, relaxed fingers slightly curled
    Rh = Rf @ Euler((math.radians(8), 0, 0), 'XYZ').to_matrix()
    def hp(x, y, z, _w=wrist, _R=Rh):
        return _w + _R @ Vector((x, y, z))
    hand_euler = Rh.to_euler()
    add_uv_sphere(f'Wrist{side}', hp(0, 0, 0.016), (0.030, 0.024, 0.042), SKIN, 22, 14, rot=hand_euler)
    add_uv_sphere(f'Palm{side}', hp(0, 0.000, -0.040), (0.040, 0.019, 0.046), SKIN, 24, 16, rot=hand_euler)
    for k in range(4):
        fx = -0.027 + k * 0.018
        fl = (0.034, 0.038, 0.040, 0.036)[k]
        add_uv_sphere(f'Finger{side}_{k}_a', hp(fx, -0.004, -0.086 - fl * 0.30), (0.0082, 0.0088, fl * 0.70), SKIN, 16, 12,
                      rot=(hand_euler.x - 0.10, hand_euler.y, 0))
        add_uv_sphere(f'Finger{side}_{k}_b', hp(fx, -0.018, -0.102 - fl * 0.30), (0.0077, 0.0082, fl * 0.55), SKIN, 16, 12,
                      rot=(hand_euler.x - 0.40, hand_euler.y, 0))
        add_uv_sphere(f'Finger{side}_{k}_c', hp(fx, -0.034, -0.104 - fl * 0.25), (0.0070, 0.0074, fl * 0.38), SKIN, 14, 10,
                      rot=(hand_euler.x - 0.80, hand_euler.y, 0))
    for k in range(4):
        fl = (0.034, 0.038, 0.040, 0.036)[k]
        fx = -0.027 + k * 0.018
        add_uv_sphere(f'Nail{side}_{k}', hp(fx, -0.028, -0.120 - fl * 0.22), (0.0055, 0.0030, 0.0085), NAIL, 12, 8,
                      rot=(hand_euler.x - 0.70, hand_euler.y, 0))
    add_uv_sphere(f'Thumb{side}', hp(-sx * 0.038, -0.006, -0.040), (0.0115, 0.0135, 0.028), SKIN, 18, 12,
                  rot=(hand_euler.x + 0.25, hand_euler.y, sx * 0.6))
    add_uv_sphere(f'ThumbTip{side}', hp(-sx * 0.045, -0.020, -0.070), (0.0100, 0.0115, 0.021), SKIN, 16, 10,
                  rot=(hand_euler.x + 0.45, hand_euler.y, sx * 0.7))

# ================================================================== LEGS & SHOES
for side in (-1, 1):
    lx = side * 0.100
    add_loft(f'Trouser{side}', [
        (0.930, 0.083, 0.096, 0.0),
        (0.800, 0.079, 0.092, 0.0),
        (0.640, 0.072, 0.084, 0.004),
        (0.540, 0.068, 0.079, 0.004),   # knee
        (0.500, 0.072, 0.083, 0.008),   # knee fold
        (0.430, 0.068, 0.079, 0.004),
        (0.360, 0.065, 0.075, 0.0),
        (0.200, 0.057, 0.067, 0.0),
        (0.140, 0.052, 0.061, 0.0),
        (0.108, 0.049, 0.058, 0.0),
    ], mat=PANTS, level=2, fold=trouser_fold)
    bpy.data.objects[f'Trouser{side}'].location = (lx, 0, 0)
    add_torus(f'TrouserCuff{side}', (lx, 0, 0.122), 0.055, 0.007, PANTS, rot=(0, 0, 0))
    # shoe: body, toe cap, sole, heel block, laces, shine
    add_uv_sphere(f'Shoe{side}', (lx, -0.058, 0.058), (0.054, 0.138, 0.053), SHOE, 28, 18)
    add_uv_sphere(f'ToeCap{side}', (lx, -0.158, 0.042), (0.046, 0.050, 0.034), SHOE, 24, 16)
    add_uv_sphere(f'Sole{side}', (lx, -0.058, 0.014), (0.056, 0.148, 0.014), SOLE, 28, 16)
    add_box(f'Heel{side}', (lx, 0.048, 0.031), (0.068, 0.046, 0.044), SOLE, rot=(0.08, 0, 0), bevel=0.008)
    add_box(f'LacePatch{side}', (lx, -0.058, 0.094), (0.030, 0.062, 0.008), SOLE, rot=(0.45, 0, 0), bevel=0.002)
    for k in range(3):
        add_box(f'Lace{side}_{k}', (lx, -0.044 - k * 0.021, 0.106 + k * 0.013), (0.032, 0.006, 0.006),
                JACKET_LIGHT, rot=(0.45, 0, 0))
        for ex in (-1, 1):
            add_uv_sphere(f'Eyelet{side}_{k}_{ex}', (lx + ex * 0.019, -0.036 - k * 0.021, 0.100 + k * 0.013),
                          (0.0042, 0.0042, 0.0022), SOLE, 10, 6, rot=(0.45, 0, 0))
    add_uv_sphere(f'ShoeShine{side}', (lx - 0.016, -0.116, 0.074), (0.018, 0.028, 0.007), JACKET_LIGHT, 14, 8, rot=(0.3, 0, 0))
    add_torus(f'ShoeCollar{side}', (lx, -0.012, 0.102), 0.046, 0.009, SHOE, rot=(0.15, 0, 0))
    add_torus(f'SoleLip{side}', (lx, -0.056, 0.021), 0.049, 0.006, SOLE, rot=(math.pi / 2, 0, 0), maj_seg=28, min_seg=8)


# ================================================================== FINE DETAILS
# Inner white shirt collar peeking out of the gakuran collar
add_loft('ShirtCollar', [
    (1.500, 0.066, 0.062, 0.0),
    (1.528, 0.063, 0.059, 0.0),
], mat=SHIRT, level=1, cap=False)

for side in (-1, 1):
    # hem side vent slit
    add_box(f'HemVent{side}', (side * 0.150, -0.070, 0.900), (0.012, 0.010, 0.080), JACKET_FOLD,
            rot=(0, 0, side * 0.25))
# breast pocket flap button (above the existing pocket)
add_uv_sphere('PocketButton', (0.100, -0.130, 1.262), (0.007, 0.005, 0.007), GOLD, 12, 8, level=0)
add_box('PocketFlap', (0.074, -0.131, 1.252), (0.070, 0.008, 0.012), JACKET_LIGHT, rot=(0.05, 0.1, 0.30), bevel=0.002)

# Cuff buttons (same frames as the arm build)
for side in (-1, 1):
    import math as _m
    sx = side
    shoulder = Vector((sx * 0.200, 0.0, 1.350))
    ry = _m.radians(-sx * 17)
    rxa = _m.radians(-7)
    Ru = Euler((rxa, ry, 0), 'XYZ').to_matrix()
    elbow = shoulder + Ru @ Vector((0, 0, -0.300))
    bendm = _m.radians(-24)
    Rf = Ru @ Euler((bendm, 0, 0), 'XYZ').to_matrix()
    wrist = elbow + Rf @ Vector((0, 0, -0.245))
    for k in range(2):
        bp = wrist + Rf @ Vector((sx * 0.048, -0.020, 0.020 + k * 0.030))
        add_uv_sphere(f'CuffButton{side}_{k}', bp, (0.0065, 0.005, 0.0065), GOLD, 12, 8, rot=Rf.to_euler(), level=0)

# Shoe stitching around the toe cap + tongue
for side in (-1, 1):
    lx = side * 0.100
    add_torus(f'ToeStitch{side}', (lx, -0.120, 0.050), 0.043, 0.0025, SOLE, rot=(0.45, 0, 0), maj_seg=20, min_seg=6)
    add_box(f'Tongue{side}', (lx, -0.070, 0.112), (0.040, 0.050, 0.008), SHOE, rot=(0.55, 0, 0), bevel=0.004)


def add_open_loft(name, rings, mat, segments=32, level=1):
    """Open-front loft: rings are (z, rx, ry, cy, gap) with a front slit of
    half-angle `gap` (radians) centred on -Y (the character's front)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rows = []
    for z, rx, ry, cy, gap in rings:
        row = []
        for j in range(segments + 1):
            t = j / segments
            a = -math.pi / 2 + gap + t * (2 * math.pi - 2 * gap)
            row.append(bm.verts.new((rx * math.cos(a), cy + ry * math.sin(a), z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a_row, b_row = rows[i], rows[i + 1]
        for j in range(segments):
            bm.faces.new((a_row[j], a_row[j + 1], b_row[j + 1], b_row[j]))
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return smooth(obj, level)

# ================================================================== BOSS LONG COAT
COAT = principled('Coat', (0.022, 0.030, 0.072), 0.70)
COAT_INNER = principled('CoatInner', (0.045, 0.055, 0.115), 0.72)
COAT_TRIM = principled('CoatTrim', (0.80, 0.74, 0.60), 0.62)
bump_noise(COAT, 32.0, 0.22, 5.0)
bump_noise(COAT_INNER, 32.0, 0.22, 5.0)
bump_noise(COAT_TRIM, 30.0, 0.18, 4.0)

if BOSS:
    # Long ran: flared closed coat skirt from the waist to below the knee, with
    # a front slit that opens toward the hem, a cream hem band and front trim.
    def coat_gap(z):
        # 0 at the waist -> wider slit toward the hem so legs do not clip
        t = min(1.0, max(0.0, (1.01 - z) / 0.50))
        return 0.10 + 0.42 * t * t

    coat_rings = []
    for z, rx, ry in (
        (1.015, 0.185, 0.134),
        (0.960, 0.190, 0.138),
        (0.860, 0.205, 0.148),
        (0.740, 0.225, 0.162),
        (0.620, 0.246, 0.176),
        (0.520, 0.262, 0.186),
        (0.500, 0.264, 0.188),
    ):
        coat_rings.append((z, rx, ry, -0.006, coat_gap(z)))
    add_open_loft('CoatSkirt', coat_rings, COAT, segments=36, level=2)

    # inner facing band along the front edges (visible inside the slit)
    for side in (-1, 1):
        pts = []
        for z, rx, ry, cy, gap in coat_rings:
            a = -math.pi / 2 + (gap if side == 1 else (2 * math.pi - gap))
            pts.append((rx * math.cos(a) * 0.985, cy + ry * math.sin(a) * 0.985, z))
        add_tube(f'CoatEdgeTrim{side}', pts, 0.0065, COAT_INNER)
    # cream hem band (follows the slit so the front stays open)
    hem_rings = [
        (0.548, 0.258, 0.183, -0.006, coat_gap(0.548) + 0.004),
        (0.520, 0.266, 0.190, -0.006, coat_gap(0.520) + 0.004),
        (0.495, 0.270, 0.193, -0.006, coat_gap(0.495) + 0.004),
    ]
    add_open_loft('CoatHem', hem_rings, COAT_TRIM, segments=36, level=1)

    # coat lapel / front fold line running down from the chest to the waist
    for side in (-1, 1):
        add_tube(f'CoatFold{side}', [
            (side * 0.030, -0.133, 1.150), (side * 0.046, -0.140, 1.040),
            (side * 0.060, -0.142, 0.930),
        ], 0.0045, COAT_INNER)

    # coat back vent seam + shoulder cape hint
    add_tube('CoatBackSeam', [
        (0.0, 0.140, 1.000), (0.0, 0.150, 0.840), (0.0, 0.172, 0.640), (0.0, 0.190, 0.520),
    ], 0.0045, COAT_INNER)
    # two extra gold buttons continuing the row onto the coat front
    for i, z in enumerate((0.975, 0.915)):
        add_uv_sphere(f'CoatButton{i}', (0.0, -0.138 - i * 0.002, z), (0.012, 0.006, 0.012), GOLD, 16, 10, level=0)
        add_torus(f'CoatButtonRim{i}', (0.0, -0.139 - i * 0.002, z), 0.012, 0.0022, GOLD, rot=(math.pi / 2, 0, 0))

# ================================================================== GLB EXPORT
if len(argv) > 3 and argv[3] == 'glb':
    depsgraph = bpy.context.evaluated_depsgraph_get()
    head_pre = ('Head', 'Jaw', 'Occiput', 'Cheek', 'Ear', 'Nose', 'Nostril', 'NoseAla', 'UpperLip', 'LowerLip',
                'Mouth', 'Chin', 'Brow', 'Lens', 'Temple', 'Bridge', 'Hair', 'Wave', 'Strand', 'Sheen',
                'Sideburn', 'Fringe', 'Lock', 'Quiff', 'Scar', 'Plaster', 'Stubble')
    side_prefixes = [
        ('Deltoid', 'arm'), ('UpperSleeve', 'arm'), ('SleeveFoldU', 'arm'),
        ('ForearmSleeve', 'forearm'), ('ElbowFold', 'forearm'), ('SleeveFoldF', 'forearm'),
        ('Wrist', 'hand'), ('Palm', 'hand'), ('Finger', 'hand'), ('Knuckle', 'hand'), ('Thumb', 'hand'),
        ('Nail', 'hand'), ('CuffButton', 'hand'), ('CuffBand', 'hand'),
        ('Trouser', 'leg'), ('KneeCrease', 'leg'), ('KneeFold', 'leg'), ('KneeBackFold', 'leg'),
        ('CalfFold', 'leg'), ('SeatFold', 'leg'), ('PressCrease', 'leg'), ('AnkleFold', 'leg'),
        ('Shoe', 'foot'), ('ToeCap', 'foot'), ('ToeStitch', 'foot'), ('Sole', 'foot'), ('Heel', 'foot'),
        ('Lace', 'foot'), ('Eyelet', 'foot'), ('Tongue', 'foot'),
    ]

    def joint_group(n):
        if n.startswith(head_pre):
            return 'head'
        if n.startswith('Neck'):
            return 'neck'
        for pref, j in side_prefixes:
            if n.startswith(pref):
                return j + ('R' if '-1' in n else 'L')
        return 'chest'

    # ---- 1) evaluate every authored object, weight it, bake its transform ----
    pieces = []
    for obj in list(bpy.data.objects):
        if obj.type not in ('MESH', 'CURVE'):
            continue
        if obj.name.startswith('FlySeam'):
            continue
        ev = obj.evaluated_get(depsgraph)
        mesh = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=depsgraph)
        m = bpy.data.objects.new('piece__' + obj.name, mesh)
        bpy.context.collection.objects.link(m)
        m.matrix_world = obj.matrix_world.copy()
        pieces.append((joint_group(obj.name), obj.name, m))

    # ---- 2) skin weights: smooth blends across every joint of the sculpt ----
    def sstep(a, b, x):
        t = max(0.0, min(1.0, (x - a) / (b - a)))
        return t * t * (3.0 - 2.0 * t)

    ARM_S = {'R': Vector((-0.200, 0.0, 1.35)), 'L': Vector((0.200, 0.0, 1.35))}
    ARM_E = {'R': Vector((-0.287, -0.0366, 1.065)), 'L': Vector((0.287, -0.0366, 1.065))}
    ARM_W = {'R': Vector((-0.348, -0.145, 0.860)), 'L': Vector((0.348, -0.145, 0.860))}
    ARM_DIR = {k: (ARM_E[k] - ARM_S[k]).normalized() for k in ('R', 'L')}
    FORE_DIR = {k: (ARM_W[k] - ARM_E[k]).normalized() for k in ('R', 'L')}

    def weights_for(group, co):
        z = co.z
        if group == 'head':
            return {'head': 1.0}
        if group == 'neck':
            a = sstep(1.44, 1.51, z)
            b = sstep(1.53, 1.60, z)
            return {'chest': 1.0 - a, 'neck': a * (1.0 - b), 'head': a * b}
        if group.startswith('arm'):
            side = group[-1]
            proj = (co - ARM_S[side]).dot(ARM_DIR[side])
            w = sstep(-0.02, 0.10, proj)
            return {group: w, 'chest': 1.0 - w}
        if group.startswith('forearm'):
            side = group[-1]
            proj = (co - ARM_E[side]).dot(FORE_DIR[side])
            w = sstep(-0.04, 0.06, proj)
            return {group: w, 'arm' + side: 1.0 - w}
        if group.startswith('hand'):
            side = group[-1]
            d = (co - ARM_W[side]).length
            w = sstep(0.03, 0.075, d)
            return {group: w, 'forearm' + side: 1.0 - w}
        if group.startswith('leg'):
            side = group[-1]
            a_hip = sstep(0.88, 0.975, z)
            a_leg = sstep(0.44, 0.57, z)
            a_foot = 1.0 - sstep(0.12, 0.20, z)
            rest = 1.0 - a_hip
            low = rest * (1.0 - a_leg)
            return {
                'hips': a_hip,
                group: rest * a_leg,
                'shin' + side: low * (1.0 - a_foot),
                'foot' + side: low * a_foot,
            }
        if group.startswith('foot'):
            return {group: 1.0}
        # 'chest' torso, collar, chain, buttons and the boss coat skirt
        a_spine = sstep(0.90, 0.985, z)
        a_chest = sstep(1.00, 1.09, z)
        return {'hips': 1.0 - a_spine, 'spine': a_spine * (1.0 - a_chest), 'chest': a_spine * a_chest}

    for group, orig_name, m in pieces:
        mw = m.matrix_world
        vgs = {}
        for v in m.data.vertices:
            w = weights_for(group, mw @ v.co)
            total = sum(w.values()) or 1.0
            for bone, weight in w.items():
                weight /= total
                if weight < 0.002:
                    continue
                vg = vgs.get(bone)
                if vg is None:
                    vg = m.vertex_groups.new(name=bone)
                    vgs[bone] = vg
                vg.add([v.index], weight, 'REPLACE')
        m.data.transform(mw)
        m.matrix_world = Matrix.Identity(4)

    # ---- 3) join into one skinned mesh (UV + texture atlas friendly) --------
    bpy.ops.object.select_all(action='DESELECT')
    for _, _, m in pieces:
        m.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0][2]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = 'EnemySculpt'
    body.data.name = 'EnemySculpt'

    # de-duplicate material slots after the join
    mats = []
    slot_map = {}
    for i, slot in enumerate(body.material_slots):
        mat = slot.material
        if mat not in mats:
            mats.append(mat)
        slot_map[i] = mats.index(mat)
    poly_indices = [slot_map[p.material_index] for p in body.data.polygons]
    body.data.materials.clear()
    for mat in mats:
        body.data.materials.append(mat)
    for p, idx in zip(body.data.polygons, poly_indices):
        p.material_index = idx

    # ---- 4) UV unwrap -------------------------------------------------------
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Normalise the UVs per material: smart project packs all islands together,
    # but every material gets its own texture, so stretch each material's UV
    # bounds to fill the whole 0..1 square (higher texel density than shared UVs).
    me_uv = body.data
    uv_data = me_uv.uv_layers.active.data
    loops_by_mat = {}
    for poly in me_uv.polygons:
        loops_by_mat.setdefault(poly.material_index, []).extend(poly.loop_indices)
    for mi, loops in loops_by_mat.items():
        us = [uv_data[li].uv[0] for li in loops]
        vs = [uv_data[li].uv[1] for li in loops]
        minu, maxu, minv, maxv = min(us), max(us), min(vs), max(vs)
        du = max(1e-6, maxu - minu)
        dv = max(1e-6, maxv - minv)
        pad = 0.008
        for li in loops:
            u, v = uv_data[li].uv
            uv_data[li].uv = (pad + (u - minu) / du * (1.0 - 2.0 * pad),
                              pad + (v - minv) / dv * (1.0 - 2.0 * pad))

    # ---- 5) procedural detail networks (twill, pores, stubble, hair, leather)
    def tex_noise(nt, scale, detail=4.0, rough=0.55, distortion=0.0):
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = distortion
        return n

    def color_ramp(nt, in_socket, p0, p1, c0, c1):
        r = nt.nodes.new('ShaderNodeValToRGB')
        e0, e1 = r.color_ramp.elements[0], r.color_ramp.elements[1]
        e0.position, e1.position = p0, p1
        e0.color, e1.color = (*c0, 1.0), (*c1, 1.0)
        nt.links.new(in_socket, r.inputs['Fac'])
        return r

    def mix_mul(nt, color1, sock2):
        m = nt.nodes.new('ShaderNodeMixRGB')
        m.blend_type = 'MULTIPLY'
        m.inputs['Fac'].default_value = 1.0
        if isinstance(color1, tuple):
            m.inputs['Color1'].default_value = (*color1, 1.0)
        else:
            nt.links.new(color1, m.inputs['Color1'])
        nt.links.new(sock2, m.inputs['Color2'])
        return m

    def bump_from(nt, height_socket, strength, distance=0.01):
        bsdf = nt.nodes['Principled BSDF']
        bmp = nt.nodes.new('ShaderNodeBump')
        bmp.inputs['Strength'].default_value = strength
        bmp.inputs['Distance'].default_value = distance
        nt.links.new(height_socket, bmp.inputs['Height'])
        nt.links.new(bmp.outputs['Normal'], bsdf.inputs['Normal'])

    def cloth_net(mat, weave_scale, dark, light, bump=0.55, mottle_amt=0.14):
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'DIAGONAL'
        wave.wave_profile = 'SIN'
        wave.inputs['Scale'].default_value = weave_scale
        wave.inputs['Distortion'].default_value = 1.4
        wave.inputs['Detail'].default_value = 2.0
        wave.inputs['Detail Scale'].default_value = 1.6
        weave = color_ramp(nt, wave.outputs['Color'], 0.30, 0.70, (dark,) * 3, (light,) * 3)
        mottle_n = tex_noise(nt, max(6.0, weave_scale * 0.07), 4.0, 0.55, 0.6)
        lo = 1.0 - mottle_amt
        hi = 1.0 + mottle_amt * 0.7
        mottle = color_ramp(nt, mottle_n.outputs['Fac'], 0.34, 0.66, (lo,) * 3, (hi,) * 3)
        m1 = mix_mul(nt, base, weave.outputs['Color'])
        m2 = mix_mul(nt, m1.outputs['Color'], mottle.outputs['Color'])
        nt.links.new(m2.outputs['Color'], bsdf.inputs['Base Color'])
        fine = tex_noise(nt, weave_scale * 2.4, 5.0, 0.62)
        mix_h = nt.nodes.new('ShaderNodeMixRGB')
        mix_h.blend_type = 'ADD'
        mix_h.inputs['Fac'].default_value = 1.0
        nt.links.new(weave.outputs['Color'], mix_h.inputs['Color1'])
        nt.links.new(fine.outputs['Fac'], mix_h.inputs['Color2'])
        bump_from(nt, mix_h.outputs['Color'], bump, 0.012)

    def skin_net(mat):
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
        # broad mottling
        n1 = tex_noise(nt, 16.0, 3.0, 0.5, 0.7)
        mot = color_ramp(nt, n1.outputs['Fac'], 0.34, 0.67, (0.92, 0.90, 0.90), (1.08, 1.04, 1.02))
        m1 = mix_mul(nt, base, mot.outputs['Color'])
        # sparse freckles / blemishes
        n2 = tex_noise(nt, 48.0, 2.0, 0.5, 0.5)
        fr = color_ramp(nt, n2.outputs['Fac'], 0.800, 0.828, (1.0, 1.0, 1.0), (0.80, 0.64, 0.54))
        m2 = mix_mul(nt, m1.outputs['Color'], fr.outputs['Color'])
        # fine pores
        n3 = tex_noise(nt, 380.0, 2.0, 0.6, 0.0)
        pores = color_ramp(nt, n3.outputs['Fac'], 0.42, 0.60, (0.94, 0.93, 0.93), (1.03, 1.02, 1.02))
        m3 = mix_mul(nt, m2.outputs['Color'], pores.outputs['Color'])
        # facial colour zones from object-space masks: lips, warm cheeks/nose/ears
        tc0 = nt.nodes.new('ShaderNodeTexCoord')
        sep0 = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc0.outputs['Object'], sep0.inputs['Vector'])

        def mr(sock, fmin, fmax, tmin=0.0, tmax=1.0):
            m = nt.nodes.new('ShaderNodeMapRange')
            m.clamp = True
            m.inputs['From Min'].default_value = fmin
            m.inputs['From Max'].default_value = fmax
            m.inputs['To Min'].default_value = tmin
            m.inputs['To Max'].default_value = tmax
            nt.links.new(sock, m.inputs['Value'])
            return m.outputs['Result']

        def mop(op, a, b=None):
            m = nt.nodes.new('ShaderNodeMath')
            m.operation = op
            if isinstance(a, (int, float)):
                m.inputs[0].default_value = a
            else:
                nt.links.new(a, m.inputs[0])
            if b is not None:
                if isinstance(b, (int, float)):
                    m.inputs[1].default_value = b
                else:
                    nt.links.new(b, m.inputs[1])
            return m.outputs['Value']

        ax = mop('ABSOLUTE', sep0.outputs['X'])
        lip_x = mr(ax, 0.006, 0.028, 1.0, 0.0)
        lip_z = mop('MULTIPLY', mr(sep0.outputs['Z'], 1.598, 1.604, 0.0, 1.0),
                    mr(sep0.outputs['Z'], 1.630, 1.620, 0.0, 1.0))
        lip_y = mr(sep0.outputs['Y'], -0.028, -0.058, 0.0, 1.0)
        lip = mop('MULTIPLY', mop('MULTIPLY', lip_x, lip_z), lip_y)
        lip_col = color_ramp(nt, lip, 0.08, 0.80, (1.0, 1.0, 1.0), (0.60, 0.34, 0.32))
        m3b = m3

        def zone_dist(p):
            vm = nt.nodes.new('ShaderNodeVectorMath')
            vm.operation = 'DISTANCE'
            nt.links.new(tc0.outputs['Object'], vm.inputs[0])
            vm.inputs[1].default_value = p
            return vm.outputs['Value']

        r_nose = mr(zone_dist((0.0, -0.096, 1.648)), 0.034, 0.008, 0.0, 1.0)
        r_ch_l = mr(zone_dist((0.046, -0.062, 1.664)), 0.042, 0.012, 0.0, 1.0)
        r_ch_r = mr(zone_dist((-0.046, -0.062, 1.664)), 0.042, 0.012, 0.0, 1.0)
        r_ear_l = mr(zone_dist((0.082, 0.006, 1.674)), 0.036, 0.008, 0.0, 1.0)
        r_ear_r = mr(zone_dist((-0.082, 0.006, 1.674)), 0.036, 0.008, 0.0, 1.0)
        red_sum = mop('ADD', mop('ADD', r_nose, mop('ADD', r_ch_l, r_ch_r)), mop('ADD', r_ear_l, r_ear_r))
        red = mop('MINIMUM', 1.0, red_sum)
        red_col = color_ramp(nt, red, 0.05, 0.85, (1.0, 1.0, 1.0), (1.05, 0.87, 0.83))
        m3c = mix_mul(nt, m3b.outputs['Color'], red_col.outputs['Color'])
        # 5-o'clock shadow on jaw + neck (object-space z band), speckled so it
        # disappears on the hands (z < 1.05) and forehead (z > 1.64)
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        mask = nt.nodes.new('ShaderNodeMapRange')
        mask.clamp = True
        mask.inputs['From Min'].default_value = 1.47
        mask.inputs['From Max'].default_value = 1.62
        mask.inputs['To Min'].default_value = 0.0
        mask.inputs['To Max'].default_value = 1.0
        nt.links.new(sep.outputs['Z'], mask.inputs['Value'])
        dots = tex_noise(nt, 520.0, 1.0, 0.6, 0.0)
        dot_r = color_ramp(nt, dots.outputs['Fac'], 0.56, 0.67, (0.62,) * 3, (1.0,) * 3)
        mul = nt.nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        nt.links.new(mask.outputs['Result'], mul.inputs[0])
        nt.links.new(dot_r.outputs['Color'], mul.inputs[1])
        tint = nt.nodes.new('ShaderNodeMapRange')
        tint.inputs['To Min'].default_value = 1.0
        tint.inputs['To Max'].default_value = 0.78
        nt.links.new(mul.outputs['Value'], tint.inputs['Value'])
        comb = nt.nodes.new('ShaderNodeCombineXYZ')
        for k in range(3):
            nt.links.new(tint.outputs['Result'], comb.inputs[k])
        m4 = mix_mul(nt, m3c.outputs['Color'], comb.outputs['Vector'])
        m5 = mix_mul(nt, m4.outputs['Color'], lip_col.outputs['Color'])
        color_out = m5.outputs['Color']
        if mat.name == 'Face':
            color_out = face_extras(nt, color_out, tc0, sep0)
        nt.links.new(color_out, bsdf.inputs['Base Color'])
        bump_from(nt, n3.outputs['Fac'], 0.22 if mat.name == 'Face' else 0.16, 0.008)

    def _mr(nt, sock, fmin, fmax, tmin=0.0, tmax=1.0):
        m = nt.nodes.new('ShaderNodeMapRange')
        m.clamp = True
        m.inputs['From Min'].default_value = fmin
        m.inputs['From Max'].default_value = fmax
        m.inputs['To Min'].default_value = tmin
        m.inputs['To Max'].default_value = tmax
        nt.links.new(sock, m.inputs['Value'])
        return m.outputs['Result']

    def _mop(nt, op, a, b=None):
        m = nt.nodes.new('ShaderNodeMath')
        m.operation = op
        if isinstance(a, (int, float)):
            m.inputs[0].default_value = a
        else:
            nt.links.new(a, m.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)):
                m.inputs[1].default_value = b
            else:
                nt.links.new(b, m.inputs[1])
        return m.outputs['Value']

    def face_extras(nt, col_sock, tc0, sep0):
        """High-resolution face-only colour details layered over skin_net."""
        ax = _mop(nt, 'ABSOLUTE', sep0.outputs['X'])
        # horizontal forehead creases (object-space stretched noise)
        mv = nt.nodes.new('ShaderNodeVectorMath')
        mv.operation = 'MULTIPLY'
        nt.links.new(tc0.outputs['Object'], mv.inputs[0])
        mv.inputs[1].default_value = (1.0, 1.0, 14.0)
        fn = nt.nodes.new('ShaderNodeTexNoise')
        fn.inputs['Scale'].default_value = 34.0
        fn.inputs['Detail'].default_value = 3.0
        fn.inputs['Roughness'].default_value = 0.55
        fn.inputs['Distortion'].default_value = 0.25
        nt.links.new(mv.outputs['Vector'], fn.inputs['Vector'])
        fh_mask = _mop(nt, 'MULTIPLY',
                       _mop(nt, 'MULTIPLY', _mr(nt, sep0.outputs['Z'], 1.700, 1.712, 0.0, 1.0),
                            _mr(nt, sep0.outputs['Z'], 1.765, 1.750, 0.0, 1.0)),
                       _mop(nt, 'MULTIPLY', _mr(nt, ax, 0.046, 0.070, 1.0, 0.0),
                            _mr(nt, sep0.outputs['Y'], -0.010, -0.045, 0.0, 1.0)))
        fh = _mop(nt, 'MULTIPLY', fh_mask, _mr(nt, fn.outputs['Fac'], 0.545, 0.63, 0.0, 1.0))
        fh_col = color_ramp(nt, fh, 0.0, 0.55, (1.0, 1.0, 1.0), (0.80, 0.73, 0.70))
        m = mix_mul(nt, col_sock, fh_col.outputs['Color'])
        c = m.outputs['Color']

        # frown lines between the brows (vertical, subtle)
        mv2 = nt.nodes.new('ShaderNodeVectorMath')
        mv2.operation = 'MULTIPLY'
        nt.links.new(tc0.outputs['Object'], mv2.inputs[0])
        mv2.inputs[1].default_value = (16.0, 1.0, 1.0)
        vn = nt.nodes.new('ShaderNodeTexNoise')
        vn.inputs['Scale'].default_value = 30.0
        vn.inputs['Detail'].default_value = 2.0
        nt.links.new(mv2.outputs['Vector'], vn.inputs['Vector'])
        fr_mask = _mop(nt, 'MULTIPLY',
                       _mop(nt, 'MULTIPLY', _mr(nt, sep0.outputs['Z'], 1.692, 1.700, 0.0, 1.0),
                            _mr(nt, sep0.outputs['Z'], 1.728, 1.718, 0.0, 1.0)),
                       _mop(nt, 'MULTIPLY', _mr(nt, ax, 0.012, 0.026, 1.0, 0.0),
                            _mr(nt, sep0.outputs['Y'], -0.040, -0.065, 0.0, 1.0)))
        fr = _mop(nt, 'MULTIPLY', fr_mask, _mr(nt, vn.outputs['Fac'], 0.55, 0.64, 0.0, 1.0))
        fr_col = color_ramp(nt, fr, 0.0, 0.55, (1.0, 1.0, 1.0), (0.82, 0.74, 0.72))
        m = mix_mul(nt, c, fr_col.outputs['Color'])
        c = m.outputs['Color']

        # under-eye / socket shadow
        ue = _mop(nt, 'MULTIPLY',
                  _mop(nt, 'MULTIPLY', _mr(nt, ax, 0.014, 0.020, 0.0, 1.0),
                       _mr(nt, ax, 0.056, 0.046, 0.0, 1.0)),
                  _mop(nt, 'MULTIPLY', _mr(nt, sep0.outputs['Z'], 1.672, 1.680, 0.0, 1.0),
                       _mr(nt, sep0.outputs['Z'], 1.694, 1.686, 0.0, 1.0)))
        ue = _mop(nt, 'MULTIPLY', ue, _mr(nt, sep0.outputs['Y'], -0.030, -0.060, 0.0, 1.0))
        ue_col = color_ramp(nt, ue, 0.05, 0.85, (1.0, 1.0, 1.0), (0.84, 0.75, 0.76))
        m = mix_mul(nt, c, ue_col.outputs['Color'])
        c = m.outputs['Color']

        # blemishes / small scars
        bn = tex_noise(nt, 42.0, 2.0, 0.5, 0.0)
        br_col = color_ramp(nt, bn.outputs['Fac'], 0.795, 0.825, (1.0, 1.0, 1.0), (0.80, 0.60, 0.55))
        m = mix_mul(nt, c, br_col.outputs['Color'])
        c = m.outputs['Color']

        # a couple of small moles on the cheek / temple
        for pos, rad in (((0.033, -0.070, 1.652), 0.0048), ((-0.041, -0.058, 1.690), 0.0040)):
            vm = nt.nodes.new('ShaderNodeVectorMath')
            vm.operation = 'DISTANCE'
            nt.links.new(tc0.outputs['Object'], vm.inputs[0])
            vm.inputs[1].default_value = pos
            mk = _mr(nt, vm.outputs['Value'], rad, rad * 0.35, 0.0, 1.0)
            mk_col = color_ramp(nt, mk, 0.05, 0.9, (1.0, 1.0, 1.0), (0.45, 0.30, 0.24))
            m = mix_mul(nt, c, mk_col.outputs['Color'])
            c = m.outputs['Color']

        # buzz-cut scalp: smooth textured hairline (replaces the old material seam)
        hl = _mop(nt, 'ADD',
                  _mr(nt, sep0.outputs['Y'], -0.085, 0.020, 1.738, 1.706),
                  _mr(nt, sep0.outputs['Y'], 0.020, 0.095, 0.0, -0.082))
        scalp = _mr(nt, _mop(nt, 'SUBTRACT', sep0.outputs['Z'], hl), -0.004, 0.012, 0.0, 1.0)
        dots = tex_noise(nt, 880.0, 1.0, 0.55, 0.0)
        dots_f = _mr(nt, dots.outputs['Fac'], 0.46, 0.66, 0.40, 0.96)
        scalp_f = _mop(nt, 'SUBTRACT', 1.0, _mop(nt, 'MULTIPLY', scalp, _mop(nt, 'SUBTRACT', 1.0, dots_f)))
        comb_s = nt.nodes.new('ShaderNodeCombineXYZ')
        for k in range(3):
            nt.links.new(scalp_f, comb_s.inputs[k])
        m = mix_mul(nt, c, comb_s.outputs['Vector'])
        c = m.outputs['Color']
        return c

    def hair_net(mat, scale=70.0):
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
        wave = nt.nodes.new('ShaderNodeTexWave')
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'Z'
        wave.wave_profile = 'SIN'
        wave.inputs['Scale'].default_value = scale
        wave.inputs['Distortion'].default_value = 3.5
        wave.inputs['Detail'].default_value = 3.0
        wave.inputs['Detail Scale'].default_value = 2.0
        streak = color_ramp(nt, wave.outputs['Color'], 0.25, 0.78, (0.80, 0.76, 0.70), (1.18, 1.14, 1.06))
        m1 = mix_mul(nt, base, streak.outputs['Color'])
        nt.links.new(m1.outputs['Color'], bsdf.inputs['Base Color'])
        bump_from(nt, wave.outputs['Color'], 0.5, 0.01)

    def leather_net(mat):
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
        n = tex_noise(nt, 30.0, 4.0, 0.55, 0.8)
        mot = color_ramp(nt, n.outputs['Fac'], 0.35, 0.68, (0.86, 0.86, 0.86), (1.10, 1.10, 1.10))
        m1 = mix_mul(nt, base, mot.outputs['Color'])
        nt.links.new(m1.outputs['Color'], bsdf.inputs['Base Color'])
        vor = nt.nodes.new('ShaderNodeTexVoronoi')
        vor.feature = 'F1'
        vor.inputs['Scale'].default_value = 420.0
        vor.inputs['Randomness'].default_value = 1.0
        grain = color_ramp(nt, vor.outputs['Distance'], 0.0, 0.55, (0.6,) * 3, (1.0,) * 3)
        bump_from(nt, grain.outputs['Color'], 0.30, 0.006)

    def metal_net(mat):
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
        n = tex_noise(nt, 55.0, 3.0, 0.5, 0.4)
        mot = color_ramp(nt, n.outputs['Fac'], 0.35, 0.65, (0.90, 0.90, 0.90), (1.08, 1.06, 1.04))
        m1 = mix_mul(nt, base, mot.outputs['Color'])
        nt.links.new(m1.outputs['Color'], bsdf.inputs['Base Color'])

    def flat_net(mat):
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
        n = tex_noise(nt, 28.0, 3.0, 0.5, 0.3)
        mot = color_ramp(nt, n.outputs['Fac'], 0.35, 0.65, (0.94, 0.94, 0.94), (1.05, 1.05, 1.05))
        m1 = mix_mul(nt, base, mot.outputs['Color'])
        nt.links.new(m1.outputs['Color'], bsdf.inputs['Base Color'])

    CLOTH = ('Jacket', 'JacketLight', 'JacketDark', 'JacketFold', 'Collar', 'Coat', 'CoatInner',
             'Pants', 'PantsDark', 'PantsFold', 'Shirt')
    SKIN = ('Skin', 'SkinShade', 'Lip', 'Face')
    HAIR = ('Hair', 'HairBoss', 'HairBossHi')
    LEATHER = ('Shoe', 'Sole')
    METAL = ('Gold', 'Chain')
    BIG = set(CLOTH) | set(SKIN) | set(HAIR) | {'Stubble'}

    for mat in mats:
        n = mat.name
        if n in CLOTH:
            cloth_net(mat, 340.0, 0.86, 1.07, 0.32, 0.10)
        elif n in SKIN:
            skin_net(mat)
        elif n == 'Stubble':
            # dense speckled stubble on the shaved scalp, stronger than the skin dots
            nt = mat.node_tree
            bsdf = nt.nodes['Principled BSDF']
            base = tuple(bsdf.inputs['Base Color'].default_value)[:3]
            dots = tex_noise(nt, 720.0, 1.0, 0.55, 0.0)
            dot_r = color_ramp(nt, dots.outputs['Fac'], 0.48, 0.66, (0.50, 0.47, 0.45), (1.20, 1.17, 1.13))
            m1 = mix_mul(nt, base, dot_r.outputs['Color'])
            # fine directional grain (short cropped hairs)
            mv = nt.nodes.new('ShaderNodeVectorMath')
            mv.operation = 'MULTIPLY'
            tc = nt.nodes.new('ShaderNodeTexCoord')
            nt.links.new(tc.outputs['Object'], mv.inputs[0])
            mv.inputs[1].default_value = (1.0, 1.0, 6.0)
            grain = nt.nodes.new('ShaderNodeTexNoise')
            grain.inputs['Scale'].default_value = 160.0
            grain.inputs['Detail'].default_value = 2.0
            nt.links.new(mv.outputs['Vector'], grain.inputs['Vector'])
            gr = color_ramp(nt, grain.outputs['Fac'], 0.40, 0.68, (0.82, 0.82, 0.82), (1.10, 1.10, 1.10))
            m2 = mix_mul(nt, m1.outputs['Color'], gr.outputs['Color'])
            nt.links.new(m2.outputs['Color'], bsdf.inputs['Base Color'])
            bump_from(nt, dots.outputs['Fac'], 0.65, 0.01)
        elif n in HAIR:
            hair_net(mat, 80.0)
        elif n in LEATHER:
            leather_net(mat)
        elif n in METAL:
            metal_net(mat)
        else:
            flat_net(mat)

    # ---- 6) bake colour + tangent normals into per-material textures --------
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    bake_nodes = {}
    for mat in mats:
        nt = mat.node_tree
        size = 2048 if mat.name == 'Face' else (1024 if mat.name in BIG else 512)
        img_c = bpy.data.images.new('TX_C_' + mat.name, size, size, alpha=False)
        img_n = bpy.data.images.new('TX_N_' + mat.name, size, size, alpha=False, is_data=True)
        img_n.colorspace_settings.name = 'Non-Color'
        nc = nt.nodes.new('ShaderNodeTexImage')
        nc.image = img_c
        nc.name = 'BakedColor'
        nn = nt.nodes.new('ShaderNodeTexImage')
        nn.image = img_n
        nn.name = 'BakedNormal'
        bake_nodes[mat.name] = (nc, nn, img_c, img_n)

    def make_active_node(node):
        nt = node.id_data
        for other in nt.nodes:
            other.select = False
        node.select = True
        nt.nodes.active = node

    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = True

    saved_metallic = {}
    for mat in mats:
        bsdf = mat.node_tree.nodes['Principled BSDF']
        saved_metallic[mat.name] = bsdf.inputs['Metallic'].default_value
        if bsdf.inputs['Metallic'].default_value > 0.0:
            bsdf.inputs['Metallic'].default_value = 0.0
        make_active_node(bake_nodes[mat.name][0])
    scene.cycles.samples = 1
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    for mat in mats:
        mat.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = saved_metallic[mat.name]

    for mat in mats:
        make_active_node(bake_nodes[mat.name][1])
    scene.cycles.samples = 4
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')

    for mat in mats:
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        nc, nn, img_c, img_n = bake_nodes[mat.name]
        for link in list(bsdf.inputs['Base Color'].links):
            nt.links.remove(link)
        nt.links.new(nc.outputs['Color'], bsdf.inputs['Base Color'])
        for link in list(bsdf.inputs['Normal'].links):
            nt.links.remove(link)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(nn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
        img_c.pack()
        img_n.pack()
    print('BAKED textures for', [m.name for m in mats])

    # ---- 7) vertex-colour cavity AO for crest/crease depth ------------------
    from mathutils.bvhtree import BVHTree
    mesh = body.data
    verts_all = [v.co.copy() for v in mesh.vertices]
    polys_all = []
    vert_mat = [0] * len(mesh.vertices)
    for poly in mesh.polygons:
        vs = list(poly.vertices)
        for k in range(1, len(vs) - 1):
            polys_all.append((vs[0], vs[k], vs[k + 1]))
        for vi in vs:
            if vert_mat[vi] == 0 and poly.material_index != 0:
                vert_mat[vi] = poly.material_index
    bvh = BVHTree.FromPolygons(verts_all, polys_all, all_triangles=True)

    hemi = []
    for i in range(16):
        u = (i + 0.5) / 16.0
        phi = i * 2.39996323
        rr = math.sqrt(u)
        hemi.append((rr * math.cos(phi), rr * math.sin(phi), math.sqrt(max(0.0, 1.0 - u))))
    MAX_D = 0.085

    def skin_warmth(p):
        r = max(0.0, 1.0 - (p - Vector((0, -0.092, HEAD_Z))).length / 0.055)
        for sgn in (-1, 1):
            r = max(r, 0.85 * max(0.0, 1.0 - (p - Vector((sgn * 0.080, 0.004, HEAD_Z))).length / 0.050))
            r = max(r, 0.70 * max(0.0, 1.0 - (p - Vector((sgn * 0.045, -0.058, HEAD_Z - 0.030))).length / 0.050))
        return min(1.0, r)

    attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    for i, v in enumerate(mesh.vertices):
        p = v.co
        n = v.normal.normalized()
        up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
        t = n.cross(up).normalized()
        b = n.cross(t)
        origin = p + n * 0.0025
        occ = 0.0
        for hx, hy, hz in hemi:
            d = (t * hx + b * hy + n * hz).normalized()
            hit = bvh.ray_cast(origin, d, MAX_D)
            if hit[0] is not None:
                occ += 1.0 - hit[3] / MAX_D
        ao = 1.0 - 0.30 * min(1.0, (occ / len(hemi)) * 1.5)
        matname = mat_names_for_vertex = mats[vert_mat[i]].name if mats else ''
        warm = 0.0
        if matname in ('Skin', 'SkinShade', 'Lip'):
            warm = max(skin_warmth(p), 0.28 if p.z < 1.05 else 0.0)
        attr.data[i].color = (ao, ao * (1.0 - 0.085 * warm) * 0.992, ao * (1.0 - 0.11 * warm) * 0.98, 1.0)
    idx_col = mesh.color_attributes.find('Col')
    mesh.color_attributes.active_color_index = idx_col
    try:
        mesh.color_attributes.render_color_index = idx_col
    except Exception:
        pass

    # ---- 8) armature + skin modifier ---------------------------------------
    BONE_DEFS = [
        ('hips', None, (0.0, 0.0, 0.93)),
        ('spine', 'hips', (0.0, 0.0, 1.00)),
        ('chest', 'spine', (0.0, 0.0, 1.07)),
        ('neck', 'chest', (0.0, 0.0, 1.47)),
        ('head', 'neck', (0.0, 0.0, 1.55)),
        ('armR', 'chest', (-0.200, 0.0, 1.35)),
        ('forearmR', 'armR', (-0.287, -0.0366, 1.065)),
        ('handR', 'forearmR', (-0.348, -0.145, 0.860)),
        ('armL', 'chest', (0.200, 0.0, 1.35)),
        ('forearmL', 'armL', (0.287, -0.0366, 1.065)),
        ('handL', 'forearmL', (0.348, -0.145, 0.860)),
        ('legR', 'hips', (-0.10, 0.0, 0.93)),
        ('shinR', 'legR', (-0.10, -0.02, 0.50)),
        ('footR', 'shinR', (-0.10, 0.0, 0.11)),
        ('legL', 'hips', (0.10, 0.0, 0.93)),
        ('shinL', 'legL', (0.10, -0.02, 0.50)),
        ('footL', 'shinL', (0.10, 0.0, 0.11)),
    ]
    arm_data = bpy.data.armatures.new('EnemyRig')
    arm_obj = bpy.data.objects.new('EnemyRig', arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, parent, pos in BONE_DEFS:
        bone = arm_data.edit_bones.new(name)
        bone.head = Vector(pos)
        bone.tail = Vector(pos) + Vector((0.0, 0.0, 0.08))
        if parent is not None:
            bone.parent = arm_data.edit_bones[parent]
            bone.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')

    mod = body.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_obj
    body.parent = arm_obj
    body.matrix_parent_inverse = Matrix.Identity(4)

    # ---- 9) export ----------------------------------------------------------
    bpy.ops.object.select_all(action='DESELECT')
    arm_obj.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', use_selection=True,
        export_apply=False, export_yup=True, export_skins=True, export_animations=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_image_format='JPEG', export_jpeg_quality=88,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=14,
        export_draco_color_quantization=10,
        export_draco_generic_quantization=12,
    )
    print('EXPORTED', OUT, 'materials:', len(mats))
    raise SystemExit(0)

# ================================================================== STUDIO
floor_mat = principled('Floor', (0.60, 0.56, 0.50), 0.9)
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
bpy.context.active_object.data.materials.append(floor_mat)

scene.world = bpy.data.worlds.new('World')
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.93, 0.87, 0.78, 1)
bg.inputs['Strength'].default_value = 0.38

def add_light(name, loc, energy, color, size, rot):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.color = color
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    return obj

add_light('Key', (1.8, -2.6, 2.7), 210, (1.0, 0.93, 0.82), 2.2, (math.radians(52), 0, math.radians(38)))
add_light('Rim', (-1.9, 1.8, 2.4), 160, (0.70, 0.80, 1.0), 1.8, (math.radians(-58), 0, math.radians(-40)))
add_light('Fill', (-2.0, -2.2, 1.3), 45, (0.95, 0.90, 0.95), 2.6, (math.radians(80), 0, math.radians(-42)))

cam_data = bpy.data.cameras.new('Camera')
cam_data.lens = 70
cam = bpy.data.objects.new('Camera', cam_data)
bpy.context.collection.objects.link(cam)
scene.camera = cam
target = Vector((0, 0, 1.02))
if VIEW == 'front':
    cam.location = (0, -4.4, 1.12)
elif VIEW == 'side':
    cam.location = (4.4, -0.4, 1.12)
elif VIEW == 'bust':
    cam.location = (1.05, -2.2, 1.55)
    target = Vector((0, 0, 1.45))
    cam_data.lens = 85
else:
    cam.location = (1.55, -3.9, 1.28)
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()

scene.render.engine = 'CYCLES'
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
scene.render.resolution_x = 720
scene.render.resolution_y = 900
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('RENDERED', OUT)
