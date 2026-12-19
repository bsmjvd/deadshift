"""Deadshift melee knife: the original Wraith Karambit.

A hawkbill karambit authored in bpy at millimetre scale (+Y runs from the grip out
along the hooked blade, +Z through the spine, X across the flat), shifted so the centre
of the grip sits at the origin, scaled to metres and baked into one 1024 atlas: base
colour, metallic-roughness, normal, plus an emissive map for the violet-blue blade edge
and handle inlays (exported with KHR_materials_emissive_strength).

Node tree: `knife` (empty, origin at the grip centre) -> `knife_frame` (single mesh),
plus `knife_LOD1` -> `knife_frame_LOD1` (40% decimate) for the asset bundle.

Run: blender --background --factory-startup --python-exit-code 1 --python tools/blender/knife.py -- --out .cache/knife/knife.glb
Flags: --no-preview. Env: KNIFE_NOBAKE=1 (procedural materials, preview only),
KNIFE_TEX, KNIFE_SAMPLES, KNIFE_EMIT.
"""
import bpy, bmesh, math, os, sys
from math import radians, sin, cos, pi
from pathlib import Path
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pipeline import begin
import gunkit

MM = .001
GRIP_Y = 32.0                 # design-mm Y of the grip centre, moved to the origin
TEX = int(os.environ.get('KNIFE_TEX') or 1024)
SAMPLES = int(os.environ.get('KNIFE_SAMPLES') or 18)
EMIT_STRENGTH = float(os.environ.get('KNIFE_EMIT') or 3.5)

# Imported by weapons.py: the knife joins the guns in weapons.glb. Standalone, the main block below
# runs the same builder, exports it and renders the four-view preview sheet.


# ---------------------------------------------------------------- geometry
HALF = 7.2                    # handle half thickness (14.4 mm wide)


def handle_part():
    """Ergonomic gunmetal grip: curved side profile, three scalloped finger grooves."""
    prof = [(-15, 9.5), (-9, 12.6), (4, 14.5), (24, 15.2), (46, 15.4), (64, 14.4), (78, 13.2), (86, 11.0), (89, 9.0),
            (89, -9.0), (85, -12.0), (76, -14.6), (60, -15.6), (42, -15.6), (22, -14.2), (6, -12.2), (-8, -8.4), (-15, 2.5)]
    h = gunkit.extrude('gunmetal', prof, -HALF, HALF, 2.4, 2, name='handle')
    grooves = [gunkit.cyl('gunmetal', (0, y, z), 8.5, 40, 'X', 16) for y, z in ((14, -20.4), (32, -20.4), (50, -20.4))]
    gunkit.cut(h, *grooves)
    return h


PANEL = [(-4, 8.2), (6, 9.8), (26, 10.3), (46, 10.3), (64, 9.3), (76, 7.9), (80, 4.0), (80, -5.5), (76, -9.2),
         (60, -11.2), (42, -11.3), (24, -10.2), (10, -8.8), (-2, -5.8), (-6, 0.0), (-6, 5.8)]


def panel_parts():
    """Textured grip scales, proud of the frame on both flats."""
    return [gunkit.extrude('grip', PANEL, 5.8, 9.4, 1.6, 1, name='panel_r', sharp=55),
            gunkit.extrude('grip', PANEL, -9.4, -5.8, 1.6, 1, name='panel_l', sharp=55)]


def screw_parts():
    """Three satin steel hex-socket screws per scale."""
    out = []
    for x in (1, -1):
        for y, z in ((9, 2.6), (38, 1.6), (67, 1.4)):
            s = gunkit.cyl('steel', (x * 9.0, y, z), 2.2, 1.8, 'X', 8, name='screw')
            sock = gunkit.cyl('steel', (x * 9.9, y, z), 1.1, 1.8, 'X', 6, name='sock')
            gunkit.cut(s, sock)
            out.append(s)
    return out


def ring_part():
    """Pommel finger ring: 26 mm hole, round 7.2 mm tube, in the knife's flat."""
    R, r = 16.8, 3.6
    prof = [(r * sin(i * pi / 3), R + r * cos(i * pi / 3)) for i in range(6)]
    prof.append(prof[0])
    t = gunkit.lathe('gunmetal', prof, 20, 0, 1.0, name='ring', sharp=66, axis='X', cap=False)
    gunkit.move(t, Matrix.Translation((0, -29.2, 0)))
    return t


def ferrule_part():
    """Pommel collar that tapers the frame into the thinner ring tube."""
    prof = [(-17, 9.5), (-8, 12.6), (-2, 13.6), (-2, -5.0), (-8, -7.8), (-17, 1.0)]
    return gunkit.extrude('darksteel', prof, -8.6, 8.6, 2.4, 1, name='ferrule')


def bolster_part():
    """Dark steel guard block at the blade root."""
    prof = [(76, 11.2), (85, 10.8), (90, 8.6), (93, 3.5), (93, -4.5), (90, -9.8), (84, -12.4), (76, -12.6)]
    return gunkit.extrude('darksteel', prof, -8.3, 8.3, 2.2, 1, name='bolster')


def glow_parts():
    """Violet emissive inlays: a spine bar along the grip and a rune disc on the ricasso."""
    bar = gunkit.extrude('glow', [(4, 15.6), (24, 16.2), (46, 16.4), (64, 15.4), (76, 14.2),
                                  (76, 12.6), (64, 13.8), (46, 14.8), (24, 14.6), (4, 14.0)], -1.6, 1.6, .5, 1, name='inlay', sharp=50)
    disc = gunkit.cyl('glow', (0, 96.5, 5.0), 2.0, 4.6, 'X', 16, name='rune', bevel=.3)
    return [bar, disc]


# Hawkbill centreline in the side view (y, z) from the bolster to the tip.
BLADE_CTRL = [(86, 1.0), (101, 3.2), (117, 7.0), (132, 12.6), (145, 20.2), (155, 30.0), (162, 41.5), (165.5, 54.0), (165.5, 65.5)]
BLADE_N = 28
BODY_W = ((0.0, 1.0), (0.34, .95), (0.74, .62))          # (fraction spine->edge, half-thickness share)
EDGE_W = ((.71, .64), (.86, .30), (1.0, 0.0))
EDGE_HEAT = (.22, .62, 1.0, .62, .22)


def _cr(pts, t):
    n = len(pts) - 1
    x = min(max(t, 0.0), 1.0) * n
    i = min(int(x), n - 1)
    u = x - i
    p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n)]

    def f(a, b, c, d):
        return .5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u)
    return f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])


def rings_mesh(rings, tip, name, mat, heats=None, bevel=0.0, angle=60, sharp=40):
    """Closed solid from equal-length rings along the blade plus a shared tip vertex."""
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new('heat') if heats else None
    rv = [[bm.verts.new(p) for p in ring] for ring in rings]
    m = len(rv[0])

    def paint(face, values):
        if layer:
            for loop, h in zip(face.loops, values):
                loop[layer] = (h, h, h, 1.0)

    for a, b in zip(rv, rv[1:]):
        for i in range(m):
            j = (i + 1) % m
            f = bm.faces.new((a[i], a[j], b[j], b[i]))
            if heats:
                paint(f, (heats[i], heats[j], heats[j], heats[i]))
    root = bm.faces.new(rv[0][::-1])
    if heats:
        paint(root, [heats[0]] * m)
    tv = bm.verts.new(tip)
    for i in range(m):
        j = (i + 1) % m
        f = bm.faces.new((rv[-1][i], rv[-1][j], tv))
        if heats:
            paint(f, (heats[i], heats[j], 1.0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return gunkit._finish(bm, name, mat, bevel, 1, angle, sharp)


def blade_parts():
    """Hooked hawkbill blade (dark steel) and its glowing violet-blue cutting bevel."""
    body, edge = [], []
    for i in range(BLADE_N):
        t = i / BLADE_N
        c = Vector(_cr(BLADE_CTRL, t))
        d = Vector(_cr(BLADE_CTRL, min(1.0, t + .004))) - Vector(_cr(BLADE_CTRL, max(0.0, t - .004)))
        d.normalize()
        n = Vector((-d.y, d.x))                     # points to the spine side (outside of the hook)
        w = 21.6 * (1.0 - t) ** .70
        s = c + n * (w / 2)
        e = c - n * (w / 2)
        if .12 < t < .46 and i % 2 == 0:            # sawback teeth near the root
            s = s + n * 1.7
        hs = 2.65 - .95 * t ** 1.4

        def pt(wx, x):
            p = s + (e - s) * wx
            return (x, p.x, p.y)

        body.append([pt(w, hs * f) for w, f in BODY_W] + [pt(w, -hs * f) for w, f in BODY_W[::-1]])
        edge.append([pt(w, hs * f) for w, f in EDGE_W[:2]] + [pt(1.0, 0.0)] + [pt(w, -hs * f) for w, f in EDGE_W[1::-1]])
    tip = _cr(BLADE_CTRL, 1.0)
    tip3 = (0.0, tip[0], tip[1])
    return [rings_mesh(body, tip3, 'blade', 'blade', None, .35, 68, 42),
            rings_mesh(edge, tip3, 'edge', 'edge', EDGE_HEAT, 0.0, 60, 48)]


def build_parts():
    parts = [handle_part(), ferrule_part(), bolster_part(), ring_part(), *panel_parts(), *screw_parts(), *glow_parts(), *blade_parts()]
    return parts


# ---------------------------------------------------------------- materials
# base, worn (edges), roughness, metallic, worn roughness, surface grain
P = dict(
    gunmetal=((.048, .052, .066), (.58, .62, .72), .42, .92, .22, 'brushed'),
    darksteel=((.095, .100, .118), (.68, .72, .80), .34, 1.0, .18, 'brushed'),
    blade=((.032, .035, .048), (.66, .70, .82), .30, 1.0, .15, 'grain'),
    grip=((.010, .009, .015), (.028, .024, .038), .84, 0.0, .58, 'stipple'),
    steel=((.40, .42, .46), (.76, .79, .84), .26, 1.0, .14, 'brushed'),
    edge=((.018, .012, .045), (.08, .06, .20), .32, .3, .20, 'none'),
    glow=((.050, .026, .150), (.16, .10, .40), .36, .15, .20, 'none'),
)
# Emission ramps (linear RGB): violet-blue edge with a hot lavender core, dimmer violet inlays.
EDGE_RAMP = [(0.0, (.045, .015, .30)), (.45, (.16, .075, .95)), (.80, (.42, .28, 1.0)), (1.0, (.80, .68, 1.0))]
GLOW_RAMP = (.42, (.10, .05, .46), .84, (.26, .15, 1.0))


def make_shader(name, kind):
    """Procedural bake source: PBR grain/wear/cavity plus the emission mask for the edge and inlays."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    bsdf = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord')

    def noise(scale, detail=4, rough=.55, stretch=(1, 1, 1)):
        mp = N.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        L.new(tc.outputs['Object'], mp.inputs[0])
        n = N.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        L.new(mp.outputs[0], n.inputs[0])
        return n.outputs['Fac']

    def ramp(fac, a, b, lo=.3, hi=.7):
        r = N.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position = lo
        r.color_ramp.elements[0].color = (*a, 1)
        r.color_ramp.elements[1].position = hi
        r.color_ramp.elements[1].color = (*b, 1)
        L.new(fac, r.inputs[0])
        return r.outputs[0]

    def mix(fac, a, b, blend='MIX'):
        x = N.new('ShaderNodeMix')
        x.data_type = 'RGBA'
        x.blend_type = blend
        if isinstance(fac, (int, float)):
            x.inputs['Factor'].default_value = fac
        else:
            L.new(fac, x.inputs['Factor'])
        for sock, val in ((x.inputs[6], a), (x.inputs[7], b)):
            if isinstance(val, tuple):
                sock.default_value = (*val, 1)
            else:
                L.new(val, sock)
        return x.outputs[2]

    def fmix(fac, a, b):
        x = N.new('ShaderNodeMix')
        x.data_type = 'FLOAT'
        if isinstance(fac, (int, float)):
            x.inputs['Factor'].default_value = fac
        else:
            L.new(fac, x.inputs['Factor'])
        for sock, val in ((x.inputs[2], a), (x.inputs[3], b)):
            if isinstance(val, (int, float)):
                sock.default_value = val
            else:
                L.new(val, sock)
        return x.outputs[0]

    def math_(op, a, b):
        x = N.new('ShaderNodeMath')
        x.operation = op
        x.use_clamp = True
        for sock, val in zip(x.inputs, (a, b)):
            if isinstance(val, (int, float)):
                sock.default_value = val
            else:
                L.new(val, sock)
        return x.outputs[0]

    def color_ramp(stops, fac=None):
        r = N.new('ShaderNodeValToRGB')
        els = r.color_ramp.elements
        while len(els) < len(stops):
            els.new(.5)
        for el, (pos, col) in zip(els, stops):
            el.position = pos
            el.color = (*col, 1)
        if fac is not None:
            L.new(fac, r.inputs[0])
        return r.outputs[0]

    # Worn edges from the Bevel node, grime in cavities from AO (metres; the mesh is scaled before bake).
    bev = N.new('ShaderNodeBevel')
    bev.inputs['Radius'].default_value = .0012
    bev.samples = 8
    geo = N.new('ShaderNodeNewGeometry')
    dot = N.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    L.new(bev.outputs[0], dot.inputs[0])
    L.new(geo.outputs['Normal'], dot.inputs[1])
    edge = math_('MULTIPLY', math_('SUBTRACT', 1, dot.outputs['Value']), 14)
    edge = math_('MULTIPLY', edge, math_('MULTIPLY', ramp(noise(180, 6, .7), (0, 0, 0), (1, 1, 1), .35, .65), 1.6))
    ao = N.new('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = .010
    ao.samples = 8
    cavity = math_('SUBTRACT', 1, ao.outputs['AO'])
    grime = math_('MULTIPLY', cavity, ramp(noise(60, 3), (.4, .4, .4), (1, 1, 1)))

    base, worn, rough, metal, worn_rough, pattern = P[kind]
    if pattern == 'brushed':
        col = ramp(noise(400, 2, .5, (30, 1.2, 30)), tuple(c * .85 for c in base), tuple(min(1, c * 1.15) for c in base))
    else:
        col = ramp(noise(90, 4), tuple(c * .8 for c in base), tuple(min(1, c * 1.2) for c in base))
    wearf = math_('MULTIPLY', edge, .32 if kind == 'grip' else .9 if pattern != 'none' else 0)
    col = mix(wearf, col, worn)
    col = mix(math_('MULTIPLY', grime, .75), col, (.015, .013, .011))
    rough_out = fmix(wearf, rough, worn_rough)
    rough_out = math_('ADD', rough_out, math_('MULTIPLY', math_('SUBTRACT', noise(25, 3), .5), .16))
    rough_out = fmix(math_('MULTIPLY', grime, .6), rough_out, .85)
    metal_out = fmix(wearf, metal, 1 if metal > .3 else 0)

    bump = N.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = .0002
    grain = {'stipple': noise(1400, 2, .5), 'brushed': noise(700, 2, .5, (30, 1.2, 30)), 'grain': noise(900, 3, .5),
             'none': None}[pattern]
    bump.inputs['Strength'].default_value = {'stipple': .35, 'brushed': .12, 'grain': .2}.get(pattern, 0)
    if grain:
        L.new(grain, bump.inputs['Height'])
    L.new(bev.outputs[0], bump.inputs['Normal'])
    L.new(col, bsdf.inputs['Base Color'])
    L.new(rough_out, bsdf.inputs['Roughness'])
    L.new(metal_out, bsdf.inputs['Metallic'])
    L.new(bump.outputs[0], bsdf.inputs['Normal'])
    if kind == 'grip' and 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = .16

    em = None
    if kind == 'edge':
        attr = N.new('ShaderNodeAttribute')
        attr.attribute_name = 'heat'
        sep = N.new('ShaderNodeSeparateColor')
        L.new(attr.outputs['Color'], sep.inputs[0])
        hot = color_ramp(EDGE_RAMP, sep.outputs[0])
        flick = ramp(noise(70, 4, .6, (26, 1.6, 26)), (.62, .62, .62), (1, 1, 1), .3, .75)
        em = mix(1, hot, flick, 'MULTIPLY')
        col = mix(sep.outputs[0], (.012, .008, .028), (.10, .06, .24))
        L.new(col, bsdf.inputs['Base Color'])
    elif kind == 'glow':
        gfac = noise(90, 3)
        em = ramp(gfac, GLOW_RAMP[1], GLOW_RAMP[3], GLOW_RAMP[0], GLOW_RAMP[2])
    return {'mat': m, 'col': col, 'rough': rough_out, 'metal': metal_out, 'em': em}


# ---------------------------------------------------------------- bake
def build(parts):
    knife = bpy.data.objects.new('knife', None)
    bpy.context.collection.objects.link(knife)
    kinds = sorted({o['mat'] for o in parts})
    mats = {k: make_shader(f'knife_{k}', k) for k in kinds}
    for o in parts:
        o.data.materials.append(mats[o['mat']]['mat'])
        o.data.shade_smooth()
        o.data.set_sharp_from_angle(angle=radians(o.get('sharp', 40)))
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh = parts[0]
    mesh.name = mesh.data.name = 'knife_frame'
    mesh.data.transform(Matrix.Scale(MM, 4) @ Matrix.Translation((0, -GRIP_Y, 0)))
    mesh.parent = knife
    mod = mesh.modifiers.new('wn', 'WEIGHTED_NORMAL')
    mod.keep_sharp = True
    mod.weight = 50
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.modifier_apply(modifier='wn')
    return knife, mesh, mats


def unwrap(mesh):
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(55), island_margin=.004, area_weight=0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=.003, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake(mesh, mats):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.bake.margin = 4
    images = {}
    for key, size, cs in (('color', TEX, 'sRGB'), ('rough', TEX // 2, 'Non-Color'), ('metal', TEX // 2, 'Non-Color'),
                          ('normal', TEX, 'Non-Color'), ('emissive', TEX, 'sRGB')):
        img = bpy.data.images.new(f'knife_{key}', size, size)
        img.colorspace_settings.name = cs
        images[key] = img
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    for channel in ('color', 'rough', 'metal', 'normal', 'emissive'):
        for m in mats.values():
            nt = m['mat'].node_tree
            node = nt.nodes.get('bake_target')
            if node is None:
                node = nt.nodes.new('ShaderNodeTexImage')
                node.name = 'bake_target'
            node.image = images[channel]
            nt.nodes.active = node
            out = nt.nodes['Material Output']
            if channel == 'normal':
                nt.links.new(nt.nodes['Principled BSDF'].outputs[0], out.inputs['Surface'])
                continue
            emit = nt.nodes.get('bake_emit')
            if emit is None:
                emit = nt.nodes.new('ShaderNodeEmission')
                emit.name = 'bake_emit'
            for link in list(emit.inputs['Color'].links):
                nt.links.remove(link)
            src = m['em'] if channel == 'emissive' else m[{'color': 'col', 'rough': 'rough', 'metal': 'metal'}[channel]]
            if src is not None:
                nt.links.new(src, emit.inputs['Color'])
            else:
                emit.inputs['Color'].default_value = (0, 0, 0, 1)
            nt.links.new(emit.outputs[0], out.inputs['Surface'])
        scene.cycles.samples = SAMPLES if channel in ('color', 'normal') else max(4, SAMPLES // 3)
        if channel == 'normal':
            bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
        else:
            bpy.ops.object.bake(type='EMIT')
    for img in images.values():
        img.pack()
    final = bpy.data.materials.new('knife_wraith')
    final.use_nodes = True
    final.use_backface_culling = True
    nt = final.node_tree
    bsdf = nt.nodes['Principled BSDF']

    def tex(img):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        return t

    nt.links.new(tex(images['color']).outputs[0], bsdf.inputs['Base Color'])
    nt.links.new(tex(images['rough']).outputs[0], bsdf.inputs['Roughness'])
    nt.links.new(tex(images['metal']).outputs[0], bsdf.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex(images['normal']).outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
    nt.links.new(tex(images['emissive']).outputs[0], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = EMIT_STRENGTH
    mesh.data.materials.clear()
    mesh.data.materials.append(final)
    for m in mats.values():
        bpy.data.materials.remove(m['mat'])
    print('KNIFE baked atlas', TEX, 'colour/normal/emissive', TEX, 'rough/metal', TEX // 2, 'emission strength', EMIT_STRENGTH)
    return final


def clear_attributes(mesh):
    for ca in list(mesh.data.color_attributes):
        mesh.data.color_attributes.remove(ca)


def add_lod(mesh, knife):
    lod = bpy.data.objects.new('knife_LOD1', None)
    bpy.context.collection.objects.link(lod)
    low = mesh.copy()
    low.data = mesh.data.copy()
    low.name = low.data.name = 'knife_frame_LOD1'
    bpy.context.collection.objects.link(low)
    low.parent = lod
    low.matrix_world = mesh.matrix_world.copy()
    dec = low.modifiers.new('LOD', 'DECIMATE')
    dec.ratio = .4
    bpy.ops.object.select_all(action='DESELECT')
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.modifier_apply(modifier='LOD')
    return low


def export(path):
    path.parent.mkdir(exist_ok=True, parents=True)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', export_yup=True, export_apply=False,
                              export_animations=False, export_frame_range=False, export_materials='EXPORT',
                              export_image_format='AUTO', export_texcoords=True, export_normals=True,
                              export_tangents=False, export_vertex_color='NONE', export_all_vertex_colors=False,
                              export_attributes=False)


# ---------------------------------------------------------------- preview
def render_preview(mesh, out_png):
    import numpy as np
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples = 48
    scene.render.resolution_x = scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.use_compositing = True
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception as e:
        print('preview look', e)
    scene.view_settings.exposure = .5
    world = bpy.data.worlds.new('KnifeStudio')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (.052, .060, .082, 1)
    bg.inputs[1].default_value = 1.0
    scene.world = world
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.hide_render = o.name != mesh.name
            o.hide_viewport = False
    if bpy.data.objects.get('knife_frame_LOD1'):
        bpy.data.objects['knife_frame_LOD1'].hide_render = True
    pts = [mesh.matrix_world @ v.co for v in mesh.data.vertices]
    lo = Vector(map(min, zip(*pts)))
    hi = Vector(map(max, zip(*pts)))
    centre = (lo + hi) / 2
    size = (hi - lo).length

    def area(name, offset, energy, color, w, h):
        l = bpy.data.lights.new(name, 'AREA')
        l.energy = energy
        l.color = color
        l.shape = 'RECTANGLE'
        l.size = w
        l.size_y = h
        o = bpy.data.objects.new(name, l)
        scene.collection.objects.link(o)
        o.location = centre + Vector(offset) * size
        o.rotation_euler = (centre - o.location).to_track_quat('-Z', 'Y').to_euler()
        return o

    def sun(name, rot, energy, color, angle=12):
        l = bpy.data.lights.new(name, 'SUN')
        l.energy = energy
        l.color = color
        l.angle = radians(angle)
        o = bpy.data.objects.new(name, l)
        scene.collection.objects.link(o)
        o.rotation_euler = [radians(v) for v in rot]
        return o

    area('key', (1.05, .45, 1.0), 4.8, (1, .94, .86), .9 * size, .5 * size)
    area('fill', (-1.1, .35, .25), 1.8, (.68, .78, 1), 1.0 * size, .7 * size)
    area('rim', (.35, -1.15, .75), 2.6, (.64, .54, 1), .7 * size, .5 * size)
    sun('top', (52, 0, 28), .8, (1, .95, .88))
    sun('back', (118, 0, 205), .6, (.66, .60, 1.0))
    # Soft bloom for the emissive edge (preview only; the GLB has no compositor).
    try:
        scene.use_nodes = True
        nt = scene.node_tree
        rl = nt.nodes['Render Layers']
        comp = nt.nodes['Composite']
        gl = nt.nodes.new('CompositorNodeGlare')
        gl.glare_type = 'BLOOM'
        gl.quality = 'HIGH'
        gl.threshold = .9
        gl.size = 6
        gl.mix = -.55
        nt.links.new(rl.outputs['Image'], gl.inputs['Image'])
        nt.links.new(gl.outputs['Image'], comp.inputs['Image'])
    except Exception as e:
        print('preview glare', e)

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 62
    cam.data.clip_start = .01
    cam.data.clip_end = 20
    views = [((1.0, .42, .30), 'right'), ((-1.0, .12, .16), 'left'), ((.78, -.74, .46), 'back'), ((.60, .72, -.36), 'edge')]
    tmp = Path('.cache/knife').resolve()
    tmp.mkdir(exist_ok=True, parents=True)
    shots = []
    for k, (d, name) in enumerate(views):
        dirv = Vector(d).normalized()
        cam.location = centre + dirv * (size * 1.80)
        cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(tmp / f'knife-view-{k}-{name}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(scene.render.filepath)
    imgs = [bpy.data.images.load(p) for p in shots]
    w, h = imgs[0].size
    px = [np.array(i.pixels[:]).reshape(h, w, 4) for i in imgs]
    sheet = bpy.data.images.new('knife_sheet', w * 2, h * 2)
    top = np.concatenate(px[0:2], axis=1)
    bottom = np.concatenate(px[2:4], axis=1)
    sheet.pixels[:] = np.concatenate([bottom, top], axis=0).ravel()
    out_png.parent.mkdir(exist_ok=True, parents=True)
    sheet.filepath_raw = str(out_png)
    sheet.file_format = 'PNG'
    sheet.save()
    print('PREVIEW', out_png)


# ---------------------------------------------------------------- build entry
def make_knife(bake_atlas=True, lod=True):
    """Build the Wraith Karambit in the current scene (knife root empty -> knife_frame mesh).

    `bake_atlas=False` leaves the procedural shader materials in place (fast look-dev);
    `lod=False` skips the 40% decimated knife_LOD1. Returns (root, frame, low, materials)."""
    parts = build_parts()
    print('KNIFE parts', ' '.join(f'{o.name}:{gunkit.tris(o)}' for o in parts))
    root, mesh, mats = build(parts)
    unwrap(mesh)
    print('KNIFE tris', gunkit.tris(mesh), 'verts', len(mesh.data.vertices))
    if bake_atlas:
        bake(mesh, mats)
        clear_attributes(mesh)
    low = add_lod(mesh, root) if lod else None
    if low is not None:
        print('KNIFE LOD1 tris', gunkit.tris(low))
    return root, mesh, low, mats


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = Path(args[args.index('--out') + 1]).resolve() if '--out' in args else Path('.cache/knife/knife.glb').resolve()
    preview = '--no-preview' not in args and not os.environ.get('KNIFE_NO_PREVIEW')
    nobake = bool(os.environ.get('KNIFE_NOBAKE'))
    begin()
    root, mesh, low, mats = make_knife(bake_atlas=not nobake)
    if not nobake:
        export(out)
        print('GLB', out, out.stat().st_size, 'bytes')
    if preview:
        sheet = args[args.index('--preview') + 1] if '--preview' in args else 'docs/asset-previews/knife.png'
        render_preview(mesh, Path(sheet).resolve())


if __name__ == '__main__':
    main()
