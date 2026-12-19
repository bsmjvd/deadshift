"""Build Deadshift's five realistic infected from CC0 MakeHuman data and retargeted CC0 / CMU motion.

Inputs live in the --realistic cache dir that tools/assets.mjs fills from tools/realistic-sources.json. They are
treated as untrusted data: meshes, GLBs and BVHs go through Blender's own importers; .proxy/.mhclo/.target/.json/.mhmat
files are only parsed as numbers and names. Nothing in them is executed.

Per archetype: the MakeHuman hm08 base mesh is shaped with MakeHuman targets, the male_generic proxy body, the eyes
and MakeHuman clothes are fitted to it through their vertex references, the game_engine rig (UE-style bone names,
renamed so no name ends in _<digits>) is fitted to the joint helpers and its weights are carried over to every proxy.
Wounds, mutations, tears and the paint are added, body and clothes are decimated to budget, and Cycles bakes one 1024
albedo and one 512 normal map. Clips come from Quaternius UAL1/UAL2 and CMU mocap, retargeted by world-space rotation
deltas from a direction-aligned reference pose. Death clips are ground-corrected frame by frame so corpses rest on
the ground. Exported nodes: `<Name>Rig` (armature, Skull bone at the cranium centre), `<Name>` and `<Name>_LOD1`,
clips `<Name>/<clip>`.
"""
import bpy, gzip, json, math, random, sys, zipfile
from pathlib import Path, PurePosixPath
import numpy as np
from mathutils import Vector, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree

FPS = 30
LOD_RATIO = .4
RENAME = {'spine_01': 'spine01', 'spine_02': 'spine02', 'spine_03': 'Chest', 'neck_01': 'neck', 'head': 'Head'}
M = 'macrodetails/'
# height: metres at species scale 1. targets: MakeHuman target -> weight. clothes: MakeHuman garments plus the
# generated gown. tint/bruise: linear skin grade. tear: share of cloth torn away. budget: body + clothes triangles.
ARCHETYPES = {
    'Walker': dict(height=1.79, seed=11, skin='old_caucasian_male', clothes=['male_casualsuit03', 'shoes02'],
                   targets={M + 'caucasian-male-young': 1, M + 'universal-male-young-averagemuscle-maxweight': .2},
                   tint=(.74, .8, .66), bruise=.45, hair=((.07, .055, .045), .9), tear=.16, budget=5700,
                   wounds=[('Chest', .055), ('neck', .035), ('lowerarm_l', .04), ('Head', .025), ('thigh_r', .04)]),
    'Runner': dict(height=1.88, seed=23, skin='young_caucasian_male', clothes=['male_casualsuit06', 'shoes04'],
                   targets={M + 'caucasian-male-young': 1, M + 'universal-male-young-minmuscle-minweight': 1,
                            M + 'height/male-young-averagemuscle-averageweight-maxheight': .5},
                   tint=(.8, .78, .7), bruise=.35, hair=((.1, .08, .06), .8), tear=.17, budget=5700,
                   wounds=[('spine02', .05), ('upperarm_r', .04), ('Head', .03), ('calf_l', .035)]),
    'Tank': dict(height=1.86, seed=37, skin='middleage_caucasian_male', clothes=['male_worksuit01', 'shoes02'],
                 targets={M + 'caucasian-male-young': 1, M + 'universal-male-young-maxmuscle-maxweight': 1,
                          'stomach/stomach-pregnant-incr': .55, 'neck/neck-double-incr': .6},
                 tint=(.68, .64, .7), bruise=.7, hair=((.05, .045, .04), .65), tear=.12, budget=5700,
                 wounds=[('spine01', .07), ('Chest', .05), ('upperarm_l', .05), ('Head', .03)]),
    'Spitter': dict(height=1.76, seed=41, skin='old_caucasian_male', clothes=['gown'],
                    targets={M + 'caucasian-male-old': 1, M + 'universal-male-old-minmuscle-minweight': .7,
                             'neck/neck-scale-horiz-incr': 1, 'neck/neck-scale-depth-incr': 1, 'neck/neck-double-incr': 1},
                    tint=(.78, .8, .6), bruise=.4, hair=((.36, .34, .3), .55), tear=.14, budget=5700, acid=True, hunch=24,
                    wounds=[('neck', .04), ('Chest', .045), ('lowerarm_r', .04), ('thigh_l', .04)]),
    'Boss': dict(height=2.1, seed=53, skin='old_caucasian_male', clothes=['male_casualsuit01:pants'],
                 targets={M + 'caucasian-male-young': .5, M + 'universal-male-young-maxmuscle-maxweight': .6,
                          M + 'universal-male-young-maxmuscle-averageweight': .4, 'torso/torso-vshape-incr': .6,
                          'torso/torso-scale-horiz-incr': .4,
                          M + 'height/male-young-maxmuscle-maxweight-maxheight': .6},
                 tint=(.74, .6, .58), bruise=.8, tear=.22, budget=11400, mutate=True,
                 wounds=[('Chest', .08), ('spine02', .06), ('upperarm_l', .06), ('Head', .04), ('thigh_l', .06)]),
}
# Game clip -> (source, clip, start s, end s or None, options).
CLIPS = {
    'idle': ('ual2', 'Zombie_Idle_Loop', 0, None, dict(loop=True)),
    'walk': ('ual2', 'Zombie_Walk_Fwd_Loop', 0, None, dict(loop=True)),
    'run': ('ual1', 'Jog_Fwd_Loop', 0, None, dict(loop=True)),
    'attack1': ('ual2', 'Zombie_Scratch', 0, None, dict()),
    'attack2': ('ual2', 'Zombie_Scratch', 0, None, dict(mirror=True, speed=.9)),
    'hit_front': ('ual1', 'Hit_Chest', 0, None, dict()),
    # A real stumble: arms flail, a step back, then the body pitches forward again.
    'stagger': ('cmu', '104_13', 2.25, 3.5, dict()),
    # Backward collapse, and a knee-buckle into a face-down fall: CMU 140_02 ("get up face down") played backwards,
    # slow at first and accelerating as the body drops.
    'death1': ('ual1', 'Death01', 0, None, dict(death=True, speed=1.25)),
    'death2': ('cmu', '140_02', .6, 5.0, dict(death=True, reverse=True, warp=1.7, speed=2.0, settle=.45)),
}
# Archetype overrides: different motion per silhouette.
CLIP_OVERRIDES = {
    'Walker': {'walk': ('cmu', '104_41', 1, None, dict(loop=True, cycle=(.9, 1.8)))},
    'Runner': {'run': ('ual1', 'Sprint_Loop', 0, None, dict(loop=True)),
               'death1': ('cmu', '90_18', .25, 2.4, dict(death=True, speed=1.15))},
    'Tank': {'walk': ('ual2', 'Zombie_Walk_Fwd_Loop', 0, None, dict(loop=True, speed=.85))},
    'Boss': {'walk': ('ual2', 'Zombie_Walk_Fwd_Loop', 0, None, dict(loop=True, speed=.8)),
             'attack2': ('ual2', 'Zombie_Scratch', 0, None, dict(mirror=True, speed=.75))},
    'Spitter': {'walk': ('cmu', '120_22', 1, None, dict(loop=True, cycle=(.9, 1.8)))},
}

UE_SIDE = ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'] + \
    [f'{f}_0{i}' for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)]
UAL2_MAP = {'pelvis': 'pelvis', 'spine_01': 'spine01', 'spine_02': 'spine02', 'spine_03': 'Chest',
            'neck_01': 'neck', 'Head': 'Head', **{f'{b}_{s}': f'{b}_{s}' for b in UE_SIDE for s in 'lr'}}
UAL1_MAP = {'DEF-hips': 'pelvis', 'DEF-spine.001': 'spine01', 'DEF-spine.002': 'spine02', 'DEF-spine.003': 'Chest',
            'DEF-neck': 'neck', 'DEF-head': 'Head'}
for s, S in (('l', 'L'), ('r', 'R')):
    UAL1_MAP.update({f'DEF-shoulder.{S}': f'clavicle_{s}', f'DEF-upper_arm.{S}': f'upperarm_{s}',
                     f'DEF-forearm.{S}': f'lowerarm_{s}', f'DEF-hand.{S}': f'hand_{s}', f'DEF-thigh.{S}': f'thigh_{s}',
                     f'DEF-shin.{S}': f'calf_{s}', f'DEF-foot.{S}': f'foot_{s}', f'DEF-toe.{S}': f'ball_{s}'})
    for i in (1, 2, 3):
        UAL1_MAP[f'DEF-thumb.0{i}.{S}'] = f'thumb_0{i}_{s}'
        for f in ('index', 'middle', 'ring', 'pinky'):
            UAL1_MAP[f'DEF-f_{f}.0{i}.{S}'] = f'{f}_0{i}_{s}'
CMU_MAP = {'Hips': 'pelvis', 'LowerBack': 'spine01', 'Spine': 'spine02', 'Spine1': 'Chest', 'Neck': 'neck', 'Head': 'Head'}
for s, S in (('l', 'Left'), ('r', 'Right')):
    CMU_MAP.update({f'{S}Shoulder': f'clavicle_{s}', f'{S}Arm': f'upperarm_{s}', f'{S}ForeArm': f'lowerarm_{s}',
                    f'{S}Hand': f'hand_{s}', f'{S}UpLeg': f'thigh_{s}', f'{S}Leg': f'calf_{s}', f'{S}Foot': f'foot_{s}',
                    f'{S}ToeBase': f'ball_{s}'})


# ---------------------------------------------------------------- small helpers
def lin(c):
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def tris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def mirror_name(n):
    return n[:-2] + ('_r' if n.endswith('_l') else '_l') if n[-2:] in ('_l', '_r') else n


def smooth(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def select_only(*objs):
    for o in bpy.context.scene.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = objs[0]


def apply_mod(obj, mod):
    select_only(obj)
    bpy.ops.object.modifier_apply(modifier=mod.name)


# ---------------------------------------------------------------- unpacking (data only, never executed)
def unpack(src):
    """Copy the members we use out of the downloaded zips into a sibling work dir."""
    work = src.parent / 'realistic-x'
    work.mkdir(exist_ok=True)

    def extract(zip_path, wanted, flatten=None):
        with zipfile.ZipFile(zip_path) as z:
            for info in z.infolist():
                name = PurePosixPath(info.filename)
                if info.is_dir() or name.is_absolute() or '..' in name.parts:
                    continue
                if not any(info.filename.startswith(w) for w in wanted):
                    continue
                out = work / (flatten or Path(*name.parts))
                if out.exists() and out.stat().st_size == info.file_size:
                    continue
                out.parent.mkdir(parents=True, exist_ok=True)
                with z.open(info) as fin:
                    out.write_bytes(fin.read())
    mh = ['proxymeshes/male_generic/', 'eyes/low-poly/', 'eyes/materials/brown_eye.png']
    for spec in ARCHETYPES.values():
        mh.append(f"skins/{spec['skin']}/")
        mh += [f"clothes/{c.split(':')[0]}/" for c in spec['clothes'] if c != 'gown']
    extract(src / 'makehuman_system_assets_cc0.zip', mh)
    extract(src / 'universal_animation_librarystandard.zip',
            ['Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb'], 'ual1.glb')
    extract(src / 'universal_animation_library_2standard.zip',
            ['Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb'], 'ual2.glb')
    return work


def import_obj(path, groups=False):
    before = set(bpy.data.objects)
    # Identity axes: vertices keep the file's MakeHuman frame (y up, z forward); to_blender converts.
    bpy.ops.wm.obj_import(filepath=str(path), forward_axis='Y', up_axis='Z', global_scale=1,
                          use_split_objects=False, use_split_groups=False, import_vertex_groups=groups,
                          validate_meshes=False)
    new = [o for o in bpy.data.objects if o not in before]
    assert len(new) == 1, (path, new)
    return new[0]


def coords(obj):
    a = np.empty(len(obj.data.vertices) * 3, np.float64)
    obj.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def set_coords(obj, a):
    obj.data.vertices.foreach_set('co', np.asarray(a, np.float32).ravel())
    obj.data.update()


# MakeHuman OBJ frame (y up, z forward) -> Blender frame (z up, -y forward).
def to_obj(a):
    return a


def to_blender(a):
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)


def read_refs(path):
    """Vertex references of a MakeHuman .proxy / .mhclo file: three base vertices, weights and a scaled offset."""
    scales, refs, mode, info = {}, [], None, {}
    for raw in path.read_text('utf-8', 'replace').splitlines():
        line = raw.split('#')[0].strip()
        if not line:
            continue
        p = line.split()
        head = p[0]
        # Keyword lines may sit between `verts` and the vertex rows; only another section ends the rows.
        if head in ('x_scale', 'y_scale', 'z_scale'):
            scales['xyz'.index(head[0])] = (int(p[1]), int(p[2]), float(p[3]))
        elif head == 'verts':
            mode = 'verts'
        elif head in ('delete_verts', 'weights'):
            mode = None
        elif head[0].isalpha() or head[0] == '_':
            info[head] = p[1:]
        elif mode == 'verts':
            if len(p) == 1:
                i = int(p[0])
                refs.append((i, i, i, 1., 0., 0., 0., 0., 0.))
            else:
                refs.append(tuple(int(x) for x in p[:3]) + tuple(float(x) for x in p[3:9]))
    r = np.array(refs, np.float64)
    return dict(idx=r[:, :3].astype(np.int64), w=r[:, 3:6], off=r[:, 6:9], scales=scales, info=info)


def fit(refs, base_obj_frame):
    """Proxy vertex positions (OBJ frame) on the shaped base mesh, as MakeHuman computes them."""
    B = base_obj_frame
    pos = (B[refs['idx'][:, 0]] * refs['w'][:, :1] + B[refs['idx'][:, 1]] * refs['w'][:, 1:2]
           + B[refs['idx'][:, 2]] * refs['w'][:, 2:3])
    scale = np.ones(3)
    for axis, (a, b, den) in refs['scales'].items():
        scale[axis] = abs(B[a, axis] - B[b, axis]) / den
    return pos + refs['off'] * scale


def read_target(path):
    with gzip.open(path, 'rt', encoding='utf-8', errors='replace') as f:
        rows = [line.split() for line in f if line.strip() and not line.startswith('#')]
    idx = np.array([int(r[0]) for r in rows], np.int64)
    d = np.array([[float(x) for x in r[1:4]] for r in rows], np.float64)
    return idx, d


def read_mhmat(path):
    out = {}
    for raw in path.read_text('utf-8', 'replace').splitlines():
        p = raw.split('#')[0].strip().split(None, 1)
        if len(p) == 2:
            out[p[0]] = p[1].strip()
    return out


# ---------------------------------------------------------------- MakeHuman body
class Kit:
    """The shared MakeHuman data: base mesh, joints, rig definition and base weights."""

    def __init__(self, src, work):
        self.src, self.work = src, work
        base = import_obj(src / 'mpfb-3dobjs-base.obj', groups=True)
        self.base = to_obj(coords(base))
        assert len(self.base) == 19158, len(self.base)
        self.joints = {}
        names = {g.index: g.name for g in base.vertex_groups if g.name.startswith('joint-')}
        members = {n: [] for n in names.values()}
        for v in base.data.vertices:
            for g in v.groups:
                if g.group in names:
                    members[names[g.group]].append(v.index)
        self.joints = {n: np.array(ix) for n, ix in members.items() if ix}
        bpy.data.objects.remove(base, do_unlink=True)
        self.rig = json.loads((src / 'mpfb-rigs-standard-rig.game_engine.json').read_text('utf-8'))
        weights = json.loads((src / 'mpfb-rigs-standard-weights.game_engine.json').read_text('utf-8'))['weights']
        self.bones = [RENAME.get(b, b) for b in self.rig]
        self.W = np.zeros((len(self.base), len(self.bones)), np.float32)
        for b, rows in weights.items():
            j = self.bones.index(RENAME.get(b, b))
            for i, w in rows:
                if i < len(self.base):
                    self.W[i, j] = w
        mh = work / 'proxymeshes/male_generic'
        self.proxy = read_refs(mh / 'male_generic.proxy')
        self.eyes = read_refs(work / 'eyes/low-poly/low-poly.mhclo')
        self.targets = {}
        # Self-check: the shipped proxy OBJ is its references fitted on the default young caucasian male.
        body = import_obj(mh / 'male_generic.obj')
        err = np.linalg.norm(to_obj(coords(body)) - fit(self.proxy, self.shaped({M + 'caucasian-male-young': 1})), axis=1)
        print(f'proxy self-check: {len(body.data.vertices)} verts, error mean {err.mean():.4f} max {err.max():.4f} dm')
        assert len(body.data.vertices) == len(self.proxy['idx']) and err.mean() < .01 and err.max() < .3, err.max()
        bpy.data.objects.remove(body, do_unlink=True)

    def shaped(self, targets):
        B = self.base.copy()
        for name, w in targets.items():
            if name not in self.targets:
                self.targets[name] = read_target(self.src / ('mpfb-targets-' + name.replace('/', '-') + '.target.gz'))
            idx, d = self.targets[name]
            B[idx] += d * w
        return B

    def weights(self, refs):
        W = (self.W[refs['idx'][:, 0]] * refs['w'][:, :1] + self.W[refs['idx'][:, 1]] * refs['w'][:, 1:2]
             + self.W[refs['idx'][:, 2]] * refs['w'][:, 2:3])
        return W


def skin(obj, W, bones):
    """Vertex groups from a dense weight matrix, four strongest influences, normalized."""
    for b in bones:
        if b not in obj.vertex_groups:
            obj.vertex_groups.new(name=b)
    groups = [obj.vertex_groups[b] for b in bones]
    top = np.argsort(-W, 1)[:, :4]
    for vi, cols in enumerate(top):
        ws = W[vi, cols]
        total = ws.sum()
        if total <= 1e-6:
            continue
        for c, w in zip(cols, ws):
            if w > 1e-4:
                groups[c].add([vi], float(w / total), 'REPLACE')


def limit(obj):
    names = {g.index: g.name for g in obj.vertex_groups}
    for v in obj.data.vertices:
        top = sorted(((g.group, g.weight) for g in v.groups), key=lambda t: -t[1])
        for gi, _ in top[4:]:
            obj.vertex_groups[names[gi]].remove([v.index])
        total = sum(w for _, w in top[:4]) or 1
        for gi, w in top[:4]:
            obj.vertex_groups[names[gi]].add([v.index], w / total, 'REPLACE')


def dominant(obj):
    names = {g.index: g.name for g in obj.vertex_groups}
    return [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else None for v in obj.data.vertices]


def bone_group(names, *prefixes):
    return [n is not None and n.startswith(prefixes) for n in names]


# ---------------------------------------------------------------- materials (bake sources)
class Shader:
    def __init__(self, mat):
        self.mat, self.N, self.L = mat, mat.node_tree.nodes, mat.node_tree.links

    def node(self, kind, ins=(), **kw):
        n = self.N.new(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        for i, v in ins:
            if hasattr(v, 'is_linked') or hasattr(v, 'links'):
                self.L.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n

    def math(self, op, a, b=0., clamp=False):
        return self.node('ShaderNodeMath', [(0, a), (1, b)], operation=op, use_clamp=clamp).outputs[0]

    def mix(self, f, a, b, blend='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, 'links') or hasattr(v, 'is_linked'):
                self.L.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v if i == 0 else (*v, 1) if len(v) == 3 else v
        return n.outputs[2]

    def ramp(self, x, a, b):
        """Smooth 0..1 between a and b."""
        return self.node('ShaderNodeMapRange', [(0, x), (1, a), (2, b), (3, 0.), (4, 1.)],
                         interpolation_type='SMOOTHSTEP').outputs[0]

    def noise(self, co, scale, detail=4., rough=.55, seed=0.):
        n = self.node('ShaderNodeTexNoise', [('Vector', co), ('Scale', scale), ('Detail', detail),
                                             ('Roughness', rough), ('W', seed)], noise_dimensions='4D')
        return n.outputs[0]


def zombie_material(name, spec, image, normal=None, kind='skin', marks=()):
    """Bake-source material: emission carries the zombified albedo, the BSDF normal carries detail."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    S = Shader(mat)
    bsdf = S.N['Principled BSDF']
    co = S.node('ShaderNodeTexCoord').outputs['Object']
    seed = spec['seed'] * .37
    tex = S.node('ShaderNodeTexImage', image=image).outputs[0] if image else None
    z = S.node('ShaderNodeSeparateXYZ', [(0, co)])
    zc = z.outputs[2]
    blotch = S.noise(co, 2.6, 3, .5, seed)
    grain = S.noise(co, 31, 6, .6, seed + 3)
    if kind == 'skin':
        # Dead skin: drained, pale and grey-green, mottled with bruising and lividity, dark veins, decay patches.
        # Keep the photographed skin's pores and wrinkles; drain its colour and push contrast.
        hs = S.node('ShaderNodeHueSaturation', [(1, .32), (2, .95), (4, tex)])
        bc = S.node('ShaderNodeBrightContrast', [('Color', hs.outputs[0]), ('Bright', -.02), ('Contrast', .22)])
        c = S.mix(1., bc.outputs[0], lin(spec['tint']), 'MULTIPLY')
        # Lividity and bruising: broad purple-brown patches.
        c = S.mix(S.math('MULTIPLY', S.ramp(S.noise(co, 4.5, 4, .6, seed + 1), .5, .7), spec['bruise']), c,
                  lin((.3, .19, .24)))
        # Dark veins, only in patches and thin.
        warp = S.node('ShaderNodeTexNoise', [('Vector', co), ('Scale', 9.), ('Detail', 3.), ('W', seed + 4)],
                      noise_dimensions='4D').outputs[1]
        vco = S.node('ShaderNodeMix', data_type='VECTOR', blend_type='MIX')
        vco.inputs[0].default_value = .08
        S.L.new(co, vco.inputs[4])
        S.L.new(warp, vco.inputs[5])
        vein = S.node('ShaderNodeTexVoronoi', [(0, vco.outputs[1]), (2, 16.)], feature='DISTANCE_TO_EDGE').outputs[0]
        vmask = S.math('MULTIPLY', S.ramp(vein, .03, .0), S.ramp(S.noise(co, 2.6, 2, .5, seed + 2), .55, .66))
        c = S.mix(S.math('MULTIPLY', vmask, .4), c, lin((.2, .2, .27)))
        # Decay: yellow-brown necrotic patches.
        c = S.mix(S.math('MULTIPLY', S.ramp(blotch, .62, .76), .45), c, lin((.4, .36, .2)))
        # Sunken, bruised eye sockets and dark, bloodless lips.
        for p, r, col, k in [(e, .042, (.13, .08, .1), .75) for e in spec['eye_centres']] + \
                [(spec['mouth'], .028, (.22, .1, .12), .6)]:
            d = S.node('ShaderNodeVectorMath', [(0, co), (1, p)], operation='DISTANCE').outputs[1]
            c = S.mix(S.math('MULTIPLY', S.ramp(d, r, r * .35), k), c, lin(col))
        if spec.get('hair'):
            # Matted, patchy hair painted on the scalp: the hairline sits high on the brow and drops behind the ears.
            col, density = spec['hair']
            ey, ez = spec['eye_centres'][0][1], spec['eye_centres'][0][2]
            back = S.ramp(z.outputs[1], ey, ey + .12)
            line = S.math('ADD', S.math('MULTIPLY', back, -.07), ez + .062)
            above = S.ramp(S.math('SUBTRACT', zc, line), 0., .012)
            patch = S.ramp(S.noise(co, 16, 3, .6, seed + 13), .32, .5)
            c = S.mix(S.math('MULTIPLY', S.math('MULTIPLY', above, patch), density), c, lin(col))
    elif kind == 'cloth':
        hs = S.node('ShaderNodeHueSaturation', [(1, .55), (2, .72), (4, tex)])
        c = hs.outputs[0]
        c = S.mix(S.math('MULTIPLY', S.ramp(blotch, .4, .7), .55), c, lin((.24, .2, .15)))
        c = S.mix(S.math('MULTIPLY', S.ramp(grain, .45, .75), .35), c, lin((.15, .13, .1)))
    elif kind == 'gown':
        # Hospital gown: washed-out teal with a faint diamond print.
        wave = S.node('ShaderNodeTexWave', [(0, co), (1, 38.), (2, 1.5)], wave_type='RINGS').outputs[1]
        c = S.mix(S.math('MULTIPLY', S.ramp(wave, .6, .9), .25), lin((.6, .7, .7)), lin((.44, .55, .58)))
        c = S.mix(S.math('MULTIPLY', S.ramp(blotch, .4, .7), .5), c, lin((.42, .38, .26)))
    else:  # eyes: clouded, yellowed dead eyes with a faint iris
        hs = S.node('ShaderNodeHueSaturation', [(1, .2), (2, 1.1), (4, tex)])
        c = S.mix(.38, hs.outputs[0], lin((.78, .74, .58)))
        c = S.mix(1., c, lin((.95, .86, .78)), 'MULTIPLY')
    if kind in ('cloth', 'gown'):
        # Frayed, blood-soaked rims around every tear (`rim` is painted on the torn garment).
        rim = S.node('ShaderNodeAttribute', attribute_name='rim').outputs['Fac']
        c = S.mix(S.math('MULTIPLY', rim, .85), c, lin((.12, .04, .03)))
    # Dirt climbs from the feet.
    c = S.mix(S.math('MULTIPLY', S.ramp(zc, .55, .05), .7), c, lin((.2, .16, .11)))
    # Blood: dried spatter and drips (vertically stretched noise), heavier near wounds and the mouth.
    stretch = S.node('ShaderNodeMapping', [(0, co), (3, (7., 7., 1.4))], vector_type='POINT').outputs[0]
    drip = S.noise(stretch, 2.2, 5, .55, seed + 7)
    near = None
    for (p, r) in list(marks) + ([(spec['mouth'], .022)] if kind == 'skin' else []):
        d = S.node('ShaderNodeVectorMath', [(0, co), (1, p)], operation='DISTANCE').outputs[1]
        w = S.ramp(d, r * 3.2, r * .9)
        near = w if near is None else S.math('MAXIMUM', near, w)
    blood = S.ramp(drip, .64, .7)
    if near is not None:
        blood = S.math('MAXIMUM', blood, S.math('MULTIPLY', S.ramp(drip, .42, .5), near))
    c = S.mix(S.math('MULTIPLY', blood, .9 if kind != 'eyes' else 0), c, lin((.2, .015, .012)))
    if spec.get('acid') and kind != 'eyes':
        # Acid bile: green stains running from the mouth over the chin, throat and chest.
        mouth = Vector(spec['mouth'])
        d = S.node('ShaderNodeVectorMath', [(0, S.node('ShaderNodeMapping', [(0, co), (1, -mouth), (3, (1.6, 1.6, .55))],
                                                       vector_type='POINT').outputs[0])], operation='LENGTH').outputs[1]
        acid = S.math('MULTIPLY', S.ramp(d, .5, .06), S.ramp(S.noise(stretch, 3.1, 4, .5, seed + 9), .34, .46))
        c = S.mix(S.math('MULTIPLY', acid, .9), c, lin((.36, .58, .05)))
    if kind == 'skin' and marks:
        # Wounds: torn flesh rims around near-black cores.
        core = None
        for (p, r) in marks:
            d = S.node('ShaderNodeVectorMath', [(0, co), (1, p)], operation='DISTANCE').outputs[1]
            jag = S.math('ADD', d, S.math('MULTIPLY', S.noise(co, 60, 3, .6, seed + 11), r * .7))
            flesh = S.ramp(jag, r * 1.25, r * .85)
            hole = S.ramp(jag, r * .7, r * .35)
            c = S.mix(flesh, c, lin((.36, .06, .05)))
            c = S.mix(hole, c, lin((.05, .008, .008)))
            core = flesh if core is None else S.math('MAXIMUM', core, flesh)
    S.L.new(c, bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1
    S.L.new(c, bsdf.inputs['Base Color'])
    # Normal detail: the garment's own normal map, plus wrinkled skin / weave grain from noise.
    height = S.math('MULTIPLY', grain, .6 if kind == 'skin' else .3)
    bump = S.node('ShaderNodeBump', [('Strength', .35 if kind == 'skin' else .2), ('Distance', .004),
                                     ('Height', height)])
    if normal is not None:
        nt = S.node('ShaderNodeTexImage', image=normal)
        nm = S.node('ShaderNodeNormalMap', [('Strength', 1.), ('Color', nt.outputs[0])])
        S.L.new(nm.outputs[0], bump.inputs['Normal'])
    S.L.new(bump.outputs[0], bsdf.inputs['Normal'])
    return mat


def load_image(path, data=False):
    img = bpy.data.images.load(str(path), check_existing=True)
    if data:
        img.colorspace_settings.name = 'Non-Color'
    return img


# ---------------------------------------------------------------- one archetype
def build_rig(name, kit, B, place):
    """Armature from the game_engine definition, joints at the shaped base mesh's helper cubes."""
    arm = bpy.data.armatures.new(name + 'Skeleton')
    rig = bpy.data.objects.new(name + 'Rig', arm)
    bpy.context.scene.collection.objects.link(rig)
    select_only(rig)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}

    def where(end):
        if end['strategy'] == 'CUBE':
            p = B[kit.joints[end['cube_name']]].mean(0)
        else:
            p = B[np.array(end['vertex_indices'])].mean(0)
        return place(p[None])[0]
    for src_name, d in kit.rig.items():
        n = RENAME.get(src_name, src_name)
        b = arm.edit_bones.new(n)
        if n == 'Root':
            b.head, b.tail = (0, 0, 0), (0, 0, .25)
        else:
            b.head, b.tail = Vector(where(d['head'])), Vector(where(d['tail']))
            b.roll = d['roll']
        eb[n] = (b, RENAME.get(d['parent'], d['parent']))
    for n, (b, parent) in eb.items():
        if parent:
            b.parent = eb[parent][0]
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def garment(kit, work, cloth, B, place, spec):
    """A fitted MakeHuman garment: (object, dense weights)."""
    which, _, part = cloth.partition(':')
    folder = work / 'clothes' / which
    refs = read_refs(folder / (which + '.mhclo'))
    obj = import_obj(folder / refs['info']['obj_file'][0])
    assert len(obj.data.vertices) == len(refs['idx']), (which, len(obj.data.vertices), len(refs['idx']))
    set_coords(obj, place(fit(refs, B)))
    mat = read_mhmat(folder / (refs['info'].get('material', [which + '.mhmat'])[0]))
    diffuse = load_image(folder / mat['diffuseTexture'])
    normal = load_image(folder / mat['normalmapTexture'], True) if 'normalmapTexture' in mat else None
    obj.data.materials.clear()
    obj.data.materials.append(zombie_material(f'{which}_{spec["seed"]}', spec, diffuse, normal, 'cloth', spec['marks']))
    W = kit.weights(refs)
    if part == 'pants':
        # Keep only the trousers of a combined suit: faces carried by the hips and legs.
        top = np.argmax(W, 1)
        legs = {kit.bones.index(b) for b in kit.bones if b.startswith(('pelvis', 'thigh', 'calf', 'foot', 'ball'))}
        keep = np.array([t in legs for t in top])
        drop = [f.index for f in obj.data.polygons if not all(keep[v] for v in f.vertices)]
        W = delete_faces(obj, drop, W)
    obj.name = cloth
    return obj, W


def delete_faces(obj, faces, W=None):
    """Delete faces and the vertices left unused; returns the matching rows of W."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Tag original indices first: deleting faces also drops the vertices they leave unused.
    lay = bm.verts.layers.int.new('orig')
    for i, v in enumerate(bm.verts):
        v[lay] = i
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in faces], context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    if W is not None:
        rows = [v[lay] for v in bm.verts]
    bm.to_mesh(obj.data)
    bm.free()
    if 'orig' in obj.data.attributes:
        obj.data.attributes.remove(obj.data.attributes['orig'])
    obj.data.update()
    return W[rows] if W is not None else None


def gown(body, Wb, spec, kit):
    """Hospital gown: a loose shell offset from the torso, shoulders and upper thighs, with a ragged hem."""
    import bmesh
    names = [kit.bones[i] for i in np.argmax(Wb, 1)]
    co = coords(body)
    knee = spec['knee']
    bare = ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky', 'lowerarm', 'Head', 'neck', 'calf', 'foot', 'ball')
    cover = np.array([not n.startswith(bare) and co[i][2] > knee
                      and not (n.startswith('upperarm') and abs(co[i][0]) > spec['elbow_x'] * .62)
                      for i, n in enumerate(names)])
    g = body.copy()
    g.data = body.data.copy()
    bpy.context.scene.collection.objects.link(g)
    for m in list(g.modifiers):
        g.modifiers.remove(m)
    W = delete_faces(g, [f.index for f in g.data.polygons if not all(cover[v] for v in f.vertices)], Wb)
    g.data.materials.clear()
    g.data.materials.append(zombie_material('Gown', spec, None, None, 'gown', spec['marks']))
    bm = bmesh.new()
    bm.from_mesh(g.data)
    bm.normal_update()
    for v in bm.verts:
        hem = smooth((v.co.z - knee) / .25)
        v.co += v.normal * (.012 + .028 * (1 - hem) + .012 * max(0, noise.noise(v.co * 6)))
    bm.to_mesh(g.data)
    bm.free()
    g.name = 'gown'
    return g, W


def border(me):
    count = {e.key: 0 for e in me.edges}
    for f in me.polygons:
        for k in f.edge_keys:
            count[k] += 1
    return {v for k, n in count.items() if n == 1 for v in k}


def mark_hems(obj):
    """Tag the garment's sewn hems before tearing, so only new tears get frayed rims."""
    me = obj.data
    hem = border(me)
    attr = me.attributes.new('hem', 'FLOAT', 'POINT')
    attr.data.foreach_set('value', [1. if i in hem else 0. for i in range(len(me.vertices))])


def fray(obj):
    """Paint `rim`: 1 on the torn edges of a garment, fading over two rings of vertices."""
    me = obj.data
    hem = [d.value for d in me.attributes['hem'].data]
    level = {v: 1. for v in border(me) if hem[v] < .5}
    ring = set(level)
    nbr = {}
    for e in me.edges:
        a, b = e.vertices
        nbr.setdefault(a, []).append(b)
        nbr.setdefault(b, []).append(a)
    for value in (.55, .2):
        ring = {n for v in ring for n in nbr.get(v, ()) if n not in level}
        for v in ring:
            level[v] = value
    attr = me.attributes.new('rim', 'FLOAT', 'POINT')
    attr.data.foreach_set('value', [level.get(i, 0.) for i in range(len(me.vertices))])


def bvh_tree(obj):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world)
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t


def displace(obj, fn):
    """Move vertices by fn(index, co, normal) -> offset."""
    me = obj.data
    me.update()
    for v in me.vertices:
        v.co += fn(v.index, v.co.copy(), v.normal.copy())


def archetype(name, spec, kit, work):
    rng = random.Random(spec['seed'])
    B = kit.shaped(spec['targets'])
    proxy_obj = fit(kit.proxy, B)
    # Normalize: soles on the ground, centred, height in metres; everything in Blender's frame.
    pb = to_blender(proxy_obj)
    lo, hi = pb.min(0), pb.max(0)
    k = spec['height'] / (hi[2] - lo[2])
    # The hips stand over the game's root.
    hip = to_blender(B[kit.joints['joint-pelvis']].mean(0)[None])[0]
    centre = np.array([hip[0], hip[1], lo[2]])

    def place(obj_frame_pts):
        return (to_blender(obj_frame_pts) - centre) * k
    body = import_obj(kit.work / 'proxymeshes/male_generic/male_generic.obj')
    set_coords(body, place(proxy_obj))
    body.name = name + '_body'
    Wb = kit.weights(kit.proxy)
    eyes = import_obj(kit.work / 'eyes/low-poly/low-poly.obj')
    set_coords(eyes, place(fit(kit.eyes, B)))
    We = kit.weights(kit.eyes)
    ec = coords(eyes)
    spec['eye_centres'] = [tuple(ec[ec[:, 0] > 0].mean(0)), tuple(ec[ec[:, 0] < 0].mean(0))]
    rig = build_rig(name, kit, B, place)
    bones = {b.name: b for b in rig.data.bones}
    head = bones['Head']
    names = [kit.bones[i] for i in np.argmax(Wb, 1)]
    co = coords(body)
    nose = min((co[i] for i, n in enumerate(names) if n == 'Head'), key=lambda p: p[1])
    spec['mouth'] = (0., nose[1] + .02, nose[2] - .045)
    spec['knee'] = bones['calf_l'].head_local.z + .04
    spec['elbow_x'] = abs(bones['lowerarm_l'].head_local.x)

    # Wound sites on the skin, chosen per bone; marks drive paint, craters and the tears above them.
    body.data.update()
    marks = []
    for bone, r in spec['wounds']:
        cand = [i for i, n in enumerate(names) if n == bone and body.data.vertices[i].normal.y < .2]
        if bone == 'Head':
            # Cheek and jaw, away from the eyes.
            cand = [i for i in cand if co[i][2] < nose[2] - .01 and abs(co[i][0]) > .04]
        i = rng.choice(cand)
        marks.append((tuple(co[i]), r))
    spec['marks'] = marks

    # Mutations: the Boss's swollen right arm and growths on the back and shoulders.
    if spec.get('mutate'):
        W = Wb
        segs = {b: (bones[b].head_local, bones[b].tail_local) for b in ('upperarm_r', 'lowerarm_r', 'hand_r', 'clavicle_r')}
        lumps = [(Vector(co[i]), rng.uniform(.07, .13)) for i in
                 rng.sample([i for i, n in enumerate(names) if n in ('Chest', 'spine02', 'clavicle_r', 'upperarm_r')
                             and body.data.vertices[i].normal.y > .2], 9)]
        # Growths read as raw, split flesh in the paint.
        marks += [(tuple(c), r * .55) for c, r in lumps[:5]]

        def grow(i, p, n):
            off = Vector()
            for b, (a, z) in segs.items():
                w = W[i, kit.bones.index(b)]
                if w > 0:
                    ab = z - a
                    t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
                    off += (p - (a + ab * t)) * 1.1 * w
            for c, r in lumps:
                d = (p - c).length
                if d < r * 1.6:
                    off += n * r * .75 * math.exp(-(d / r) ** 2 * 2) * (1 + .4 * noise.noise(p * 30))
            return off
        displace(body, grow)
    if spec.get('acid'):
        # The Spitter's bile sac: a swollen throat under the jaw.
        throat = (bones['neck'].head_local + bones['Head'].head_local) / 2 + Vector((0, -.045, 0))
        displace(body, lambda i, p, n: n * .032 * smooth(1 - (p - throat).length / .085) * max(0, -n.y + .2))
    # Wound craters.
    body.data.update()
    displace(body, lambda i, p, n: sum((n * -.012 * smooth(1 - (p - Vector(c)).length / r)
                                        for c, r in marks if (p - Vector(c)).length < r), Vector()))

    skin_dir = kit.work / 'skins' / spec['skin']
    skin_mat = read_mhmat(next(skin_dir.glob('*.mhmat')))
    skin_img = load_image(skin_dir / skin_mat['diffuseTexture'])
    body.data.materials.clear()
    body.data.materials.append(zombie_material(name + 'HiSkin', spec, skin_img, None, 'skin', marks))
    eyes.data.materials.clear()
    eyes.data.materials.append(zombie_material(name + 'HiEyes', spec, load_image(kit.work / 'eyes/materials/brown_eye.png'),
                                               None, 'eyes'))

    # Clothes, torn: noise holes and rips over the wounds.
    clothes = []
    for c in spec['clothes']:
        if c == 'gown':
            obj, W = gown(body, Wb, spec, kit)
        else:
            obj, W = garment(kit, kit.work, c, B, place, spec)
        skin(obj, W, kit.bones)
        if not c.startswith('shoes'):
            # One subdivision first, so tears follow a ~1 cm grid instead of the garment's coarse quads.
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
            bm.to_mesh(obj.data)
            bm.free()
            mark_hems(obj)
            cc = coords(obj)
            torn = []
            for f in obj.data.polygons:
                p = Vector(cc[list(f.vertices)].mean(0))
                # Vertically stretched noise gives long rips rather than round holes.
                q = Vector((p.x * 6, p.y * 6, p.z * 2.2)) + Vector((spec['seed'], 0, 0))
                n = noise.noise(q) + .3 * noise.noise(p * 26)
                rip = any((p - Vector(m)).length < r * 1.4 for m, r in marks)
                if rip or n > .66 - spec['tear'] * 1.5:
                    torn.append(f.index)
            delete_faces(obj, torn)
            fray(obj)
        clothes.append(obj)

    # Hide skin under the remaining cloth: a body vertex is covered when a short ray along its normal meets cloth.
    if clothes:
        trees = [bvh_tree(o) for o in clothes]
        body.data.update()
        covered = []
        for v in body.data.vertices:
            hit = any(t.ray_cast(v.co + v.normal * -.004, v.normal, .045)[0] is not None for t in trees)
            covered.append(hit)
        Wb = delete_faces(body, [f.index for f in body.data.polygons if all(covered[v] for v in f.vertices)], Wb)

    # One skinned high-detail mesh to bake from, and one decimated game mesh.
    skin(body, Wb, kit.bones)
    skin(eyes, We, kit.bones)
    parts = [body, eyes] + clothes
    for o in parts:
        for f in o.data.polygons:
            f.use_smooth = True
    eye_mat = eyes.data.materials[0]
    select_only(*parts)
    bpy.ops.object.join()
    hi = bpy.context.view_layer.objects.active
    hi.name = name + 'Sculpt'
    low = hi.copy()
    low.data = hi.data.copy()
    low.name = low.data.name = name
    bpy.context.scene.collection.objects.link(low)
    eye_faces = [f.index for f in low.data.polygons if low.data.materials[f.material_index] == eye_mat]
    decimate(low, spec['budget'], kit, protect_faces=set(eye_faces))
    bake(name, spec, hi, low, eye_mat)
    bpy.data.objects.remove(hi, do_unlink=True)
    for a in ('rim', 'hem'):
        if a in low.data.attributes:
            low.data.attributes.remove(low.data.attributes[a])
    dom = dominant(low)
    hand = sum(1 for f in low.data.polygons
               if all(dom[v] and dom[v].startswith(('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')) for v in f.vertices))
    face = sum(1 for f in low.data.polygons if all(dom[v] == 'Head' for v in f.vertices))
    print(f'{name}: hands {hand} tris, head {face} tris')
    limit(low)

    # Skull: unweighted child of Head at the cranium centre, followed by the renderer for headshots.
    dom = dominant(low)
    hv = [Vector(v.co) for v, d in zip(low.data.vertices, dom) if d == 'Head' and v.co.z > head.head_local.z]
    hlo = Vector(map(min, zip(*hv)))
    hhi = Vector(map(max, zip(*hv)))
    centre_h = (hlo + hhi) / 2
    centre_h.x = 0
    select_only(rig)
    bpy.ops.object.mode_set(mode='EDIT')
    sk = rig.data.edit_bones.new('Skull')
    sk.head, sk.tail = centre_h, centre_h + Vector((0, 0, .05))
    sk.parent = rig.data.edit_bones['Head']
    sk.use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    reach = sorted((v - centre_h).length for v in hv)
    shoulder = (rig.data.bones['upperarm_l'].head_local.z + rig.data.bones['upperarm_r'].head_local.z) / 2
    torso = sorted(Vector(v.co).xy.length for v, d in zip(low.data.vertices, dom)
                   if d in ('Chest', 'spine01', 'spine02', 'pelvis') and v.co.z < shoulder)
    spec['calibration'] = dict(skull=tuple(round(x, 3) for x in centre_h), r50=reach[len(reach) // 2],
                               r85=reach[int(len(reach) * .85)], top=shoulder, girth80=torso[int(len(torso) * .8)],
                               girth95=torso[int(len(torso) * .95)], head_bottom=hlo.z)
    print(f'{name} hit calibration: ' + ', '.join(f'{k}={v if isinstance(v, tuple) else round(v, 3)}'
                                                    for k, v in spec['calibration'].items()))

    lod = low.copy()
    lod.data = low.data.copy()
    lod.name = lod.data.name = name + '_LOD1'
    bpy.context.scene.collection.objects.link(lod)
    eyes_lod = {f.index for f in lod.data.polygons if f.material_index == 1}
    decimate(lod, round(tris(low.data) * LOD_RATIO), kit, protect_faces=eyes_lod)
    limit(lod)
    for o in (low, lod):
        for m in [m for m in o.modifiers if m.type == 'ARMATURE']:
            o.modifiers.remove(m)
        o.parent = rig
        o.modifiers.new('Skin', 'ARMATURE').object = rig
        assert all(abs(sum(g.weight for g in v.groups) - 1) < .001 for v in o.data.vertices), o.name
        assert all(len(v.groups) <= 4 for v in o.data.vertices), o.name
        assert any(f.material_index == 1 for f in o.data.polygons), o.name + ' lost its eyes'
    lod.hide_render = True
    budget = 12000 if name == 'Boss' else 6000
    assert 0 < tris(low.data) <= budget, (name, tris(low.data))
    print(f'{name}: {tris(low.data)} tris; {lod.name} {tris(lod.data)} tris; {len(rig.data.bones)} bones; scale {k:.4f}')
    return rig, low, lod


HAND = ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')


def collapse(obj, goal):
    """Plain collapse decimation to at most `goal` triangles (open borders are preserved by Blender's cost)."""
    n = tris(obj.data)
    if n <= goal:
        return
    mod = obj.modifiers.new('Budget', 'DECIMATE')
    ratio = goal / n
    graph = bpy.context.evaluated_depsgraph_get()
    for _ in range(8):
        mod.ratio = ratio
        graph.update()
        got = tris(obj.evaluated_get(graph).to_mesh())
        obj.evaluated_get(graph).to_mesh_clear()
        if got <= goal:
            break
        ratio *= goal / got * .995
    apply_mod(obj, mod)


def decimate(obj, target, kit, protect_faces=(), shares=(('hands', .12), ('head', .24))):
    """Decimate to the triangle budget with fixed shares for the hands and head, so fingers and faces stay readable.
    Regions are split, decimated on their own, rejoined and welded along their (preserved) borders."""
    if tris(obj.data) <= target:
        return
    for m in [m for m in obj.modifiers if m.type == 'ARMATURE']:
        obj.modifiers.remove(m)
    dom = dominant(obj)

    def region(f):
        if f.index in protect_faces:
            return 'eyes'
        names = [dom[v] or '' for v in f.vertices]
        if sum(n.startswith(HAND) for n in names) * 2 > len(names):
            return 'hands'
        if sum(n == 'Head' for n in names) * 2 > len(names):
            return 'head'
        return 'rest'
    regions = [region(f) for f in obj.data.polygons]
    parts = {}
    for r in ('eyes', 'hands', 'head', 'rest'):
        if r not in regions:
            continue
        part = obj.copy()
        part.data = obj.data.copy()
        bpy.context.scene.collection.objects.link(part)
        delete_faces(part, [i for i, x in enumerate(regions) if x != r])
        parts[r] = part
    avail = target - (tris(parts['eyes'].data) if 'eyes' in parts else 0)
    used = 0
    for r, share in shares:
        if r in parts:
            collapse(parts[r], round(avail * share))
            used += tris(parts[r].data)
    collapse(parts['rest'], avail - used)
    keep = parts.pop('rest')
    select_only(keep, *parts.values())
    bpy.ops.object.join()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(keep.data)
    edge_faces = [e for e in bm.edges if e.is_boundary]
    seam = list({v for e in edge_faces for v in e.verts})
    bmesh.ops.remove_doubles(bm, verts=seam, dist=.0003)
    bm.to_mesh(keep.data)
    bm.free()
    old = obj.data
    obj.data = keep.data
    name = old.name
    bpy.data.objects.remove(keep, do_unlink=True)
    bpy.data.meshes.remove(old)
    obj.data.name = name
    obj.data.validate()
    while tris(obj.data) > target:
        collapse(obj, target)

def bake(name, spec, hi, low, eye_mat):
    """Unwrap the game mesh (face and hands enlarged for more texels) and bake albedo + normal from the sculpt."""
    me = low.data
    dom = dominant(low)
    rest = [v.co.copy() for v in me.vertices]
    hv = [v.co.copy() for v, d in zip(me.vertices, dom) if d == 'Head']
    hc = sum(hv, Vector()) / max(1, len(hv))
    for v, d in zip(me.vertices, dom):
        if d == 'Head':
            v.co = hc + (v.co - hc) * 1.7
    select_only(low)
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    for v, p in zip(me.vertices, rest):
        v.co = p
    eye_faces = [f.material_index for f in me.polygons]
    eyes_idx = [i for i, m in enumerate(me.materials) if m == eye_mat]
    flags = [mi in eyes_idx for mi in eye_faces]
    albedo = bpy.data.images.new(name + 'Albedo', 1024, 1024, alpha=False)
    normal = bpy.data.images.new(name + 'Normal', 512, 512, alpha=False)
    normal.colorspace_settings.name = 'Non-Color'
    skin_m, glow_m = surface(name, albedo, normal, False), surface(name, albedo, normal, True)
    me.materials.clear()
    me.materials.append(skin_m)
    me.materials.append(glow_m)
    for f, is_eye in zip(me.polygons, flags):
        f.material_index = 1 if is_eye else 0
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    tex = OUT_TEX
    for img, kind, samples, margin in ((albedo, 'EMIT', 8, 8), (normal, 'NORMAL', 4, 4)):
        for o in scene.objects:
            o.hide_render = o not in (hi, low)
        select_only(low, hi)
        hi.select_set(True)
        bpy.context.view_layer.objects.active = low
        for m in (skin_m, glow_m):
            m.node_tree.nodes.active = m.node_tree.nodes['albedo' if kind == 'EMIT' else 'normal']
        scene.cycles.samples = samples
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=.02, max_ray_distance=.06,
                            margin=margin, normal_space='TANGENT')
        path = tex / (img.name + '.jpg')
        img.filepath_raw = str(path)
        img.file_format = 'JPEG'
        img.save(quality=90 if kind == 'EMIT' else 94)
        out = bpy.data.images.load(str(path), check_existing=False)
        out.name = img.name
        if kind == 'NORMAL':
            out.colorspace_settings.name = 'Non-Color'
        for m in (skin_m, glow_m):
            m.node_tree.nodes['albedo' if kind == 'EMIT' else 'normal'].image = out
        bpy.data.images.remove(img)
    for o in scene.objects:
        o.hide_render = False


def surface(name, albedo, normal, lit):
    m = bpy.data.materials.new(name + ('Glow' if lit else 'Skin'))
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    sh = N['Principled BSDF']
    a = N.new('ShaderNodeTexImage')
    a.name, a.image = 'albedo', albedo
    L.new(a.outputs[0], sh.inputs['Base Color'])
    n = N.new('ShaderNodeTexImage')
    n.name, n.image = 'normal', normal
    nm = N.new('ShaderNodeNormalMap')
    L.new(n.outputs[0], nm.inputs['Color'])
    L.new(nm.outputs[0], sh.inputs['Normal'])
    sh.inputs['Roughness'].default_value = .62 if not lit else .3
    if lit:
        # Dim, milky eyes that still catch the eye in the dark.
        L.new(a.outputs[0], sh.inputs['Emission Color'])
        sh.inputs['Emission Strength'].default_value = .9
    return m


# ---------------------------------------------------------------- motion
class Source:
    """A source skeleton with clips, sampled as world-space bone rotations keyed by target bone name."""

    def __init__(self, rig, mapping, fps, actions, upright_fix=False):
        self.rig, self.map, self.fps, self.actions = rig, mapping, fps, actions
        self.rest = {}
        mw = rig.matrix_world
        if upright_fix:
            # Turn the rest pose to face -Y (left thigh on +X).
            l = mw @ rig.data.bones[[k for k, v in mapping.items() if v == 'thigh_l'][0]].head_local
            r = mw @ rig.data.bones[[k for k, v in mapping.items() if v == 'thigh_r'][0]].head_local
            side = (l - r)
            yaw = math.atan2(side.y, side.x)
            rig.rotation_mode = 'XYZ'
            rig.rotation_euler.z -= yaw
            bpy.context.view_layer.update()
            mw = rig.matrix_world
        for s, t in mapping.items():
            b = rig.data.bones.get(s)
            if not b:
                continue
            m = mw @ b.matrix_local
            self.rest[t] = (m.to_quaternion().normalized(), (mw @ b.tail_local - mw @ b.head_local).normalized())
        pelvis = [k for k, v in mapping.items() if v == 'pelvis'][0]
        self.pelvis = pelvis
        feet = [mw @ rig.data.bones[k].tail_local for k, v in mapping.items() if v.startswith('ball_')]
        self.ground = min(p.z for p in feet) if feet else 0
        self.hip = (mw @ rig.data.bones[pelvis].head_local).z - self.ground

    def sample(self, clip, t0=0, t1=None, reverse=False, warp=1.):
        """World rotations at FPS. `reverse` plays the take backwards; `warp` > 1 starts slow and accelerates."""
        act = self.actions[clip]
        assign(self.rig, act)
        f0, f1 = act.frame_range
        end = (f1 - f0) / self.fps if t1 is None else t1
        n = max(2, int(round((end - t0) * FPS)) + 1)
        scene = bpy.context.scene
        out = []
        for i in range(n):
            u = (i / (n - 1)) ** warp
            t = end - (end - t0) * u if reverse else t0 + (end - t0) * u
            f = f0 + t * self.fps
            scene.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
            mw = self.rig.matrix_world
            rec = {}
            for s, t in self.map.items():
                pb = self.rig.pose.bones.get(s)
                if pb:
                    rec[t] = (mw @ pb.matrix).to_3x3().normalized().to_quaternion()
            rec['@hips'] = mw @ self.rig.pose.bones[self.pelvis].head
            out.append(rec)
        return out


def mirror_q(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))


def retarget(samples, src, rig, opts, hunch=0., fingers=None):
    """Per-frame target pose-bone (location, quaternion) from sampled world rotations."""
    mirror = opts.get('mirror')
    bones = rig.data.bones
    order = []
    stack = [b for b in bones if not b.parent]
    while stack:
        b = stack.pop(0)
        order.append(b)
        stack += list(b.children)
    rest_q = {b.name: b.matrix_local.to_quaternion() for b in bones}
    tgt_dir = {b.name: (b.tail_local - b.head_local).normalized() for b in bones}
    ref = {}
    for t in rest_q:
        s = mirror_name(t) if mirror else t
        if s not in src.rest:
            continue
        sq, sd = src.rest[s]
        if mirror:
            sq, sd = mirror_q(sq), Vector((-sd.x, sd.y, sd.z))
        swing = Quaternion() if t == 'pelvis' else sd.rotation_difference(tgt_dir[t])
        ref[t] = swing @ sq
    ratio = bones['pelvis'].head_local.z / src.hip
    hips = []
    for rec in samples:
        h = rec['@hips'].copy()
        if mirror:
            h.x = -h.x
        hips.append(h)
    h0 = hips[0].copy()
    # Loops stay in place: remove the hips' drift across the clip.
    drift = (hips[-1] - hips[0]) if opts.get('loop') else Vector()
    drift.z = 0
    # Facing: mocap starts wherever the actor stood; turn it to face -Y and start over the origin.
    # Walk loops face their direction of travel; other clips face the way the pelvis faces at the start.
    sp0 = samples[0]['pelvis'] if not mirror else mirror_q(samples[0]['pelvis'])
    fwd = (sp0 @ ref['pelvis'].inverted()) @ Vector((0, -1, 0))
    if opts.get('loop') and drift.length > .3:
        fwd = drift
    yaw = Quaternion((0, 0, 1), -math.atan2(fwd.x, -fwd.y)) if opts.get('face') else Quaternion()
    frames = []
    n = len(samples)
    for i, rec in enumerate(samples):
        world = {}
        for t in ref:
            s = mirror_name(t) if mirror else t
            if s not in rec:
                continue
            q = rec[s] if not mirror else mirror_q(rec[s])
            world[t] = yaw @ (q @ ref[t].inverted()) @ rest_q[t]
        if hunch:
            # Bend forward at the spine and neck: rigidly rotate each subtree about the character's right axis.
            right = (world['pelvis'] @ rest_q['pelvis'].inverted()) @ Vector((1, 0, 0))
            for joint, share in (('spine01', .35), ('spine02', .35), ('neck', .3)):
                rot = Quaternion(right, math.radians(hunch * share))
                for b in bones[joint].children_recursive + [bones[joint]]:
                    if b.name in world:
                        world[b.name] = rot @ world[b.name]
        h = hips[i] - h0 - drift * (i / max(1, n - 1))
        if not opts.get('loop') and not opts.get('death'):
            h.x = h.y = 0
        # Both libraries keep the floor at z = 0 in their animated poses.
        pelvis_head = yaw @ Vector((h.x * ratio, h.y * ratio, 0)) + Vector((0, 0, hips[i].z * ratio))
        pose, out = {}, {}
        for b in order:
            if b.parent:
                base = pose[b.parent.name] @ (b.parent.matrix_local.inverted() @ b.matrix_local)
            else:
                base = b.matrix_local.copy()
            if b.name in world:
                head = pelvis_head if b.name == 'pelvis' else base.translation
                m = Matrix.Translation(head) @ world[b.name].to_matrix().to_4x4()
            elif fingers and b.name in fingers:
                m = base @ fingers[b.name].to_matrix().to_4x4()
            else:
                m = base
            pose[b.name] = m
            basis = base.inverted() @ m
            out[b.name] = (basis.to_translation(), basis.to_quaternion())
        frames.append(out)
    return frames


def loop_cut(samples, shortest, longest):
    """The most seamless gait cycle in a mocap take: the frame pair whose limb poses match best."""
    keys = ('thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'spine02')
    a, b = int(shortest * FPS), int(longest * FPS)
    best = None
    for i in range(len(samples) - a):
        for j in range(i + a, min(len(samples), i + b + 1)):
            d = sum(1 - abs(samples[i][k].dot(samples[j][k])) for k in keys)
            d += abs(samples[i]['@hips'].z - samples[j]['@hips'].z) * .5
            if best is None or d < best[0]:
                best = (d, i, j)
    _, i, j = best
    print(f'    loop {i / FPS:.2f}-{j / FPS:.2f}s (error {best[0]:.4f})')
    return samples[i:j + 1]


def assign(rig, act):
    ad = rig.animation_data_create()
    ad.action = act
    if hasattr(ad, 'action_slot') and act.slots:
        ad.action_slot = act.slots[0]


def write_action(rig, name, frames, stretch=1.):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    assign(rig, act)
    n = len(frames)
    xs = [1 + i * stretch for i in range(n)]
    for b in rig.data.bones:
        bn = b.name
        if bn not in frames[0]:
            continue
        prev = None
        qs = []
        for fr in frames:
            q = fr[bn][1].copy()
            if prev is not None and q.dot(prev) < 0:
                q.negate()
            qs.append(q)
            prev = q
        chans = [('rotation_quaternion', 4, [tuple(q) for q in qs])]
        if bn == 'pelvis':
            chans.append(('location', 3, [tuple(fr[bn][0]) for fr in frames]))
        for prop, size, vals in chans:
            for ax in range(size):
                path = f'pose.bones["{bn}"].{prop}'
                if hasattr(act, 'fcurve_ensure_for_datablock'):
                    fc = act.fcurve_ensure_for_datablock(rig, path, index=ax)
                else:
                    fc = act.fcurves.new(path, index=ax, action_group=bn)
                fc.keyframe_points.add(n)
                co = [c for x, v in zip(xs, vals) for c in (x, v[ax])]
                fc.keyframe_points.foreach_set('co', co)
                fc.keyframe_points.foreach_set('interpolation', [1] * n)  # LINEAR
                fc.update()
    assign(rig, act)
    return act


def channel(act, bone, prop, ax):
    for fc in iter_fcurves(act):
        if fc.data_path == f'pose.bones["{bone}"].{prop}' and fc.array_index == ax:
            return fc


def iter_fcurves(act):
    if hasattr(act, 'layers') and act.layers:
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    yield from bag.fcurves
    else:
        yield from act.fcurves


def lowest(low, frames_range):
    scene = bpy.context.scene
    out = []
    for f in frames_range:
        scene.frame_set(f)
        graph = bpy.context.evaluated_depsgraph_get()
        ev = low.evaluated_get(graph)
        me = ev.to_mesh()
        a = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', a)
        out.append(a.reshape(-1, 3)[:, 2].min())
        ev.to_mesh_clear()
    return out


def clips(name, spec, rig, low, sources, fingers):
    made = []
    plan = dict(CLIPS)
    plan.update(CLIP_OVERRIDES.get(name, {}))
    for clip, (srcname, src_clip, t0, t1, opts) in plan.items():
        src = sources[src_clip] if srcname == 'cmu' else sources[srcname]
        key = (src_clip, t0, t1, opts.get('cycle'), opts.get('reverse'), opts.get('warp'))
        if key not in src.cache:
            src.cache[key] = src.sample(src_clip, t0, t1, opts.get('reverse', False), opts.get('warp', 1.))
            if opts.get('cycle'):
                src.cache[key] = loop_cut(src.cache[key], *opts['cycle'])
        samples = src.cache[key]
        # Attacks already fold the body forward; the permanent hunch applies to the other standing clips.
        hunch = spec.get('hunch', 0) if not opts.get('death') and not clip.startswith('attack') else 0
        opts = dict(opts, face=srcname == 'cmu')
        frames = retarget(samples, src, rig, opts, hunch, None if srcname != 'cmu' else fingers)
        if opts.get('settle'):
            # The take ends with knees bent and feet raised; let the legs fall flat as the body comes to rest.
            n = len(frames)
            for i, fr in enumerate(frames):
                w = smooth((i / (n - 1) - (1 - opts['settle'])) / opts['settle']) * .9
                for b, (loc, q) in list(fr.items()):
                    if b.startswith(('thigh', 'calf', 'foot', 'ball')):
                        fr[b] = (loc, q.slerp(Quaternion(), w))
        stretch = 1 / opts.get('speed', 1)
        if spec.get('slow') and clip in ('walk', 'idle'):
            stretch *= spec['slow']
        act = write_action(rig, f'{name}/{clip}', frames, stretch)
        # Ground contact: loops get one offset so the lowest foot touches the ground; deaths are corrected per frame
        # so the body never sinks or floats and the corpse ends lying on the ground.
        n = len(frames)
        last = int(round(1 + (n - 1) * stretch))
        lows = lowest(low, range(1, last + 1))
        loc_z = [channel(act, 'pelvis', 'location', ax) for ax in range(3)]
        to_local = rig.data.bones['pelvis'].matrix_local.to_3x3().inverted()
        if opts.get('death'):
            corr = [-z - .006 for z in lows]
            # Smooth the correction a little so it never jitters.
            corr = [sum(corr[max(0, j - 2):j + 3]) / len(corr[max(0, j - 2):j + 3]) for j in range(len(corr))]
        else:
            corr = [-min(lows)] * len(lows)
        for fc_i, fc in enumerate(loc_z):
            for kp in fc.keyframe_points:
                j = min(len(corr) - 1, max(0, int(round(kp.co.x)) - 1))
                kp.co.y += (to_local @ Vector((0, 0, corr[j])))[fc_i]
            fc.update()
        made.append(act)
        print(f'  {name}/{clip}: {src_clip} {n} frames, ground {min(lows):+.3f}..{max(lows):+.3f} -> '
              f'end {lows[-1] + corr[-1]:+.3f}')
    ad = rig.animation_data_create()
    for action in made:
        track = ad.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, int(action.frame_range[0]), action)
        if hasattr(strip, 'action_slot') and action.slots:
            strip.action_slot = action.slots[0]
        track.mute = True
    ad.action = next(a for a in made if a.name.endswith('/walk'))
    if hasattr(ad, 'action_slot') and ad.action.slots:
        ad.action_slot = ad.action.slots[0]
    return made


def load_sources(src, work):
    scene = bpy.context.scene
    sources = {}
    for key, path, mapping in (('ual2', work / 'ual2.glb', UAL2_MAP), ('ual1', work / 'ual1.glb', UAL1_MAP)):
        obs, acts = set(bpy.data.objects), set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=str(path))
        new = [o for o in bpy.data.objects if o not in obs]
        rig = next(o for o in new if o.type == 'ARMATURE')
        for o in new:
            if o.type == 'MESH':
                bpy.data.objects.remove(o, do_unlink=True)
        actions = {a.name.split('.')[0] if a.name[-4:-3] == '.' else a.name: a for a in bpy.data.actions if a not in acts}
        # The importer stacks every clip as an unmuted NLA track; only the active action may drive the pose.
        ad = rig.animation_data
        while ad and ad.nla_tracks:
            ad.nla_tracks.remove(ad.nla_tracks[0])
        sources[key] = Source(rig, mapping, scene.render.fps, actions)
    trials = {c[1] for plan in [CLIPS, *CLIP_OVERRIDES.values()] for c in plan.values() if c[0] == 'cmu'}
    for bvh in sorted(src / (t + '.bvh') for t in trials):
        obs, acts = set(bpy.data.objects), set(bpy.data.actions)
        bpy.ops.import_anim.bvh(filepath=str(bvh), global_scale=.056444, use_fps_scale=False, update_scene_fps=False,
                                update_scene_duration=False, rotate_mode='NATIVE', axis_forward='-Z', axis_up='Y')
        rig = next(o for o in bpy.data.objects if o not in obs)
        act = next(a for a in bpy.data.actions if a not in acts)
        rate = 1 / float(next(l for l in bvh.read_text().splitlines() if l.startswith('Frame Time')).split(':')[1])
        # Each CMU trial is its own skeleton, looked up by trial name.
        sources[bvh.stem] = Source(rig, CMU_MAP, rate, {bvh.stem: act}, upright_fix=True)
    for s in sources.values():
        s.cache = {}
    return sources


def finger_rest(sources, rig):
    """Relaxed, half-curled zombie fingers for mocap without finger data, taken from the UAL zombie idle."""
    src = sources['ual2']
    samples = src.sample('Zombie_Idle_Loop', 0, .05)[:1]
    frames = retarget(samples, src, rig, dict(loop=True))
    return {b: q for b, (_, q) in frames[0].items() if b.startswith(('thumb', 'index', 'middle', 'ring', 'pinky'))}


OUT_TEX = None


def sheet(made, rows, path, cols=6, cell=230):
    """Contact sheet: one row per (archetype, clip), `cols` evenly spaced frames, on a ground plane with shadows."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples = 8
    scene.render.resolution_x = scene.render.resolution_y = cell
    scene.render.film_transparent = False
    world = bpy.data.worlds.new('SheetWorld')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.16, .17, .19, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = .9
    scene.world = world
    hidden = [o for o in scene.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=40)
    ground = bpy.context.object
    gm = bpy.data.materials.new('SheetGround')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.32, .31, .29, 1)
    ground.data.materials.append(gm)
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(40), 0, math.radians(30)))
    sun = bpy.context.object
    sun.data.energy = 3.2
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    tmp = Path(bpy.app.tempdir) / 'sheet'
    tmp.mkdir(exist_ok=True)
    grid = []
    for name, clip in rows:
        rig, low, _ = made[name]
        act = bpy.data.actions[f'{name}/{clip}']
        assign(rig, act)
        f0, f1 = act.frame_range
        copies = []
        for i in range(cols):
            scene.frame_set(int(round(f0 + (f1 - f0) * i / (cols - 1))))
            graph = bpy.context.evaluated_depsgraph_get()
            me = bpy.data.meshes.new_from_object(low.evaluated_get(graph), depsgraph=graph)
            me.transform(low.matrix_world)
            copies.append(bpy.data.objects.new('SheetPose', me))
        pts = [Vector(v.co) for c in copies for v in c.data.vertices]
        lo = Vector(map(min, zip(*pts)))
        hi = Vector(map(max, zip(*pts)))
        mid = (lo + hi) / 2
        view = Vector((-.62, -1, .3)).normalized()
        cam.location = mid + view * 12
        cam.rotation_euler = (-view).to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = max(hi.z - lo.z, (hi.xy - lo.xy).length) * 1.12
        row = []
        for i, c in enumerate(copies):
            scene.collection.objects.link(c)
            scene.render.filepath = str(tmp / f'{name}_{clip}_{i}.png')
            bpy.ops.render.render(write_still=True)
            scene.collection.objects.unlink(c)
            row.append(scene.render.filepath)
        for c in copies:
            me = c.data
            bpy.data.objects.remove(c)
            bpy.data.meshes.remove(me)
        grid.append(row)
    W, H = cell * cols, cell * len(grid)
    big = np.zeros((H, W, 4), np.float32)
    for r, row in enumerate(grid):
        for c, p in enumerate(row):
            im = bpy.data.images.load(p)
            px = np.array(im.pixels[:], np.float32).reshape(cell, cell, 4)
            big[H - (r + 1) * cell:H - r * cell, c * cell:(c + 1) * cell] = px
            bpy.data.images.remove(im)
    out = bpy.data.images.new('Sheet', W, H, alpha=True)
    out.pixels = big.ravel()
    out.filepath_raw = str(path)
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    for o in (ground, sun, cam):
        bpy.data.objects.remove(o)
    for o in hidden:
        o.hide_render = False
    scene.world = None
    print('sheet', path)


def portraits(made, path, cell=300):
    """Close-ups for review: each archetype's face and left hand in its idle pose."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = scene.render.resolution_y = cell
    world = bpy.data.worlds.new('PortraitWorld')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.3, .32, .35, 1)
    scene.world = world
    bpy.ops.object.light_add(type='SUN', rotation=(math.radians(55), 0, math.radians(-35)))
    sun = bpy.context.object
    sun.data.energy = 3
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.lens = 85
    shown = [o for o in scene.objects if not o.hide_render and o.type == 'MESH']
    tmp = Path(bpy.app.tempdir) / 'portrait'
    tmp.mkdir(exist_ok=True)
    files = []
    for name, (rig, low, lod) in made.items():
        assign(rig, bpy.data.actions[f'{name}/idle'])
        scene.frame_set(1)
        for o in shown:
            o.hide_render = o is not low
        for part, bone, dist, off in (('face', 'Skull', .75, Vector((.25, -1, .05))), ('hand', 'hand_l', .62, Vector((.5, -1, .3)))):
            pb = rig.pose.bones[bone]
            tgt = rig.matrix_world @ (pb.head if part == 'face' else (pb.head * .4 + pb.tail * .6))
            cam.location = tgt + off.normalized() * dist * rig.data.bones['pelvis'].head_local.z
            cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
            scene.render.filepath = str(tmp / f'{name}_{part}.png')
            bpy.ops.render.render(write_still=True)
            files.append(scene.render.filepath)
    for o in shown:
        o.hide_render = False
    W, H = cell * len(files), cell
    big = np.zeros((H, W, 4), np.float32)
    for c, p in enumerate(files):
        im = bpy.data.images.load(p)
        big[:, c * cell:(c + 1) * cell] = np.array(im.pixels[:], np.float32).reshape(cell, cell, 4)
        bpy.data.images.remove(im)
    out = bpy.data.images.new('Portraits', W, H, alpha=True)
    out.pixels = big.ravel()
    out.filepath_raw = str(path)
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    bpy.data.objects.remove(sun)
    bpy.data.objects.remove(cam)
    scene.world = None


def sheets(made):
    out = Path('docs/asset-previews').resolve()
    out.mkdir(parents=True, exist_ok=True)
    names = list(made)
    portraits(made, out / 'infected-closeups.png')
    sheet(made, [(n, c) for n in names for c in ('death1', 'death2')], out / 'infected-deaths.png')
    sheet(made, [(n, c) for n in names for c in ('walk', 'run', 'attack1', 'stagger')], out / 'infected-clips.png',
          cols=5, cell=190)
    for name, (rig, low, lod) in made.items():
        assign(rig, bpy.data.actions[f'{name}/walk'])
    bpy.context.scene.frame_set(1)


def build(src):
    global OUT_TEX
    src = Path(src).resolve()
    work = unpack(src)
    OUT_TEX = src.parent / 'infected-tex'
    OUT_TEX.mkdir(exist_ok=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    import os
    only = os.getenv('ONLY')
    kit = Kit(src, work)
    sources = load_sources(src, work)
    made = {}
    for name, spec in ARCHETYPES.items():
        if only and name not in only.split(','):
            continue
        rig, low, lod = archetype(name, spec, kit, work)
        fingers = finger_rest(sources, rig)
        clips(name, spec, rig, low, sources, fingers)
        made[name] = (rig, low, lod)
    # Drop the source skeletons and their clips; only the five rigs and their actions are exported.
    keep = {a for name in made for a in bpy.data.actions if a.name.startswith(name + '/')}
    rigs = {rig for rig, _, _ in made.values()}
    for o in list(bpy.data.objects):
        if o not in rigs and o.parent not in rigs:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a not in keep:
            bpy.data.actions.remove(a)
    for img in [i for i in bpy.data.images if not i.users]:
        bpy.data.images.remove(img)
    for m in [m for m in bpy.data.materials if not m.users]:
        bpy.data.materials.remove(m)
    scene.frame_set(1)
    return made
