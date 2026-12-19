"""Street furniture and vegetation. Z up, fronts towards -Y, metre units."""
import bpy, sys, os, random
from math import pi, cos, sin
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish
from quaternius import PROPS, replace_models

begin()
iron, steel, black, white = '444745', '838887', '191d21', 'f4efd4'
gold, rust, red, concrete = 'efad28', '874327', 'd2301d', 'aaa59a'
mat = bpy.data.materials.new('Street')
mat.use_nodes = True
nodes = mat.node_tree
shader = nodes.nodes.get('Principled BSDF')
attr = nodes.nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Color'
nodes.links.new(attr.outputs['Color'], shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value = .81


def face(color, *pts):
    faces.append(list(range(len(verts),len(verts)+len(pts))))
    verts.extend(map(Vector,pts))
    paint.append(color)


def loft(color, rings, caps=True):
    if caps:
        face(color, *rings[0][::-1])
        face(color, *rings[-1])
    for lo, hi in zip(rings,rings[1:]):
        for i in range(len(lo)):
            face(color, lo[i-1],lo[i],hi[i],hi[i-1])


def box(color, center, dims, tilt=0, axis='Z'):
    transform = Matrix.Rotation(tilt,3,axis)
    x,y,z = [n/2 for n in dims]
    loft(color, [[Vector(center)+transform @ Vector((a,b,h)) for a,b in
                   [(-x,-y),(x,-y),(x,y),(-x,y)]] for h in [-z,z]])


def rod(color, a, b, r, end=None, n=8, caps=True, angle=0):
    if end is None: end = r
    rot = (Vector(b)-Vector(a)).to_track_quat('Z','Y')
    angles = [i*2*pi/n+angle for i in range(n)]
    loft(color,[[Vector(pos)+rot @ Vector((rad*cos(t),rad*sin(t),0))
                 for t in angles] for pos,rad in [(a,r),(b,end)]],caps)


def pole(height, width):
    rod('525b59',(0,0,0),(0,0,height),width,width*.68,6 if lod else 9)
    rod(iron,(0,0,0),(0,0,.45),width*1.9,width*1.48,5 if lod else 9)
    if not lod:
        box(iron,(0,0,.042),(.4,.4,.084))
        for z in [.43,1.2,1.35]:
            rod(rust if z==.43 else steel,(0,0,z),(0,0,z+.05),width*1.55,n=8)
        box('585555',(0,-width,.7),(.095,.042,.24))


def lamp():
    pole(5,.099)
    bend = [(0,0,4.96),(0,-.12,5.45),(0,-.51,5.82),(0,-1.1,5.94),(0,-1.73,5.94)]
    for a,b in zip(bend,bend[1:]):
        rod(iron,a,b,.07,n=6 if lod else 8,caps=False)
    box(iron,(0,-1.86,5.93),(.42,.87,.125))
    box('ffe678',(0,-1.87,5.82),(.355,.74,.115))
    if not lod:
        box(steel,(0,-1.9,6.01),(.29,.67,.062))
        for y in [-1.55,-1.92,-2.18]:
            box(iron,(0,y,5.82),(.368,.022,.134))


def signal():
    pole(3.96,.095)
    box(gold,(0,-.16,3.46),(.51,.22,1.26))
    box(black,(0,-.294,3.46),(.447,.055,1.19))
    for z,color in [(3.84,'ff381c'),(3.46,'705523'),(3.08,'215348')]:
        rod(color,(0,-.32,z),(0,-.38,z),.158,n=7 if lod else 12)
        if not lod:
            box(black,(0,-.427,z+.156),(.35,.235,.048))


def bench():
    for x in [-.8,.8]:
        box(iron,(x,0,.232),(.09,.52,.464))
        box(iron,(x,.24,.662),(.075,.08,.5),-.18,'X')
        if not lod:
            box(iron,(x,-.22,.574),(.056,.056,.245))
            box(iron,(x,0,.7),(.07,.48,.055))
            box(black,(x,0,.03),(.2,.59,.06))
    for i in range(4):
        box(['9d6443','83523a','a16437','7f5235'][i],(0,-.225+i*.15,.491),(2,.132,.06))
    for i in range(3):
        box('905736',(0,.18+.024*i,.603+.125*i),(2,.05,.106),-.18,'X')
        if not lod:
            for x in [-.8,.8]:
                rod(steel,(x,.157+.024*i,.603+.125*i),(x,.139+.024*i,.603+.125*i),.017,n=5)


def rubbish():
    n = 6 if lod else 10
    rod('364d45',(0,0,0),(0,0,.89),.293,.35,n)
    rod(iron,(0,0,.85),(0,0,.97),.383,.37,n)
    rod(black,(0,0,.968),(0,0,.976),.289,n=n)
    if not lod:
        for i in range(10):
            t=i*pi/5
            rod('566560',(.29*cos(t),.29*sin(t),.033),(.35*cos(t),.35*sin(t),.882),.021,n=4,caps=False)
        box('cec4ac',(0,-.32,.614),(.23,.044,.113))
    for x,y,s in [(.407,-.293,.306),(-.284,-.418,.22),(.02,.01,.228)]:
        h = .846 if x==.02 else 0
        rings = [(0,.57),(.75,1),(1.44,.15)]
        if not lod: rings.insert(2,(1.06,.83))
        loft('262831' if x>0 else '32373c',
             [[(x+s*r*cos(2*pi*i/n),y+s*r*sin(2*pi*i/n),h+z*s) for i in range(n)] for z,r in rings])
        rod(black,(x,y,h+1.4*s),(x+.07,y,h+1.76*s),s*.13,s*.29,4)


def barrier():
    loft(concrete, [[(a,b,z) for a,b in [(-1.2,-y),(1.2,-y),(1.2,y),(-1.2,y)]]
                    for y,z in [(.34,0),(.34,.16),(.159,.46),(.159,.9),(.118,.95)]])
    for side in [-1,1]:
        y=side*.161
        box(black,(0,y,.68),(2.32,.012,.365))
        for i in range(-3,4):
            x=i*.302
            points=[(x+dx,side*.17,z) for dx,z in [(-.172,.504),(-.01,.504),(.172,.855),(.01,.855)]]
            face(gold,*points[::-side])
        if not lod:
            for x in [-.84,.84]:
                box(iron,(x,side*.341,.066),(.31,.012,.132))
                box('994628',(x,side*.163,.906),(.103,.012,.053))
    if not lod:
        for x in [-.84,.84]:
            for dx in [-.077,.077]:
                rod(iron,(x+dx,0,.942),(x+dx,0,1.036),.023,n=5)
            box(iron,(x,0,1.03),(.19,.047,.042))


def cone():
    box(black,(0,0,.034),(.52,.52,.068))
    n=6 if lod else 14
    for z,h,r,s,c in [(.068,.34,.21,.145,'ee5022'),(.34,.5,.145,.103,white),
                      (.5,.574,.103,.083,'ee5022'),(.574,.661,.083,.062,white),
                      (.661,.75,.062,.043,'ed5724')]:
        rod(c,(0,0,z),(0,0,h),r,s,n,False)
    rod(black,(0,0,.742),(0,0,.751),.04,n=n)


def stop():
    rod(steel,(0,0,0),(0,0,2.6),.048,n=5)
    for y,r,c in [(0,.524,white),(-.036,.485,red)]:
        rod(c,(0,y,2.298),(0,y-.034,2.298),r,n=8,angle=pi/8)
    for k,glyph in enumerate(['111100111001111','111010010010010','111101101101111','111101111100100']):
        for i,lit in enumerate(glyph):
            if lit=='0': continue
            x=-.358+.192*k+.049*(i%3)
            z=2.412-.058*(i//3)
            face(white,(x,-.074,z),(x+.05,-.074,z),(x+.05,-.074,z+.059),(x,-.074,z+.059))
    if not lod:
        for i in range(17):
            z=.2+i*.092
            rod(black,(0,-.032,z),(0,-.054,z),.011,n=4)
        for z in [1.97,2.63]:
            rod(steel,(0,-.071,z),(0,-.085,z),.024,n=6)


def debris():
    for i in range(13 if lod else 28):
        x,y = rng.uniform(-1,1),rng.uniform(-.74,.74)
        s = rng.uniform(.036,.133)
        if i%3:
            rod(rng.choice([rust,concrete,iron,'65594c']),(x,y,0),(x+.021,y,s*.79),s,.58*s,4+i%2)
        else:
            box(rng.choice(['c3bda1','ada59a','b1aa94']),(x,y,.009),(.215,.29,.007),rng.uniform(0,pi))


def tree():
    bark='5e4639'
    trunk=[(0,0,0),(.14,.01,1.7),(-.07,.02,3.3),(.16,0,4.6),(-.09,.04,5.98)]
    for i,(a,b) in enumerate(zip(trunk,trunk[1:])):
        rod(bark,a,b,.232-.05*i,.18-.05*i,5 if lod else 7,False)
    for i in range(8):
        angle=i*2.4
        out=Vector((cos(angle),sin(angle),0))
        up=Vector((0,0,1))
        origin=Vector(trunk[1+i//3])
        elbow=origin+out*(1.11-i*.045)+up*(.56+(i%3)*.24)
        tip=elbow+out*.67+up*(.72 if i<6 else .39)
        n=3 if lod else 5
        rod(bark,origin,elbow,.124-i*.008,.064,n,False)
        rod(bark,elbow,tip,.067,.008,n,False)
        if not lod:
            rod(bark,elbow,elbow+up*.74,.048,.004,4,False)
            rod(bark,tip-out*.27-up*.34,tip+out*.49-up*.287,.037,.005,4,False)
        for j in range(2 if lod else 7):
            at=tip+Vector([rng.uniform(-.23,.23) for _ in range(3)])
            span=Vector([rng.uniform(-.19,.19) for _ in range(3)])
            face(rng.choice(['c07125','b64c1d','d89931']),at+span,at-span,at+up*.18)


def crate():
    box('745033',(0,0,.52),(1,1,1))
    for side in [-1,1]:
        for i in range(5):
            if not lod:
                box('956747',(i*.198-.395,side*.5,.52),(.184,.025,.87))
        for z in [.07,.971]:
            box('b88a5c',(0,side*.509,z),(1.09,.087,.125))
            box('ae7945',(side*.51,0,z),(.085,.927,.125))
        for x in [-.45,.45]:
            box('a3754e',(x,side*.511,.512),(.124,.081,.761))
        box('bc9163',(0,side*.53,.521),(1.01,.051,.113),-.777,'Y')
        if not lod:
            box('a37645',(side*.508,0,.52),(.06,1.01,.113),.73,'X')
            box(iron,(side*.33,0,1.03),(.043,1.09,.021))


def output(name):
    for vertex in verts:
        vertex.z = max(0,vertex.z-.0075) if name.startswith('Crate') else max(0,vertex.z)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    tree=BVHTree.FromPolygons(verts,faces)
    data=mesh.color_attributes.new('Color','BYTE_COLOR','POINT')
    for f,c in zip(mesh.polygons,paint):
        rgb=[int(c[i:i+2],16)/255 for i in (0,2,4)]
        shade=rng.uniform(.9,1.03)
        for i in f.vertices:
            pt=verts[i].lerp(f.center,.09)+f.normal*.004
            blocked=sum(tree.ray_cast(pt,f.normal+d,.25)[0] is not None for d in rays)
            ao=(1-.067*blocked)*min(1,.72+pt.z*1.3)
            if c in ('ffe678','ff381c'): ao = 1.3
            data.data[i].color_srgb=tuple(v*shade*ao for v in rgb)+(1,)
    mesh.materials.append(mat)
    bpy.context.collection.objects.link(bpy.data.objects.new(name,mesh))
    count=sum(len(f)-2 for f in faces)
    print(name,count)
    assert count<=500


rays=[Vector(d) for d in [(0,0,.96),(0,0,-.96),(0,.96,0),(0,-.96,0),(.96,0,0),(-.96,0,0)]]
for build in [lamp,signal,bench,rubbish,barrier,cone,stop,debris,tree,crate]:
    for lod in [False,True]:
        rng=random.Random(592)
        faces,verts,paint=[],[],[]
        build()
        output(build.__name__.title()+('_LOD1' if lod else ''))
replace_models(PROPS)
finish('props')
