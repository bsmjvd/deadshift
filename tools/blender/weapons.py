"""Deadshift viewmodels: realistic guns held by realistic forearms, plus the Wraith Karambit.

Viewmodel frame (metres): +Y down the barrel, +Z up, the trigger hand's grip centre at Y=0
and the bore at Z=0.075 (the muzzle-flash height). Every weapon is an empty `<id>` with:
  <id>_frame   the gun body                <id>_mag    magazine / cylinder / ammo box
  <id>_slide   slide, bolt, pump, hammer   <id>_arm_r  <id>_arm_l  the posed forearms
plus lmg_cover (the feed cover) and an <id>_LOD1. The shotgun's mag is its loading shell.
The knife (tools/blender/knife.py) joins the same bundle: `knife` -> `knife_frame`, `knife_arm_r`
(a gloved right hand posed around the handle) and `knife_LOD1` -> `knife_frame_LOD1`.
Pistol and sniper are the CC0 Poly Haven models (Mateusz Sadek), decimated; the other six
are modeled in tools/blender/guns.py. Arms: tools/blender/arms.py (CC0 MakeHuman assets).
Sources are pinned in tools/quaternius-sources.json and fetched by tools/assets.mjs.
"""
import bpy, bmesh, math, os, sys
from math import radians, sin, cos
from pathlib import Path
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish
import arms, gunkit, guns, knife

args = sys.argv[sys.argv.index('--') + 1:]
cache = Path(args[args.index('--cache') + 1] if '--cache' in args else '.cache').resolve()
begin()


# ---------------------------------------------------------------- Poly Haven guns
def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    objs = [o for o in bpy.data.objects if o not in before]
    for o in objs:
        if o.type == 'MESH':
            o.data = o.data.copy()
            o.data.transform(o.matrix_world)
    for o in objs:
        o.parent = None
        o.matrix_world = Matrix()
    meshes = {o.name: o for o in objs if o.type == 'MESH'}
    for o in objs:
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    return meshes


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = objs[0]
    o.name = o.data.name = name
    return o


def decimate(obj, target):
    before = gunkit.tris(obj)
    if before > target:
        mod = obj.modifiers.new('dec', 'DECIMATE')
        mod.ratio = target / before
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier='dec')
    return obj


def place_parts(name, parts, matrix, origins):
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    for group, obj in parts.items():
        obj.data.transform(matrix)
        pivot = Vector(origins.get(group, (0, 0, 0)))
        obj.data.transform(Matrix.Translation(-pivot))
        obj.location = pivot
        obj.parent = root
        obj.name = obj.data.name = f'{name}_{group}'
    return root


def pistol():
    """Poly Haven service_pistol, wood-grip variant: frame (with hammer and trigger), slide, magazine."""
    objs = import_gltf(cache / 'polyhaven/service_pistol/service_pistol_1k.gltf')
    get = lambda n: objs['service_pistol_' + n]
    mag = get('magazine_empty')
    mag.data.transform(Matrix.Translation((.1, 0, -.15)))   # seat it in the grip
    for n in ('pistol_b', 'slide_b', 'hammer_b', 'trigger_b', 'magazine_loaded', 'bullet'):
        bpy.data.objects.remove(get(n), do_unlink=True)
    frame = join([get('pistol_a'), get('hammer_a'), get('trigger_a')], 'frame')
    parts = dict(frame=decimate(frame, 2300), slide=decimate(get('slide_a'), 900), mag=decimate(mag, 450))
    # Source: barrel +X, bore at z=0.061, grip centre x=-0.008 z=-0.02.
    m = Matrix.Translation((0, .008, .014)) @ Matrix.Rotation(radians(90), 4, 'Z')
    root = place_parts('pistol', parts, m, dict(slide=(0, .03, .077), mag=(0, 0, -.006)))
    return root, parts, dict(grip=(0, -.006), sight=.092, muzzle=.182, rake=14, trigger=(.06, .036))


def sniper():
    """Poly Haven bolt_action_rifle_7_62: rifle, bolt, scope; the box magazine is split off to detach."""
    objs = import_gltf(cache / 'polyhaven/bolt_action_rifle_7_62/bolt_action_rifle_7_62_1k.gltf')
    get = lambda n: objs['bolt_action_rifle_7_62' + n]
    for n in ('_wrap', '_bullet_54mm'):
        bpy.data.objects.remove(get(n), do_unlink=True)
    body = get('')
    # Loose parts of the stock mesh: the box magazine sits under the receiver at x -0.245..-0.155.
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new()
    bm.from_mesh(body.data)
    seen, mag_faces = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        comp, stack = [f], [f]
        seen.add(f)
        while stack:
            for e in stack.pop().edges:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g)
                        comp.append(g)
                        stack.append(g)
        pts = [v.co for g in comp for v in g.verts]
        lo = Vector(map(min, zip(*pts))); hi = Vector(map(max, zip(*pts)))
        c = (lo + hi) / 2
        if -.25 < c.x < -.15 and c.z < .01 and hi.z < .03 and (hi.x - lo.x) < .1:
            mag_faces += comp
    for f in bm.faces:
        f.select = f in set(mag_faces)
    bm.to_mesh(body.data)
    bm.free()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    mag = [o for o in bpy.context.selected_objects if o is not body][0]
    print('sniper magazine split:', len(mag.data.polygons), 'faces')
    frame = join([body, get('_trigger')], 'frame')
    slide = join([get('_bolt_a'), get('_bolt_b')], 'slide')
    scope = get('_scope')
    parts = dict(frame=decimate(frame, 2050), slide=decimate(slide, 480), mag=decimate(mag, 260),
                 scope=decimate(scope, 950))
    frame = join([parts['frame'], parts.pop('scope')], 'frame')
    parts['frame'] = frame
    # Source: barrel +X, bore z=0.0507, stock wrist (grip centre) x=-0.35 z=-0.01.
    m = Matrix.Translation((0, .35, .075 - .0507)) @ Matrix.Rotation(radians(90), 4, 'Z')
    mc = m @ Vector((-.2, 0, -.03))
    root = place_parts('sniper', parts, m, dict(slide=(0, .1129, .075), mag=tuple(mc)))
    return root, parts, dict(grip=(0, .0143), sight=.095, muzzle=.946, rake=12, trigger=(.062, .04))


def modeled(name):
    g, meta = guns.MODELED[name]()
    gy = meta['grip'][0]
    for objs in g.groups.values():
        for o in objs:
            o.data.transform(Matrix.Translation((0, -gy, 0)))
    origins = {k: (v[0], v[1] - gy, v[2]) for k, v in meta['origins'].items()}
    root, parts = g.build(origins)
    mm = .001
    info = dict(grip=(0, meta['grip'][1] * mm), sight=meta['sight'] * mm, muzzle=(meta['muzzle'] - gy) * mm)
    if 'support' in meta:
        info['support'] = ((meta['support'][0] - gy) * mm, meta['support'][1] * mm)
    info['trigger'] = ((meta['trigger'][0] - gy) * mm, meta['trigger'][1] * mm)
    return root, parts, info


# ---------------------------------------------------------------- arms
def grip_frame(gz, rake, out=.07, back=-.016, up=.026, yaw=.3, roll=0):
    """Right hand wrapped round a pistol grip of the given rake: palm on the right of the grip."""
    r = radians(rake)
    fingers = Vector((-yaw, cos(r), -sin(r)))
    palm = Vector((-1, .2, roll))
    return arms.frame((out, back, gz + up), fingers, palm)


def support_frame(y, z_under, side=-.026, up=0.0, forward=.035, palm=(.95, 0, .30), fingers=(.05, .20, 1.0)):
    """Left hand in a C-clamp on a handguard: palm on its left flank facing right and slightly up,
    wrist below the part so the knuckles land at the top edge and the fingers curl over the rail;
    back of the glove faces the camera and the thumb wraps the near side."""
    n = Vector(palm).normalized()
    f = Vector(fingers)
    f = (f - n * f.dot(n)).normalized()      # fingers stay in the palm plane so seating moves along n
    # Start left of the handguard and let seating slide the palm inward onto the flank.
    return arms.frame(Vector((side, y + forward, z_under + up)) - n * .05, f, n)


# Per weapon: right-hand grip (rake, frame tweaks, elbow), left hand (frame or a held-low pose).
# Elbows angle down toward the bottom corners so the forearms leave the first-person frame cleanly.
POSES = {
    'pistol': dict(rake=14, right=dict(back=-.016, up=.01), elbow_r=(.55, -.25, -.85)),
    'shotgun': dict(rake=55, right=dict(back=-.004, up=.004, yaw=.25), elbow_r=(.52, -.2, -.92),
                    left=dict(side=-.024, up=.002), elbow_l=(-.52, -.2, -.92)),
    'rifle': dict(rake=22, right=dict(), elbow_r=(.52, -.2, -.92),
                  left=dict(side=-.026, up=0.0), elbow_l=(-.52, -.2, -.92)),
    'smg': dict(rake=15, right=dict(), elbow_r=(.52, -.2, -.92),
                left=dict(side=-.022, up=0.0), elbow_l=(-.52, -.2, -.92)),
    'sniper': dict(rake=50, right=dict(back=-.004, up=.004, yaw=.25), elbow_r=(.52, -.2, -.92),
                   left=dict(side=-.022, up=-.002), elbow_l=(-.52, -.2, -.92)),
    'revolver': dict(rake=22, right=dict(back=-.012, up=.028), elbow_r=(.55, -.25, -.85)),
    'burst': dict(rake=18, right=dict(), elbow_r=(.52, -.2, -.92),
                  left=dict(side=-.025, up=.010), elbow_l=(-.52, -.2, -.92)),
    'lmg': dict(rake=18, right=dict(), elbow_r=(.52, -.2, -.92),
                left=dict(side=-.025, up=.004), elbow_l=(-.52, -.2, -.92)),
}
SUPPORT = {'pistol': None, 'revolver': None, 'sniper': (.30, .045)}


def add_arms(name, root, parts, info, R, L):
    pose = POSES[name]
    bpy.context.view_layer.update()
    bvh = arms.gun_bvh([o for o in parts.values()])
    right = grip_frame(info['grip'][1], pose['rake'], **pose['right'])
    objs = []
    # Index finger rests along the frame toward the trigger; the others and the thumb wrap the grip.
    rk = radians(pose['rake'])
    a = R.pose(f'{name}_arm_r', right, bvh, elbow=pose['elbow_r'], preset=GRIP if name in ('pistol', 'revolver') else GRIP_WIDE, solve=[], pushout=range(5),
               fit=[(0, f * cos(rk), -f * sin(rk) + u) for f in (-.05, -.04, -.03, -.02, -.01, 0, .01, .02) for u in (-.01, 0, .01)])
    right = R.placed
    objs.append(a)
    support = info.get('support') or SUPPORT.get(name)
    if support:
        left = support_frame(support[0], support[1], **pose.get('left', {}))
        b = L.pose(f'{name}_arm_l', left, bvh, elbow=pose['elbow_l'], preset=CLAMP, solve=[], pushout=range(5),
                   fit=[(x, 0, z) for x in (-.02, -.01, 0, .01, .02) for z in (0, -.01)])
        left = L.placed
    else:
        # Handguns are held two-handed: the off hand's palm on the open left grip panel, its fingers
        # wrapped over the shooting hand's fingers, thumb forward along the frame.
        a.location = right.translation
        a.data.transform(Matrix.Translation(-right.translation))
        bpy.context.view_layer.update()
        both = arms.gun_bvh([*parts.values(), a])
        a.data.transform(Matrix.Translation(right.translation))
        a.location = (0, 0, 0)
        r = radians(pose['rake'])
        left = arms.frame((-.075, .006, info['grip'][1] - .012), (.05, cos(r), -sin(r) - .25), (1, 0, .1))
        b = L.pose(f'{name}_arm_l', left, both, elbow=(-.55, -.25, -.85), preset=CUP, solve=[], pushout=range(5), gap=.003,
                   fit=[(0, y, z) for y in (-.01, 0, .01, .02) for z in (-.015, 0, .01)])
        left = L.placed
    objs.append(b)
    for obj, m in ((a, right), (b, left)):
        pivot = m.translation.copy()
        obj.data.transform(Matrix.Translation(-pivot))
        obj.location = pivot
        obj.parent = root
    # The off hand holding the magazine (or shell, cylinder, ammo box) during the reload: posed on the
    # magazine alone and parented to it, so it travels with the magazine; the viewmodel swaps it in.
    mag = parts['mag']
    g = GRAB.get(name, GRAB['default'])
    pts = [mag.matrix_world @ Vector(c) for c in mag.bound_box]
    lo = Vector(map(min, zip(*pts))); hi = Vector(map(max, zip(*pts)))
    target = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z + (hi.z - lo.z) * g['height'])) + Vector(g.get('shift', (0, 0, 0)))
    palm = Vector(g['palm']).normalized()
    hold = arms.frame(target - palm * .08, g['fingers'], palm)
    c = L.pose(f'{name}_arm_l_mag', hold, arms.gun_bvh([mag]), elbow=g['elbow'], preset=HOLD, solve=[], pushout=range(5), gap=.003,
               fit=[Vector(g['fingers']).normalized() * s for s in (-.02, -.01, 0, .01, .02)])
    pivot = L.placed.translation.copy()
    c.data.transform(Matrix.Translation(-pivot))
    c.parent = mag
    c.location = pivot - mag.matrix_world.translation
    objs.append(c)
    return objs


# Authored finger poses (degrees at the knuckle, middle and end joint; digit 4 is the thumb).
# Pistol grip: index on the trigger, the other three wrapped fully round the front strap, thumb along the
# left side. Support C-clamp / pump grip, the two-handed cup, and the hold on a magazine.
GRIP = {0: [20, 42, 20], 1: [80, 100, 58], 2: [82, 102, 58], 3: [84, 102, 56], 4: [20, 30, 16, 24]}
GRIP_WIDE = {0: [20, 42, 20], 1: [64, 80, 44], 2: [66, 82, 44], 3: [68, 84, 44], 4: [20, 30, 16, 24]}   # carbine/LMG grips, stock wrists
CLAMP = {0: [42, 58, 36], 1: [50, 66, 40], 2: [54, 68, 42], 3: [58, 70, 42], 4: [26, 36, 20, 38]}
CUP = {0: [42, 55, 32], 1: [55, 70, 42], 2: [60, 74, 44], 3: [64, 76, 44], 4: [26, 34, 18, 30]}
HOLD = {0: [50, 62, 40], 1: [55, 66, 42], 2: [58, 68, 42], 3: [60, 70, 42], 4: [24, 30, 16, 28]}

# How the off hand holds each magazine: palm normal, finger direction, height up the part, elbow.
GRAB = {
    'default': dict(palm=(1, 0, 0), fingers=(.1, .6, -.8), height=.38, elbow=(-.45, -.5, -.75)),
    'pistol': dict(palm=(1, 0, .2), fingers=(.1, .6, -.8), height=.18, shift=(0, 0, -.025), elbow=(-.5, -.6, -.6)),
    'revolver': dict(palm=(.6, 0, .8), fingers=(.5, .2, .9), height=.2, elbow=(-.6, -.6, -.5)),
    'shotgun': dict(palm=(.2, 0, 1), fingers=(1, .15, .25), height=.0, elbow=(-.5, -.6, -.6)),
    'lmg': dict(palm=(1, 0, 0), fingers=(.1, .5, -.85), height=.45, elbow=(-.45, -.5, -.75)),
}


# ---------------------------------------------------------------- knife
# The Wraith Karambit (tools/blender/knife.py): an empty `knife` (origin at the grip centre, +Y out
# along the blade, +Z through the spine) with its frame mesh and a gloved right hand wrapped round
# the handle. The fist holds the handle along the hand's radial axis: the right palm sits on the +X
# grip panel, the fingers point down and curl around the bottom and up the left flat, and the thumb
# side faces the blade (+Y) so the blade leaves the top of the fist and the ring pommel sits behind
# the pinky. Authored per-finger grip angles (degrees at the knuckle, middle and end joint; digit 4
# is the thumb) as in GRIP above, then BVH seating picks the offset where the glove closes on the
# handle with the least opening and the smallest gap.
KNIFE_GRIP = {0: [24, 44, 22], 1: [58, 84, 46], 2: [60, 86, 46], 3: [62, 88, 46], 4: [14, 24, 10, 20]}
KNIFE_POSE = dict(
    origin=(-.06, .018, -.015),        # palm centre start, left of the handle; seating slides it in along +X
    fingers=(0, 0, 1),                 # fingers up: the wrist sits below the grip and the fingers wrap the top
    palm=(1, -.2, 0),                  # palm faces the left grip panel, canted slightly back
    elbow=(.52, -.24, -.92),           # elbow toward the bottom right corner, as the gun arms
    gap=.002,
    fit_y=(-.01, 0, .01, .02, .03),
    fit_z=(-.012, 0, .012),
)
# First-person preview placement of the knife (three.js metres and XYZ radians), matching motions.ts.
KNIFE_VIEW = dict(hip=(.135, -.19, -.315), rot=(.12, .62, -.38), look=(0, .075, 0))


def add_knife(R, bake_atlas=True):
    """Build the knife root + LOD into the current scene and pose the gloved right hand on it."""
    root, mesh, low, mats = knife.make_knife(bake_atlas=bake_atlas)
    bpy.context.view_layer.update()
    bvh = arms.gun_bvh([mesh])
    p = KNIFE_POSE
    n = Vector(p['palm']).normalized()
    f = Vector(p['fingers'])
    f = (f - n * f.dot(n)).normalized()      # fingers stay in the palm plane so seating moves along n
    place = arms.frame(Vector(p['origin']), f, n)
    a = R.pose('knife_arm_r', place, bvh, elbow=p['elbow'], preset=KNIFE_GRIP, solve=[], pushout=range(5),
               gap=p['gap'], fit=[(0, y, z) for y in p['fit_y'] for z in p['fit_z']])
    placed = R.placed
    pivot = placed.translation.copy()
    a.data.transform(Matrix.Translation(-pivot))
    a.location = pivot
    a.parent = root
    print('KNIFE grip at', tuple(round(v, 4) for v in pivot))
    print(f'WEAPON knife gun_tris={gunkit.tris(mesh)} arm_tris={gunkit.tris(a)} lod_tris={gunkit.tris(low) if low else 0}')
    wrap(a)
    print('KNIFE arm', a.name, 'knife tris', gunkit.tris(mesh), 'LOD1', gunkit.tris(low) if low else 0)
    return root, mesh, low, [a]


def wrap(obj):
    """Give a moving part an empty of its own: gltf-transform's meshopt quantization folds a dequantization
    scale and offset into the TRS of nodes that carry meshes, so the game animates the empty `<id>_<part>`
    (its origin is the part's pivot) and the mesh rides along as `<id>_<part>_mesh`."""
    name = obj.name
    empty = bpy.data.objects.new(name + '_pivot', None)
    bpy.context.collection.objects.link(empty)
    empty.parent = obj.parent
    empty.location = obj.location.copy()
    kids = list(obj.children)
    obj.name = obj.data.name = name + '_mesh'
    empty.name = name
    obj.parent = empty
    obj.location = (0, 0, 0)
    for kid in kids:
        kid.parent = empty
    return empty


def add_lod(name, parts):
    lod = bpy.data.objects.new(name + '_LOD1', None)
    bpy.context.collection.objects.link(lod)
    lows = []
    for obj in parts:
        low = obj.copy()
        low.data = obj.data.copy()
        low.name = obj.name + '_LOD1'
        low.parent = lod
        bpy.context.view_layer.update()
        low.matrix_world = obj.matrix_world.copy()
        bpy.context.collection.objects.link(low)
        dec = low.modifiers.new('LOD', 'DECIMATE')
        dec.ratio = .4
        bpy.context.view_layer.objects.active = low
        bpy.ops.object.modifier_apply(modifier='LOD')
        lows.append(low)
    full = sum(gunkit.tris(o) for o in parts)
    print(name, full, 'triangles', sum(gunkit.tris(o) for o in lows), 'LOD1')


ORDER = ['pistol', 'shotgun', 'rifle', 'smg', 'sniper', 'revolver', 'burst', 'lmg']
ALL = ORDER + ['knife']
only = os.environ.get('WEAPONS_ONLY', '').split(',') if os.environ.get('WEAPONS_ONLY') else ALL
files = arms.extract(cache / 'makehuman/makehuman_system_assets_cc0.zip', cache / 'makehuman/extract')
rest = arms.Rest(files)
R, L = arms.Arm(rest, 'R'), arms.Arm(rest, 'L')
for name in only:
    if name == 'knife':
        continue
    if name == 'pistol':
        root, parts, info = pistol()
    elif name == 'sniper':
        root, parts, info = sniper()
    else:
        root, parts, info = modeled(name)
    gun = list(parts.values())
    arm_objs = add_arms(name, root, parts, info, R, L)
    gun_tris = sum(gunkit.tris(o) for o in gun)
    arm_tris = sum(gunkit.tris(o) for o in arm_objs)
    print(f'WEAPON {name} gun_tris={gun_tris} arm_tris={arm_tris} sight={info["sight"]:.3f} muzzle={info["muzzle"]:.3f} '
          + ' '.join(f'{o.name}@({o.location.x:.3f},{o.location.y:.3f},{o.location.z:.3f})' for o in [*gun, *arm_objs]))
    add_lod(name, gun)
    for obj in [o for o in gun if not o.name.endswith('_frame')] + arm_objs:
        wrap(obj)
if 'knife' in only:
    knife_root = add_knife(R, bake_atlas=not os.environ.get('KNIFE_NOBAKE'))[0]
else:
    knife_root = None
bpy.data.objects.remove(rest.obj, do_unlink=True)


def previews(names):
    """docs/asset-previews/<id>.png: the bare gun three-quarter view beside the first-person view with arms."""
    import numpy as np
    from mathutils import Euler
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples = 16
    scene.render.resolution_x, scene.render.resolution_y = 560, 420
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.34, .35, .37, 1)
    for rot, energy, tint in (((50, 0, 35), 3.2, (1, .93, .85)), ((65, 0, 215), 1.4, (.75, .85, 1)), ((110, 0, 120), .8, (1, .9, .8))):
        light = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
        light.data.energy, light.data.color = energy, tint
        light.rotation_euler = [radians(v) for v in rot]
        scene.collection.objects.link(light)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.clip_start = .01
    roots = {o.name: o for o in scene.objects if o.parent is None}
    out_dir = Path('docs/asset-previews').resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp = cache / 'weapon-previews'
    tmp.mkdir(parents=True, exist_ok=True)
    three = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # three.js axes -> Blender
    for name in names:
        root = roots[name]
        meshes = [o for o in root.children_recursive if o.type == 'MESH']
        for o in scene.objects:
            o.hide_render = o.type == 'MESH' and o not in meshes
        saved = root.matrix_world.copy()
        shots = []
        # Left: the gun alone, three-quarter from the right.
        for o in meshes:
            o.hide_render = '_arm_' in o.name
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in meshes if '_arm_' not in o.name for c in o.bound_box]
        lo = Vector(map(min, zip(*pts))); hi = Vector(map(max, zip(*pts)))
        mid, size = (lo + hi) / 2, (hi - lo).length
        d = Vector((1, -.42, .3)).normalized()
        cam.data.angle_y = radians(30)
        cam.location = mid + d * size * 1.55
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        shots.append(tmp / f'{name}-gun.png')
        scene.render.filepath = str(shots[-1])
        bpy.ops.render.render(write_still=True)
        # Right: the hip first-person view, camera at the eye looking down at the hands.
        for o in meshes:
            o.hide_render = '_arm_l_mag' in o.name
        view = KNIFE_VIEW if name == 'knife' else dict(hip=(.144, -.213, -.405), rot=(.045, .075, -.05), look=(0, .12, .03))
        root.matrix_world = three @ Matrix.Translation(view['hip']) @ Euler(view['rot']).to_matrix().to_4x4() @ three.inverted()
        bpy.context.view_layer.update()
        look = root.matrix_world @ Vector(view['look'])
        cam.location = Vector((0, 0, 0))
        cam.data.angle_y = radians(50)
        cam.rotation_euler = look.normalized().to_track_quat('-Z', 'Y').to_euler()
        shots.append(tmp / f'{name}-fps.png')
        scene.render.filepath = str(shots[-1])
        bpy.ops.render.render(write_still=True)
        root.matrix_world = saved
        imgs = [bpy.data.images.load(str(p)) for p in shots]
        w, h = imgs[0].size
        px = [np.array(i.pixels[:]).reshape(h, w, 4) for i in imgs]
        sheet = bpy.data.images.new(f'{name}_sheet', w * 2, h)
        sheet.pixels[:] = np.concatenate(px, axis=1).ravel()
        sheet.filepath_raw = str(out_dir / f'{name}.png')
        sheet.file_format = 'PNG'
        sheet.save()
        for i in imgs:
            bpy.data.images.remove(i)
        bpy.data.images.remove(sheet)
        print('PREVIEW', out_dir / f'{name}.png')


def knife_debug(root):
    """Close-up orbit of the held knife into .cache/knife-debug/*.png (for look-dev; KNIFE_DEBUG=1)."""
    import numpy as np
    from mathutils import Euler
    scene = bpy.context.scene
    cam = scene.camera
    out = cache / 'knife-debug'
    out.mkdir(parents=True, exist_ok=True)
    meshes = [o for o in root.children_recursive if o.type == 'MESH']
    for o in scene.objects:
        if o.type == 'MESH':
            o.hide_render = o not in meshes
    saved = root.matrix_world.copy()
    root.matrix_world = Matrix()
    bpy.context.view_layer.update()
    target = Vector((0, .06, 0))
    cam.data.type = 'PERSP'
    cam.data.lens = 50
    cam.data.angle_y = radians(32)
    shots = []
    for k, d in enumerate([(1, -.45, .35), (.2, -.9, .25), (-1, -.35, .2), (0, .15, 1.2), (.8, .5, -.1)]):
        dirv = Vector(d).normalized()
        cam.location = target + dirv * .48
        cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.resolution_x = scene.render.resolution_y = 560
        scene.render.filepath = str(out / f'view-{k}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(scene.render.filepath)
    root.matrix_world = saved
    imgs = [bpy.data.images.load(str(p)) for p in shots]
    w, h = imgs[0].size
    px = [np.array(i.pixels[:]).reshape(h, w, 4) for i in imgs]
    grid = np.concatenate([np.concatenate(px[0:3], axis=1), np.concatenate([px[3], px[4], px[4]], axis=1)], axis=0)
    sheet = bpy.data.images.new('knife_debug', w * 3, h * 2)
    sheet.pixels[:] = grid.ravel()
    sheet.filepath_raw = str(out / 'sheet.png')
    sheet.file_format = 'PNG'
    sheet.save()
    print('KNIFE DEBUG', out / 'sheet.png')


want_previews = '--no-preview' not in args
if want_previews:
    sys.argv.append('--no-preview')   # pipeline's generic contact sheet would be all sleeves; ours follows
finish('weapons')
if want_previews:
    previews(only)
    if knife_root is not None and os.environ.get('KNIFE_DEBUG'):
        knife_debug(knife_root)

