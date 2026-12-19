"""Weathered street vehicles. Metres, front along -Y."""
import bpy, math, os, random, sys
from math import cos, sin, pi
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish
from quaternius import VEHICLES, replace_models

begin()
rng = random.Random(7281)
mat = bpy.data.materials.new('RoadDust')
mat.use_nodes = True
nodes = mat.node_tree.nodes
shader = nodes.get('Principled BSDF')
shader.inputs['Metallic'].default_value = .22
shader.inputs['Roughness'].default_value = .55
attr = nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Color'
mat.node_tree.links.new(attr.outputs['Color'], shader.inputs['Base Color'])

dark, tire, trim, rim = '16191b', '2d2c2c', '4c504f', '93948d'
glass, red, ivory, gold = '27383d', 'ad2b21', 'e0d9be', 'dc7933'
rust, blue, crack, black = '79402a', '2b71ad', '899895', '0c1011'


class Shell:
    def __init__(self):
        self.vertices, self.faces, self.colors = [], [], []

    def face(self, color, points, shade=1):
        n = len(self.vertices)
        self.faces.append(tuple(range(n, n + len(points))))
        rgb = tuple(int(color[i:i+2],16) / 255 for i in (0,2,4))
        for x,y,z in points:
            # Baked dirt and darkening towards the lower skirts and wheel wells.
            ao = (.57 + .43 * min(1,z / .91)) * shade * rng.uniform(.94,1.03)
            self.vertices.append((x,y,z))
            self.colors.append(tuple(min(c * ao,1) for c in rgb) + (1,))

    def loft(self, color, rings):
        self.face(color, rings[0][::-1], .7)
        for lo, hi in zip(rings,rings[1:]):
            for j in range(len(lo)):
                self.face(color, (lo[j-1],lo[j],hi[j],hi[j-1]))
        self.face(color, rings[-1])

    def body(self, color, rows):
        rings = []
        for z,w,front,rear,c in rows:
            rings.append([(-w+c,front,z),(w-c,front,z),(w,front+c,z),(w,rear-c,z),
                          (w-c,rear,z),(-w+c,rear,z),(-w,rear-c,z),(-w,front+c,z)])
        self.loft(color,rings)

    def box(self, color, center, dims, angle=0, axis='X'):
        rot = Matrix.Rotation(angle,3,axis)
        self.loft(color, [[Vector(center) + rot @ Vector((x*dims[0]/2,y*dims[1]/2,z*dims[2]/2))
                           for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)] ] for z in [-1,1]])

    def disc(self, color, x, y, z, r, thickness, n=12):
        self.loft(color, [[(x + s * thickness/2, y+r*cos(i*2*pi/n),max(0,z+r*sin(i*2*pi/n)))
                            for i in range(n)] for s in [-1,1]])

    def export(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices,[],self.faces)
        colors = mesh.color_attributes.new('Color','BYTE_COLOR','POINT')
        for a,b in zip(colors.data,self.colors): a.color_srgb = b
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        print(name,len(mesh.loop_triangles),'triangles')
        assert len(mesh.loop_triangles) <= 3000
        # Join coincident vertices before decimation. Preserve the hard facet normals.
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
        bm.to_mesh(mesh)
        bm.free()
        lod = obj.copy()
        lod.name = name + '_LOD1'
        bpy.context.collection.objects.link(lod)
        lod.modifiers.new('Reduce','DECIMATE').ratio = .405
        bpy.context.view_layer.update()
        lod.data = bpy.data.meshes.new_from_object(lod.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        lod.modifiers.clear()


def wheel(b, s, w, y, r):
    z = r * (.84 if s < 0 else .95)
    b.disc(black,(w-.025)*s,y,z,r*1.11,.07)
    b.disc(tire,(w-.06)*s,y,z,r,.22)
    b.disc(rim,(w+.045)*s,y,z,r*.63,.03)
    b.disc(trim,(w+.058)*s,y,z,r*.49,.019,10)
    b.disc(rim,(w+.066)*s,y,z,r*.23,.02,6)
    for i in range(5):
        a = 2*pi*i/5
        b.box(rim,((w+.071)*s,y+cos(a)*r*.32,z+sin(a)*r*.32),(.012,r*.45,.047),a)


def vehicle(name):
    b = Shell()
    police, van = name == 'Patrol', name == 'Ambulance'
    l,w = (2.8,1.02) if van else (2.25,.875)
    paint = ivory if van else '273641' if police else '8b5041'
    top = 1.09 if van else .88
    b.body(paint,[(.19,w-.09,-l+.2,l-.19,.11),(.34,w,-l+.07,l-.08,.12),
                  (top-.12,w,-l+.06,l-.09,.13),(top,w-.07,-l+.19,l-.18,.13)])
    # The bonnet was pried up after the crash.
    front = -1.95 if van else -.96
    b.box(paint,(0,(-l+.22+front)/2,top+.045),(2*w-.25,l+front-.19,.075),-.06)
    for y in [-l+.08,l-.08]:
        b.box(trim,(0,y,.34),(2*w-.11,.15,.16),-.06 if y<0 else .025,'Y')
        face_y = math.copysign(l-.012,y)
        b.box(ivory,(0,face_y,.37),(.41,.02,.139),-.08,'Y')
        for j in range(6):
            b.box(trim,(.055*j-.14,face_y*1.004,.36+.004*j),(.034,.01,.065))
    b.box(trim,(0,l-.086,top-.205),(.4,.025,.057))
    b.box(dark,(0,l-.081,top-.254),(.17,.027,.035))
    b.box(trim,(.58,l-.194,.152),(.116,.315,.097))
    b.box(black,(0,-l+.051,top-.26),(.89,.04,.27))
    for i in range(4):
        b.box(trim,(0,-l+.023,top-.35+i*.06),(.86,.028,.022))
    for s in [-1,1]:
        b.box(dark,(s*(w-.239),-l+.069,top-.25),(.35,.06,.21))
        b.box(ivory if s>0 else trim,(s*(w-.24),-l+.035,top-.24),(.27,.022,.15),s*.05,'Y')
        b.box(gold,(s*(w-.083),-l+.029,top-.27),(.047,.028,.14))
        b.box(red,(s*(w-.236),l-.087,top-.23),(.38,.055,.17))
        wheel(b,s,w,-1.87 if van else -1.41,.41 if van else .355)
        wheel(b,s,w,1.86 if van else 1.47,.41 if van else .355)
        b.box(trim,(s*w,0,.25),(.035,2.2 if van else 2.01,.08))
        b.box(black,(s*(w-.025),front+.14,top+.12),(.145,.16,.1))
        b.box(paint,(s*(w+.02),front+.135,top+.149),(.112,.125,.125))
        b.box(rim,(s*(w+.02),front+.203,top+.149),(.094,.016,.096))
        b.box(trim,(s*(w-.5),front+.01,top+.092),(.543,.03,.024),s*.13,'Z')

    rear = -.62 if van else 1.51
    roof = 1.97 if van else 1.47
    a = front + (.46 if van else .61)
    z = rear - (.08 if van else .6)
    b.body(glass,[(top,w-.059,front,rear,.07),(roof,w-.21,a,z,.09)])
    b.body(paint,[(roof-.015,w-.18,a-.045,z+.045,.09),(roof+.055,w-.22,a,z,.11)])
    for s in [-1,1]:
        for low,high in [(front+.04,a+.04),(rear-.05,z-.04)]:
            b.face(paint,[(s*(w-.04),low-.065,top),(s*(w-.04),low+.066,top),
                          (s*(w-.19),high+.05,roof),(s*(w-.19),high-.05,roof)])
        if not van:
            b.box(dark,(s*(w-.124),.28,(roof+top)/2),(.04,.105,.62),-s*.25,'Y')
            b.box(ivory if police else paint,(s*w,.025,.574),(.022,1.966,.53))
            b.box(dark,(s*(w+.012),.27,.565),(.011,.016,.57))
            for y in [.09,.89]:
                b.box(rim,(s*(w+.015),y,.758),(.021,.157,.043))
            if police:
                b.disc('bc9051',s*(w+.013),-.32,.581,.192,.015,6)
                b.disc(paint,s*(w+.023),-.32,.581,.138,.015,6)
                for i in range(5):
                    a0 = 2*pi*i/5
                    b.face(gold,[(s*(w+.035),-.32+.125*sin(a0),.581+.125*cos(a0)),
                                 (s*(w+.035),-.32+.057*sin(a0+2),.581+.057*cos(a0+2)),
                                 (s*(w+.035),-.32+.057*sin(a0-2),.581+.057*cos(a0-2))])
        # Rust streaks and chipped panels.
        for i in range(8):
            y = rng.uniform(-.96,.97)
            x = s*(w+.014+.0002*i)
            h = rng.uniform(.31,.76)
            r = rng.uniform(.027,.11)
            pts = [(x,y+sin(j*.628)*r*rng.uniform(.27,1.3),h+cos(j*.628)*r*rng.uniform(.24,.77))
                   for j in range(10)]
            for j,point in enumerate(pts):
                b.face(rng.choice([rust,'693b2b','613c2f']),[(x,y,h),pts[j-1],point])
            b.face(rust,[(x,y,h),(x,y+.017,h),(x,y+.01,h-r*.98)])
    # Radial cracking etched into the windshield.
    def screen(x,t): return (x,front+(a-front)*t-.008,top+(roof-top)*t)
    for i in range(13):
        angle = i*2*pi/13
        r = rng.uniform(.15,.42)
        b.face(crack,[screen(.19,.45),screen(.19+cos(angle)*r,.45+sin(angle)*r),
                      screen(.19+cos(angle+.24)*.1,.45+sin(angle+.24)*.1)])
    b.face(black,[screen(.19+.12*cos(i*1.047),.45+.14*sin(i*1.047)) for i in range(6)])
    if van:
        b.body(ivory,[(.91,w,-.71,l-.06,.089),(2.38,w,-.71,l-.06,.089),
                      (2.46,w-.08,-.62,l-.15,.09)])
        for s in [-1,1]:
            b.box(red,(s*w,1,1.19),(.035,3.32,.24))
            b.box(red,(s*w,1,1.4),(.031,3.31,.045))
            b.box(red,(s*w,1,1.88),(.04,.63,.196))
            b.box(red,(s*w,1,1.88),(.04,.196,.63))
            b.box(glass,(s*.489,l-.057,1.78),(.737,.032,.52))
            b.box(red,(s*.49,l-.057,1.2),(.922,.032,.243))
            b.box(red,(s*.7,l-.055,2.264),(.35,.044,.125))
            b.box(red,(s*.68,-.718,2.257),(.34,.059,.138))
        b.box(dark,(0,l-.056,1.638),(.021,.029,1.42))
    if van or police:
        y = -1.2 if van else .18
        b.box(trim,(0,y,roof+.102),(1.31,.238,.097))
        for s in [-1,1]:
            b.box(red if van or s<0 else blue,(s*.427,y,roof+.193),(.431,.22,.125))
        b.box(ivory,(0,y,roof+.19),(.4,.22,.11))
    b.export(name)


for name in ['Sedan','Patrol','Ambulance']:
    vehicle(name)
replace_models(VEHICLES)
finish('vehicles')
