"""Three-meter street elevations. Local -Y faces the road."""
import bpy, random, os, sys
from math import sin, cos, tau
sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish

begin()
surface=bpy.data.materials.new("Masonry")
surface.use_nodes=True
nodes=surface.node_tree.nodes
shader=nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value=.79
pigment=nodes.new("ShaderNodeVertexColor")
pigment.layer_name="Patina"
surface.node_tree.links.new(pigment.outputs[0],shader.inputs["Base Color"])
steel=0x353e41
white=0xd6c3a4
stone=0xb39e87
rust=0x8d432a
brick=0x954f38
soot=0x151d20
shadow=0x12161c
glass=0x385960
red=0xa43e2e

def build(name,low):
    rng=random.Random(177)
    pts,faces,colors=[],[],[]

    def face(c,vs,ao=()):
        faces.append(tuple(range(len(pts),len(pts)+len(vs))))
        for i,v in enumerate(vs):
            pts.append(v)
            a=ao[i] if ao else 1
            colors.append([a*((c>>shift&255)/255)**2.2 for shift in (16,8,0)]+[1])

    def paint(c,d,*points,ao=()):
        face(c,[(x,-d,z) for x,z in points],ao)

    def panel(c,x,z,w,h,d,tone=1):
        l,r=x-w/2,x+w/2
        b,t=z-h/2,z+h/2
        paint(c,d,(l,b),(r,b),(r,t),(l,t),ao=(tone*.61,tone*.73,tone,tone*.91))

    def block(c,x,z,w,h,d,back=.001,solid=False,slope=0):
        # Dark contact corners on the reveals approximate baked occlusion.
        l,r=x-w/2,x+w/2
        b,t=z-h/2,z+h/2
        a=[(l,b),(r,b),(r,t),(l,t)]
        front=[(X,-d,Z+slope*(X-x)) for X,Z in a]
        rear=[(X,-back,Z+slope*(X-x)) for X,Z in a]
        face(c,front,(.7,.84,1.06,1))
        if solid: face(c,rear[::-1])
        if not low or solid or d-back>.122:
            for i in range(4):
                face(c,[front[i],front[i-1],rear[i-1],rear[i]],(.95,.94,.51,.46))

    def weather(c,y,n,x,z,w,h):
        if low:return
        for _ in range(n):
            a=x+rng.uniform(-.4,.4)*w
            b=z+rng.uniform(-.27,.47)*h
            p=rng.uniform(.003,.051)*w
            paint(c,y,(a,b),(a+.016,b-h*rng.uniform(.025,.19)),(a+p,b),ao=(.72,1.22,.9))

    def panes(x,z,w,h,n,m,d=.054,frame=steel):
        block(soot,x,z,w+.08,h+.08,d-.01)
        for i in range(n):
            for j in range(m):
                a=x-w*.5+i*w/n
                b=z-h*.5+j*h/m
                u,v=w/n,h/m
                base=rng.choice([glass,0x46626a,0x263a3c,0x334950])
                broken=(i+2*j)%7==1
                panel(shadow if broken else base,a+u/2,b+v/2,u,v,d)
                if low:
                    if not broken:
                        paint(0x577781,d+.006,(a+.11*u,b+.24*v),(a+.71*u,b+v),
                          (a+.92*u,b+v),(a+.21*u,b+.24*v),ao=(.34,.81,.79,.32))
                    continue
                if broken:
                    paint(base,d+.005,(a,b),(a+u,b),(a+u,b+.29*v),
                          (a+.82*u,b+.1*v),(a+.71*u,b+.23*v),(a+.38*u,b+.12*v),(a,b+.33*v))
                    paint(base,d+.005,(a,b+v),(a,b+.8*v),(a+u*.2,b+.64*v),
                          (a+u*.12,b+.9*v),(a+.65*u,b+v))
                else:
                    # Faceted reflections interrupted by the distant skyline.
                    paint(0x668184,d+.006,(a+.11*u,b+.24*v),(a+.71*u,b+v),
                          (a+.92*u,b+v),(a+.21*u,b+.24*v),ao=(.34,.81,.79,.32))
                    for r in range(3):
                        height=v*rng.uniform(.11,.36)
                        panel(0x1c2b32,a+u*(r+.5)/3,b+height/2,u/3,height,d+.01)
        for i in range(n+1):
            block(frame,x+w*(i/n-.5),z,.055,h+.085,d+.033,d-.01)
        for j in range(m+1):
            block(frame,x,z+h*(j/m-.5),w+.055,.051,d+.036,d)

    def masonry(c):
        # Courses stagger by half a brick. The return at either edge joins
        # the next facade seamlessly.
        rows=18 if not low else 13
        for j in range(rows):
            pieces=7 if not low else 6
            for i in range(pieces+j%2):
                a=max(0,(i-.5*(j%2))/pieces)
                b=min(1,(i+1-.5*(j%2))/pieces)
                panel(c,-1.5+1.5*(a+b),(j+.5)*3.3/rows,3*(b-a)-.016,
                      3.3/rows-.014,.011,rng.uniform(.56,1.34))

    if name not in ["Tower","Trim"]:
        base={"Brick":0x694c40,"Mill":0x644e42,"Shop":0x88705d,
              "Door":0x726050,"Office":steel}.get(name,stone)
        block(base,0,1.65,3,3.3,.005,-.072,True)
        weather(0x76614e,.014,65,0,1.65,3,3.3)

    if name=="Window":
        panes(0,1.737,1.61,2.074,3,2,.08,0x4f463a)
        for side in [-1,1]:
            block(white,side*.895,1.716,.128,2.168,.127)
            block(0xa79279,side*1.447,1.65,.106,3.3,.085)
            if not low:
                for j in range(11):
                    panel(0x756554,side*1.16,.15+j*.3,.45,.014,.019)
                    weather(0x726654,.021,3,side*1.17,.15+j*.3,.4,.27)
        for z,w in [(.59,2.05),(2.885,2.06),(2.998,2.19),(.06,3)]:
            block(white,0,z,w,.118,.19)
            weather(0x867766,.195,9,0,z,w,.1)
        block(0x675549,0,.461,1.92,.14,.034)
        if not low:
            for x in [-.92,-.811,.674,.799]:
                paint(0x806f5d,.041,(x,.473),(x+.028,.127),(x+.081,.473))
    if name=="Brick":
        masonry(brick)
        for s in [-1,1]:
            x=.714*s
            panes(x,1.644,.858,1.822,1,2,.072)
            for i in range(7):
                block(0xc48055,x+(i-3)*.159,2.689,.15,.205,.083)
            block(stone,x,.62,1.12,.132,.188)
            block(0x5e3427,x,.479,1.05,.118,.039)
        for j in range(3):
            block(0x805f43,.65,1.03+j*.425,1.103,.133,.171,.129,True,(-1)**j*.284)
        block(0x644637,0,3.199,3,.19,.12)
    if name=="Office":
        panes(0,1.778,2.83,2.65,3,2,.071)
        block(0x4a5b63,0,.224,3,.411,.133)
        for i in range(3):
            block(0x87918a,(i-1)*.94,.39,.936,.057,.155)
        for s in [-1,1]:
            block(0x83918e,s*1.454,1.65,.092,3.3,.172)
        block(steel,0,3.197,2.89,.204,.113)
    if name=="Mill":
        masonry(0x815544)
        panes(0,1.917,2.52,1.927,6,4,.074,0x57443d)
        for i in [.839,2.996]:
            block(stone,0,i,2.827,.18,.143)
        for s in [-1,1]:
            block(steel,s*1.405,1.65,.162,3.3,.172)
            block(0x704537,s*1.405,1.65,.058,3.3,.207)
        block(0x757269,0,.281,2.8,.56,.111)
    if name=="Shop":
        panes(-.535,1.482,1.574,1.835,2,2,.065)
        panes(.833,1.218,.888,2.344,1,3,.071)
        block(0x405653,-.531,.291,1.785,.569,.13)
        block(white,.526,1.039,.045,.327,.151)
        for s in [-1,1]:
            block(0x325754,s*1.416,1.65,.168,3.3,.225)
        block(0x325754,0,2.861,2.838,.825,.183)
        block(white,0,3.233,3,.126,.269)
        for i in range(13):
            x=-1.5+i*3/13
            y=x+3/13
            c=red if i%2==0 else 0xd8b992
            lip=rng.uniform(2.248,2.316) if i!=10 else 2.398
            face(c,[(x,-.653,2.445),(y,-.653,2.445),(y,-.17,2.949),(x,-.17,2.949)],(.86,.92,.69,.58))
            paint(c,.653,(x,lip+.046),(y-.025,lip),(y,2.445),(x,2.445))
            weather(rust,.657,6,(x+y)*.5,2.38,.172,.11)
        if not low:
            for i in range(3):
                block(0x916947,-.524,1.113+.406*i,1.737,.173,.188,.111,True,.139*(-1)**i)
    if name=="Door":
        panel(soot,0,1.375,2.694,2.75,.018)
        for s in [-1,1]:
            block(stone,s*1.381,1.65,.238,3.3,.17)
            for j in range(5):
                block(soot if j%2 else 0xdd932b,s*1.381,.09+j*.181,.238,.173,.19,.162)
        for i in range(15):
            z=.091+i*.179
            block(0x646c69,0,z,2.505,.169,.072,.02)
            if low: panel(0x808d8c,0,z+.059,2.505,.03,.078)
            weather(0x643826,.075,6,0,z,2.483,.169)
        block(steel,0,2.835,2.803,.319,.233)
        block(0xd29645,0,2.823,.587,.126,.239)
        block(steel,0,.077,2.525,.15,.122)
    if name=="Trim":
        for c,z,h,d in [(0x706257,.232,.464,.169),(white,.565,.17,.286),
                        (0x514839,.342,.088,.223),(stone,.051,.102,.254)]:
            block(c,0,z,3,h,d,-.179 if z>.4 else .112,True)
            weather(0x544633,d+.003,28,0,z,3,h)
        for x in range(5):
            block(stone,(x-2)*.59,.221,.37,.143,.214,.163)
    if name=="Tower":
        n=9 if low else 18
        def drum(c,r,t,z,h):
            def ring(i,r,z): return (r*cos(tau*i/n),r*sin(tau*i/n),z)
            for i in range(n):
                face(c,[ring(i,r,z),ring(i+1,r,z),ring(i+1,t,z+h),ring(i,t,z+h)],
                     (.49,.65,.96,rng.uniform(.77,1.19)))
        drum(0x925231,1.31,1.31,1.013,1.788)
        for z in [1.015,1.429,2.233,2.744]: drum(steel,1.341,1.341,z,.071)
        drum(0x495959,1.488,.139,2.803,.497)
        for r,z in [(1.31,1.013),(.139,3.3)]:
            face(steel,[(r*cos(tau*i/n),r*sin(tau*i/n),z) for i in range(n)])
        for s in [-1,1]:
            for u in [-1,1]:
                block(steel,s*.734,.536,.163,1.072,.08+.734*u,-.08+.734*u,True)
                block(steel,0,.514,1.536,.089,.07+.734*u,-.07+.734*u,True,.554*s)
                block(steel,s*.734,.956,.171,.111,.959,-.959,True)
        if not low:
            for x in [-.179,.179]:
                block(steel,x,1.438,.044,2.858,1.453,1.377,True)
            for j in range(10):
                block(steel,0,.133+j*.296,.441,.046,1.457,1.399,True)

    key=name+("_LOD1" if low else "")
    mesh=bpy.data.meshes.new(key)
    mesh.from_pydata(pts,[],faces)
    mesh.update()
    mesh.materials.append(surface)
    col=mesh.color_attributes.new("Patina","FLOAT_COLOR","POINT")
    for v,c in zip(col.data,colors): v.color=c
    obj=bpy.data.objects.new(key,mesh)
    scene=bpy.context.scene
    scene.collection.objects.link(obj)
    print(key,len(mesh.loop_triangles))
    assert len(mesh.loop_triangles)<=1500

for name in ["Window","Brick","Office","Mill","Shop","Door","Trim","Tower"]:
    build(name,False)
    build(name,True)
finish("city")
