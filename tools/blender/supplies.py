"""Deadshift supplies. Build in millimetres and center each mesh for rotation."""
import os, sys, bpy, bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish

begin()
ink, strap, steel, white = '14212b', '2b3943', '778b98', 'fffde9'
brass, orange, teal = 'ffbb3d', 'f36521', '1beaff'


def paint(name, acid=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    graph = mat.node_tree
    attr = graph.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Color'
    shader = graph.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .35 if acid else .58
    graph.links.new(attr.outputs['Color'], shader.inputs['Base Color'])
    if acid:
        shader.inputs['Emission Color'].default_value = (.12, .8, .005, 1)
        shader.inputs['Emission Strength'].default_value = .38
    return mat


enamel = paint('Supply enamel')
toxin = paint('Toxin', True)


def add(part, color, pos, rotation=Matrix.Identity(3)):
    part.verts.index_update()
    first = len(vertices)
    rgb = tuple(int(color[i:i+2], 16)/255 for i in (0, 2, 4))
    for v in part.verts:
        vertices.append(rotation @ v.co + Vector(pos))
        colors.append(rgb)
    faces.extend([[first + v.index for v in f.verts] for f in part.faces])
    part.free()


def box(color, pos, dims, bevel=0):
    part = bmesh.new()
    bmesh.ops.create_cube(part, size=1)
    bmesh.ops.scale(part, verts=list(part.verts), vec=dims)
    if bevel and not lod:
        bmesh.ops.bevel(part, geom=list(part.edges), offset=bevel, segments=1)
    add(part, color, pos)


def taper(color, pos, radius, tip, length, sides, axis=(0,0,1)):
    part = bmesh.new()
    bmesh.ops.create_cone(part, cap_ends=True, segments=sides,
                          radius1=radius, radius2=tip, depth=length)
    add(part, color, pos, Vector((0,0,1)).rotation_difference(Vector(axis)).to_matrix())


def medkit():
    box('cf2922', (0,0,-25), (540,215,370), 28)
    box('82231c', (0,0,-25), (548,36,375), 10)
    box(ink, (0,0,226), (218,42,36), 8)
    for sign in [-1,1]:
        box(ink, (sign*94,0,185), (30,40,82))
        box(white, (0,sign*108,-25), (208,8,67))
        box(white, (0,sign*109,-25), (67,8,208))
        box(strap, (sign*191,0,-25), (38,228,385), 8)
        for side in [-1,1]:
            box(steel, (sign*191,side*113,37), (53,15,36))
            if not lod:
                box(ink, (sign*191,side*121,37), (29,5,10))
                box(white, (sign*135,side*109,-141), (26,8,9))


def ammo():
    box('546047', (0,0,-54), (544,244,218), 17)
    box(ink, (0,0,53), (556,257,37), 9)
    box(strap, (0,0,-152), (550,251,29))
    for side in [-1,1]:
        box(brass, (0,side*121,-54), (113,7,77))
        if not lod:
            for x in [-30,0,30]:
                box(ink, (x,side*127,-54), (13,7,47))
        box('37412f', (side*200,0,-55), (52,255,186))
        if not lod:
            box(steel, (side*270,0,-32), (16,155,38))
    for x in range(-198,199,99 if lod else 66):
        taper(brass, (x,0,103), 36 if lod else 29, 36 if lod else 29, 77, 4 if lod else 5)
        taper(orange, (x,0,171), 32 if lod else 26, 6, 62, 4 if lod else 5)


def armor():
    box('24526a', (0,0,-52), (504,196,347), 39)
    box(ink, (0,0,-135), (515,208,90))
    for side in [-1,1]:
        box('297a97', (0,side*96,13), (390,43,229), 21)
        box(teal, (0,side*119,75), (147,9,35))
        box(strap, (side*145,0,155), (106,170,155), 26)
        for face in [-1,1]:
            box(steel, (side*145,face*86,155), (82,13,40))
            if not lod:
                box(ink, (side*145,face*94,155), (52,7,15))
    for x in [-145,0,145]:
        box('3c5963', (x,-122,-130), (120,55,132))
        if not lod:
            box('568491', (x,-152,-94), (119,14,46))



def acid():
    body = bmesh.new()
    bmesh.ops.create_icosphere(body, subdivisions=2, radius=145)
    add(body, '8ada0e', (0,0,0))
    # Attach a thorn and a swollen fluorescent gland to each icosahedral axis.
    frame = bmesh.new()
    bmesh.ops.create_icosphere(frame, subdivisions=1, radius=1)
    for v in frame.verts:
        axis = v.co.normalized()
        taper('367119', axis*193, 60, 0, 164, 5 if lod else 7, axis)
        if not lod:
            taper('d2ff26', axis*135, 59, 44, 49, 6, axis)
    frame.free()


for build in [medkit, ammo, armor, acid]:
    for lod in [False, True]:
        vertices, faces, colors = [], [], []
        build()
        name = build.__name__.title() + ('_LOD1' if lod else '')
        center = Vector([(min(a)+max(a))*.5 for a in zip(*vertices)])
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(v-center)*.001 for v in vertices], [], faces)
        data = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
        for entry, rgb, v in zip(data.data, colors, vertices):
            shade = min(1, .91 + v.z*.0007)
            entry.color_srgb = tuple(c*shade for c in rgb) + (1,)
        mesh.materials.append(toxin if build == acid else enamel)
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
        count = sum(len(f)-2 for f in faces)
        print(name, count)
        assert count <= 500

finish('supplies')
