"""Sculpt, dress, paint and skin the infected on one shared rig, then key their in-place actions.
Anatomy is metaball bone and muscle masses polygonized per limb family and refined with sculpt
strokes; clothing is displaced ragged regions plus loose torn shells. Each archetype is decimated
to budget, unwrapped, and Cycles bakes its dense sculpt into one albedo and one normal map."""
import os, sys, random, bmesh
from math import tau, sin, cos, radians, sqrt, exp
from pathlib import Path
import bpy
from mathutils import Vector, Euler, Quaternion, Matrix, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish

args=sys.argv[sys.argv.index('--')+1:]
tex=Path(args[args.index('--out')+1]).resolve().parent/'infected-tex'
tex.mkdir(parents=True,exist_ok=True)
fast=os.getenv('FAST')  # preview the procedural paint without baking
begin()
if '--realistic' in args:
    # The shipped infected are CC0 MakeHuman bodies with retargeted CC0 and CMU motion; the procedural build below
    # is the offline fallback.
    from realistic_infected import build, sheets
    made=build(args[args.index('--realistic')+1])
    if '--no-preview' not in args: sheets(made)
    finish("infected",animated=True)
    sys.exit(0)
scene=bpy.context.scene
scene.render.fps=24
arm=bpy.data.armatures.new("Fever")
rig=bpy.data.objects.new("Carrier", arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode="EDIT")

def joint(name, parent, x, y, z):
    # Consistent local axes let all limbs use the same flexion convention.
    b=arm.edit_bones.new(name)
    b.head, b.tail=(x,y,z),(x,y,z+.08)
    if parent:
        b.parent=arm.edit_bones[parent]

joint("Hips",None,0,0,.9)
joint("Spine","Hips",0,0,1)
joint("Chest","Spine",0,0,1.25)
joint("Neck","Chest",0,0,1.48)
joint("Head","Neck",0,-.055,1.55)
joint("Jaw","Head",0,-.12,1.59)
for s,k in [(-1,"R"),(1,"L")]:
    joint("Thigh"+k,"Hips",s*.098,0,.89)
    joint("Knee"+k,"Thigh"+k,s*.124,-.02,.49)
    joint("Foot"+k,"Knee"+k,s*.132,0,.09)
    joint("Shoulder"+k,"Chest",s*.08,0,1.4)
    joint("Arm"+k,"Shoulder"+k,s*.214,0,1.393)
    joint("Elbow"+k,"Arm"+k,s*.273,0,1.08)
    joint("Hand"+k,"Elbow"+k,s*.288,-.053,.83)
bpy.ops.object.mode_set(mode="OBJECT")
SIDES=[(-1,"R"),(1,"L")]

def lin(h): return tuple(((h>>s&255)/255)**2.2 for s in (16,8,0))
def tint(c,h,f): return tuple(a+(b-a)*f for a,b in zip(c,lin(h)))
def clamp(x,a=0.,b=1.): return a if x<a else b if x>b else x
def step(a,b,x):
    t=clamp((x-a)/(b-a))
    return t*t*(3-2*t)
def nz(p,f,o=0.): return noise.noise(Vector((p[0]*f+o,p[1]*f+2*o,p[2]*f+3*o)))
def link(ob):
    scene.collection.objects.link(ob)
    return ob
def applied(ob):
    g=bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(g),preserve_all_data_layers=True,depsgraph=g)
def tris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)
def tree(*mes):
    vs,fs=[],[]
    for me in mes:
        o=len(vs)
        vs+=[v.co.copy() for v in me.vertices]
        fs+=[[o+i for i in f.vertices] for f in me.polygons]
    return BVHTree.FromPolygons(vs,fs)
def join(objs,name):
    for o in scene.objects: o.select_set(o in objs)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.ops.object.join()
    ob=objs[0]
    ob.name=ob.data.name=name
    return ob
def decimate(me,target,keep):
    ob=link(bpy.data.objects.new("Tmp",me))
    d=ob.modifiers.new("Reduce","DECIMATE")
    d.ratio=min(1,target/tris(me))
    g=ob.vertex_groups.new(name="Keep")
    # Lower weight collapses later; zero would lock the vertex entirely.
    for i,v in enumerate(me.vertices): g.add([i],1-.75*min(1,keep(v.co)),"REPLACE")
    d.vertex_group,d.vertex_group_factor="Keep",3
    out=applied(ob)
    ob.vertex_groups.clear()
    bpy.data.objects.remove(ob)
    return out
def colors(me,name,data):
    a=me.color_attributes.new(name,"FLOAT_COLOR","POINT")
    a.data.foreach_set("color",[c for row in data for c in row])

def dens(e,p,grow=1.3):
    # Blender's metaball falloff s*(1-d²/R²)³, widened so weights blend across joints.
    co,rot,size,R,s,neg,kind,bind=e
    d=rot.conjugated()@(p-co)
    if kind=="CAPSULE": d.x=max(0,abs(d.x)-size[0])
    elif kind=="ELLIPSOID": d=Vector((d.x/size[0],d.y/size[1],d.z/size[2]))
    q=1-d.length_squared/(R*R*grow*grow)
    return s*q*q*q if q>0 else 0
def weigher(elems):
    pos=[e for e in elems if not e[5]]
    def fn(p):
        w={}
        for e in pos:
            f=dens(e,p)
            if f:
                for b,x in e[7].items(): w[b]=w.get(b,0)+f*x
        return w or dict(min(pos,key=lambda e:(p-e[0]).length/e[3])[7])
    return fn
def bind(ob,weights):
    gs={b.name:ob.vertex_groups.new(name=b.name) for b in arm.bones}
    for i,w in enumerate(weights):
        top=sorted(w.items(),key=lambda kv:-kv[1])[:4]
        top=[(b,x) for b,x in top if x>top[0][1]*.03]
        t=sum(x for _,x in top)
        for b,x in top: gs[b].add([i],x/t,"REPLACE")
def limit(ob):
    # Keep the four strongest influences per vertex and renormalize.
    names={g.index:g.name for g in ob.vertex_groups}
    for v in ob.data.vertices:
        top=sorted(((g.group,g.weight) for g in v.groups),key=lambda t:-t[1])
        for gi,_ in top[4:]: ob.vertex_groups[names[gi]].remove([v.index])
        t=sum(x for _,x in top[:4]) or 1
        for gi,x in top[:4]: ob.vertex_groups[names[gi]].add([v.index],x/t,"REPLACE")

def painter(name,P):
    """Procedural decay: mottled skin, veins, bruising, cloth weave and grime, dried blood, acid, dirt, AO."""
    m=bpy.data.materials.new(name+"Paint")
    m.use_nodes=True
    t=m.node_tree
    N,L=t.nodes,t.links
    N.clear()
    def put(sock,v):
        if isinstance(v,bpy.types.NodeSocket): L.new(v,sock)
        elif isinstance(v,(tuple,list)): sock.default_value=(tuple(v)+(1,))[:len(sock.default_value)]
        else: sock.default_value=v
    def node(kind,ins=(),**kw):
        n=N.new(kind)
        for k,v in kw.items(): setattr(n,k,v)
        for i,v in ins: put(n.inputs[i],v)
        return n
    co=N.new("ShaderNodeTexCoord").outputs["Object"]
    def tx(scale,detail=3,rough=.55,dist=0,stretch=(1,1,1),seed=0):
        v=node("ShaderNodeVectorMath",[(0,co),(1,stretch)],operation="MULTIPLY").outputs[0]
        v=node("ShaderNodeVectorMath",[(0,v),(1,(seed*1.7,seed*2.3,seed*.9))],operation="ADD").outputs[0]
        return node("ShaderNodeTexNoise",[(0,v),(2,scale),(3,detail),(4,rough),(8,dist)]).outputs[0]
    def rg(x,a,b,c=0,d=1): return node("ShaderNodeMapRange",[(0,x),(1,a),(2,b),(3,c),(4,d)]).outputs[0]
    def op(o,a,b=0): return node("ShaderNodeMath",[(0,a),(1,b)],operation=o).outputs[0]
    def mix(f,a,b,blend="MIX"): return node("ShaderNodeMix",[(0,f),(6,a),(7,b)],data_type="RGBA",blend_type=blend).outputs[2]
    def attr(n):
        a=node("ShaderNodeAttribute",attribute_name=n)
        s=node("ShaderNodeSeparateColor",[(0,a.outputs[0])]).outputs
        return a.outputs[0],s[0],s[1],s[2],a.outputs[3]
    base,_,_,_,_=attr("Paint")
    _,skin,cloth,blood,dirt=attr("Mask")
    _,acid,muscle,glow,hair=attr("Extra")
    # Skin: mottling, livor and bruising, putrid tint, surface veins and pores.
    sk=mix(1,base,rg(tx(7,6,.6),.3,.72,.62,1.16),"MULTIPLY")
    sk=mix(rg(tx(2.3,3,.5,seed=3),.47,.68,0,.7),sk,lin(P["bruise"]))
    sk=mix(rg(tx(3.4,3,.5,seed=7),.5,.68,0,.6),sk,lin(P["decay"]))
    vein=rg(op("ABSOLUTE",op("SUBTRACT",tx(12,3,.6,.5,seed=11),.5)),0,.018,1,0)
    sk=mix(op("MULTIPLY",vein,rg(tx(2.6,2,seed=13),.5,.66,0,.75)),sk,lin(P["vein"]))
    sk=mix(1,sk,rg(tx(95,2,seed=17),0,1,.86,1.06),"MULTIPLY")
    c=mix(skin,base,sk)
    # Cloth: weave, grime and old stains.
    cl=mix(1,base,rg(tx(260,1,seed=19),.2,.8,.84,1.08),"MULTIPLY")
    cl=mix(rg(tx(5,5,.6,seed=23),.36,.76,0,.9),cl,mix(.65,base,lin(0x1c150f)))
    cl=mix(op("MULTIPLY",rg(tx(9,4,.6,seed=29),.55,.63),.7),cl,lin(0x4a3b1c))
    c=mix(cloth,c,cl)
    hr=mix(1,base,rg(tx(160,2,.7,stretch=(1,1,.25),seed=31),.25,.75,.35,1.9),"MULTIPLY")
    c=mix(hair,c,hr)
    fib=rg(tx(55,2,.6,stretch=(1,1,.1),seed=37),.35,.65)
    mu=mix(fib,lin(0x4a0c0c),lin(0x9a2c22))
    mu=mix(rg(tx(8,3,seed=41),.6,.7,0,.7),mu,lin(0xb39a6a))
    c=mix(muscle,c,mu)
    # Blood, acid and dirt read as thresholded noise against painted amounts.
    bl=rg(op("ADD",blood,tx(20,5,.62,stretch=(1,1,.3),seed=43)),1.06,1.14)
    c=mix(bl,c,mix(tx(6,seed=47),lin(0x2a0505),lin(0x5e0a08)))
    ac=rg(op("ADD",acid,tx(16,4,.6,stretch=(1,1,.35),seed=53)),1.08,1.16)
    c=mix(ac,c,lin(0x8fa21c))
    dr=rg(op("ADD",dirt,tx(11,4,.6,seed=59)),1.1,1.3,0,.85)
    c=mix(dr,c,lin(0x3b3125))
    ao=node("ShaderNodeAmbientOcclusion",[(1,.1)],only_local=True,samples=12).outputs[1]
    cav=node("ShaderNodeAmbientOcclusion",[(1,.018)],only_local=True,samples=8).outputs[1]
    shaded=mix(1,c,rg(ao,0,1,.2,1),"MULTIPLY")
    shaded=mix(1,shaded,rg(cav,0,1,.42,1),"MULTIPLY")
    c=mix(glow,shaded,c)
    out=N.new("ShaderNodeOutputMaterial")
    if fast:
        b=N.new("ShaderNodeBsdfPrincipled")
        L.new(c,b.inputs[0])
        L.new(b.outputs[0],out.inputs[0])
    else:
        L.new(node("ShaderNodeEmission",[(0,c),(1,1)]).outputs[0],out.inputs[0])
    return m

def surface(name,albedo,normal,lit,strength=2.2):
    m=bpy.data.materials.new(name+("Glow" if lit else "Skin"))
    m.use_nodes=True
    N,L=m.node_tree.nodes,m.node_tree.links
    sh=N["Principled BSDF"]
    a=N.new("ShaderNodeTexImage")
    a.name,a.image="albedo",albedo
    L.new(a.outputs[0],sh.inputs["Base Color"])
    n=N.new("ShaderNodeTexImage")
    n.name,n.image="normal",normal
    nm=N.new("ShaderNodeNormalMap")
    L.new(n.outputs[0],nm.inputs["Color"])
    L.new(nm.outputs[0],sh.inputs["Normal"])
    sh.inputs["Roughness"].default_value=.7
    if lit:
        L.new(a.outputs[0],sh.inputs["Emission Color"])
        sh.inputs["Emission Strength"].default_value=strength
    return m

SPEC={
    "Walker":dict(w=1,d=1,mus=1,fat=.2,bone=.55,neck=1,arm=1,leg=1,head=1,hand=1,jaw=.45,seed=11,
        skin=0x858b78,bruise=0x4d3346,decay=0x7d8a3c,vein=0x2c2a3c,eye=0xe8c070,budget=(2650,700,450),
        shirt=dict(c=0x7e8b8f,hem=.97,cut={1:1.16,-1:1.33},v=.07,holes=[((.06,-.11,1.24),.05),((-.12,.08,1.1),.035)]),
        pants=dict(c=0x323b4a,top=1.0,hem=.115,holes=[((.124,-.08,.5),.04)]),
        belt=0x2c2119,shoe=dict(c=0x3b2c22,h=.115),hair=0x231a14,
        wounds=[((.06,-.115,1.24),.03),((-.06,-.05,1.5),.022),((-.29,-.05,1.0),.014)]),
    "Runner":dict(w=.9,d=.84,mus=.75,fat=0,bone=1,neck=.85,arm=.86,leg=.88,head=.96,hand=1.05,jaw=.9,seed=23,
        skin=0xb3a68c,bruise=0x5a3b4a,decay=0x8f8a45,vein=0x3a2a3a,eye=0xffa040,budget=(2650,700,450),
        shirt=dict(c=0x6e2c28,hem=1.06,cut={1:9,-1:9},v=.1,tank=1,holes=[((-.07,-.09,1.2),.06),((.09,-.07,1.12),.045),((.03,.1,1.25),.05)]),
        pants=dict(c=0x22242c,top=1.0,hem=.6,holes=[((-.12,-.07,.75),.04)]),
        shoe=dict(c=0xa8a396,h=.095,s=.85),hair=None,
        wounds=[((.09,-.07,1.12),.03),((-.3,-.04,.98),.014)]),
    "Tank":dict(w=1.3,d=1.34,mus=1.45,fat=1.6,bone=0,neck=1.3,arm=1.5,leg=1.38,head=.98,hand=1.45,jaw=.35,seed=37,
        skin=0x8c8290,bruise=0x5a3550,decay=0x7d7a52,vein=0x3a2a48,eye=0xffb050,budget=(2450,650,450),
        shirt=dict(c=0xa9a397,hem=1.13,cut={1:1.26,-1:1.29},v=.03,holes=[((.1,-.16,1.3),.045)]),
        pants=dict(c=0x5c5440,top=1.02,hem=.12,holes=[]),
        belt=0x241c16,shoe=dict(c=0x2b2520,h=.13),hair=None,vest=0xd9701c,
        wounds=[((-.12,-.2,1.05),.04),((.1,-.16,1.3),.03)]),
    "Spitter":dict(w=.95,d=.95,mus=.75,fat=.1,bone=.85,neck=1.15,arm=.86,leg=.84,head=1,hand=1,jaw=1.7,seed=41,
        skin=0xa3a678,bruise=0x5d4a3c,decay=0x9aa02c,vein=0x3c4a1c,eye=0xc8ff50,glow=1.3,budget=(2500,650,420),
        shirt=dict(c=0x8fb3ad,hem=.9,cut={1:1.3,-1:1.3},v=.05,gown=1,holes=[((.08,-.1,1.15),.04)]),
        pants=None,belt=None,shoe=None,hair=0x3a3226,
        wounds=[((-.06,-.08,1.2),.03)]),
    "Boss":dict(w=1.42,d=1.42,mus=2,fat=.35,bone=.3,neck=1.45,arm=1.65,leg=1.5,head=1,hand=1.6,jaw=1,mouth=1.35,seed=53,
        skin=0x8a6458,bruise=0x4a2030,decay=0x6a5a30,vein=0x3a1420,eye=0xff6a20,budget=(4500,1650,950),
        shirt=None,pants=dict(c=0x3a3530,top=1.03,hem=.46,holes=[((.15,-.08,.62),.05)]),
        belt=0x1c1612,shoe=None,hair=None,
        wounds=[((-.2,-.12,1.3),.05)]),
}

def shreds(hits,c,u,n,length,rng,gap=.003,flare=.03,rows=3,skip=None,start=.025,push=()):
    """Ring of torn cloth hanging along u from the dressed surface around c."""
    u=Vector(u).normalized()
    e1=u.orthogonal().normalized()
    e2=u.cross(e1)
    verts,faces,anchors,cols=[],[],[],[]
    for j in range(n):
        a=tau*j/n
        d=e1*cos(a)+e2*sin(a)
        hit=None if skip and skip(d) else hits.ray_cast(c+d*.7,-d,.8)[0]
        if hit is None:
            cols.append(None)
            continue
        ln=length(j)
        cols.append(len(verts))
        for r in range(rows+1):
            t=r/rows
            p=hit+d*(gap+flare*t*t)+u*(ln*t-start*(1-t))+Vector([rng.uniform(-1,1) for _ in range(3)])*.004*t
            for o in push:
                h=o.ray_cast(p+d*.3,-d,.3)[0]
                if h is not None and (h-p).dot(d)>-.008: p=h+d*.008
            verts.append(p)
            anchors.append((hit,t))
    for j in range(n):
        a,b=cols[j],cols[(j+1)%n]
        if a is None or b is None: continue
        tear=rng.random()<.14
        for r in range(rows):
            if tear and r: break
            faces.append((a+r,b+r,b+r+1,a+r+1))
    me=bpy.data.meshes.new("Shred")
    me.from_pydata(verts,[],faces)
    return me,anchors

def character(name):
    P=SPEC[name]
    rng=random.Random(P["seed"])
    W,D,mus,fat,bone=P["w"],P["d"],P["mus"],P["fat"],P["bone"]
    E={p:[] for p in ["core","armR","armL","legR","legL"]}
    S={p:[] for p in E}
    tips=[]
    def put(part,bind,kind,c,size,R,s,rot,neg):
        E[part].append((Vector(c),rot,tuple(size),R,s,neg,kind,{bind:1} if isinstance(bind,str) else bind))
    def ell(part,bind,c,r,axis=None,s=2.,neg=False):
        m=max(r)
        rot=Vector((0,0,1)).rotation_difference(Vector(axis)) if axis else Quaternion()
        put(part,bind,"ELLIPSOID",c,[v/m for v in r],m/sqrt(1-(.6/s)**(1/3)),s,rot,neg)
    def cap(part,bind,a,b,r,s=2.,neg=False):
        a,b=Vector(a),Vector(b)
        put(part,bind,"CAPSULE",(a+b)/2,((b-a).length/2,1,1),r/sqrt(1-(.6/s)**(1/3)),s,
            Vector((1,0,0)).rotation_difference(b-a),neg)
    def ball(part,bind,c,r,s=2.,neg=False): ell(part,bind,c,(r,r,r),None,s,neg)
    def bump(part,c,r,amp,axis=None):
        # Sculpt stroke: normal displacement with a smooth ellipsoidal falloff.
        rot=(Vector((0,0,1)).rotation_difference(Vector(axis)) if axis else Quaternion()).conjugated()
        S[part].append((Vector(c),rot,Vector(r),amp,max(r)))
    def B(x,y,z): return Vector((x*W,y*D,z))
    hs=P["head"]
    hc=Vector((0,-.06,1.66))
    def H(x,y,z): return hc+(Vector((x,y,z))-hc)*hs
    def hb(c,r,amp,axis=None): bump("core",H(*c),[v*hs for v in r],amp*hs,axis)

    # Torso: pelvis, belly, ribcage and the shoulder girdle.
    ell("core","Hips",B(0,.012,.93),(.15+.02*fat,.096+.02*fat,.1))
    ell("core",{"Hips":.5,"Spine":.5},B(0,-.01-.035*fat,1.0),(.118+.05*fat,.074+.07*fat,.085+.035*fat))
    ell("core","Spine",B(0,.004,1.085),(.11+.035*fat,.07+.045*fat,.09))
    ell("core",{"Chest":.7,"Spine":.3},B(0,.012,1.245),(.134,.095,.16))
    ell("core","Chest",B(0,.006,1.35),(.14,.084,.075))
    for s,k in SIDES:
        ell("core","Hips",B(s*.068,.06,.905),(.068,.056,.078))
        ell("core","Chest",B(s*.058,-.054,1.322),(.054*mus,.028*mus,.043))
        ell("core","Chest",B(s*.098,.036,1.255),(.044*mus,.058,.11))
        ell("core",{"Chest":.6,"Neck":.4},B(s*.068,.026,1.45),(.075,.045*mus,.045*mus),(s*.5,0,1))
        ell("core",{"Chest":.5,"Shoulder"+k:.5},B(s*.16,.004,1.418),(.05,.046,.036))
        ell("core","Chest",B(s*.082,.088,1.33),(.046,.016,.06),None,3)
        bump("core",B(s*.09,-.064,1.442),(.065,.008,.009),.004*(1+bone),(1,s*.25,-.05))
        bump("core",B(s*.085,-.04,1.462),(.035,.02,.016),-.006*bone)
        if bone>.7:
            # Ribs arc down from the sternum under taut skin.
            for i in range(6):
                z0=1.34-.04*i
                f=sqrt(max(.25,1-((z0-1.245)/.17)**2))
                for j in range(6):
                    a=radians(16+18*j)
                    bump("core",B(s*sin(a)*.14*f,.012-cos(a)*.1*f,z0-.05*(1-j/5)),(.013,.013,.0065),.0035*bone)
    bump("core",B(0,-.09,1.3),(.01,.02,.08),-.003)
    bump("core",B(0,.1,1.2),(.012,.02,.22),-.004)
    if bone>.3:
        for i in range(10):
            z=1.0+.05*i
            ball("core","Spine" if z<1.18 else "Chest",B(0,.068+.03*step(1.05,1.25,z)-.012*step(1.38,1.48,z),z),.0105,3)
    if fat>1:
        # Bloated gut sagging over the belt and swollen flanks.
        ell("core",{"Hips":.4,"Spine":.6},B(0,-.07,1.03),(.15,.12,.13))
        for s,k in SIDES: ell("core","Spine",B(s*.1,-.01,1.06),(.07,.09,.1))
    nk=P["neck"]
    cap("core",{"Neck":.6,"Chest":.4},(0,.014,1.42),(0,-.024,1.52),.053*nk)
    cap("core",{"Neck":.5,"Head":.5},(0,-.024,1.52),(0,-.035,1.6),.046*nk)
    for s,k in SIDES:
        bump("core",(s*.033,-.058,1.535),(.009,.009,.07),.005,(s*.03,.03,1))
    bump("core",(0,-.067,1.522),(.009,.008,.012),.005)
    bump("core",(0,-.07,1.452),(.014,.012,.014),-.006)

    # Skull and facial masses; features are carved with strokes below.
    jd=P["jaw"]
    ell("core","Head",H(0,-.035,1.716),(.07,.086,.082))
    ell("core","Head",H(0,-.094,1.718),(.057,.046,.052))
    ell("core","Head",H(0,-.098,1.648),(.05,.05,.05))
    ell("core","Head",H(0,.022,1.69),(.056,.048,.055))
    ell("core","Jaw",H(0,-.09,1.594-.012*jd),(.045,.05,.024))
    ell("core","Jaw",H(0,-.134-.006*jd,1.566-.02*jd),(.021,.017,.017))
    cap("core","Head",H(0,-.138,1.684),H(0,-.156,1.645),.0078,2.5)
    ball("core","Head",H(0,-.157,1.637),.0094,2.5)
    for s,k in SIDES:
        cap("core","Jaw",H(s*.054,-.048,1.618),H(s*.03,-.124-.006*jd,1.568-.02*jd),.013)
        ball("core","Head",H(s*.0105,-.149,1.631),.0074,2.5)
        ell("core","Head",H(s*.065,-.035,1.662),(.0085,.012,.019),(0,.35,1),3)
        ell("core","Head",H(s*.031,-.133,1.668),(.017,.016,.0125),None,2,True)
        hb((s*.03,-.141,1.69),(.026,.012,.008),.004)
        hb((s*.047,-.118,1.655),(.02,.02,.011),.0045)
        hb((s*.044,-.118,1.612),(.018,.022,.022),-.006*(.5+bone))
        hb((s*.064,-.09,1.705),(.014,.022,.022),-.004*(.5+bone))
        hb((s*.031,-.14,1.652),(.014,.008,.006),.0018)
        hb((s*.024,-.15,1.62),(.004,.012,.016),-.0022,(s*.4,-.3,1))
        hb((s*.045,-.075,1.575-.01*jd),(.008,.03,.006),.003,(0,1,0))
    for i in range(3): hb((0,-.135,1.728+.014*i),(.04,.01,.0022),-.0013)
    hb((0,-.152,1.607-.008*jd),(.018,.008,.0045),.0022)
    hb((0,-.148,1.594-.016*jd),(.016,.008,.004),.002)
    hb((0,-.14,1.556-.02*jd),(.014,.01,.01),.003)
    mo=P.get("mouth",1)
    ell("core",{"Jaw":.6,"Head":.4},H(0,-.148,1.602-.008*jd),((.019+.003*jd)*mo,.03,.004+.009*jd),None,3,True)

    # Limbs, one metaball family each so they cannot web into the torso.
    a,l,hd=P["arm"],P["leg"],P["hand"]
    for s,k in SIDES:
        part="arm"+k
        def J(x,y,z): return Vector((s*x*W,y,z))
        sh,el,wr=J(.214,0,1.393),J(.273,.006,1.08),J(.288,-.052,.835)
        ell(part,{"Arm"+k:.65,"Shoulder"+k:.35},J(.2,-.004,1.384),(.054*a,.058*a,.064*a))
        cap(part,"Arm"+k,sh,el,.039*a)
        mu=mus**.6
        ell(part,"Arm"+k,J(.244,-.026,1.245),(.031*a*mu,.033*a*mu,.08),el-sh)
        ell(part,"Arm"+k,J(.246,.024,1.275),(.032*a*mu,.03*a*mu,.085),el-sh)
        ball(part,{"Arm"+k:.5,"Elbow"+k:.5},el,.032*a)
        cap(part,"Elbow"+k,el,wr,.027*a)
        ell(part,"Elbow"+k,J(.275,-.016,.99),(.037*a*mu,.038*a*mu,.08),wr-el)
        ell(part,{"Elbow"+k:.4,"Hand"+k:.6},wr,(.021*a,.027*a,.015))
        bump(part,wr+Vector((s*.02,.012,.01)),(.008,.008,.008),.003)
        for i in range(3):
            bump(part,J(.282,-.04+.012*i,.93)+Vector((s*.025,0,0)),(.003,.003,.08),.0018,wr-el)
        palm=J(.29,-.062,.79)
        ell(part,"Hand"+k,palm,(.015*hd,.044*hd,.046*hd),None,2.5)
        ell(part,"Hand"+k,palm+Vector((-s*.008,-.032,.006))*hd,(.014*hd,.018*hd,.027*hd),None,2.5)
        for i in range(4):
            p0=palm+Vector((0,-.028+.0185*i,-.038))*hd
            r=.0094*hd*(1-.08*abs(i-1.3))
            bump(part,p0+Vector((s*.01,0,.004)),(.006,.007,.006),.0022)
            for j,(ln,ang) in enumerate(zip((.044,.029,.022),(.25+.1*i,.85+.05*i,1.45))):
                p1=p0+Vector((-s*sin(ang),0,-cos(ang)))*ln*hd*(1-.09*abs(i-1.3))*P.get("claw",1)
                cap(part,"Hand"+k,p0,p1,r*(1-.12*j),3.5)
                p0=p1
            tips.append(p0)
        p0=palm+Vector((-s*.012,-.046,0))*hd
        for j,ln in enumerate((.032,.026)):
            p1=p0+Vector((-s*.35,-.6-.2*j,-.7)).normalized()*ln*hd
            cap(part,"Hand"+k,p0,p1,.0102*hd*(1-.12*j),3.5)
            p0=p1
        tips.append(p0)
        part="leg"+k
        hip,kn,an=J(.098,0,.9),J(.124,-.02,.49),J(.132,0,.09)
        cap(part,"Thigh"+k,J(.1,.005,.92),kn+Vector((0,0,.04)),.056*l)
        ell(part,"Thigh"+k,J(.113,-.03,.7),(.05*l*mu,.045*l*mu,.15),kn-hip)
        ell(part,"Thigh"+k,J(.076,0,.79),(.038*l,.048*l,.1),kn-hip)
        ell(part,"Thigh"+k,J(.115,.03,.69),(.046*l,.042*l,.14),kn-hip)
        ball(part,{"Thigh"+k:.45,"Knee"+k:.55},kn,.04*l)
        ball(part,{"Thigh"+k:.3,"Knee"+k:.7},kn+Vector((0,-.03,.012)),.02*l)
        cap(part,"Knee"+k,kn,an+Vector((0,0,.03)),.033*l)
        ell(part,"Knee"+k,J(.127,.026,.37),(.039*l*mu,.043*l*mu,.1),an-kn)
        ball(part,{"Knee"+k:.35,"Foot"+k:.65},an,.03*l)
        bump(part,J(.127,-.05,.3),(.006,.006,.12),.003)
        if P["shoe"]:
            sz=P["shoe"].get("s",1)
            ball(part,"Foot"+k,J(.132,.028,.04*sz),.038*sz)
            ell(part,"Foot"+k,J(.132,-.045,.038*sz),(.042*sz,.095,.032*sz))
            ell(part,"Foot"+k,J(.13,-.135,.028*sz),(.041*sz,.048,.026*sz))
        else:
            ball(part,"Foot"+k,J(.132,.03,.04),.034*l**.5)
            ell(part,"Foot"+k,J(.132,-.06,.032),(.036*l**.5,.1,.028))
            for i in range(5):
                ball(part,"Foot"+k,J(.112+.015*i,-.172+.012*i**1.4,.018),(.0125-.0012*i)*l**.5,3)

    # Archetype masses.
    if name=="Spitter":
        # Distended bile sac under an unhinged jaw, knotted with swollen glands.
        ell("core",{"Neck":.6,"Jaw":.4},(0,-.108,1.5),(.072,.07,.062))
        for i in range(7):
            a=i*.9
            ball("core","Neck",(.06*cos(a),-.13+.025*sin(a),1.48+.035*sin(1.7*a)),rng.uniform(.02,.03))
        for i in range(9):
            bump("core",(rng.uniform(-.06,.06),-.17,rng.uniform(1.45,1.54)),(.004,.03,.004),.0025,(rng.uniform(-1,1),0,rng.uniform(-1,1)))
    if name in ("Tank","Boss"):
        # Trapezius heaped up to the skull and a heavy jowl, so the head sinks into the shoulders.
        for s,k in SIDES: ell("core",{"Chest":.5,"Neck":.5},B(s*.07,.04,1.49),(.075,.06,.065),(s*.4,.2,1))
        ell("core",{"Neck":.6,"Jaw":.4},(0,-.075,1.55),(.055,.05,.035))
    if name=="Boss":
        # Hunched mass of trapezius, a swollen right forearm, beetling brow and clenched masseters.
        ell("core",{"Chest":.6,"Neck":.4},B(0,.07,1.43),(.17,.08,.09))
        ell("armR","ElbowR",Vector((-.3*W,-.02,.97)),(.058,.06,.1),Vector((0,-.05,-.25)))
        ell("armR","HandR",Vector((-.295*W,-.06,.8)),(.035,.055,.055))
        hb((0,-.142,1.697),(.06,.02,.016),.008)
        for s,k in SIDES: hb((s*.052,-.065,1.6),(.02,.04,.03),.007)
    if name=="Tank":
        ell("core",{"Chest":.6,"Neck":.4},B(0,.045,1.455),(.13,.07,.07))
        for s,k in SIDES:
            ell("arm"+k,"Arm"+k,Vector((s*.25*W,-.01,1.3)),(.06,.062,.1),Vector((s*.06,0,-.3)))

    # Dense sculpt per family, with mutually buried faces removed and strokes applied.
    res={"core":.0045,"armR":.0034,"armL":.0034,"legR":.0055,"legL":.0055}
    if name in ("Tank","Boss"): res={k:v*1.25 for k,v in res.items()}
    high={}
    for part,elems in E.items():
        mb=bpy.data.metaballs.new(name+part)
        mb.resolution=mb.render_resolution=res[part]
        mb.threshold=.6
        ob=link(bpy.data.objects.new(name+part,mb))
        for co,rot,size,R,s,neg,kind,_ in elems:
            e=mb.elements.new(type=kind)
            e.co,e.rotation,e.radius,e.stiffness,e.use_negative=co,rot,R,s,neg
            if kind!="BALL": e.size_x,e.size_y,e.size_z=size
        me=applied(ob)
        bpy.data.objects.remove(ob)
        bpy.data.metaballs.remove(mb)
        bm=bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=res[part]*.05)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        high[part]=me
    trees={p:tree(me) for p,me in high.items()}
    def buried(p,own):
        for o,t in trees.items():
            if o==own: continue
            hit=t.find_nearest(p)
            if hit[0] is not None and (p-hit[0]).dot(hit[1])<-.004: return True
        return False
    for part,me in high.items():
        bm=bmesh.new()
        bm.from_mesh(me)
        inside={v:buried(v.co,part) for v in bm.verts}
        bmesh.ops.delete(bm,geom=[f for f in bm.faces if all(inside[v] for v in f.verts)],context="FACES")
        # Relax polygonizer facets so displacement follows clean normals.
        for _ in range(3): bmesh.ops.smooth_vert(bm,verts=bm.verts,factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
        bm.normal_update()
        for v in bm.verts:
            d=0
            for c,rot,r,amp,m in S[part]:
                o=v.co-c
                if abs(o.x)>m or abs(o.y)>m or abs(o.z)>m: continue
                q=rot@o
                t=(q.x/r.x)**2+(q.y/r.y)**2+(q.z/r.z)**2
                if t<1: d+=amp*(1-t)**2
            if part[:3]=="leg" and v.co.z<.02: v.co.z=.02-(.02-v.co.z)*.3
            v.co+=v.normal*d
        bm.to_mesh(me)
        bm.free()

    # Wardrobe: ragged regions displace the sculpt and paint its decay masks.
    tone=lin(P["skin"])
    sh,pa,sho=P["shirt"],P.get("pants"),P.get("shoe")
    def torn(p,holes): return any((p-Vector(c)).length<r+.012*nz(p,40)+.008*nz(p,90,3) for c,r in holes)
    def look(part,p,cloth=None):
        z=p.z
        limb=part[:3]
        rag=.012*nz(p,36)+.008*nz(p,80,5)
        col,m,x,off=tone,[1,0,0,0],[0,0,0,0],0
        if limb=="leg": m[3]=step(.55,.06,z)
        if limb=="arm":
            m[3]=.5*step(.9,.72,z)
            m[2]=.5*step(.95,.78,z)
            col=tint(col,P["bruise"],.35*step(.86,.7,z))
        if limb=="leg": col=tint(col,P["bruise"],.3*step(.3,.1,z))
        if part=="core":
            m[2]=max(m[2],.62*step(-.08,-.15,p.y)*step(1.62,1.58,z)*step(1.35,1.5,z)*(1 if name!="Tank" else .7))
            for s,_ in SIDES:
                col=tint(col,P["bruise"],.55*step(.028*hs,.012*hs,(p-H(s*.031,-.135,1.667)).length))
            mouth=p-H(0,-.148,1.602-.008*jd)
            if abs(mouth.x)<.026*hs and abs(mouth.z)<(.008+.01*jd)*hs and p.y>H(0,-.158,0).y: col,m=lin(0x1a0606),[0,0,.3,0]
        for c,r in P["wounds"]:
            d=(p-Vector(c)).length-r-.008*nz(p,50)
            if d<0: col,m,off=lin(0x5e1410),[.25,0,1,0],-.004
            else:
                dz,dh=c[2]-z,Vector((p.x-c[0],p.y-c[1])).length
                if d<.05: m[2]=max(m[2],.95-d*12)
                if -.01<dz<.3 and dh<r+.03: m[2]=max(m[2],(.95-dz*2.4)*(1-dh/(r+.03)))
        if limb=="arm" and any((p-t).length<.013 for t in tips): col,m=lin(0x2a241a),[0,0,.5,.4]
        if P["hair"] and part=="core":
            q=(p-H(0,-.04,1.7))/hs
            line=.012+.5*max(0,-q.y-.05)-.085*step(-.03,.05,q.y)+.03*step(.06,.074,abs(q.x))*(q.y<.02)
            if q.z-line>.016*nz(p,30)+.008*nz(p,70) and nz(p,9,7)>-.2 and not (q.z>.05 and q.y>-.07 and nz(p,6,2)>-.15):
                col,m,x,off=lin(P["hair"]),[0,0,0,0],[0,0,0,1],.002+.006*max(0,nz(p,18))+.003*max(0,nz(p,45,3))+.0015*nz(Vector((p.x,p.y,p.z*.2)),90)
        if sho and limb=="leg" and z<sho["h"]+.006*nz(p,40):
            col,m,off=lin(0x1b1916 if z<.02 else sho["c"]),[0,.6,m[2]*.4,max(m[3],.6)],.006
        elif pa and ((limb=="leg" and z>pa["hem"]+rag*(1.5 if pa["hem"]>.3 else .5)) or (part=="core" and z<pa["top"]+rag*.3)) and not torn(p,pa["holes"]):
            fold=nz(Vector((p.x,p.y,p.z*.3)),14)
            bunch=.0022*sin(z*95+nz(p,7)*6)*(step(.6,.5,z)*step(.38,.46,z)+step(.3,.16,z))
            col,m,off=lin(pa["c"]),[0,1,m[2]*.5,max(m[3],.3)],.007+.003*fold+bunch
            if P.get("belt") and part=="core" and pa["top"]-.035<z<pa["top"]-.002:
                col,m,off=lin(P["belt"]),[0,.5,0,.3],.011
        if sh and (part!="core" or z<1.5):
            hem=sh["hem"]+rag*(2 if sh.get("gown") else 1)
            if part=="core":
                if name=="Tank": hem+=.12*step(.02,-.12,p.y)*step(.2,.05,abs(p.x))
                neck=1.445-sh["v"]*step(-.02,-.08,p.y)*max(0,1-abs(p.x)/.065)+rag*.3
                on=hem<z<neck
                if sh.get("tank") and z>1.2: on=on and abs(p.x)<.1*W+.3*max(0,1.38-z)+rag
                if sh.get("gown") and p.y>.04 and abs(p.x)<.05+.03*nz(p,12): on=False
            else:
                on=limb=="arm" and z>sh["cut"][1 if p.x>0 else -1]+rag*1.5
            if (on or cloth) and not torn(p,sh["holes"]):
                fold=nz(Vector((p.x,p.y,p.z*.3)),14)
                col,m,off=lin(sh["c"]),[0,1,m[2],m[3]*.5],.009+.003*fold
                if name=="Spitter": x[0]=.5*step(1.5,1.25,z)*step(.85,1.05,z)*step(-.02,-.1,p.y)
        if P.get("vest") and part=="core" and 1.0+rag<z<1.47 and not (p.y<0 and abs(p.x)<.055+.015*nz(p,20)) and (z<1.4 or abs(p.x)>.07) and not torn(p,[((-.12,-.17,1.2),.04)]):
            stripe=any(abs(z-zz)<.014 for zz in (1.13,1.27))
            col,m,off=lin(0xc8c8b8 if stripe else P["vest"]),[0,1,m[2]*.6,.4],.02+.003*nz(Vector((p.x,p.y,p.z*.3)),14)
        if name=="Spitter":
            if part=="core" and p.y<-.03 and 1.38<z<1.57: x[0]=max(x[0],.6*step(1.38,1.5,z))
            if part=="core" and (p-Vector((0,-.108,1.5))).length<.095 and p.y<-.06 and z<1.56:
                col,m,x=lin(0x8a9a34),[1,0,.2,0],[.35,0,0,0]
        if name=="Boss":
            if part=="core" and nz(p,6,2)>.15 and 1.1<z<1.48 and p.y<.02: col,m,x=lin(0x7a1a16),[0,0,.4,0],[0,1,0,0]
            q=p-H(0,-.04,1.7)
            if part=="core" and z>1.5 and q.z>.03+.02*nz(p,20) and q.y>-.075: col,m,x,off=lin(0xb9a47c),[0,0,.45,.2],[0,0,0,0],.004
            if part=="armR" and nz(p,8,4)>.05: col,m,x=lin(0x7a1a16),[0,0,.5,0],[0,1,0,0]
        if cloth: col,m=lin(cloth),[0,1,m[2],m[3]]
        return col,m,x,off
    def dress(me,rows):
        colors(me,"Paint",[c+(1,) for c,_,_,_ in rows])
        colors(me,"Mask",[r[1] for r in rows])
        colors(me,"Extra",[r[2] for r in rows])
    for part,me in high.items():
        rows=[look(part,v.co) for v in me.vertices]
        normals=[v.normal.copy() for v in me.vertices]
        for v,n,r in zip(me.vertices,normals,rows): v.co+=n*r[3]
        dress(me,rows)
        me.update()
    print(name,"sculpt",{p:tris(me) for p,me in high.items()})

    # Game mesh: decimated families plus eyes, teeth and torn shells.
    budget=dict(core=P["budget"][0],armR=P["budget"][1],armL=P["budget"][1],legR=P["budget"][2],legL=P["budget"][2])
    sac=Vector((0,-.108,1.5))
    face=lambda p: step(1.5,1.6,p.z)*step(-.02,-.1,p.y)+.4*step(.86,.8,p.z)*(abs(p.x)>.2*W)+(name=="Spitter")*step(.11,.06,(p-sac).length)
    pieces=[]
    def piece(me,weights,lit=False):
        ob=link(bpy.data.objects.new(name+"Piece",me))
        for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)
        bind(ob,weights)
        for f in me.polygons: f.use_smooth=True
        if lit:
            for f in me.polygons: f.material_index=1
        pieces.append(ob)
        return ob
    for part,me in high.items():
        low=decimate(me,budget[part],face)
        fn=weigher(E[part])
        piece(low,[fn(v.co) for v in low.vertices])
    extras=[]
    bm=bmesh.new()
    for s,k in SIDES:
        bmesh.ops.create_uvsphere(bm,u_segments=10,v_segments=7,radius=.0105*hs,
            matrix=Matrix.Translation(H(s*.031,-.122,1.668))@Matrix.Rotation(radians(90),4,"X"))
    eye=bpy.data.meshes.new("Eye")
    bm.to_mesh(eye)
    bm.free()
    def iris(p):
        # Bloodshot sclera, luminous iris, pinprick pupil facing forward.
        d=(p-H((.031 if p.x>0 else -.031),-.122,1.668)).normalized().y
        return (lin(0x140806) if d<-.97 else lin(P["eye"]) if d<-.8 else tint(lin(0x4a3428),0x6a1410,.4*nz(p,400)+.3),[0,0,0,0],[0,0,1,0],0)
    dress(eye,[iris(v.co) for v in eye.vertices])
    extras.append(piece(eye,[{"Head":1}]*len(eye.vertices),True))
    for row,bone,z0,up in [("upper","Head",1.613-.004*jd,-1),("lower","Jaw",1.598-.02*jd,1)]:
        vs,fs=[],[]
        for i in range(8):
            if rng.random()<.18: continue
            a=(i-3.5)*.29
            c=H(sin(a)*.024*mo,-.118-cos(a)*.024*mo,z0)
            tan=Vector((cos(a),sin(a),0))
            dn=Vector((rng.uniform(-.2,.2),rng.uniform(-.2,.1),up))
            ln=(.0085+.003*rng.random())*hs*mo*(1-.2*abs(i-3.5)/4)
            w=(.0074 if abs(i-3.5)<1 else .0064)*hs*mo
            b0=len(vs)
            nrm=dn.cross(tan).normalized()
            for t,sc in ((-.004/ln,1),(1,.5)):
                for u,v in ((-1,-1),(1,-1),(1,1),(-1,1)):
                    vs.append(c+dn.normalized()*ln*t+(tan*u*w*.5+nrm*v*w*.35)*sc)
            fs+=[(b0+j,b0+(j+1)%4,b0+4+(j+1)%4,b0+4+j) for j in range(4)]+[(b0+4,b0+5,b0+6,b0+7)]
        me=bpy.data.meshes.new("Teeth")
        me.from_pydata(vs,[],fs)
        dress(me,[(lin(0x5a1a14 if i%8<4 else 0xc4ad7e),[0,0,.35,.3],[0,0,0,0],0) for i in range(len(vs))])
        extras.append(piece(me,[{bone:1}]*len(vs)))
    dressed={p:tree(me) for p,me in high.items()}
    legs=[dressed["legR"],dressed["legL"]]
    if name=="Tank":
        # Dented hard hat riding high on the swollen skull.
        c,vs,fs,n=H(0,-.042,1.742),[],[],14
        rings=[(1.3,-.012),(1,0)]+[(cos(radians(a)),sin(radians(a))) for a in (25,50,72)]
        for j,(r,h) in enumerate(rings):
            for i in range(n):
                a=tau*i/n
                rr=r*(1+.25*max(0,-sin(a))*(j==0))
                vs.append(c+Vector((cos(a)*.09*rr*hs,sin(a)*.106*rr*hs,h*.075*hs))+Vector([rng.uniform(-1,1)*.002 for _ in range(3)]))
        vs.append(c+Vector((0,0,.077*hs)))
        fs=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(rings)-1) for i in range(n)]
        fs+=[(4*n+i,4*n+(i+1)%n,5*n) for i in range(n)]
        me=bpy.data.meshes.new("Hat")
        me.from_pydata(vs,[],fs)
        dress(me,[(lin(0xc9a01c),[0,.35,.15,.6],[0,0,0,0],0)]*len(vs))
        extras.append(piece(me,[{"Head":1}]*len(vs)))
    if name=="Spitter":
        # Luminous acid boils on the throat sac and shoulders.
        bm=bmesh.new()
        fn=weigher(E["core"])
        ws=[]
        spots=[((0,-.108,1.5),(sin(a),-1.6,.8*cos(a))) for a in (-1.9,-.4,1.1,2.4)]
        spots+=[((s*.1,.05,1.42),(s*.5,1,z)) for s,z in ((1,.3),(1,1),(-1,.6))]
        for c,d in spots:
            hit=dressed["core"].find_nearest(Vector(c)+Vector(d).normalized()*.12)[0]
            n0=len(bm.verts)
            bmesh.ops.create_uvsphere(bm,u_segments=6,v_segments=4,radius=rng.uniform(.007,.01),matrix=Matrix.Translation(hit))
            ws+=[fn(hit)]*(len(bm.verts)-n0)
        me=bpy.data.meshes.new("Boils")
        bm.to_mesh(me)
        bm.free()
        dress(me,[(lin(0x8fc22a),[0,0,0,0],[0,0,1,0],0)]*len(me.vertices))
        extras.append(piece(me,ws,True))
    def tatter(part,c,u,n,ln,color,**kw):
        me,anchors=shreds(dressed[part],c,u,n,ln,rng,**kw)
        fn=weigher(E[part])
        ws=[]
        for p,(hit,t) in zip([v.co for v in me.vertices],anchors):
            w=fn(hit)
            tw=sum(w.values())
            mix=.6*t if kw.get("push") else 0
            w={b:x/tw*(1-mix) for b,x in w.items()}
            if mix:
                lw=weigher(E["legL" if p.x>0 else "legR"])(p)
                tl=sum(lw.values())
                for b,x in lw.items(): w[b]=w.get(b,0)+mix*x/tl
            ws.append(w)
        dress(me,[look(part,v.co,color) for v in me.vertices])
        extras.append(piece(me,ws))
    if sh:
        hem=sh["hem"]
        if sh.get("gown"):
            tatter("core",Vector((0,0,hem+.03)),(0,0,-1),34,lambda j:.36+.08*rng.random()-.1*(rng.random()<.2),sh["c"],
                rows=5,flare=.06,gap=.008,start=.03,skip=lambda d:d.y>.9,push=legs)
        elif not sh.get("tank"):
            tatter("core",Vector((0,0,hem+.01)),(0,0,-1),36,lambda j:.05+.06*rng.random()+.05*(rng.random()<.2),sh["c"],flare=.025)
        else:
            tatter("core",Vector((0,0,hem+.01)),(0,0,-1),30,lambda j:.03+.05*rng.random(),sh["c"],flare=.02)
        for s,k in SIDES:
            cut=sh["cut"][s]
            if cut>1.4: continue
            sa,ea=Vector((s*.214*W,0,1.393)),Vector((s*.273*W,.006,1.08))
            c=sa+(ea-sa)*((1.393-cut-.012)/(1.393-1.08))
            tatter("arm"+k,c,ea-sa,16,lambda j:.02+.04*rng.random(),sh["c"],flare=.012,start=.015)
    if pa and pa["hem"]>.3:
        for s,k in SIDES:
            tatter("leg"+k,Vector((s*.12*W,-.02,pa["hem"]+.012)),(0,0,-1),18,lambda j:.02+.05*rng.random(),pa["c"],flare=.012,start=.015)
    if P.get("vest"):
        tatter("core",Vector((0,0,1.015)),(0,0,-1),30,lambda j:.03+.04*rng.random(),P["vest"],flare=.02,skip=lambda d:d.y<-.8)
    if name=="Boss":
        # Bone spurs through the shoulders, spine and swollen forearm.
        vs,fs,ws,rows=[],[],[],[]
        spikes=[]
        for s,k in SIDES:
            for i in range(5):
                spikes.append(("core",B(s*(.05+.035*i),.06,1.5-.02*i),Vector((s*(.2+.1*i),.5,1)),.12+.08*rng.random(),.024))
        for i in range(7):
            spikes.append(("core",B(0,.11,1.44-.065*i),Vector((0,1,.7)),.08+.06*rng.random(),.02))
        for i in range(4):
            spikes.append(("armR",Vector((-.33*W,.02-.03*i,1.05-.07*i)),Vector((-.7,.4,.3)),.1+.06*rng.random(),.018))
        spikes.append(("armL",Vector((.29*W,.06,1.08)),Vector((.3,1,-.2)),.13,.02))
        for s,k in SIDES: spikes.append(("core",H(s*.045,-.03,1.79),Vector((s*.6,.3,1)),.07+.03*rng.random(),.015))
        spikes.append(("core",H(0,.04,1.77),Vector((0,1,.8)),.08,.016))
        for part,c,d,ln,r in spikes:
            d=d.normalized()
            hit=dressed[part].find_nearest(c)[0]
            base=hit-d*.012
            a=d.orthogonal().normalized()
            b=d.cross(a)
            bend=Vector((0,0,1))*.15
            b0=len(vs)
            for j in range(4):
                t=j/3
                axis=base+(d+bend*t*t).normalized()*ln*t
                for i in range(6):
                    ang=tau*i/6
                    vs.append(axis+(a*cos(ang)+b*sin(ang))*r*max(.06,1-t)**1.2)
                    rows.append(look(part,c)[:1]+([0,0,.6*(1-t),.2],[0,0,0,0],0))
            fs+=[(b0+j*6+i,b0+j*6+(i+1)%6,b0+(j+1)*6+(i+1)%6,b0+(j+1)*6+i) for j in range(3) for i in range(6)]
            w=weigher(E[part])(hit)
            ws+=[w]*24
        me=bpy.data.meshes.new("Spurs")
        me.from_pydata(vs,[],fs)
        dress(me,[(lin(0xd6c7a1),m,x,o) for (_,m,x,o) in rows])
        extras.append(piece(me,ws))
    return pieces,extras,high

def assemble(name):
    P=SPEC[name]
    paint=painter(name,P)
    pieces,extras,high=character(name)
    if fast:
        skin=glow=paint
    else:
        albedo=bpy.data.images.new(name+"Albedo",1024,1024,alpha=False)
        normal=bpy.data.images.new(name+"Normal",512,512,alpha=False)
        normal.colorspace_settings.name="Non-Color"
        skin,glow=surface(name,albedo,normal,False),surface(name,albedo,normal,True,P.get("glow",2.2))
    for ob in pieces:
        ob.data.materials.append(skin)
        ob.data.materials.append(glow)
    sculpt=[link(bpy.data.objects.new(name+"Sculpt",me)) for me in high.values()]
    sculpt+=[link(bpy.data.objects.new(name+"Sculpt",e.data.copy())) for e in extras]
    for ob in sculpt:
        ob.data.materials.clear()
        ob.data.materials.append(paint)
        for f in ob.data.polygons: f.use_smooth=True
    hi=join(sculpt,name+"Sculpt")
    obj=join(pieces,name)
    me=obj.data
    # Unwrap with the face enlarged so it earns more texels.
    rest=[v.co.copy() for v in me.vertices]
    hc=Vector((0,-.06,1.66))
    for v in me.vertices: v.co=hc+(v.co-hc)*(1+.8*step(1.48,1.58,v.co.z))
    for o in scene.objects: o.select_set(o==obj)
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=radians(66),island_margin=.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    for v,p in zip(me.vertices,rest): v.co=p
    if fast:
        bpy.data.objects.remove(hi)
    else:
        scene.render.engine="CYCLES"
        scene.cycles.device="CPU"
        for img,kind,samples,margin in [(albedo,"EMIT",16,8),(normal,"NORMAL",4,4)]:
            for o in scene.objects:
                o.select_set(o in (obj,hi))
                o.hide_render=o not in (obj,hi)
            bpy.context.view_layer.objects.active=obj
            for m in (skin,glow): m.node_tree.nodes.active=m.node_tree.nodes["albedo" if kind=="EMIT" else "normal"]
            scene.cycles.samples=samples
            bpy.ops.object.bake(type=kind,use_selected_to_active=True,cage_extrusion=.016,max_ray_distance=.05,
                margin=margin,normal_space="TANGENT")
            path=tex/(img.name+".jpg")
            img.filepath_raw=str(path)
            img.file_format="JPEG"
            img.save(quality=90 if kind=="EMIT" else 94)
            out=bpy.data.images.load(str(path))
            out.name=img.name
            if kind=="NORMAL": out.colorspace_settings.name="Non-Color"
            for m in (skin,glow): m.node_tree.nodes["albedo" if kind=="EMIT" else "normal"].image=out
            bpy.data.images.remove(img)
        bpy.data.objects.remove(hi)
        for n in [a.name for a in me.color_attributes]: me.color_attributes.remove(me.color_attributes[n])
    limit(obj)
    print(name,tris(me),"tris")
    assert tris(me) <= (12000 if name=="Boss" else 6000)
    lod=obj.copy()
    lod.name=name+"_LOD1"
    lod.data=me.copy()
    lod.data.name=lod.name
    scene.collection.objects.link(lod)
    bpy.context.view_layer.objects.active=lod
    dec=lod.modifiers.new("Reduce","DECIMATE")
    dec.ratio=.4
    bpy.ops.object.modifier_apply(modifier=dec.name)
    lod.data.validate()
    limit(lod)
    print(lod.name,tris(lod.data),"tris")
    for m in [me,lod.data]:
        assert all(abs(sum(g.weight for g in v.groups)-1)<.001 for v in m.vertices)
    for instance in [obj,lod]:
        instance.parent=rig
        instance.modifiers.new("Skin","ARMATURE").object=rig
    lod.hide_render=True

kinds=os.getenv("ONLY","Walker,Runner,Tank,Spitter,Boss").split(",")
for kind in kinds:
    assemble(kind)

def clip(name,length):
    ad=rig.animation_data_create()
    action=ad.action=bpy.data.actions.new(name)
    action.use_fake_user=True
    run,walk,idle=name=="run",name=="walk",name=="idle"
    gait=1 if run else .63 if walk else 0
    dead=name.startswith("death")
    front=name=="death2"
    keys=16 if idle else 12 if walk or dead else 8
    for i in range(keys+1):
        t=i/keys
        f=1+round(length*t)
        scene.frame_set(f)
        phase=t*tau
        # The walk lingers on the sound right leg and lurches through the stiff left one.
        warp=phase+(.38*sin(phase) if walk else 0)
        sway=sin(warp)
        lurch=sway if walk else 0
        bob=max(0,sin(2*warp)) if walk else 0
        drift=.6*sin(phase)+.4*sin(2*phase+1.1) if idle else 0
        twitch=exp(-((t-.58)/.04)**2) if idle else 0
        # Deaths buckle at the knees, then drop with gathering speed and a settling bounce.
        buckle=step(0,.3,t) if dead else 0
        fall=clamp((t-.2)/.5)**2+(.06*sin(3.1416*clamp((t-.7)/.22)) if t>.7 else 0) if dead else 0
        live=1-min(1,fall)
        attack=tab((0,-.22,-.4,.2,1,.86,.52,.17,0),t) if name.startswith("attack") else 0
        hit=tab((0,.83,1,.86,.6,.42,.27,.14,0),t) if name in ("stagger","hit_front") else 0
        hurt=hit*(1.65 if name=="stagger" else 1)
        def pose(key,x=0,y=0,z=0):
            b=rig.pose.bones[key]
            q=b.bone.matrix_local.to_quaternion()
            r=Euler(tuple(radians(v) for v in (x,y,z))).to_quaternion()
            b.rotation_quaternion=q.inverted() @ r @ q
            b.keyframe_insert("rotation_quaternion",frame=f)
        hip=rig.pose.bones["Hips"]
        hip.location=hip.bone.matrix_local.to_quaternion().inverted() @ Vector((
            .021*sway*gait+.02*drift,(-.45 if front else .49)*fall,
            -.015+.015*gait*cos(2*warp)-.025*max(0,-lurch)-.12*buckle*live-.75*fall-.075*hurt))
        hip.keyframe_insert("location",frame=f)
        # Hunched, asymmetric carriage: dropped right shoulder, tilted head, one reaching arm.
        pose("Hips",(87 if front else -92)*fall+6*buckle*live,3*sway*gait-5*lurch+3*drift,7*gait*sway)
        pose("Spine",live*(10+4*gait+(10 if run else 0)+2*sway-18*hurt+9*attack+3*drift),
             4-12*hurt+7*lurch+2*drift,-11*gait*sway+5*drift)
        pose("Chest",6-11*hit+6*attack+(6 if run else 0),2*sway+3*drift,attack*(25 if name=="attack1" else -25)+6*drift)
        pose("Neck",12+5*attack-8*hit)
        pose("Head",-27-6*gait-(8 if run else 0)+3*cos(phase)+6*bob-24*hit-23*fall-10*twitch,
             -13+6*sway+5*drift+24*hit+14*twitch,7*cos(phase)+45*fall+18*twitch)
        pose("Jaw",8+5*cos(phase)+15*attack+9*hit+10*twitch+14*fall)
        for s,k in SIDES:
            swing=gait*s*sway
            bend=max(0,s*cos(warp))*gait
            stiff=.35 if walk and k=="L" else 1
            lead=1 if (s==1)==(name=="attack1") else .44
            rest=10*(k=="R")*(1-gait)*live
            pose("Thigh"+k,-39*swing-12*bend*stiff-6-13*hurt+fall*5-38*buckle*(1-.6*fall)-.5*rest,2*s*live,-3*s)
            pose("Knee"+k,11+49*bend*stiff+26*hurt-7*fall+80*buckle*(1-.5*fall)+rest)
            pose("Foot"+k,22*swing-22*bend*stiff-6+(78 if front else 0)*fall
                 +(16*max(0,sway) if walk and k=="L" else 0)-30*buckle*live)
            pose("Shoulder"+k,0,s*(6 if k=="R" else -3)*live+4*s*hit,-s*15*attack*lead)
            pose("Arm"+k,(-37+22*s)*live+24*swing*(1.3 if run else 1)-(22 if run else 0)-72*lead*attack+35*hit+5*s*drift,
                 -s*(7+24*hit+47*fall),-9*s)
            pose("Elbow"+k,(-37-14*s)*live-15*gait+28*lead*attack-8*s*drift)
            pose("Hand"+k,26+11*sway-22*attack,0,-9*s)
        # Plant each pose using its evaluated contact point. Allow airtime
        # mid-stride in the run cycle, and use the torso after collapse.
        scene.frame_set(f)
        geo=bpy.data.objects[kinds[0]].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        floor=min(v.co.z for v in geo.vertices)
        hip.location.y += (.06*sway*sway if run else 0)-floor
        hip.keyframe_insert("location",frame=f)
    ad.action=None

def tab(v,t):
    x=t*(len(v)-1)
    i=min(int(x),len(v)-2)
    return v[i]+(v[i+1]-v[i])*(x-i)

for name,length in [("walk",28),("run",16),("attack1",18),("attack2",18),
                    ("hit_front",8),("stagger",16),("death1",26),("death2",23),("idle",56)]:
    clip(name,length)
rig.animation_data.action=bpy.data.actions["idle"]
finish("infected",animated=True)
