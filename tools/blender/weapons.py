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

    def moved(self, matrix):
        """Apply a transform given in millimetres to everything added so far."""
        self.verts = [(matrix @ (Vector(v) * 1000)) * .001 for v in self.verts]
        return self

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
    trigger_hand(b)
    if support:
        support_hand(b, support)


def trigger_hand(b):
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


def support_hand(b, y):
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


def guard(b, grip=rubber):
    b.box(grip,(0,0,-9),(33,50,128),6,-14)
    b.box(ink,(0,51,2),(13,64,7),2)
    b.box(ink,(0,77,22),(13,9,42),2,13)
    b.box(steel,(0,41,23),(9,11,30),2,19)


def muzzle(b, length, accent):
    b.tube(rubber,(0,length-26,75),18,52,'Y',12)
    b.tube(accent,(0,length-44,75),19,6,'Y',12)
    b.tube(ink,(0,length,75),11,1,'Y',12)


def pins(b):
    for side in [-1,1]:
        for y in [-20,94]:
            b.tube(edge,(side*17,y,43),5,4,'X',6)
            b.tube(ink,(side*19,y,43),2,2,'X',6)
        b.box(orange,(side*18,9,43),(5,20,6),1,-14)


def assemble(name, b, m, s):
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    parts = [part.output(name + suffix,root) for part,suffix in [(b,'_frame'),(m,'_mag'),(s,'_slide')]]
    add_lod(name, parts)


def add_lod(name, parts):
    lod = bpy.data.objects.new(name + '_LOD1',None)
    bpy.context.collection.objects.link(lod)
    count = sum(len(obj.data.loop_triangles) for obj in parts)
    lows = []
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
        lows.append(low)
    print(name, count, 'triangles', sum(len(obj.data.loop_triangles) for obj in lows), 'LOD1')


def build(name, length, accent, support):
    pistol, pump = name == 'pistol', name == 'shotgun'
    sniper, smg = name == 'sniper', name == 'smg'
    b, m, s = Part(), Part(), Part()
    hands(b, support)
    guard(b)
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
    muzzle(b, length, accent)
    pins(b)
    assemble(name, b, m, s)


def revolver(name, length):
    """Six-shot magnum. The cylinder is the magazine and the hammer is the slide."""
    b, m, s = Part(), Part(), Part()
    hands(b, 0)
    guard(b, wood)
    for side in [-1,1]:
        b.box('7a4330',(side*16,-1,-12),(5,40,98),2,-14)
        for t in [-30,-14,2,18]:
            b.box('5a2e22',(side*18.5,t*.24-1,t*.97-12),(2,34,3),0,-14)
        b.tube(brass,(side*19,-6,-34),5,2,'X',8)
        b.tube(edge,(side*16.5,6,60),4,2,'X',6)
    b.box(steel,(0,-16,-74),(35,52,7),3,-14)
    b.box(steel,(0,2,62),(32,28,62),5)
    b.box(steel,(0,40,33),(28,78,16),4)
    b.box(steel,(0,40,89),(24,78,10),3)
    b.box(steel,(0,72,78),(28,14,30),4)
    b.box(iron,(-15,10,62),(4,14,10),1)
    b.tube(steel,(0,(78+length)/2,75),12,length-78,'Y',12)
    b.box(steel,(0,(81+length)/2,60),(20,length-81,22),4)
    b.box(iron,(0,(78+length)/2,88),(10,length-78,6),2)
    for i in range(6):
        b.box(ink,(0,100+i*24,90),(11,8,3))
    b.box(steel,(0,length-16,94),(5,22,14),1)
    b.box(orange,(0,length-27,97),(6,2,5))
    for x in [-6,6]:
        b.box(ink,(x,6,97),(5,10,8),1)
        b.tube(mint,(x,0,99),1.5,1,'Y',8)
    b.tube(edge,(0,length-1,75),12.5,2,'Y',12)
    b.tube(ink,(0,length,75),7,1,'Y',12)
    b.tube(ink,(0,length-3,58),4,2,'Y',8)
    m.tube(edge,(0,42,61),22,46,'Y',12)
    for k in range(6):
        a = radians(30 + 60 * k)
        m.box(steel,(20.3*cos(a),42,61+20.3*sin(a)),(3,30,8),0,-(30 + 60 * k),'Y')
        a += radians(60)
        m.tube(ink,(14*cos(a),65.4,61+14*sin(a)),5.5,1.2,'Y',8)
        m.tube(brass,(14*cos(a),65.6,61+14*sin(a)),3.8,1.2,'Y',8)
    m.tube(steel,(0,66,61),5,4,'Y',8)
    s.box(steel,(0,-9,82),(8,14,24),2,25)
    s.box(ink,(0,-18,96),(11,15,6),2,-15)
    assemble(name, b, m, s)


def lmg(name, length, accent, support):
    """Belt-fed support gun with a hundred-round box, heat shield, carry handle and folded bipod."""
    box = '4d5236'
    b, m, s = Part(), Part(), Part()
    hands(b, support)
    guard(b)
    b.box(iron,(0,43,43),(34,171,26),4)
    stock(b, accent, 250)
    b.box(iron,(0,70,72),(54,260,66),7,port=True)
    s.tube(steel,(0,70,75),22,62)
    s.tube(ink,(24,62,75),5,28,'X',8)
    s.tube(steel,(40,62,75),9,13,'X',8)
    b.box(iron,(0,90,113),(50,150,16),4)
    b.box(ink,(0,12,116),(30,12,14),3)
    for i in range(4):
        b.box(ink,(0,75+i*24,121),(40,6,3))
    b.tube(steel,(0,164,110),6,54,'X',8)
    sights(b,40,length-72,152,121)
    b.box(iron,(0,length-72,92),(20,24,22),3)
    b.box(accent,(0,350,64),(52,300,72),8)
    for i in range(8):
        for side in [-1,1]:
            b.box(ink,(side*26,226+i*34,80),(3,20,14))
        b.box(ink,(0,226+i*34,100),(32,20,3))
    for side in [-1,1]:
        b.box(rubber,(side*26,350,47),(5,276,18),2)
    b.tube(iron,(0,(154+length)/2,75),16,length-154)
    b.box(iron,(0,525,64),(34,40,52),5)
    b.tube(steel,(0,620,50),7,150)
    b.box(ink,(0,560,38),(30,20,16),4)
    for side in [-1,1]:
        b.tube(steel,(side*11,660,36),5,190,'Y',6)
        b.box(rubber,(side*11,760,36),(12,16,14),3)
    for y in [575,655]:
        b.box(ink,(0,y,100),(12,12,24),2)
    b.box(rubber,(0,615,118),(18,100,14),5)
    muzzle(b, length, accent)
    pins(b)
    m.box(box,(0,158,-20),(58,116,118),6)
    m.box(ink,(0,158,36),(62,120,8),2)
    for side in [-1,1]:
        for z in [-50,10]:
            m.box(ink,(side*29,158,z),(2,100,5))
    m.box(steel,(30,196,18),(4,14,16),1)
    m.box(brass,(29.5,135,-20),(2,34,52))
    m.box(rubber,(-30,158,-20),(3,70,20),1)
    for i in range(5):
        m.tube(brass,(-38,118+i*13,50),5,26,'X',6)
    m.box(ink,(-38,144,44),(14,66,4))
    assemble(name, b, m, s)


def burst(name, length, accent, support):
    """Bullpup three-round-burst rifle with an open reflex sight. The magazine sits behind the grip."""
    b, m, s = Part(), Part(), Part()
    hands(b, support)
    guard(b)
    b.box(iron,(0,43,43),(34,171,26),4)
    b.box(accent,(0,-206,34),(50,148,98),12)
    b.box(accent,(0,-148,70),(48,40,46),8,28)
    b.box(rubber,(0,-284,34),(52,14,102),5)
    b.box(ink,(0,-214,84),(30,104,5),2)
    for side in [-1,1]:
        b.box(rubber,(side*25,-212,22),(3,96,50),2)
        b.tube(steel,(side*26,-262,-4),6,4,'X',6)
    b.box(iron,(0,-95,74),(54,82,52),5,port=True)
    b.box(accent,(0,-95,36),(48,84,28),6)
    b.box(accent,(0,18,74),(50,146,52),10)
    s.tube(steel,(0,-95,77),22,62)
    s.tube(ink,(24,-103,77),5,28,'X',8)
    s.tube(steel,(40,-103,77),9,13,'X',8)
    b.box(iron,(0,205,64),(48,230,70),8)
    for side in [-1,1]:
        for i in range(6):
            b.box(ink,(side*24,112+i*34,80),(3,22,11))
        b.box(rubber,(side*24,205,52),(5,206,22),2)
    b.box(ink,(0,60,105),(26,500,8),2)
    for i in range(16):
        b.box(steel,(0,-180+i*31,111),(28,12,6))
    b.box(ink,(0,-30,116),(30,56,14),3)
    for side in [-1,1]:
        b.box(ink,(side*15,-24,139),(5,28,34),1.5)
    b.box(ink,(0,-24,158),(35,28,6),2)
    b.tube(steel,(19,-36,127),6,8,'X',8)
    b.box(glass,(0,-11,124),(25,2,2))
    b.box(orange,(0,-11,139),(2.5,1,2.5))
    b.tube(iron,(0,(320+length)/2,75),13,length-320)
    b.box(ink,(0,345,64),(26,22,34),3)
    muzzle(b, length, accent)
    pins(b)
    tall = 120
    m.box(rubber,(0,-95,22-tall/2),(36,64,tall),6,8)
    m.box(accent,(0,-85,23-tall),(39,68,16),3,8)
    for side in [-1,1]:
        for y in [-103,-87,-71]:
            m.box(iron,(side*18,y,20-tall/2),(3,6,tall-36),0,8)
    assemble(name, b, m, s)


# CC0 Quaternius guns (tools/quaternius-sources.json). Every coordinate below is in
# millimetres in the source's "table frame": barrel along +Y, up +Z, rear of the gun
# at Y=0, bottom at Z=0, overall length equal to `table`. `scale` then resizes it to
# the viewmodel size the hands and camera were tuned for. Part numbers are connected
# pieces of the checksum-pinned download, in vertex order after merging duplicates.
#   bore: barrel axis height, placed at the muzzle-flash height of 75 mm.
#   grip: centre and rake (degrees from vertical) of the pistol grip, placed at Y=0.
#   support: Y of the support hand and the underside it holds, in table mm.
#   cut: a horizontal plane at `z` through `parts`; everything below joins the magazine.
#   sight: height of the sight line used for aim-down-sights (reported for weapons.ts).
#   drop: pieces removed to stay within the 4k-triangle viewmodel budget.
SOURCED = {
    'pistol': dict(table=200, scale=1.25, bore=113, grip=(45, 50, 25), sight=126,
                   slide=[0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 19, 20], mag=[],
                   cut=dict(parts=[9, 14, 15, 16, 17], z=24)),
    'revolver': dict(table=290, scale=320 / 290, bore=111, grip=(37, 46, 35), sight=134,
                     slide=[23], mag=[22]),
    'shotgun': dict(table=1000, scale=1, bore=135, grip=(255, 90, 35), sight=157,
                    slide=[0], mag=[], support=(620, 74)),
    'rifle': dict(table=860, scale=1, bore=227, grip=(255, 120, 28), sight=272,
                  slide=[5], mag=[3], support=(600, 197)),
    'smg': dict(table=560, scale=1, bore=171, grip=(260, 80, 10), sight=215,
                slide=[5], mag=[3], support=(475, 156)),
    'sniper': dict(table=1150, scale=1, bore=125, grip=(300, 50, 20), sight=161,
                   slide=[17], mag=[], support=(650, 71)),
    'burst': dict(table=760, scale=800 / 760, bore=178, grip=(366, 60, 25), sight=243,
                  slide=[35], mag=[2], support=(661, 157), drop=range(9, 29)),
}
HAND_RAKE, HAND_GRIP_Z, HAND_SUPPORT_Z = 14, -9, 25


def sourced_extras(name, m, f):
    """Generated pieces the source lacks, in table mm: magazine bodies, a loading shell, an optic."""
    if name == 'pistol':
        # The body above the cut baseplate stays hidden in the grip until the reload drops it.
        m.box(ink, (0, 44, 56), (19, 24, 70), 2, -25)
        m.box(brass, (0, 59, 87), (8, 14, 6), 1, -25)
    if name == 'shotgun':
        m.tube('8c2a22', (0, 392, 66), 10, 56, 'Y', 10)
        m.tube(brass, (0, 360, 66), 10.5, 10, 'Y', 10)
    if name == 'sniper':
        m.box(ink, (0, 405, 52), (26, 58, 34), 3)
        m.box(iron, (0, 405, 36), (28, 60, 5), 1.5)
    if name == 'burst':
        dz, dy = 108, 480
        f.box(ink, (0, dy - 30, dz + 116), (30, 56, 14), 3)
        for side in [-1, 1]:
            f.box(ink, (side * 15, dy - 24, dz + 139), (5, 28, 34), 1.5)
        f.box(ink, (0, dy - 24, dz + 158), (35, 28, 6), 2)
        f.tube(steel, (19, dy - 36, dz + 127), 6, 8, 'X', 8)
        f.box(glass, (0, dy - 11, dz + 141), (25, 2, 26))
        f.box(orange, (0, dy - 11, dz + 139), (2.5, 1, 2.5))


def load_source(path, table):
    previous = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = [obj for obj in bpy.data.objects if obj not in previous]
    meshes = [obj for obj in imported if obj.type == 'MESH']
    if len(meshes) != 1:
        raise ValueError(f'{path}: expected one mesh, found {len(meshes)}')
    source = meshes[0]
    colors = [tuple(mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value[:3])
              for mat in source.data.materials]
    bm = bmesh.new()
    bm.from_mesh(source.data)
    bm.transform(source.matrix_world)
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    lo = Vector(map(min, zip(*(v.co for v in bm.verts))))
    hi = Vector(map(max, zip(*(v.co for v in bm.verts))))
    # Quaternius guns point down +X with +Z up. Turn the barrel to +Y.
    bm.transform(Matrix.Rotation(radians(90), 4, 'Z') @ Matrix.Scale(table / (hi.x - lo.x), 4)
                 @ Matrix.Translation(-Vector((lo.x, (lo.y + hi.y) / 2, lo.z))))
    return bm, colors


def connected_parts(bm):
    """Number connected pieces in vertex order, matching the order documented in SOURCED."""
    owner, count = {}, 0
    for vertex in bm.verts:
        if vertex in owner:
            continue
        owner[vertex] = count
        stack = [vertex]
        while stack:
            current = stack.pop()
            for edge in current.link_edges:
                other = edge.other_vert(current)
                if other not in owner:
                    owner[other] = count
                    stack.append(other)
        count += 1
    return owner


def cap_cut(bm, z):
    """Close the open loop left by splitting a piece along a horizontal plane."""
    edges = [e for e in bm.edges if e.is_boundary and all(abs(v.co.z - z) < 1e-3 for v in e.verts)]
    if not edges:
        return
    faces = bmesh.ops.holes_fill(bm, edges=edges, sides=0)['faces']
    for face in faces:
        neighbours = [f for e in face.edges for f in e.link_faces if f is not face]
        if neighbours:
            face.material_index = neighbours[0].material_index


def sourced_mesh(name, bm, colors, keep, transform, parent, cap=None):
    piece = bm.copy()
    layer = piece.faces.layers.int['part']
    bmesh.ops.delete(piece, geom=[f for f in piece.faces if not keep(f, layer)], context='FACES')
    if cap is not None:
        cap_cut(piece, cap)
    piece.transform(Matrix.Scale(.001, 4) @ transform)
    mesh = bpy.data.meshes.new(name)
    piece.to_mesh(mesh)
    piece.free()
    paint = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    for polygon in mesh.polygons:
        polygon.use_smooth = False
        for loop in polygon.loop_indices:
            paint.data[loop].color = (*colors[polygon.material_index], 1)
        polygon.material_index = 0
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def sourced(name, path):
    spec = SOURCED[name]
    r = spec['scale']
    bm, colors = load_source(path, spec['table'])
    layer = bm.faces.layers.int.new('part')
    owner = connected_parts(bm)
    for face in bm.faces:
        face[layer] = owner[face.verts[0]]
    cut = spec.get('cut')
    if cut:
        geom = [f for f in bm.faces if f[layer] in cut['parts']]
        edges = list({e for f in geom for e in f.edges})
        verts = list({v for f in geom for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom + edges + verts, dist=1e-4,
                               plane_co=(0, 0, cut['z']), plane_no=(0, 0, 1))

    def role(face, layer):
        index = face[layer]
        if index in spec.get('drop', ()):
            return None
        if index in spec['slide']:
            return 'slide'
        if index in spec['mag']:
            return 'mag'
        if cut and index in cut['parts'] and face.calc_center_median().z < cut['z']:
            return 'mag'
        return 'frame'

    gy, gz, rake = spec['grip']
    bore = spec['bore']
    # Table mm to viewmodel mm: grip centre to Y=0, barrel axis to the flash height.
    place = Matrix.Translation((0, -gy * r, 75 - bore * r)) @ Matrix.Scale(r, 4)
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    cap = cut['z'] if cut else None
    parts = [sourced_mesh(name + '_' + key, bm, colors, lambda f, layer, key=key: role(f, layer) == key,
                          place, root, cap if key in ('frame', 'mag') else None)
             for key in ('frame', 'mag', 'slide')]
    bm.free()
    # The generated hands are rotated to the grip's rake and moved onto the grip.
    hand_z = (gz - bore) * r + 75
    h, m, f = Part(), Part(), Part()
    trigger_hand(h)
    h.moved(Matrix.Translation((0, 0, hand_z)) @ Matrix.Rotation(radians(HAND_RAKE - rake), 4, 'X')
            @ Matrix.Translation((0, 0, -HAND_GRIP_Z)))
    if 'support' in spec:
        sy, under = spec['support']
        support = Part()
        support_hand(support, (sy - gy) * r)
        support.moved(Matrix.Translation((0, 0, (under - bore) * r + 75 - HAND_SUPPORT_Z)))
        h.verts += support.verts
        h.faces += [[i + len(h.verts) - len(support.verts) for i in face] for face in support.faces]
        h.colors += support.colors
    sourced_extras(name, m, f)
    m.moved(place)
    f.moved(place)
    parts.append(h.output(name + '_hands', root))
    if f.verts:
        parts.append(f.output(name + '_optic', root))
    if m.verts:
        # Generated magazine pieces join the sourced magazine node (or replace an empty one).
        body = m.output(name + '_mag_body', root)
        if len(parts[1].data.polygons):
            body.parent = parts[1]
            parts.append(body)
        else:
            bpy.data.objects.remove(parts[1], do_unlink=True)
            body.name = name + '_mag'
            parts[1] = body
    sight = ((spec['sight'] - bore) * r + 75) / 1000
    muzzle = (spec['table'] - gy) * r / 1000
    print(name, 'sourced: sight', round(sight, 3), 'muzzle', round(muzzle, 3))
    add_lod(name, parts)


sources = None
if '--quaternius' in sys.argv:
    from pathlib import Path
    sources = Path(sys.argv[sys.argv.index('--quaternius') + 1]).resolve()


def generated_or_sourced(name, make, *args):
    if sources and name in SOURCED:
        sourced(name, sources / (name + '.glb'))
    else:
        make(name, *args)


generated_or_sourced('pistol', build, 206, orange, 0)
generated_or_sourced('shotgun', build, 730, wood, 314)
generated_or_sourced('rifle', build, 600, '928166', 317)
generated_or_sourced('smg', build, 380, '9e4130', 232)
generated_or_sourced('sniper', build, 840, '686d4c', 340)
generated_or_sourced('revolver', revolver, 250)
generated_or_sourced('burst', burst, 520, '5d7684', 250)
generated_or_sourced('lmg', lmg, 800, '5c6a43', 350)
finish('weapons')
