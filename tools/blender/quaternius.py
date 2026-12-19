"""Fit downloadable street models to Deadshift's existing placement pivots."""
from math import pi, sin
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


# Width, depth, height in Blender coordinates (+Z up). None preserves the source
# extent on that axis. Lamps and signals keep the post at the placement pivot.
VEHICLES = {
    'Sedan': (1.9, 4.5, 1.4),
    'Patrol': (1.9, 4.5, 1.5),
    'Ambulance': (2.2, 5.6, 2.7),
}
PROPS = {
    'Barrier': (2.4, .54, 1),
    'Bench': (1.9, .59, 1),
    'Cone': (.52, .52, .75),
    'Crate': (.9, .9, 1),
    'Lamp': (None, 2.45, 6.04),
    'Rubbish': (1, .72, 1.2),
    'Signal': (None, None, 3.96),
}
MEDICAL_DECAL_TRIANGLES = 20
LOD_RATIOS = {'Crate': .60}


def select_meshes(meshes):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]


def import_mesh(path):
    previous = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = [obj for obj in bpy.context.scene.objects if obj not in previous]
    meshes = [obj for obj in imported if obj.type == 'MESH']
    if not meshes:
        raise ValueError(f'No mesh in {path}')
    transforms = [obj.matrix_world.copy() for obj in meshes]
    for obj, transform in zip(meshes, transforms):
        obj.parent = None
        obj.data = obj.data.copy()
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(transform)
    for obj in imported:
        if obj.type != 'MESH':
            bpy.data.objects.remove(obj, do_unlink=True)
    select_meshes(meshes)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=.00001)
    mesh.to_mesh(obj.data)
    mesh.free()
    return obj


def bounds(mesh):
    return tuple(Vector(reduce(axis) for axis in zip(*(v.co for v in mesh.vertices)))
                 for reduce in (min, max))


def fit(obj, name, dimensions):
    mesh = obj.data
    lo, hi = bounds(mesh)
    if name in VEHICLES:
        # Locate the front from the source's headlight material before centering.
        lights = [p.center.y for p in mesh.polygons
                  if mesh.materials[p.material_index].name.lower().startswith('headlights')]
        if not lights:
            raise ValueError(f'Missing headlight material on {name}')
        if sum(lights) / len(lights) > (lo.y + hi.y) / 2:
            mesh.transform(Matrix.Rotation(pi, 4, 'Z'))
            lo, hi = bounds(mesh)
    center = (lo + hi) / 2
    pivot = Vector((0, 0, lo.z)) if name in ('Lamp', 'Signal') else Vector((center.x, center.y, lo.z))
    scale = [size / extent if size else 1 for size, extent in zip(dimensions, hi - lo)]
    mesh.transform(Matrix.Diagonal((*scale, 1)) @ Matrix.Translation(-pivot))
    mesh.update()


def simple_material(name, rgb, roughness=.8):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*rgb, 1)
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    shader.inputs['Roughness'].default_value = roughness
    return mat


def weather_flat_colors(obj, name):
    mesh = obj.data
    paint = {
        'Blue': (.13, .22, .25),
        'Windows': (.033, .052, .062),
        'White': (.48, .45, .37),
        'Green': (.060, .107, .079),
        'Wood': (.21, .116, .062),
        'Black': (.018, .022, .024),
        'Headlights': (.62, .49, .28),
        'BlueLights': (.05, .17, .34),
    }
    color = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='CORNER')
    mesh.color_attributes.active_color = color
    for polygon in mesh.polygons:
        material = mesh.materials[polygon.material_index]
        shader = material.node_tree.nodes.get('Principled BSDF')
        base = paint.get(material.name.split('.')[0], shader.inputs['Base Color'].default_value[:3])
        for loop in polygon.loop_indices:
            x, y, z = mesh.vertices[mesh.loops[loop].vertex_index].co
            dirt = max(0, .48 - z) * (.64 + .21 * sin(4*x + 6*y) + .12 * sin(12*y - z))
            variation = .94 + .06 * sin(5*x - 8*y + 4*z)
            color.data[loop].color = (*(c * (1 - dirt) * variation + grit * dirt
                                       for c, grit in zip(base, (.16, .115, .079))), 1)
    mat = simple_material('Quaternius ' + name, (1, 1, 1), .66 if name in VEHICLES else .82)
    nodes = mat.node_tree.nodes
    tint = nodes.new('ShaderNodeVertexColor')
    tint.layer_name = color.name
    mat.node_tree.links.new(tint.outputs['Color'], nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.clear()
    mesh.materials.append(mat)


def medical_livery(truck):
    # Project decals onto the sides of the cargo box so they follow its width.
    mesh = truck.data
    surface = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices for p in mesh.polygons])
    vertices, faces, slots = [], [], []
    panels = [
        (.46, 1.44, 1.49, 2.12, .005, 0),
        (.90, 1.00, 1.61, 1.75, .009, 1),
        (.90, 1.00, 1.85, 2.00, .009, 1),
        (.76, 1.14, 1.75, 1.85, .009, 1),
        (-.26, 2.10, 1.24, 1.37, .004, 2),
    ]
    for side in (-1, 1):
        for y0, y1, z0, z1, offset, slot in panels:
            points = []
            for y, z in [(y0, z0), (y1, z0), (y1, z1), (y0, z1)]:
                hit, normal, _, _ = surface.ray_cast(Vector((side * 2, y, z)), Vector((-side, 0, 0)))
                if hit is None or abs(normal.x) < .8:
                    raise ValueError('Medical markings must lie on the truck cargo walls')
                points.append((hit.x + side * offset, y, z))
            face = list(range(len(vertices), len(vertices) + 4))
            faces.append(face if side > 0 else face[::-1])
            vertices.extend(points)
            slots.append(slot)
    decals = bpy.data.meshes.new('Medical livery')
    decals.from_pydata(vertices, [], faces)
    decals.update()
    for label, rgb in [('EMS slate', (.024, .075, .096)), ('EMS ivory', (.81, .79, .62)),
                       ('EMS reflective stripe', (.58, .20, .044))]:
        decals.materials.append(simple_material(label, rgb))
    for polygon, slot in zip(decals.polygons, slots):
        polygon.material_index = slot
    obj = bpy.data.objects.new('Medical livery', decals)
    bpy.context.collection.objects.link(obj)
    select_meshes([truck, obj])
    bpy.ops.object.join()


def count_triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def simplify(obj, limit):
    triangles = count_triangles(obj)
    if triangles > limit:
        modifier = obj.modifiers.new('Triangle budget', 'DECIMATE')
        modifier.use_collapse_triangulate = True
        modifier.ratio = limit / triangles
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.validate()
    actual = count_triangles(obj)
    if not 0 < actual <= limit:
        raise ValueError(f'{obj.name}: {actual} triangles outside budget {limit}')
    print(obj.name, actual)


def replace_models(specs):
    if '--quaternius' not in sys.argv:
        return
    sources = Path(sys.argv[sys.argv.index('--quaternius') + 1]).resolve()
    for name, dimensions in specs.items():
        for old_name in (name, name + '_LOD1'):
            bpy.data.objects.remove(bpy.data.objects[old_name], do_unlink=True)
        obj = import_mesh(sources / (name + '.glb'))
        obj.name = name
        fit(obj, name, dimensions)
        if name in ('Sedan', 'Patrol', 'Bench', 'Rubbish'):
            weather_flat_colors(obj, name)
        limit = 3000 if name in VEHICLES else 500
        decals = MEDICAL_DECAL_TRIANGLES if name == 'Ambulance' else 0
        # Both variants start from the imported mesh. Successive collapses can
        # strand disconnected triangles and remove details needed by the LOD.
        lod = obj.copy()
        lod.name = name + '_LOD1'
        lod.data = obj.data.copy()
        bpy.context.collection.objects.link(lod)
        simplify(obj, limit - decals)
        ratio = LOD_RATIOS.get(name, .4)
        simplify(lod, round((count_triangles(obj) + decals) * ratio) - decals)
        if decals:
            medical_livery(obj)
            medical_livery(lod)
