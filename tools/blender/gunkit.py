"""Hard-surface toolkit for the modeled viewmodels.

Parts are authored in millimetres (+Y down the barrel, +Z up, bore at Z=75, pistol grip
centre near the origin) from extruded side profiles, lathed round parts and boxes, with
chamfered silhouettes and boolean cuts. Each gun is UV-unwrapped as one atlas and its
procedural PBR shaders (blued/parkerized steel, anodized aluminium, polymer, wood,
rubber, brass) are baked in Cycles to base colour, roughness, metallic and a normal map
that rounds the edges (Bevel node) and adds surface grain. Edge wear and cavity grime
come from the same bevel/AO masks, so the guns match the worn Poly Haven texel style.
"""
import bpy, bmesh, math, os
from math import radians, sin, cos, pi
from mathutils import Vector, Matrix

MM = .001
TEX = int(os.environ.get('GUN_TEX') or 1024)
SAMPLES = int(os.environ.get('GUN_SAMPLES') or 12)


# ---------------------------------------------------------------- geometry
def _finish(bm, name, mat, bevel, segs=1, angle=35, sharp=40):
    if bevel:
        edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > radians(angle)]
        if edges:
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, affect='EDGES',
                            clamp_overlap=True, profile=.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj['mat'] = mat
    obj['sharp'] = sharp
    return obj


def extrude(mat, pts, x0, x1, bevel=1.2, segs=1, name='part', angle=35, sharp=40):
    """Side profile pts [(y, z)] extruded across X from x0 to x1."""
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in pts]
    b = [bm.verts.new((x1, y, z)) for y, z in pts]
    n = len(pts)
    f0 = bm.faces.new(a[::-1])
    f1 = bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(bm, name, mat, bevel, segs, angle, sharp)


def plan(mat, pts, z0, z1, bevel=1.2, segs=1, name='part', angle=35, sharp=40):
    """Top-view outline pts [(x, y)] extruded up Z from z0 to z1."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y, z0)) for x, y in pts]
    b = [bm.verts.new((x, y, z1)) for x, y in pts]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(bm, name, mat, bevel, segs, angle, sharp)


def section(mat, rings, segs=12, name='part', bevel=0, sharp=40, cap=True):
    """Loft along Y through rounded-rectangle sections: rings [(y, x, z, w, h, round)]."""
    bm = bmesh.new()
    prev = first = None
    for y, cx, cz, w, h, r in rings:
        loop = []
        r = min(r, w / 2 - .01, h / 2 - .01)
        q = max(1, segs // 4)
        for corner, (sx, sz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
            ox, oz = cx + sx * (w / 2 - r), cz + sz * (h / 2 - r)
            for k in range(q + 1):
                ang = radians(90 * corner + 90 * k / q)
                loop.append(bm.verts.new((ox + r * cos(ang), y, oz + r * sin(ang))))
        if prev:
            m = len(loop)
            for i in range(m):
                bm.faces.new((prev[i], prev[(i + 1) % m], loop[(i + 1) % m], loop[i]))
        else:
            first = loop
        prev = loop
    if cap:
        bm.faces.new(first)
        bm.faces.new(prev[::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(bm, name, mat, bevel, 1, 35, sharp)


def lathe(mat, prof, segs=16, x=0, z=75, name='part', sharp=40, axis='Y', bevel=0, start=0, sweep=360, cap=True):
    """Revolve prof [(y, r)] around a line parallel to Y through (x, z)."""
    bm = bmesh.new()
    rings = []
    full = sweep >= 360
    count = segs if full else segs + 1
    for y, r in prof:
        ring = []
        for k in range(count):
            a = radians(start + sweep * k / segs)
            ring.append(bm.verts.new((x + r * cos(a), y, z + r * sin(a))))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(segs):
            k1 = (k + 1) % count
            bm.faces.new((r0[k], r0[k1], r1[k1], r1[k]))
    if full and cap:
        if prof[0][1] > 1e-6:
            bm.faces.new(rings[0][::-1])
        if prof[-1][1] > 1e-6:
            bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _finish(bm, name, mat, bevel, 1, 35, sharp)
    if axis != 'Y':
        rot = {'X': Matrix.Rotation(radians(-90), 4, 'Z'), 'Z': Matrix.Rotation(radians(90), 4, 'X')}[axis]
        c = Vector((x, 0, z))
        obj.data.transform(Matrix.Translation(c) @ rot @ Matrix.Translation(-c))
    return obj


def box(mat, center, size, bevel=1, name='part', sharp=40):
    x, y, z = center
    w, d, h = size
    return extrude(mat, [(y - d / 2, z - h / 2), (y + d / 2, z - h / 2), (y + d / 2, z + h / 2), (y - d / 2, z + h / 2)],
                   x - w / 2, x + w / 2, bevel, name=name, sharp=sharp)


def cyl(mat, center, r, length, axis='Y', segs=12, name='part', bevel=0):
    x, y, z = center
    if axis == 'Y':
        return lathe(mat, [(y - length / 2, r), (y + length / 2, r)], segs, x, z, name, bevel=bevel)
    obj = lathe(mat, [(-length / 2, r), (length / 2, r)], segs, 0, 0, name, bevel=bevel)
    rot = {'X': Matrix.Rotation(radians(-90), 4, 'Z'), 'Z': Matrix.Rotation(radians(90), 4, 'X')}[axis]
    obj.data.transform(Matrix.Translation(center) @ rot)
    return obj


def move(obj, m):
    obj.data.transform(m)
    return obj


def rotated(obj, deg, axis, pivot):
    p = Vector(pivot)
    return move(obj, Matrix.Translation(p) @ Matrix.Rotation(radians(deg), 4, axis) @ Matrix.Translation(-p))


def cut(obj, *cutters, keep=False):
    """Boolean difference (exact solver), applied."""
    for c in cutters:
        mod = obj.modifiers.new('cut', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = c
        mod.solver = 'EXACT'
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        if not keep:
            bpy.data.objects.remove(c, do_unlink=True)
    return obj


def union(obj, *others):
    for c in others:
        mod = obj.modifiers.new('join', 'BOOLEAN')
        mod.operation = 'UNION'
        mod.object = c
        mod.solver = 'EXACT'
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(c, do_unlink=True)
    return obj


def tris(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


# ---------------------------------------------------------------- materials
def _shader(name, kind):
    """Procedural PBR used only as the bake source. Outputs are wired to a named group of sockets."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    bsdf = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord')
    def noise(scale, detail=4, rough=.55, stretch=(1, 1, 1), src='Object'):
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        L.new(tc.outputs[src], mp.inputs[0])
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        L.new(mp.outputs[0], n.inputs[0])
        return n.outputs['Fac']
    def ramp(fac, a, b, lo=.3, hi=.7):
        r = N.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position = lo; r.color_ramp.elements[0].color = (*a, 1)
        r.color_ramp.elements[1].position = hi; r.color_ramp.elements[1].color = (*b, 1)
        L.new(fac, r.inputs[0])
        return r.outputs[0]
    def mix(fac, a, b, blend='MIX'):
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = blend
        L.new(fac, x.inputs['Factor'])
        for sock, val in ((x.inputs[6], a), (x.inputs[7], b)):
            if isinstance(val, tuple):
                sock.default_value = (*val, 1) if len(val) == 3 else val
            else:
                L.new(val, sock)
        return x.outputs[2]
    def fmix(fac, a, b):
        x = N.new('ShaderNodeMix'); x.data_type = 'FLOAT'
        L.new(fac, x.inputs['Factor'])
        for sock, val in ((x.inputs[2], a), (x.inputs[3], b)):
            if isinstance(val, (int, float)):
                sock.default_value = val
            else:
                L.new(val, sock)
        return x.outputs[0]
    def math_(op, a, b=None, clamp=True):
        x = N.new('ShaderNodeMath'); x.operation = op; x.use_clamp = clamp
        for sock, val in zip(x.inputs, (a, b)):
            if val is None:
                continue
            if isinstance(val, (int, float)):
                sock.default_value = val
            else:
                L.new(val, sock)
        return x.outputs[0]
    # Edge mask from the Bevel node (rounded normal vs true normal) and cavity from AO.
    bev = N.new('ShaderNodeBevel'); bev.inputs['Radius'].default_value = .0013; bev.samples = 8
    geo = N.new('ShaderNodeNewGeometry')
    dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1])
    edge = math_('MULTIPLY', math_('SUBTRACT', 1, dot.outputs['Value']), 14)
    wear_noise = noise(180, 6, .7)
    edge = math_('MULTIPLY', edge, math_('MULTIPLY', ramp(wear_noise, (0, 0, 0), (1, 1, 1), .35, .65), 1.6))
    ao = N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .012; ao.samples = 8
    cavity = math_('SUBTRACT', 1, ao.outputs['AO'])
    grime = math_('MULTIPLY', cavity, ramp(noise(60, 3), (0.4, 0.4, 0.4), (1, 1, 1)))
    P = dict(
        blued=((.046, .049, .055), (.6, .6, .62), .36, .95, .26, 'brushed'),
        parker=((.058, .06, .058), (.46, .47, .47), .62, .75, .35, 'grain'),
        anod=((.032, .033, .036), (.62, .63, .65), .45, .8, .3, 'grain'),
        steel=((.42, .43, .44), (.7, .7, .71), .3, 1, .2, 'brushed'),
        polymer=((.03, .031, .033), (.13, .13, .13), .6, 0, .5, 'stipple'),
        od=((.11, .115, .075), (.3, .3, .24), .66, 0, .55, 'stipple'),
        tan=((.33, .27, .19), (.55, .5, .42), .62, 0, .52, 'stipple'),
        rubber=((.02, .02, .021), (.08, .08, .08), .86, 0, .8, 'stipple'),
        wood=((.27, .11, .045), (.5, .3, .15), .45, 0, .4, 'wood'),
        brass=((.72, .52, .24), (.85, .7, .4), .28, 1, .2, 'brushed'),
        copper=((.6, .3, .18), (.8, .5, .3), .32, 1, .25, 'brushed'),
        red=((.36, .035, .03), (.5, .2, .15), .5, 0, .45, 'grain'),
        canvas=((.16, .16, .11), (.24, .24, .18), .9, 0, .85, 'weave'),
        glass=((.02, .03, .04), (.05, .06, .07), .05, .4, .05, 'none'),
        dot=((.95, .35, .04), (.95, .5, .1), .4, 0, .4, 'none'),
        green=((.2, .9, .3), (.4, 1, .5), .4, 0, .4, 'none'),
    )
    base, worn, rough, metal, worn_rough, pattern = P[kind]
    if pattern == 'wood':
        wave = N.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Z'
        wave.inputs['Scale'].default_value = 2.2; wave.inputs['Distortion'].default_value = 9
        wave.inputs['Detail'].default_value = 3; wave.inputs['Detail Scale'].default_value = 2
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.4, 3.5, .4)
        L.new(tc.outputs['Object'], mp.inputs[0]); L.new(mp.outputs[0], wave.inputs[0])
        col = ramp(wave.outputs['Fac'], (.19, .07, .03), (.36, .16, .07), .1, .9)
        col = mix(noise(30, 5), col, (.3, .13, .055), 'MULTIPLY')
    elif pattern == 'brushed':
        col = ramp(noise(400, 2, .5, (1, 40, 1)), tuple(c * .85 for c in base), tuple(min(1, c * 1.15) for c in base))
    elif pattern == 'weave':
        col = ramp(noise(900, 2, .4), tuple(c * .8 for c in base), base)
    else:
        col = ramp(noise(90, 4), tuple(c * .8 for c in base), tuple(min(1, c * 1.2) for c in base))
    # Wear exposes bright metal (or lighter polymer/wood) on edges; grime darkens cavities.
    wearf = math_('MULTIPLY', edge, .9 if pattern != 'none' else 0)
    col = mix(wearf, col, worn)
    col = mix(math_('MULTIPLY', grime, .75), col, (.015, .013, .011))
    rough_out = fmix(wearf, rough, worn_rough)
    rough_out = math_('ADD', rough_out, math_('MULTIPLY', math_('SUBTRACT', noise(25, 3), .5), .16))
    rough_out = fmix(math_('MULTIPLY', grime, .6), rough_out, .85)
    metal_out = fmix(wearf, metal, 1 if metal > .3 else metal) if metal else math_('MULTIPLY', 0, 0)
    # Surface grain for the normal map.
    bump = N.new('ShaderNodeBump'); bump.inputs['Distance'].default_value = .0002
    grain = {'stipple': noise(1400, 2, .5), 'brushed': noise(700, 2, .5, (1, 30, 1)), 'grain': noise(900, 3, .5),
             'wood': noise(300, 3, .5, (1, 8, 1)), 'weave': noise(2500, 1, .3), 'none': None}[pattern]
    bump.inputs['Strength'].default_value = {'stipple': .35, 'brushed': .12, 'grain': .2, 'wood': .25, 'weave': .5}.get(pattern, 0)
    if grain:
        L.new(grain, bump.inputs['Height'])
    L.new(bev.outputs[0], bump.inputs['Normal'])
    L.new(col, bsdf.inputs['Base Color'])
    L.new(rough_out, bsdf.inputs['Roughness'])
    L.new(metal_out, bsdf.inputs['Metallic'])
    L.new(bump.outputs[0], bsdf.inputs['Normal'])
    m['outs'] = 1
    m['col'], m['rough'], m['metal'] = col.node.name, rough_out.node.name, metal_out.node.name
    return m


# ---------------------------------------------------------------- assembly
class Gun:
    """Collects parts into named node groups (frame, mag, slide, ...)."""

    def __init__(self, name):
        self.name = name
        self.groups = {}

    def add(self, group, *objs):
        self.groups.setdefault(group, []).extend(objs)
        return objs[0] if len(objs) == 1 else objs

    def build(self, origins=None):
        """Join each group, scale to metres, unwrap one atlas, bake, and parent under the root empty."""
        origins = origins or {}
        root = bpy.data.objects.new(self.name, None)
        bpy.context.collection.objects.link(root)
        out = {}
        kinds = sorted({o['mat'] for objs in self.groups.values() for o in objs})
        mats = {k: _shader(f'{self.name}_{k}', k) for k in kinds}
        for group, objs in self.groups.items():
            for o in objs:
                o.data.materials.append(mats[o['mat']])
                sharp = o.get('sharp', 40)
                o.data.shade_smooth()
                o.data.set_sharp_from_angle(angle=radians(sharp))
            bpy.ops.object.select_all(action='DESELECT')
            for o in objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            if len(objs) > 1:
                bpy.ops.object.join()
            obj = objs[0]
            obj.name = obj.data.name = f'{self.name}_{group}'
            obj.data.transform(Matrix.Scale(MM, 4))
            pivot = Vector(origins.get(group, (0, 0, 0))) * MM
            obj.data.transform(Matrix.Translation(-pivot))
            obj.location = pivot
            obj.parent = root
            bmw = obj.modifiers.new('wn', 'WEIGHTED_NORMAL')
            bmw.keep_sharp = True
            bmw.weight = 50
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier='wn')
            out[group] = obj
        self.root, self.objects = root, out
        self.unwrap()
        if os.environ.get('GUN_NOBAKE'):
            return root, out
        self.bake(mats)
        return root, out

    def unwrap(self):
        objs = list(self.objects.values())
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=radians(55), island_margin=.004, area_weight=0, scale_to_bounds=False)
        bpy.ops.uv.pack_islands(margin=.003, rotate=True)
        bpy.ops.object.mode_set(mode='OBJECT')

    def bake(self, mats):
        scene = bpy.context.scene
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = SAMPLES
        scene.render.bake.margin = 4
        name = self.name
        images = {
            'color': bpy.data.images.new(f'{name}_color', TEX, TEX),
            'rough': bpy.data.images.new(f'{name}_rough', TEX // 2, TEX // 2, is_data=True),
            'metal': bpy.data.images.new(f'{name}_metal', TEX // 2, TEX // 2, is_data=True),
            'normal': bpy.data.images.new(f'{name}_normal', TEX, TEX, is_data=True),
        }
        for k in ('rough', 'metal', 'normal'):
            images[k].colorspace_settings.name = 'Non-Color'
        objs = list(self.objects.values())
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        for channel in ('color', 'rough', 'metal', 'normal'):
            for m in mats.values():
                nt = m.node_tree
                node = nt.nodes.get('bake_target') or nt.nodes.new('ShaderNodeTexImage')
                node.name = 'bake_target'
                node.image = images[channel]
                nt.nodes.active = node
                out = nt.nodes['Material Output']
                if channel == 'normal':
                    nt.links.new(nt.nodes['Principled BSDF'].outputs[0], out.inputs['Surface'])
                    continue
                emit = nt.nodes.get('bake_emit') or nt.nodes.new('ShaderNodeEmission')
                emit.name = 'bake_emit'
                src = nt.nodes[m[{'color': 'col', 'rough': 'rough', 'metal': 'metal'}[channel]]]
                nt.links.new(src.outputs[0] if src.type != 'MIX' else src.outputs[2 if src.data_type == 'RGBA' else 0],
                             emit.inputs['Color'])
                nt.links.new(emit.outputs[0], out.inputs['Surface'])
            scene.cycles.samples = SAMPLES if channel in ('color', 'normal') else max(2, SAMPLES // 3)
            if channel == 'normal':
                bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
            else:
                bpy.ops.object.bake(type='EMIT')
        for img in images.values():
            img.pack()
        final = bpy.data.materials.new(f'{name}_gun')
        final.use_nodes = True
        nt = final.node_tree
        bsdf = nt.nodes['Principled BSDF']
        def tex(img):
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
            return t
        nt.links.new(tex(images['color']).outputs[0], bsdf.inputs['Base Color'])
        nt.links.new(tex(images['rough']).outputs[0], bsdf.inputs['Roughness'])
        nt.links.new(tex(images['metal']).outputs[0], bsdf.inputs['Metallic'])
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex(images['normal']).outputs[0], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
        for o in objs:
            o.data.materials.clear()
            o.data.materials.append(final)
        for m in mats.values():
            bpy.data.materials.remove(m)
        self.material = final
