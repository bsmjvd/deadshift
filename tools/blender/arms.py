"""First-person forearms built from the CC0 MakeHuman system assets.

The male_generic proxy's right forearm and hand are cut out (young caucasian male skin),
dressed in a generated canvas jacket sleeve, decimated, and baked onto one 1024 atlas. A small code rig (forearm,
hand, three bones per digit, found from the mesh's own geometry) poses each copy: the
hand is placed on a grip frame, the forearm turns toward the elbow, and every digit
curls until it touches the gun (BVH contact), so fingers wrap the grip without clipping.
The left arm is the mirror image. Only Blender's OBJ importer reads the downloads.
"""
import bpy, bmesh, heapq, math, shutil, zipfile
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

MEMBERS = {
    'body': 'proxymeshes/male_generic/male_generic.obj',
    'skin': 'skins/young_caucasian_male/young_lightskinned_male_diffuse.png',
}
ARM_TRIS = 2000       # per arm: gloved hand (digits kept near full resolution) + wrist + sleeve
ATLAS = 1024
FOREARM = .24         # metres of forearm kept behind the wrist (stops before the elbow)
SLEEVE_START = .022   # sleeve cuff begins just behind the wrist (covers the glove wrist end)
CUFF_LEN = .020       # ribbed cuff band length
SLEEVE_BINS = 14
SKIN_CUT = SLEEVE_START + .012   # skin hidden inside the cuff is dropped before decimation


def extract(zip_path, dest):
    """Copy only the five named members out of the pinned zip, flattened to their base names."""
    dest.mkdir(parents=True, exist_ok=True)
    out = {}
    with zipfile.ZipFile(zip_path) as z:
        for key, member in MEMBERS.items():
            path = dest / Path(member).name
            info = z.getinfo(member)
            if not path.exists() or path.stat().st_size != info.file_size:
                with z.open(info) as src, open(path, 'wb') as dst:
                    shutil.copyfileobj(src, dst)
            out[key] = path
    return out


def import_obj(path):
    before = set(bpy.data.objects)
    bpy.ops.wm.obj_import(filepath=str(path))
    obj = [o for o in bpy.data.objects if o not in before][0]
    obj.data.transform(Matrix.Scale(.1, 4) @ obj.matrix_world)   # MakeHuman decimetres -> metres
    obj.matrix_world = Matrix()
    return obj


def dijkstra(bm, seeds):
    dist = {v: math.inf for v in bm.verts}
    heap = []
    for v in seeds:
        dist[v] = 0
        heapq.heappush(heap, (0, v.index, v))
    while heap:
        d, _, v = heapq.heappop(heap)
        if d > dist[v]:
            continue
        for e in v.link_edges:
            o = e.other_vert(v)
            nd = d + e.calc_length()
            if nd < dist[o]:
                dist[o] = nd
                heapq.heappush(heap, (nd, o.index, o))
    return dist


def components(verts):
    """Connected pieces of a vertex subset (edges inside the subset only)."""
    left, comps = set(verts), []
    while left:
        start = left.pop()
        comp, stack = [start], [start]
        while stack:
            v = stack.pop()
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in left:
                    left.remove(o)
                    comp.append(o)
                    stack.append(o)
        comps.append(comp)
    return comps


def centroid(points):
    points = list(points)
    return sum(points, Vector()) / len(points)


def principal(points):
    """Dominant direction of a point cloud (power iteration on the covariance)."""
    c = centroid(points)
    cov = [[0.0] * 3 for _ in range(3)]
    for p in points:
        d = p - c
        for i in range(3):
            for j in range(3):
                cov[i][j] += d[i] * d[j]
    m = Matrix(cov)
    v = Vector((1, .3, .2))
    for _ in range(60):
        v = (m @ v).normalized()
    return v


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Rest:
    """The rest arm in hand space: X radial (thumb side), Y toward the fingers, Z out of the palm."""

    def __init__(self, files):
        self.files = files
        body = import_obj(files['body'])
        bm = bmesh.new()
        bm.from_mesh(body.data)
        # Right arm of the A-posed proxy: x < -0.28 above the hips, connected to the farthest vertex.
        far = min(bm.verts, key=lambda v: v.co.x)
        arm = [c for c in components([v for v in bm.verts if v.co.x < -.28 and v.co.z > 0]) if far in c][0]
        bmesh.ops.delete(bm, geom=list(set(bm.verts) - set(arm)), context='VERTS')
        bm.verts.ensure_lookup_table()
        seeds = [v for v in bm.verts if v.is_boundary]
        d = dijkstra(bm, seeds)
        top = max(d.values())
        # Thumb splits from the hand first, then the four fingers part at the web.
        t_thumb = t_web = None
        thumb_set = set()
        t = top - .25
        while t < top:
            comps = [c for c in components([v for v in bm.verts if d[v] >= t and v not in thumb_set]) if len(c) > 6]
            if t_thumb is None and len(comps) >= 2:
                t_thumb = t
                thumb = min(comps, key=len)
                thumb_set = set(thumb)
                comps = [c for c in comps if c is not thumb]
            if t_thumb is not None and len(comps) >= 4:
                t_web, fingers = t, comps
                break
            t += .0015
        assert t_thumb and t_web and len(fingers) == 4, 'could not find the digits'
        base = lambda comp, t0: centroid(v.co for v in comp if d[v] < t0 + .004)
        tip = lambda comp: max(comp, key=lambda v: d[v]).co.copy()
        bases = [base(c, t_web) for c in fingers]
        thumb_base = base(thumb, t_thumb)
        order = sorted(range(4), key=lambda i: (bases[i] - thumb_base).length)
        index = order[0]
        order = sorted(range(4), key=lambda i: (bases[i] - bases[index]).length)  # index, middle, ring, pinky
        fingers = [fingers[i] for i in order]
        bases = [bases[i] for i in order]
        # Wrist: the narrowest ring between forearm and hand.
        rings = []
        t = top - .27
        while t < t_thumb - .01:
            ring = [v.co for v in bm.verts if abs(d[v] - t) < .003]
            if len(ring) > 5:
                c = centroid(ring)
                rings.append((sum((p - c).length for p in ring) / len(ring), t, c))
            t += .004
        _, t_wrist, wrist = min(rings)
        fore = [v.co for v in bm.verts if t_wrist - .2 < d[v] < t_wrist - .03]
        axis = principal(fore)
        if axis.dot(wrist - centroid(fore)) < 0:
            axis = -axis
        # Hand frame.
        y = (bases[1] - wrist).normalized()
        radial = bases[0] - bases[3]
        z = radial.cross(y).normalized()
        x = y.cross(z)
        thumb_set = set(thumb)
        palm = [v.co for v in bm.verts if t_wrist + .015 < d[v] < t_web and v not in thumb_set]
        origin = centroid(palm)
        basis = Matrix((x, y, z)).to_4x4()          # rows: world -> hand rotation
        to_hand = basis @ Matrix.Translation(-origin)
        self.to_hand = to_hand
        H = lambda p: to_hand @ p
        R = lambda v: (basis.to_3x3() @ v).normalized()
        # Digits: joints along each digit's principal axis.
        self.chains = []
        for comp, b in zip(fingers, bases):
            a = principal([v.co for v in comp])
            if a.dot(tip(comp) - b) < 0:
                a = -a
            # The web lies along the proximal phalanx; the knuckle sits ~30% of the visible length behind it.
            v = (tip(comp) - b).dot(a)
            joints = [b - a * .30 * v, b + a * .36 * v, b + a * .68 * v, b + a * v]
            self.chains.append(dict(joints=[H(j) for j in joints], axis=R(a), verts=set(comp),
                                    radius=[.0095, .0085, .0075]))
        a = principal([v.co for v in thumb])
        if a.dot(tip(thumb) - thumb_base) < 0:
            a = -a
        Lt = (tip(thumb) - thumb_base).dot(a)
        # The split-off thumb is its two phalanges; the metacarpal joint sits back in the thenar pad.
        joints = [thumb_base - a * .45 * Lt, thumb_base + a * .12 * Lt, thumb_base + a * .58 * Lt, thumb_base + a * Lt]
        self.chains.append(dict(joints=[H(j) for j in joints], axis=R(a), verts=set(thumb),
                                radius=[.012, .011, .009], thumb=True))
        self.wrist = H(wrist)
        self.fore_axis = R(axis)                   # points from elbow to hand
        # Labels per full-resolution vertex, transferred to the decimated mesh by nearest neighbour.
        label = {}
        for i, ch in enumerate(self.chains):
            for v in ch['verts']:
                label[v] = i
        bm.verts.ensure_lookup_table()
        self.kd = KDTree(len(bm.verts))
        self.labels = []
        for i, v in enumerate(bm.verts):
            self.kd.insert(H(v.co), i)
            self.labels.append(label.get(v, -1))
        self.kd.balance()
        print('ARMS rest: wrist->tip %.3f m, thumb tip x %.3f (positive = right hand), web-wrist %.3f'
              % ((tip(fingers[1]) - wrist).length, self.chains[4]['joints'][3].x, t_web - t_wrist))
        # Cut the forearm FOREARM metres behind the wrist; the sleeve stops SLEEVE_END behind it.
        cut_co, cut_no = wrist - axis * FOREARM, axis
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5,
                               plane_co=cut_co, plane_no=cut_no, clear_inner=True)
        suit = self.sleeve(bm, wrist, axis)
        bm.to_mesh(body.data)
        bm.free()
        self.obj = self.dress(body, suit)

    def sleeve(self, bm, wrist, axis):
        """A field-jacket sleeve lofted round the forearm: sections taken from the real skin,
        a taper from the ribbed cuff toward the elbow, and shallow cloth folds."""
        u = axis.cross(Vector((0, 0, 1))).normalized()
        w = axis.cross(u)
        bins = SLEEVE_BINS
        cuff = [-(SLEEVE_START + CUFF_LEN * k / 3) for k in range(4)]
        main = [-(SLEEVE_START + CUFF_LEN + .026 * (k + 1))
                for k in range(int((FOREARM - SLEEVE_START - CUFF_LEN) / .026))]
        stations = cuff + main
        rings, last = [], None
        for si, s in enumerate(stations):
            p = wrist + axis * s
            sums, counts = [0.0] * bins, [0] * bins
            for v in bm.verts:
                q = v.co - p
                if abs(q.dot(axis)) < .008:
                    rel = q - axis * q.dot(axis)
                    r = rel.length
                    if .008 < r < .085:
                        a = math.atan2(rel.dot(w), rel.dot(u)) % (2 * math.pi)
                        k = int(a / (2 * math.pi) * bins) % bins
                        sums[k] += r
                        counts[k] += 1
            radius = [sums[k] / counts[k] if counts[k] else 0.0 for k in range(bins)]
            for k in range(bins):
                if not radius[k]:
                    radius[k] = next((radius[(k + d) % bins] for d in range(1, bins)
                                      if radius[(k + d) % bins]), .03)
            for _ in range(2):
                radius = [(radius[(k - 1) % bins] + 2 * radius[k] + radius[(k + 1) % bins]) / 4 for k in range(bins)]
            radius = [max(.017, min(.052, r)) for r in radius]
            if last is not None:
                radius = [.72 * r + .28 * prev for r, prev in zip(radius, last)]
            last = radius
            ring = []
            for k in range(bins):
                a = (k + .5) / bins * 2 * math.pi
                if si < 4:
                    extra = (.0025, .0048, .0060, .0048)[si] + .0004 * math.cos(a * bins)
                else:
                    t = (si - 4) / max(1, len(stations) - 5)
                    extra = (.0065 + .0025 * t
                             + .0012 * math.sin(3 * a + s * 34) + .0008 * math.sin(5 * a - s * 47 + si * .8))
                ring.append(p + (u * math.cos(a) + w * math.sin(a)) * (radius[k] + extra))
            rings.append(ring)
        mesh = bpy.data.meshes.new('sleeve')
        verts = [c for ring in rings for c in ring]
        faces = []
        for r in range(len(rings) - 1):
            for k in range(bins):
                a, b = r * bins + k, r * bins + (k + 1) % bins
                faces.append((a, b, b + bins, a + bins))
        mesh.from_pydata(verts, [], faces)
        uv = mesh.uv_layers.new(name='orig')
        for poly in mesh.polygons:
            for li, vi in zip(poly.loop_indices, poly.vertices):
                r, k = divmod(vi, bins)
                # Seam-free wrap: the last column maps past 1 so islands stay contiguous.
                kk = k if not (k == 0 and any(divmod(x, bins)[1] == bins - 1 for x in poly.vertices)) else bins
                uv.data[li].uv = (kk / bins, -stations[r] * 4)
        obj = bpy.data.objects.new('sleeve', mesh)
        bpy.context.collection.objects.link(obj)
        return obj
    def dress(self, body, suit):  # suit: the generated sleeve
        """Join skin and sleeve, decimate, and bake both onto one atlas with packed islands."""
        files = self.files
        def textured(name, image, normal=None):
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            nt = m.node_tree
            bsdf = nt.nodes['Principled BSDF']
            uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'orig'
            tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(str(image))
            nt.links.new(uv.outputs[0], tex.inputs[0])
            nt.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
            emit = nt.nodes.new('ShaderNodeEmission')
            nt.links.new(tex.outputs[0], emit.inputs[0])
            if normal:
                nimg = bpy.data.images.load(str(normal)); nimg.colorspace_settings.name = 'Non-Color'
                ntex = nt.nodes.new('ShaderNodeTexImage'); ntex.image = nimg
                nt.links.new(uv.outputs[0], ntex.inputs[0])
                nm = nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'orig'
                nt.links.new(ntex.outputs[0], nm.inputs['Color'])
                nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
            return m

        def fabric():
            """Worn olive field-jacket sleeve: twill weave, subtle creases and a darker ribbed cuff."""
            m = bpy.data.materials.new('sleeve_src')
            m.use_nodes = True
            nt = m.node_tree
            N, L = nt.nodes, nt.links
            bsdf = N['Principled BSDF']
            uvn = N.new('ShaderNodeUVMap'); uvn.uv_map = 'orig'
            uvs = N.new('ShaderNodeSeparateXYZ'); L.new(uvn.outputs[0], uvs.inputs[0])
            def op(kind, a, b):
                x = N.new('ShaderNodeMath'); x.operation = kind
                for s, v in zip(x.inputs, (a, b)):
                    if isinstance(v, (int, float)): s.default_value = v
                    else: L.new(v, s)
                return x.outputs[0]
            def mr(sock, a, b):
                r = N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
                r.interpolation_type = 'SMOOTHSTEP'; L.new(sock, r.inputs['Value'])
                return r.outputs[0]
            def mix(fac, a, b, blend='MIX'):
                x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = blend
                if isinstance(fac, (int, float)): x.inputs['Factor'].default_value = fac
                else: L.new(fac, x.inputs['Factor'])
                for s, v in ((x.inputs[6], a), (x.inputs[7], b)):
                    if isinstance(v, tuple): s.default_value = (*v, 1)
                    elif isinstance(v, (int, float)): s.default_value = v
                    else: L.new(v, s)
                return x.outputs[2]
            def noise(scale, detail, stretch=(1, 1, 1)):
                mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
                L.new(uvn.outputs[0], mp.inputs[0])
                n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale
                n.inputs['Detail'].default_value = detail
                L.new(mp.outputs[0], n.inputs[0])
                return n.outputs['Fac']
            def ramp(fac, a, b, lo=.3, hi=.7):
                r = N.new('ShaderNodeValToRGB')
                r.color_ramp.elements[0].position = lo; r.color_ramp.elements[0].color = (*a, 1)
                r.color_ramp.elements[1].position = hi; r.color_ramp.elements[1].color = (*b, 1)
                L.new(fac, r.inputs[0])
                return r.outputs[0]
            cuff = op('SUBTRACT', 1, mr(uvs.outputs[1], .19, .23))            # ribbed cuff band
            weave = N.new('ShaderNodeTexWave'); weave.wave_type = 'BANDS'; weave.bands_direction = 'DIAGONAL'
            weave.inputs['Scale'].default_value = 520
            L.new(uvn.outputs[0], weave.inputs[0])
            crease = noise(17, 2, (.6, 3, 1))
            base = ramp(noise(8, 4, (1, 2, 1)), (.042, .047, .036), (.095, .1, .078))
            cloth = mix(.22, base, ramp(weave.outputs['Fac'], (.72, .72, .72), (1, 1, 1), .2, .8), 'MULTIPLY')
            cloth = mix(op('MULTIPLY', mr(crease, .5, .78), .45), cloth, (.032, .035, .028))
            ribs = N.new('ShaderNodeTexWave'); ribs.wave_type = 'BANDS'; ribs.bands_direction = 'X'
            ribs.inputs['Scale'].default_value = 48
            L.new(uvn.outputs[0], ribs.inputs[0])
            ribcol = mix(.45, (.018, .02, .016), ramp(ribs.outputs['Fac'], (.012, .013, .011), (.04, .042, .034), .15, .85))
            col = mix(cuff, cloth, ribcol)
            L.new(col, bsdf.inputs['Base Color'])
            emit = N.new('ShaderNodeEmission'); L.new(col, emit.inputs[0])
            height = op('ADD', op('MULTIPLY', weave.outputs['Fac'], .07),
                        op('ADD', op('MULTIPLY', crease, .32),
                           op('MULTIPLY', op('MULTIPLY', ribs.outputs['Fac'], cuff), 1.5)))
            bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .45
            bump.inputs['Distance'].default_value = .0006
            L.new(height, bump.inputs['Height'])
            L.new(bump.outputs[0], bsdf.inputs['Normal'])
            return m

        def glove():
            """Tactical glove: dark synthetic shell with a fine weave, a darker grippy palm, a moulded
            rubber knuckle guard over the back of the hand and an elastic wrist band. Shader works in
            hand space (Object coordinates: +Y toward the fingers, +Z out of the palm)."""
            m = bpy.data.materials.new('glove_src')
            m.use_nodes = True
            nt = m.node_tree
            N, L = nt.nodes, nt.links
            bsdf = N['Principled BSDF']
            tc = N.new('ShaderNodeTexCoord')
            xyz = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], xyz.inputs[0])
            def mr(sock, a, b):
                r = N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
                r.interpolation_type = 'SMOOTHSTEP'; L.new(sock, r.inputs['Value'])
                return r.outputs[0]
            def op(kind, a, b):
                x = N.new('ShaderNodeMath'); x.operation = kind
                for s, v in zip(x.inputs, (a, b)):
                    if isinstance(v, (int, float)): s.default_value = v
                    else: L.new(v, s)
                return x.outputs[0]
            def noise(scale, detail=3):
                n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
                L.new(tc.outputs['Object'], n.inputs[0])
                return n.outputs['Fac']
            def mix(fac, a, b):
                x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'
                L.new(fac, x.inputs['Factor'])
                for s, v in ((x.inputs[6], a), (x.inputs[7], b)):
                    if isinstance(v, tuple): s.default_value = (*v, 1)
                    else: L.new(v, s)
                return x.outputs[2]
            X, Y, Z = xyz.outputs[0], xyz.outputs[1], xyz.outputs[2]
            palm = mr(Z, -.002, .006)                                   # 1 on the palm side
            knuckle = op('MULTIPLY', op('MULTIPLY', mr(Y, .008, .02), op('SUBTRACT', 1, mr(Y, .05, .062))),
                         op('SUBTRACT', 1, mr(Z, -.012, -.004)))       # band over the knuckles, back of hand
            knuckle = op('MULTIPLY', knuckle, op('SUBTRACT', 1, mr(op('ABSOLUTE', X, 0), .045, .055)))
            cuff = op('MULTIPLY', mr(Y, -.084, -.07), op('SUBTRACT', 1, mr(Y, -.06, -.045)))   # wrist strap
            weave = N.new('ShaderNodeTexWave'); weave.wave_type = 'BANDS'; weave.bands_direction = 'DIAGONAL'
            weave.inputs['Scale'].default_value = 900; L.new(tc.outputs['Object'], weave.inputs[0])
            ridges = N.new('ShaderNodeTexWave'); ridges.wave_type = 'BANDS'; ridges.bands_direction = 'Y'
            ridges.inputs['Scale'].default_value = 40; L.new(tc.outputs['Object'], ridges.inputs[0])
            shell = mix(noise(60), (.036, .039, .041), (.066, .071, .07))
            col = mix(palm, shell, mix(noise(200), (.076, .071, .062), (.116, .109, .096)))
            col = mix(knuckle, col, (.011, .013, .017))
            col = mix(cuff, col, (.009, .01, .011))
            col = mix(op('MULTIPLY', mr(noise(25), .55, .8), .5), col, (.09, .085, .075))   # scuffs
            L.new(col, bsdf.inputs['Base Color'])
            emit = N.new('ShaderNodeEmission'); L.new(col, emit.inputs[0])
            height = op('ADD', op('MULTIPLY', knuckle, op('ADD', 4.0, op('MULTIPLY', ridges.outputs['Fac'], .3))),
                        op('ADD', op('MULTIPLY', weave.outputs['Fac'], .05), op('MULTIPLY', noise(400), op('MULTIPLY', palm, .25))))
            bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .75
            bump.inputs['Distance'].default_value = .0012
            L.new(height, bump.inputs['Height']); L.new(bump.outputs[0], bsdf.inputs['Normal'])
            return m

        for obj, mat in ((body, glove()), (suit, fabric())):
            obj.data.uv_layers[0].name = 'orig'
            obj.data.materials.clear()
            obj.data.materials.append(mat)
            for p in obj.data.polygons:
                p.use_smooth = True
        body.data.transform(self.to_hand)
        suit.data.transform(self.to_hand)
        # Skin hidden inside the sleeve is dropped; the cuff's inner lip covers the edge.
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.co - self.wrist).dot(self.fore_axis) < -SKIN_CUT],
                         context='VERTS')
        bm.to_mesh(body.data)
        bm.free()
        # The glove: the hand surface pushed out ~1.6 mm along its normals, so it follows every finger.
        body.data.update()
        for v in body.data.vertices:
            v.co += v.normal * .0016
        # Decimate the wrist and palm; digits (labelled from the full-resolution mesh) keep their loops.
        # In Blender's collapse decimator a higher vertex-group weight is collapsed first, so the digits
        # are weighted 0 (preserved) and the palm/wrist absorb the reduction.
        group = body.vertex_groups.new(name='detail')
        digit_verts = 0
        for v in body.data.vertices:
            _, i, dist = self.kd.find(v.co)
            if dist < .008 and self.labels[i] >= 0:
                digit_verts += 1
                group.add([v.index], .01, 'REPLACE')   # near-zero weight: only lightly touched if needed
                continue
            s = (v.co - self.wrist).dot(self.fore_axis)
            w = .55 + .45 * smooth(0, -.03, s)
            for ch in self.chains:
                j0, j3 = ch['joints'][0], ch['joints'][3]
                a = j3 - j0
                if (v.co - (j0 + a * max(0, min(1, (v.co - j0).dot(a) / a.length_squared)))).length < .012:
                    w = min(w, .2)
                    break
            group.add([v.index], w, 'REPLACE')
        before = len([1 for _ in body.data.polygons]) and sum(len(p.vertices) - 2 for p in body.data.polygons)
        sleeve_tris = sum(len(p.vertices) - 2 for p in suit.data.polygons)
        dec = body.modifiers.new('dec', 'DECIMATE')
        dec.ratio = min(1, (ARM_TRIS - sleeve_tris) / before)
        dec.vertex_group = 'detail'
        dec.vertex_group_factor = 60
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier='dec')
        kept = sum(1 for v in body.data.vertices
                   if (lambda f: f[2] < .008 and self.labels[f[1]] >= 0)(self.kd.find(v.co)))
        bpy.ops.object.select_all(action='DESELECT')
        body.select_set(True); suit.select_set(True)
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.join()
        obj = body
        obj.name = 'arm_rest'
        obj.data.calc_loop_triangles()
        print('ARMS skin', before, '-> total', len(obj.data.loop_triangles), 'triangles per arm (sleeve', sleeve_tris,
              ', digits', digit_verts, '->', kept, ')')
        # Atlas UVs: copy the source UVs and repack the islands into one square.
        uv = obj.data.uv_layers.new(name='atlas')
        obj.data.uv_layers.active = uv
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(margin=.004, rotate=True)
        bpy.ops.object.mode_set(mode='OBJECT')
        color = bpy.data.images.new('arms_color', ATLAS, ATLAS)
        normal = bpy.data.images.new('arms_normal', ATLAS, ATLAS, is_data=True)
        normal.colorspace_settings.name = 'Non-Color'
        scene = bpy.context.scene
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 4
        scene.cycles.device = 'CPU'
        bake = scene.render.bake
        bake.margin = 6
        bake.use_clear = True
        for image, kind in ((color, 'EMIT'), (normal, 'NORMAL')):
            for mat in obj.data.materials:
                nt = mat.node_tree
                node = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage')
                node.name = 'bake'
                node.image = image
                nt.nodes.active = node
                out = nt.nodes['Material Output']
                emit = next(n for n in nt.nodes if n.type == 'EMISSION')
                bsdf = nt.nodes['Principled BSDF']
                nt.links.new((emit if kind == 'EMIT' else bsdf).outputs[0], out.inputs['Surface'])
            bpy.ops.object.select_all(action='DESELECT')
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.bake(type=kind, normal_space='TANGENT', uv_layer='atlas')
            bake.use_clear = False
        color.pack(); normal.pack()
        color.file_format = 'JPEG'; normal.file_format = 'JPEG'
        # Final material: one atlas, skin and cloth share it.
        mat = bpy.data.materials.new('arms')
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = .62
        bsdf.inputs['Metallic'].default_value = 0
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = color
        nt.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
        ntex = nt.nodes.new('ShaderNodeTexImage'); ntex.image = normal
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(ntex.outputs[0], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], bsdf.inputs['Normal'])
        cloth = set()
        for p in obj.data.polygons:
            if p.material_index == 1:
                cloth.update(p.vertices)
        self.cloth = [i in cloth for i in range(len(obj.data.vertices))]
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        obj.data.uv_layers.remove(obj.data.uv_layers['orig'])
        obj.vertex_groups.clear()
        obj.hide_render = True
        obj.hide_set(True)
        self.material = mat
        # Bone weights per decimated vertex.
        self.weights = []
        sleeve_start = len(obj.data.vertices)
        for v in obj.data.vertices:
            co = v.co
            if self.cloth[v.index]:
                self.weights.append({'fore': 1})
                continue
            _, i, dist = self.kd.find(co)
            lab = self.labels[i] if dist < .006 else -1
            s = (co - self.wrist).dot(self.fore_axis)
            w = {}
            hand = smooth(-.018, .012, s)
            if lab >= 0:
                w = self.digit_weights(lab, co)
            else:
                # Palm near a knuckle bends a little with its finger.
                w = {'hand': hand, 'fore': 1 - hand}
                for k, ch in enumerate(self.chains[:4]):
                    j0, j1 = ch['joints'][0], ch['joints'][1]
                    a = (j1 - j0).normalized()
                    t = (co - j0).dot(a)
                    lateral = ((co - j0) - a * t).length
                    if lateral < .013 and -.012 < t < .01:
                        f = smooth(-.012, .01, t) * .6
                        w = {'hand': hand * (1 - f), 'fore': 1 - hand, (k, 0): hand * f}
            self.weights.append(w)
        self.obj = obj
        return obj

    def digit_weights(self, lab, co):
        ch = self.chains[lab]
        j = ch['joints']
        segs = [(j[k + 1] - j[k]).length for k in range(3)]
        a = (j[3] - j[0]).normalized()
        t = (co - j[0]).dot(a)
        b1, b2 = segs[0], segs[0] + segs[1]
        bw = .25
        w0 = 1 - smooth(b1 - segs[0] * bw, b1 + segs[1] * bw, t)
        w2 = smooth(b2 - segs[1] * bw, b2 + segs[2] * bw, t)
        w1 = 1 - w0 - w2
        base = smooth(-.006, .012, t) if not ch.get('thumb') else smooth(-.004, .02, t)
        return {'hand': (1 - base), (lab, 0): w0 * base, (lab, 1): max(0, w1) * base, (lab, 2): w2 * base}


def rot_about(p, axis, angle):
    return Matrix.Translation(p) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-p)


class Arm:
    """One side's rest arm. side 'R' uses the rest mesh, 'L' its mirror image."""

    def __init__(self, rest, side):
        self.rest, self.side = rest, side
        mirror = Matrix.Scale(-1, 4, (1, 0, 0)) if side == 'L' else Matrix()
        self.mirror = mirror
        mesh = rest.obj.data
        self.co = [mirror @ v.co for v in mesh.vertices]
        self.faces = [list(p.vertices)[::-1] if side == 'L' else list(p.vertices) for p in mesh.polygons]
        self.uv = [[mesh.uv_layers['atlas'].data[li].uv.copy() for li in p.loop_indices] for p in mesh.polygons]
        if side == 'L':
            self.uv = [u[::-1] for u in self.uv]
        self.cloth = rest.cloth
        m3 = mirror.to_3x3()
        self.chains = []
        for ch in rest.chains:
            joints = [mirror @ p for p in ch['joints']]
            self.chains.append(dict(ch, joints=joints))
        self.wrist = mirror @ rest.wrist
        # Palm skin samples (volar side between wrist crease and knuckles) for seating the hand.
        self.palm = [self.co[i] for i, v in enumerate(mesh.vertices)
                     if not rest.cloth[i] and -.045 < v.co.y < .035 and v.co.z > .004 and abs(v.co.x) < .04][::3]
        self.fore_axis = m3 @ rest.fore_axis
        # Flexion hinge per digit: curl toward the palm (+Z). Mirroring flips the cross product, so recompute.
        z = Vector((0, 0, 1))
        for ch in self.chains:
            a = (ch['joints'][3] - ch['joints'][0]).normalized()
            if ch.get('thumb'):
                ulnar = Vector((-1 if side == 'R' else 1, 0, 0))
                curl = (ulnar * .75 + z * .65).normalized()
            else:
                curl = z
            ch['hinge'] = a.cross(curl).normalized()

    def adduction(self, i):
        """Angle (about the palm normal) that turns finger i parallel to the middle finger."""
        if i > 3 or i == 1:
            return 0
        z = Vector((0, 0, 1))
        a = self.chains[i]['joints'][3] - self.chains[i]['joints'][0]
        m = self.chains[1]['joints'][3] - self.chains[1]['joints'][0]
        a.z = m.z = 0
        ang = a.angle(m)
        return ang if a.cross(m).dot(z) > 0 else -ang

    def fk(self, angles, fore):
        """Bone matrices in hand space. angles[digit] = [a0, a1, a2] radians, fore = forearm matrix."""
        mats = {'hand': Matrix(), 'fore': fore}
        for i, ch in enumerate(self.chains):
            m = Matrix()
            spread = angles[i][3] if len(angles[i]) > 3 else 0
            if i == 4 and self.side == 'L':
                spread = -spread          # mirrored thumb closes toward the fingers the other way
            spread += self.adduction(i) * .85
            if spread:
                m = rot_about(ch['joints'][0], Vector((0, 0, 1)), spread)
            for k in range(3):
                m = m @ rot_about(ch['joints'][k], ch['hinge'], angles[i][k])
                mats[(i, k)] = m
        return mats

    def samples(self, mats, digit, seg):
        ch = self.chains[digit]
        a, b = ch['joints'][seg], ch['joints'][seg + 1]
        m = mats[(digit, seg)]
        return [(m @ a.lerp(b, f), ch['radius'][seg]) for f in (.45, .75, 1.0)]

    def pose(self, name, place, bvh, elbow=None, ratios=None, preset=None, limit=None, solve=range(5), seat=True, gap=.002, pushout=(), fit=None):
        """place: hand space -> gun space. bvh: the gun's collision tree in gun space.
        elbow: gun-space direction from the wrist toward the elbow. preset: {digit: [a0,a1,a2(,spread)]}
        start angles in degrees; digits listed in solve then curl until they touch the gun."""
        preset = preset or {}
        angles = [[math.radians(x) for x in preset.get(i, [8, 10, 8])] for i in range(5)]
        fore = Matrix()
        if elbow is not None:
            want = (place.to_3x3().inverted() @ Vector(elbow)).normalized()
            q = (-self.fore_axis).rotation_difference(want)
            fore = rot_about(self.wrist, q.axis, q.angle) if q.angle > 1e-4 else Matrix()
        ratios = ratios or [1, 1.15, .8]
        maxes = [math.radians(x) for x in (limit or (88, 105, 80))]
        base = [a[:] for a in angles]
        for i in range(5):
            for k in range(3):
                base[i][k] = max(0, min(maxes[k] if i < 4 else math.radians(70), base[i][k]))

        def seated(place):
            # Slide the hand along its palm normal until the palm meets the gun.
            n = place.to_3x3() @ Vector((0, 0, 1))
            for step in range(160):
                moved = Matrix.Translation(n * .001) @ place
                for p in self.palm:
                    q = moved @ p
                    loc, nor, _, dist = bvh.find_nearest(q)
                    if loc is not None and (dist < gap or (q - loc).dot(nor) < 0):
                        return place
                place = moved
            return place

        def hits_at(place, mats, digit, seg):
            for p, r in self.samples(mats, digit, seg):
                q = place @ p
                loc, nor, _, dist = bvh.find_nearest(q)
                if loc is not None and (dist < r * .6 or (q - loc).dot(nor) < 0):
                    return True
            return False

        def fitted(place):
            """Authored pose clamped to joint limits (no hyperextension); each digit opens only as far as it
            must to stop cutting into the gun. Returns the pose and how much it had to open."""
            ang = [a[:] for a in base]
            opened = 0
            for digit in pushout:
                for _ in range(36):
                    if not any(hits_at(place, self.fk(ang, fore), digit, k) for k in range(3)):
                        break
                    ang[digit][:3] = [max(0, a - math.radians(2.5)) for a in ang[digit][:3]]
                    opened += 1
            return ang, opened

        if bvh is not None and seat:
            # Try the hand at a few offsets (`fit`, gun space) and keep the one where the authored
            # grip needs the least opening, i.e. the fingers actually wrap the part.
            best = None
            for off in (fit or [(0, 0, 0)]):
                p = seated(Matrix.Translation(Vector(off)) @ place)
                ang, opened = fitted(p) if pushout else (base, 0)
                # Reward contact: curled fingers must close on the part, not on air in front of it.
                mats = self.fk(ang, fore)
                gap_mm = 0
                for digit in (1, 2, 3):
                    for seg in (1, 2):
                        for q, r in self.samples(mats, digit, seg):
                            loc, nor, _, dist = bvh.find_nearest(p @ q)
                            gap_mm += max(0, dist - r) * 1000 if loc is not None else 50
                opened += gap_mm / 6
                if best is None or opened < best[2]:
                    best = (p, ang, opened)
            place, angles, opened = best
            self.placed = place
            print('FIT', name, 'opened', opened)
        else:
            angles = [a[:] for a in base]

        def hits(mats, digit, seg):
            return hits_at(place, mats, digit, seg)
        for digit in solve:
            active = [0, 1, 2]
            step = math.radians(2.5)
            # Segments that start inside the gun (e.g. under a trigger guard) may curl until they come free.
            ignore = {k for k in range(3) if hits(self.fk(angles, fore), digit, k)}
            for _ in range(80):
                if not active:
                    break
                trial = [a[:] for a in angles]
                for k in active:
                    trial[digit][k] = min(maxes[k], trial[digit][k] + step * ratios[k])
                mats = self.fk(trial, fore)
                blocked = [k for k in range(3) if hits(mats, digit, k)]
                ignore &= set(blocked)
                blocked = [k for k in blocked if k not in ignore]
                if blocked:
                    first = min(blocked)
                    # This segment touched: freeze its joint and the ones before it.
                    active = [k for k in active if k > first]
                    continue
                if trial == angles:
                    break
                angles = trial
        mats = self.fk(angles, fore)
        verts = []
        rest = self.rest
        for i, co in enumerate(self.co):
            w = rest.weights[i]
            if self.cloth[i]:
                m = mats['fore']
                verts.append(place @ (m @ co))
                continue
            acc = Vector()
            total = 0
            for key, weight in w.items():
                if weight <= 0:
                    continue
                acc += (mats[key] @ co) * weight
                total += weight
            verts.append(place @ (acc / total if total else co))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], self.faces)
        uv = mesh.uv_layers.new(name='UVMap')
        for poly, uvs in zip(mesh.polygons, self.uv):
            for li, u in zip(poly.loop_indices, uvs):
                uv.data[li].uv = u
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.materials.append(rest.material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        print('POSE', name, ' '.join('%d/%d/%d' % tuple(round(math.degrees(a)) for a in ang[:3]) for ang in angles))
        return obj


def frame(origin, fingers, palm):
    """Hand space -> gun space: palm centre at origin, fingers along `fingers`, palm normal along `palm`."""
    y = Vector(fingers).normalized()
    z = Vector(palm)
    z = (z - y * z.dot(y)).normalized()
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(origin)
    return m


def gun_bvh(objects):
    """Collision tree of a gun's meshes in gun (root) space."""
    bm = bmesh.new()
    for obj in objects:
        tmp = bmesh.new()
        tmp.from_mesh(obj.data)
        tmp.transform(obj.matrix_world)
        mesh = bpy.data.meshes.new('tmp')
        tmp.to_mesh(mesh)
        bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)
        tmp.free()
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree
