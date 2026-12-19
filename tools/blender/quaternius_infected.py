"""Rig Quaternius's CC0 Zombie Apocalypse Kit zombies as Deadshift's five infected archetypes.

Each archetype keeps its source rig and clips, so it gets its own armature node `<Name>Rig` whose
bones keep the source names (Torso is renamed Chest). Clips are exported as `<Name>/<clip>` on that
rig. The palette atlas is resampled into vertex colours, the skin is repainted per archetype and the
eyes move to a `<Name>Glow` material. A `Skull` bone marks the head centre for headshots.
"""
import re
from math import radians
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector, noise

# Source file stem, height in metres before the game's per-species scale, width/depth stretch,
# repainted skin, glowing eye colour, run clip and triangle budget.
ARCHETYPES = {
    'Walker': dict(source='ZombieBasic', height=1.86, stretch=(1, 1), skin=0x6b7a4e, eye=0xffb347,
                   run='Run', budget=5800, seed=11),
    'Runner': dict(source='ZombieBasic', height=1.92, stretch=(.8, .84), skin=0xa29d8c, eye=0xff7a2a,
                   run='Run_Arms', budget=5800, seed=23),
    'Tank': dict(source='ZombieChubby', height=1.8, stretch=(1.26, 1.18), skin=0x74647a, eye=0xffa040,
                 run='Run', budget=5800, seed=37),
    'Spitter': dict(source='ZombieChubby', height=1.8, stretch=(.84, .9), skin=0x97a23c, eye=0xc8ff50,
                    tongue=0x7fd41c, run='Run', budget=5800, seed=41),
    'Boss': dict(source='ZombieArm', height=1.86, stretch=(1, 1), skin=0x8a4632, eye=0xff5a1a,
                 run='Run', budget=11000, seed=53),
}
# Palette skin of each source model (sRGB swatch of the shared atlas).
SOURCE_SKIN = {'ZombieBasic': (.46, .59, .32), 'ZombieChubby': (.37, .39, .59), 'ZombieArm': (.59, .46, .15)}
# Game clip -> source action, plus how a missing clip is derived.
CLIPS = {
    'idle': 'Idle', 'walk': 'Walk', 'run': None, 'attack1': 'Punch', 'attack2': 'Run_Attack',
    'hit_front': 'HitReact', 'stagger': 'HitReact', 'death1': 'Death', 'death2': 'Death',
}
LOWER = re.compile(r'^(Root|Body|UpperLeg|LowerLeg|Foot|PoleTarget)')
LOD_RATIO = .4


def srgb(c):
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def hexlin(h):
    return srgb(tuple((h >> s & 255) / 255 for s in (16, 8, 0)))


def tris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def import_source(path):
    objects, actions = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in objects]
    for o in [o for o in new if o.type == 'MESH' and not o.parent]:
        # An unskinned helper sphere ships beside every kit character.
        new.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)
    rig = next(o for o in new if o.type == 'ARMATURE')
    clips = {re.sub(r'\.\d{3}$', '', a.name): a for a in bpy.data.actions if a not in actions}
    return rig, [o for o in new if o.type == 'MESH'], clips


def rest(rig):
    if rig.animation_data:
        rig.animation_data.action = None
    for b in rig.pose.bones:
        b.location, b.rotation_quaternion, b.scale = (0, 0, 0), (1, 0, 0, 0), (1, 1, 1)
    bpy.context.view_layer.update()


def dominant(obj, me):
    names = {g.index: g.name for g in obj.vertex_groups}
    out = []
    for v in me.vertices:
        best = max(v.groups, key=lambda g: g.weight, default=None)
        out.append(names[best.group] if best else None)
    return out


def paint(obj, name, spec, source):
    """Resample the palette atlas into corner colours, repaint the skin and route the eyes to Glow."""
    me = obj.data
    image = next(n.image for m in me.materials if m and m.use_nodes
                 for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)
    width, height = image.size
    pixels = image.pixels[:]
    # Some kit meshes import a white COLOR_0 layer; it would shadow the repaint.
    while me.color_attributes:
        me.color_attributes.remove(me.color_attributes[0])
    # Adding the colour layer reallocates corner data, so read the UVs only afterwards.
    color = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = color
    uv = [tuple(l.uv) for l in me.uv_layers.active.data]
    bones = dominant(obj, me)
    skin_src = Vector(SOURCE_SKIN[source]).normalized()
    skin = Vector(hexlin(spec['skin']))
    src_lum = sum(SOURCE_SKIN[source]) / 3
    eye = hexlin(spec['eye'])
    seed = spec['seed']
    glow = []
    for face in me.polygons:
        c = Vector((0, 0))
        for li in face.loop_indices:
            c += Vector(uv[li])
        c /= face.loop_total
        x = min(width - 1, max(0, int(c.x * width)))
        y = min(height - 1, max(0, int(c.y * height)))
        i = (y * width + x) * 4
        swatch = Vector(pixels[i:i + 3])
        votes = {}
        for vi in face.vertices:
            votes[bones[vi]] = votes.get(bones[vi], 0) + 1
        bone = max(votes, key=votes.get)
        is_eye = max(swatch) < .1 and bone in ('Head', 'Eyelid.L', 'Eyelid.R')
        is_skin = swatch.length > .05 and (swatch.normalized() - skin_src).length < .09
        glow.append(is_eye)
        for li in face.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co
            if is_eye:
                rgb = eye
            elif bone.startswith('Tongue') and 'tongue' in spec:
                rgb = Vector(hexlin(spec['tongue'])) * (.8 + .3 * noise.noise(p * 14))
            elif is_skin:
                # Mottled, bruised dead skin keeps the source's shading steps between swatches.
                shade = (sum(swatch) / 3) / src_lum
                mottle = .86 + .2 * noise.noise(p * 9 + Vector((seed, 0, 0)))
                bruise = max(0, noise.noise(p * 3.2 + Vector((0, seed, 0))) - .25) * 1.4
                rgb = Vector(skin) * shade * mottle
                rgb = rgb.lerp(Vector(hexlin(0x4d3346)), min(.55, bruise))
            else:
                # Clothing and props: desaturated, grimy versions of the source palette.
                lin = Vector(srgb(tuple(swatch)))
                grey = sum(lin) / 3
                rgb = lin.lerp(Vector((grey, grey, grey)), .3) * (.82 + .14 * noise.noise(p * 7 + Vector((0, 0, seed))))
            if not is_eye:
                # Dirt climbs from the feet; dried blood blotches the torso, arms and mouth.
                dirt = max(0, .32 - p.z) * 1.6
                rgb = Vector(rgb).lerp(Vector(hexlin(0x2e261c)), min(.6, dirt))
                blood = noise.noise(p * 6.5 + Vector((seed * 2.3, 1.7, 0)))
                if blood > .42 and p.z > .35:
                    rgb = Vector(rgb).lerp(Vector(hexlin(0x4a0a08)), min(.85, (blood - .42) * 6))
            color.data[li].color = (*rgb, 1)
    me.materials.clear()
    # One shared vertex-coloured skin for every archetype; only the eye glow differs.
    for label, lit in (('Infected', False), (name + 'Glow', True)):
        if not lit and label in bpy.data.materials:
            me.materials.append(bpy.data.materials[label])
            continue
        mat = bpy.data.materials.new(label)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        shader = nodes['Principled BSDF']
        tint = nodes.new('ShaderNodeVertexColor')
        tint.layer_name = color.name
        mat.node_tree.links.new(tint.outputs['Color'], shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value = .78
        if lit:
            shader.inputs['Emission Color'].default_value = (*eye, 1)
            shader.inputs['Emission Strength'].default_value = 2.6
        me.materials.append(mat)
    # Indices are assigned after the slots exist; clearing slots resets them.
    for face, is_eye in zip(me.polygons, glow):
        face.material_index = 1 if is_eye else 0
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    return sum(glow)


def limit(obj):
    """Four strongest influences per vertex, renormalized."""
    names = {g.index: g.name for g in obj.vertex_groups}
    for v in obj.data.vertices:
        top = sorted(((g.group, g.weight) for g in v.groups), key=lambda t: -t[1])
        for gi, _ in top[4:]:
            obj.vertex_groups[names[gi]].remove([v.index])
        total = sum(w for _, w in top[:4]) or 1
        for gi, w in top[:4]:
            obj.vertex_groups[names[gi]].add([v.index], w / total, 'REPLACE')


def decimate(obj, target):
    if tris(obj.data) <= target:
        return
    keep = obj.vertex_groups.new(name='Keep')
    bones = dominant(obj, obj.data)
    eyes = {v for f in obj.data.polygons if f.material_index == 1 for v in f.vertices}
    for v in obj.data.vertices:
        head = bones[v.index] in ('Head', 'Eyelid.L', 'Eyelid.R', 'TopMouth', 'BottomMouth')
        keep.add([v.index], .02 if v.index in eyes else .4 if head else 1, 'REPLACE')
    arm = [m for m in obj.modifiers if m.type == 'ARMATURE']
    for m in arm:
        obj.modifiers.remove(m)
    mod = obj.modifiers.new('Budget', 'DECIMATE')
    mod.ratio = target / tris(obj.data)
    mod.vertex_group, mod.vertex_group_factor = 'Keep', 3
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.vertex_groups.remove(obj.vertex_groups['Keep'])
    obj.data.validate()


def bind(obj, rig):
    obj.parent = rig
    obj.modifiers.new('Skin', 'ARMATURE').object = rig


def curves(action):
    return list(action.fcurves)


def bone_of(path):
    m = re.match(r'pose\.bones\["([^"]+)"\]\.(\w+)', path)
    return (m.group(1), m.group(2)) if m else (None, None)


def mirror(action):
    """Swap left and right and reflect across the rig's X plane (Blender's flipped-pose convention)."""
    for fc in curves(action):
        bone, prop = bone_of(fc.data_path)
        if bone is None:
            continue
        other = bone[:-2] + ('.R' if bone.endswith('.L') else '.L') if bone[-2:] in ('.L', '.R') else bone
        fc.data_path = f'pose.bones["{other}"].{prop}'
        flip = (prop == 'location' and fc.array_index == 0) or \
               (prop == 'rotation_quaternion' and fc.array_index in (2, 3)) or \
               (prop == 'rotation_euler' and fc.array_index in (1, 2))
        if flip:
            for k in fc.keyframe_points:
                k.co.y, k.handle_left.y, k.handle_right.y = -k.co.y, -k.handle_left.y, -k.handle_right.y


def twist(action, rig, degrees):
    """Turn the whole body about the vertical as the clip plays, so a mirrored fall lands on a diagonal."""
    root = rig.data.bones['Root']
    rest = root.matrix_local.to_quaternion()
    channels = sorted((fc for fc in curves(action) if fc.data_path == 'pose.bones["Root"].rotation_quaternion'),
                      key=lambda fc: fc.array_index)
    start, end = action.frame_range
    for keys in zip(*(fc.keyframe_points for fc in channels)):
        t = (keys[0].co.x - start) / (end - start)
        turn = Quaternion((0, 0, 1), radians(degrees) * (t * t * (3 - 2 * t)))
        q = rest.inverted() @ turn @ rest @ Quaternion([k.co.y for k in keys])
        for k, v in zip(keys, q):
            k.co.y = k.handle_left.y = k.handle_right.y = v


def stretch_time(action, factor):
    for fc in curves(action):
        for k in fc.keyframe_points:
            k.co.x *= factor
            k.handle_left.x *= factor
            k.handle_right.x *= factor


def plant(action, idle):
    """Keep an attack's upper body over the idle stance, so a running swing becomes a standing one."""
    start = {(fc.data_path, fc.array_index): fc.evaluate(idle.frame_range[0]) for fc in curves(idle)}
    for fc in curves(action):
        bone, _ = bone_of(fc.data_path)
        if bone and LOWER.match(bone) and (fc.data_path, fc.array_index) in start:
            v = start[(fc.data_path, fc.array_index)]
            for k in fc.keyframe_points:
                k.co.y = k.handle_left.y = k.handle_right.y = v


def rename_bone(rig, meshes, actions, old, new):
    rig.data.bones[old].name = new
    for m in meshes:
        if old in m.vertex_groups:
            m.vertex_groups[old].name = new
    for a in actions:
        for fc in curves(a):
            fc.data_path = fc.data_path.replace(f'"{old}"', f'"{new}"')


def assign(rig, action):
    ad = rig.animation_data_create()
    ad.action = action
    if hasattr(ad, 'action_slot') and action.slots:
        ad.action_slot = action.slots[0]


def archetype(name, spec, sources):
    rig, meshes, source_clips = import_source(sources / (spec['source'] + '.glb'))
    rig.name = name + 'Rig'
    rig.data.name = name + 'Skeleton'
    rest(rig)
    rename_bone(rig, meshes, source_clips.values(), 'Torso', 'Chest')

    # One skinned body per archetype: join the kit's body, face, tongue and eyelid meshes.
    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = body.data.name = name
    eyes = paint(body, name, spec, spec['source'])
    decimate(body, spec['budget'])
    limit(body)

    # Normalize height; width and depth stretch give lanky, squat or bloated variants of a kit model.
    graph = bpy.context.evaluated_depsgraph_get()
    pts = [body.matrix_world @ v.co for v in body.evaluated_get(graph).to_mesh().vertices]
    lo = Vector(map(min, zip(*pts)))
    hi = Vector(map(max, zip(*pts)))
    k = spec['height'] / (hi.z - lo.z)
    sx, sy = spec['stretch']
    rig.scale = (k * sx, k * sy, k)
    # The kit rigs stand behind their origin; centre the hips over the game's root.
    hips = rig.data.bones['Hips'].head_local.copy()  # edit mode below rebuilds the bone data
    rig.location = (-hips.x * k * sx, -hips.y * k * sy, 0)
    world = lambda p: Vector(((p.x - hips.x) * k * sx, (p.y - hips.y) * k * sy, p.z * k))

    # Skull: an unweighted child of Head at the cranium centre, which the renderer follows for headshots.
    bones = dominant(body, body.data)
    shoulder = rig.data.bones['UpperArm.L'].head_local.z
    head = [v.co for v, b in zip(body.data.vertices, bones)
            if b in ('Head', 'Eyelid.L', 'Eyelid.R', 'TopMouth') and v.co.z > shoulder]
    hlo = Vector(map(min, zip(*head)))
    hhi = Vector(map(max, zip(*head)))
    centre = (hlo + hhi) / 2
    centre.x = hips.x
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    skull = rig.data.edit_bones.new('Skull')
    skull.head, skull.tail = centre, centre + Vector((0, 0, .05))
    skull.parent = rig.data.edit_bones['Head']
    skull.use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    # Hit-volume calibration at species scale 1: head sphere radius and torso cylinder top and radius.
    c = world(centre)
    reach = sorted((world(p) - c).length for p in head)
    torso = sorted(world(v.co).xy.length for v, b in zip(body.data.vertices, bones)
                   if b in ('Chest', 'Abdomen', 'Hips') and v.co.z < shoulder)
    print(f'{name}: scale {k:.3f} stretch {sx},{sy} skull ({c.x:.3f},{c.y:.3f},{c.z:.3f}) '
          f'head r50 {reach[len(reach) // 2]:.3f} r85 {reach[int(len(reach) * .85)]:.3f} max {reach[-1]:.3f} '
          f'head bottom {world(hlo).z:.3f} shoulder {shoulder * k:.3f} '
          f'torso r80 {torso[int(len(torso) * .8)]:.3f} r95 {torso[int(len(torso) * .95)]:.3f} eyes {eyes} faces')

    # Clips: rename the kept source actions to <Name>/<clip> and derive the missing variants.
    made = []
    for clip, src in CLIPS.items():
        src = spec['run'] if clip == 'run' else src
        action = source_clips[src].copy()
        action.name = f'{name}/{clip}'
        action.use_fake_user = True
        if clip == 'attack2':
            plant(action, source_clips['Idle'])
        elif clip == 'stagger':
            stretch_time(action, 1.6)
        elif clip == 'death2':
            mirror(action)
            twist(action, rig, 48)
        made.append(action)
    for a in source_clips.values():
        bpy.data.actions.remove(a)
    ad = rig.animation_data_create()
    for action in made:
        track = ad.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, int(action.frame_range[0]), action)
        if hasattr(strip, 'action_slot') and action.slots:
            strip.action_slot = action.slots[0]
        track.mute = True
    assign(rig, next(a for a in made if a.name.endswith('/walk')))

    lod = body.copy()
    lod.data = body.data.copy()
    lod.name = lod.data.name = name + '_LOD1'
    bpy.context.collection.objects.link(lod)
    decimate(lod, round(tris(body.data) * LOD_RATIO))
    limit(lod)
    for obj in (body, lod):
        for m in [m for m in obj.modifiers if m.type == 'ARMATURE']:
            obj.modifiers.remove(m)
        bind(obj, rig)
        assert all(abs(sum(g.weight for g in v.groups) - 1) < .001 for v in obj.data.vertices), obj.name
        assert any(f.material_index == 1 for f in obj.data.polygons), obj.name + ' lost its glowing eyes'
    lod.hide_render = True
    budget = 12000 if name == 'Boss' else 6000
    assert 0 < tris(body.data) <= budget, (name, tris(body.data))
    print(name, tris(body.data), 'tris;', lod.name, tris(lod.data), 'tris;', len(rig.data.bones), 'bones')


def build(sources):
    scene = bpy.context.scene
    scene.render.fps = 24
    for name, spec in ARCHETYPES.items():
        archetype(name, spec, Path(sources))
    # Lay the rigs out side by side only in the preview; the exported nodes stay at the origin.
    scene.frame_set(1)
    for img in [i for i in bpy.data.images if not i.users]:
        bpy.data.images.remove(img)
