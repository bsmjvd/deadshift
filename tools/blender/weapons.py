"""Deadshift viewmodels. Design dimensions in mm. +Y points down the barrel."""
import bpy, bmesh, os, sys
from math import sin, cos, pi, radians
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish

begin()
ink, rubber, iron, steel, edge = '0d1116', '23262a', '404950', '626f79', 'abb4b5'
orange, brass, mint, glass = 'ff812b', 'd6984f', '96ffba', '128594'
wood, glove, leather, cloth = '935139', '343538', '514942', '515446'
material = bpy.data.materials.new('Anodized')
material.use_nodes = True
nodes = material.node_tree.nodes
shader = nodes.get('Principled BSDF')
shader.inputs['Metallic'].default_value = .36
shader.inputs['Roughness'].default_value = .44
attr = nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Color'
material.node_tree.links.new(attr.outputs['Color'], shader.inputs['Base Color'])


class Part:
    def __init__(self):
        self.verts, self.faces, self.colors = [], [], []

    def add(self, shape, color, center, degrees=0, axis='X'):
        rot = Matrix.Rotation(radians(degrees), 3, axis)
        offset = len(self.verts)
        shape.verts.index_update()
        for vertex in shape.verts:
            self.verts.append((rot @ vertex.co + Vector(center)) * .001)
            self.colors.append(tuple(int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)) + (1,))
        for face in shape.faces:
            self.faces.append([offset + v.index for v in face.verts])
        shape.free()

    def box(self, color, center, dims, bevel=0, degrees=0, axis='X', port=False):
        shape = bmesh.new()
        bmesh.ops.create_cube(shape, size=1)
        bmesh.ops.scale(shape, verts=list(shape.verts), vec=dims)
        if bevel:
            bmesh.ops.bevel(shape, geom=list(shape.edges), offset=bevel, segments=1,
                            affect='EDGES', clamp_overlap=True)
        if port:
            cut_port(shape, dims)
        self.add(shape, color, center, degrees, axis)

    def tube(self, color, center, radius, length, axis='Y', sides=10, taper=1):
        shape = bmesh.new()
        bmesh.ops.create_cone(shape, cap_ends=True, segments=sides, radius1=radius,
                              radius2=radius * taper, depth=length)
        self.add(shape, color, center, -90 if axis == 'Y' else 90 if axis == 'X' else 0,
                 'Y' if axis == 'X' else 'X')

    def loft(self, color, rings):
        """Elliptical sections along the forearm, ordered from elbow to knuckles."""
        shape = bmesh.new()
        previous = None
        for x, y, z, width, height in rings:
            ring = [shape.verts.new((x + width * cos(i * pi / 4), y, z + height * sin(i * pi / 4)))
                    for i in range(8)]
            if previous:
                for i in range(8):
                    shape.faces.new((previous[i-1], ring[i-1], ring[i], previous[i]))
            else:
                shape.faces.new(ring)
            previous = ring
        shape.faces.new(previous[::-1])
        self.add(shape, color, (0, 0, 0))

    def output(self, name, parent):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        colors = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
        for output, color in zip(colors.data, self.colors):
            output.color_srgb = color
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        return obj


def cut_port(shape, dims):
    # Boolean subtract a through slot in the receiver before inserting the bolt.
    body = bpy.data.meshes.new('receiver')
    shape.to_mesh(body)
    obj = bpy.data.objects.new('receiver', body)
    bpy.context.collection.objects.link(obj)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 3))
    cutter = bpy.context.object
    cutter.dimensions = (dims[0] * 2, 44, 13)
    modifier = obj.modifiers.new('Ejection port', 'BOOLEAN')
    modifier.operation, modifier.object = 'DIFFERENCE', cutter
    bpy.context.view_layer.update()
    shape.clear()
    shape.from_object(obj, bpy.context.evaluated_depsgraph_get())
    bpy.data.objects.remove(cutter, do_unlink=True)
    bpy.data.objects.remove(obj, do_unlink=True)


def hands(b, support):
    # Leather padding, wrist strap, rolled cuff and ribbing.
    b.loft(cloth, [(121,-325,-123,66,61), (90,-220,-92,59,53), (80,-192,-86,52,51),
                   (71,-177,-76,53,49), (60,-142,-63,43,39)])
    b.loft(rubber, [(65,-158,-70,51,47), (59,-148,-64,52,46), (52,-130,-58,44,42)])
    b.loft(glove, [(54,-141,-60,39,40), (35,-78,-34,38,42), (20,-37,-9,38,46),
                   (26,4,-1,26,42), (29,27,4,15,31)])
    b.box(leather,(45,-44,3),(22,65,52),7,15)
    b.box(steel,(58,-110,-29),(37,20,9),3,17)
    for i in range(3):
        b.box(ink,(56,-61 + i * 15,10),(6,7,30),1,17)
        b.box(glove,(6,21-i*5,-9-i*18),(61,22,18),6)
        b.box(leather,(-19,8-i*5,-9-i*18),(15,25,16),4)
    b.box(glove,(18,35,19),(33,59,17),6,-24,'Z')
    b.box(glove,(-20,-11,21),(27,66,23),8,16,'Z')
    if support:
        y = support
        b.loft(cloth,[(-226,-61,-210,62,56),(-144,y-145,-118,57,52),
                      (-125,y-119,-109,48,46),(-118,y-96,-98,51,48),(-88,y-63,-77,38,39)])
        b.loft(rubber,[(-99,y-80,-87,47,43),(-87,y-59,-75,42,42)])
        b.loft(glove,[(-90,y-65,-77,36,36),(-55,y-35,-37,38,38),
                      (-18,y+2,-6,48,30),(-9,y+40,1,40,21)])
        b.box(glove,(-31,y,21),(24,87,30),8,21)
        b.box(leather,(-29,y+9,38),(18,50,15),5,16)
        for i in range(4):
            b.box(glove,(26,y-24+i*17,12),(18,16,42),5,0)


def stock(body, color, length):
    y = -length
    body.tube(iron, (0,y/2,56), 18, length)
    body.box(color,(0,y*.7,51),(43,length*.65,53),9)
    body.box(rubber,(0,y,21),(46,25,115),8,7)
    body.box(color,(0,y+42,9),(34,99,27),5,32)
    body.box(ink,(0,y*.74,78),(32,length*.5,10),4)
    for side in [-1,1]:
        body.tube(steel,(side*21,y+39,48),6,4,'X',6)


def sights(body, y, front, z, base):
    body.box(ink,(0,y,(z+base)/2-3),(32,24,z-base-2),2)
    for x in [-11,11]:
        body.box(rubber,(x,y,z-1),(10,19,14),2)
        body.tube(mint,(x,y-10,z),2,2,'Y',8)
    body.box(iron,(0,front,(75+z)/2),(8,13,z-75),2)
    body.box(orange,(0,front,z-2),(8,14,5))


def build(name, length, accent, support):
    pistol, pump = name == 'pistol', name == 'shotgun'
    sniper, smg = name == 'sniper', name == 'smg'
    b, m, s = Part(), Part(), Part()
    hands(b, support)
    b.box(rubber,(0,0,-9),(33,50,128),6,-14)
    b.box(ink,(0,51,2),(13,64,7),2)
    b.box(ink,(0,77,22),(13,9,42),2,13)
    b.box(steel,(0,41,23),(9,11,30),2,19)
    b.box(iron,(0,43,43),(34,171,26),4)
    if pistol:
        s.box(steel,(0,61,75),(37,217,40),6,port=True)
        b.tube(ink,(0,79,75),14,239)
        b.tube(edge,(0,61,77),15,52)
        for side in [-1,1]:
            for i in range(6):
                s.box(ink,(side*18,-33+6*i,75),(3,3,27),0,-19)
        s.box(accent,(0,-45,74),(19,8,19),3)
        s.box(rubber,(0,-50,74),(12,3,11),1)
        sights(s,-22,150,106,92)
        m.box(rubber,(0,-13,-73),(37,55,14),3,-14)
        m.box(accent,(0,-13,-70),(38,56,4),0,-14)
    else:
        stock(b, accent if pump or sniper else rubber, 165 if smg else 268)
        b.box(iron,(0,60,68),(48,233,61),7,port=True)
        s.tube(steel,(0,60,71),22,62)
        s.tube(ink,(21,52,71),5,28,'X',8)
        s.tube(steel,(37,52,71),9,13,'X',8)
        b.tube(iron,(0,(154+length)/2,75),14,length-154)
        if pump:
            b.tube(steel,(0,370,40),16,429)
            s.box(wood,(0,318,33),(56,199,50),10)
            for i in range(13):
                s.box('522c24',(0,233+i*14,32),(57,5,48))
            m.tube(brass,(0,581,40),17,12)
            sights(b,12,length-78,102,92)
        else:
            depth = 120 if smg else 302 if sniper else 214
            b.box(accent,(0,172+depth/2,62),(49,depth,73),9)
            for side in [-1,1]:
                for i in range(depth//32):
                    b.box(ink,(side*24,193+i*32,79),(3,22,11))
                b.box(rubber,(side*24,173+depth/2,52),(5,depth-24,22),2)
            b.box(ink,(0,145,101),(27,297,9),2)
            for i in range(18):
                b.box(steel,(0,6+i*16,108),(30,10,7))
            tall = 71 if sniper else 138
            m.box(rubber,(0,123,29-tall/2),(38,68,tall),6,8)
            m.box(accent,(0,133,30-tall),(41,72,16),3,8)
            for side in [-1,1]:
                for y in [115,131,147]:
                    m.box(iron,(side*19,y,27-tall/2),(3,6,tall-36),0,8)
            if sniper:
                for y in [25,151]:
                    b.box(rubber,(0,y,119),(35,27,37),4)
                    b.tube(iron,(0,y,145),26,25)
                b.tube(rubber,(0,109,145),21,335)
                b.tube(ink,(0,-47,145),33,75,'Y',16)
                b.tube(iron,(0,234,145),23,76,'Y',16,1.65)
                b.tube(ink,(0,281,145),38,42,'Y',16)
                b.tube(brass,(0,-33,145),34,7,'Y',16)
                b.tube(glass,(0,-85,145),26,2,'Y',16)
                b.tube(glass,(0,303,145),32,3,'Y',16)
                b.tube(steel,(0,94,169),17,23,'Z')
                b.tube(ink,(0,94,182),19,10,'Z')
                b.tube(iron,(26,94,145),17,27,'X')
            else:
                sights(b,14,157+depth,125 if smg else 142,110)
    b.tube(rubber,(0,length-26,75),18,52,'Y',12)
    b.tube(accent,(0,length-44,75),19,6,'Y',12)
    b.tube(ink,(0,length,75),11,1,'Y',12)
    for side in [-1,1]:
        for y in [-20,94]:
            b.tube(edge,(side*17,y,43),5,4,'X',6)
            b.tube(ink,(side*19,y,43),2,2,'X',6)
        b.box(orange,(side*18,9,43),(5,20,6),1,-14)
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    parts = [part.output(name + suffix,root) for part,suffix in [(b,'_frame'),(m,'_mag'),(s,'_slide')]]
    lod = bpy.data.objects.new(name + '_LOD1',None)
    bpy.context.collection.objects.link(lod)
    count = sum(len(obj.data.loop_triangles) for obj in parts)
    print(name, count, 'triangles')
    for obj in parts:
        low = obj.copy()
        low.name = obj.name + '_LOD1'
        low.parent = lod
        bpy.context.collection.objects.link(low)
        dec = low.modifiers.new('LOD', 'DECIMATE')
        dec.ratio = .4
        bpy.context.view_layer.update()
        low.data = bpy.data.meshes.new_from_object(low.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        low.modifiers.clear()


build('pistol',206,orange,0)
build('shotgun',730,wood,314)
build('rifle',600,'928166',317)
build('smg',380,'9e4130',232)
build('sniper',840,'686d4c',340)
finish('weapons')
