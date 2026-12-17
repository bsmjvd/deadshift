"""Build a clothed, skinned humanoid and its in-place actions."""
import os, sys, random
from math import tau, sin, cos, radians
import bpy
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(__file__))
from pipeline import begin, finish

begin()
scene = bpy.context.scene
scene.render.fps = 24
arm = bpy.data.armatures.new("Fever")
rig = bpy.data.objects.new("Carrier", arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")

def joint(name, parent, x, y, z):
    # Consistent local axes let all limbs use the same flexion convention.
    b = arm.edit_bones.new(name)
    b.head, b.tail = (x,y,z),(x,y,z+.08)
    if parent:
        b.parent = arm.edit_bones[parent]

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

def surface(name, lit=False):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nodes=m.node_tree.nodes
    shader=nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value=.84
    attr=nodes.new("ShaderNodeVertexColor")
    attr.layer_name="Pigment"
    m.node_tree.links.new(attr.outputs[0],shader.inputs["Base Color"])
    if lit:
        shader.inputs["Emission Color"].default_value=(1,.15,.006,1)
        shader.inputs["Emission Strength"].default_value=3.5
    return m

skin=surface("Fever")
eyes=surface("Embers",True)
acid=surface("Bile", True)
acid.node_tree.nodes.get("Principled BSDF").inputs["Emission Color"].default_value=(.23,1,.008,1)

def character(name):
    rng=random.Random(84)
    verts,faces,tints,groups,emit=[],[],[],[],[]
    flesh=0x92a08a
    rot=0x5a6651
    wound=0x731417
    red=0xa33020
    bone=0xe6ce99
    void=0x210e12
    coat=0x3c6866
    pants=0x3e3940
    sole=0x201d21
    fire=0xffb422
    runner=name=="Runner"
    tank=name=="Tank"
    spitter=name=="Spitter"
    boss=name=="Boss"
    if runner:
        flesh,rot,coat,pants=0xc6ab98,0x9c6f57,0xc63724,0x26232b
    if tank:
        flesh,rot,coat,pants=0x8b8173,0x987163,0xc18028,0x41464c
    if spitter:
        flesh,rot,coat,pants=0xa8bc48,0x5f7b21,0x4c5933,0x2d3037
    if boss:
        flesh,rot,coat,pants=0x95514b,0x572d30,0x78252a,0x342633
    width={"Runner":.85,"Tank":1.27,"Boss":1.35,"Spitter":.95}.get(name,1)
    depth={"Runner":.88,"Tank":1.35,"Boss":1.43}.get(name,1)

    def loft(bind, color, rings, n=10, fray=0, roll=0):
        """Each section is z, horizontal radii, center x/y and optional weight.
        Bind support rings automatically between joints as a function of height.
        """
        base=len(verts)
        for j,(z,w,d,x,y) in enumerate(rings):
            for i in range(n):
                a=tau*i/n
                h=z + roll*cos(a) + (fray*rng.random() if j==0 else 0)
                face=bind in ("Head","Jaw")
                verts.append(((x+w*cos(a))*(1 if face else width),
                              (y+d*sin(a))*(1 if face else depth),h))
                if isinstance(bind,tuple):
                    low,high=bind
                    pivot=arm.bones[low].head_local.z
                    mix=max(0,min(1,(h-pivot+.048)/.096))
                    groups.append({low:1-mix,high:mix})
                else:
                    groups.append({bind:1})
                ao=rng.uniform(.70,1.13)*(.71 if j==0 else 1)
                tints.append([((color>>shift & 255)/255)**2.2*ao for shift in (16,8,0)]+[1])
                if j:
                    v=base+j*n+i
                    u=base+j*n+(i+1)%n
                    faces.append((v-n,u-n,u,v))
                    emit.append(color==fire)
        faces.append(tuple(reversed(range(base,base+n))))
        faces.append(tuple(range(len(verts)-n,len(verts))))
        emit.extend([color==fire]*2)

    def lump(b,c,x,y,z,w,d,h,roll=0,n=7):
        loft(b,c,[(z-h,w*.42,d*.44,x,y),(z,w,d,x,y),(z+h,w*.55,d*.56,x,y)],n,roll=roll)

    # Wrinkled jacket, ripped placket and lifted collar.
    lump("Hips",pants,0,0,.899,.176,.111,.106,n=12)
    loft(("Spine","Hips"),coat,[(.872,.181,.134,0,0),(.984,.163,.112,0,0),
         (1.023,.172,.121,0,0),(1.045,.148,.099,0,0),(1.104,.156,.113,0,0)],14,.106)
    loft(("Chest","Spine"),coat,[(1.06,.149,.119,0,0),(1.115,.166,.117,.004,0),
         (1.168,.153,.107,0,0),(1.281,.184,.126,0,0),(1.376,.231,.131,0,0),
         (1.423,.238,.099,0,0),(1.49,.081,.071,0,0)],14,.04)
    loft("Chest",wound,[(1.236,.012,.015,0,-.123),(1.382,.083,.028,0,-.119),
         (1.472,.071,.044,0,-.045)],9)
    loft(("Neck","Chest"),rot,[(1.409,.089,.071,0,0),(1.531,.067,.075,0,-.028),
         (1.626,.064,.062,0,-.073)],10)
    for s,k in [(-1,"R"),(1,"L")]:
        # Rolled cuff, torn sleeves, forearm flexors and curled digits.
        a,e,h="Arm"+k,"Elbow"+k,"Hand"+k
        lump("Chest",0x254143,s*.076,-.093,1.418,.041,.045,.082,.055*s)
        loft((a,"Shoulder"+k),coat,[(1.135,.068,.063,s*.264,0),(1.218,.075,.069,s*.257,0),
            (1.283,.068,.083,s*.244,0),(1.388,.089,.104,s*.21,0),(1.441,.069,.067,s*.197,0)],10,.079)
        loft((e,a),flesh,[(.809,.034,.034,s*.289,-.053),(.902,.043,.046,s*.286,-.044),
            (1.007,.057,.058,s*.279,-.019),(1.081,.051,.049,s*.273,0),(1.197,.067,.061,s*.257,0),
            (1.239,.054,.057,s*.255,0)],9)
        lump(e,wound,s*.292,-.066,.985,.031,.016,.073,.031*s)
        lump(h,rot,s*.292,-.064,.791,.034,.056,.066)
        for i in range(4):
            y= -.105+i*.026
            x= s*(.295+i*.003)
            z=.68+.009*abs(i-1)
            loft(h,wound if (i+s)%3==0 else flesh,[(z,.007,.008,x-.025*s,y-.015),
                (z+.036,.011,.011,x,y-.017),(z+.054,.012,.013,x+.006*s,y-.01),
                (.776,.014,.014,x,y)],6)
        lump(h,flesh,s*.273,-.12,.774,.018,.022,.042,s*.024)
        # Distressed work trousers and lace-up boots.
        t,b,f="Thigh"+k,"Knee"+k,"Foot"+k
        loft((t,"Hips"),pants,[(.482,.068,.081,s*.12,-.024),(.561,.078,.078,s*.12,-.018),
             (.736,.092,.097,s*.105,0),(.87,.09,.109,s*.096,0),(.946,.081,.085,s*.097,0)],10)
        loft((b,t),pants,[(.137,.065,.074,s*.134,0),(.193,.079,.079,s*.132,0),
             (.215,.059,.06,s*.13,0),(.318,.072,.081,s*.129,0),(.44,.06,.068,s*.126,-.008),
             (.493,.076,.085,s*.124,-.025),(.533,.072,.08,s*.12,-.016)],10,.038)
        if s==1:
            lump(b,wound,.123,-.092,.487,.056,.02,.037,-.011)
            lump(b,rot,.123,-.106,.484,.04,.01,.021)
        loft(f,sole,[(.003,.079,.147,s*.132,-.066),(.03,.08,.15,s*.132,-.066),(.061,.076,.145,s*.132,-.066),
            (.106,.072,.131,s*.132,-.053),(.132,.062,.075,s*.132,0),(.211,.06,.067,s*.132,0)],10)

    # Cadaverous skull with a hollowed jaw, torn right cheek and fractured teeth.
    skull="Head"
    loft(skull,flesh,[(1.541,.061,.065,0,-.106),(1.591,.082,.109,0,-.093),
        (1.63,.101,.115,0,-.084),(1.687,.108,.127,0,-.084),
        (1.754,.105,.116,0,-.073),(1.79,.082,.089,0,-.068),(1.812,.045,.054,0,-.065)],14)
    lump("Jaw",wound,.006,-.16,1.54,.073,.059,.061)
    lump("Jaw",rot,.008,-.184,1.505,.054,.036,.027,.007)
    lump("Jaw",void,.002,-.203,1.549,.058,.024,.042,.009)
    for s in (-1,1):
        lump(skull,rot,s*.104,-.078,1.62,.022,.019,.038)
        lump(skull,rot if s<0 else wound,s*.064,-.179,1.608,.035,.026,.024,.016*s)
        lump(skull,void,s*.045,-.193,1.646,.043,.024,.035,s*.009,n=10)
        lump(skull,fire,s*.044,-.217,1.644,.018,.006,.009,.005*s,n=9)
        lump(skull,rot,s*.046,-.196,1.675,.053,.027,.023,s*.018,n=9)
        lump(skull,wound,s*.046,-.197,1.574,.024,.02,.03,s*.02)
        for i in range(4):
            for row in [-1,1]:
                if (s,i,row)==(-1,2,1): continue
                lump(skull if row>0 else "Jaw",bone,s*(.006+.012*i),-.224+.002*i,
                     1.55+.023*row+s*.004,.0056,.006,.008+rng.random()*.007,n=5)
    loft(skull,rot,[(1.59,.021,.018,0,-.217),(1.612,.023,.031,0,-.218),
         (1.673,.011,.021,0,-.198)],7)
    for s in [-1,1]: lump(skull,void,s*.01,-.239,1.605,.008,.007,.009)
    if name=="Walker":
        loft(skull,sole,[(1.675,.107,.093,0,-.045),(1.76,.108,.117,0,-.068),
             (1.801,.082,.093,0,-.074),(1.823,.04,.053,.014,-.061)],13,.073)
    for i in range(7):
        lump(skull,wound,.091-i*.009,-.138-i*.01,1.688+i*.012,.013,.016,.02,.012)
    for i in range(23 if name=="Walker" else 10):
        x=rng.uniform(-.104,.112)
        r=rng.uniform(.005,.017)
        lump("Chest",rng.choice([red,wound,void]),x,-.123+x*x,1.327+rng.uniform(-.081,.079),r,.014,r*1.8,n=5)

    if runner:
        # Track stripes, a blade-like crest and elongated claws.
        for i in range(9):
            y=-.16+.025*i
            z=1.78-3*(y+.08)**2
            loft(skull,0x6f211b,[(z,.024,.044,0,y),(z+.036,.028,.037,0,y),
                (z+.102,.007,.008,0,y+.056)],6)
        for s,k in [(-1,"R"),(1,"L")]:
            lump("Arm"+k,bone,s*.313,0,1.314,.029,.074,.112,s*.026)
            lump("Thigh"+k,coat,s*.193,-.035,.722,.014,.02,.201)
            lump("Elbow"+k,wound,s*.286,-.044,.897,.048,.058,.038)
            for i in range(4):
                y= -.12+i*.026
                x=s*(.27+i*.003)
                loft("Hand"+k,void,[(.614,.003,.003,x-.048*s,y),
                    (.677,.013,.013,x,y),(.713,.012,.012,x+.02*s,y)],5)

    if tank:
        # Ruptured riot helmet and armored cuirass.
        steel=0x292d34
        trim=0x6a6d64
        loft(skull,steel,[(1.671,.135,.165,0,-.08),(1.705,.136,.166,0,-.08),
             (1.785,.123,.147,0,-.068),(1.833,.077,.093,0,-.061)],12)
        lump(skull,trim,0,-.232,1.69,.119,.03,.018)
        loft("Chest",steel,[(1.123,.165,.144,0,0),(1.309,.205,.171,0,0),
            (1.421,.186,.157,0,0),(1.493,.127,.126,0,0)],10)
        for i in range(4):
            lump("Chest",trim if i==3 else 0x494e4e,0,-.147,1.173+i*.065,.137,.031,.038,n=8)
        for s,k in [(-1,"R"),(1,"L")]:
            lump(skull,steel,s*.107,-.066,1.645,.033,.082,.063)
            lump("Arm"+k,steel,s*.238,0,1.365,.127,.141,.122)
            lump("Arm"+k,0xf0a42d,s*.248,-.009,1.375,.128,.145,.028)
            lump("Elbow"+k,steel,s*.279,-.023,.948,.088,.092,.123)
            lump("Knee"+k,trim,s*.123,-.097,.492,.077,.046,.103)
            lump("Hand"+k,steel,s*.31,-.064,.786,.044,.075,.074)
            for i in range(3):
                lump("Spine",steel,s*(.033+.059*i),-.117+i*.011,1.008,.034,.043,.071,n=5)

    if spitter:
        # Acid bladders and luminous droplets hanging from the jaw.
        lump("Chest",rot,0,.113,1.396,.236,.157,.215,n=11)
        for i in range(17):
            a=i*2.4
            r=rng.uniform(.033,.083)
            x=.182*cos(a)
            y=.153+.087*sin(a)
            z=1.403+rng.uniform(-.094,.14)
            lump("Chest",fire if i%4==0 else 0x8da923,x,y,z,r,r,r*1.26)
        for s in [-1,1]:
            lump("Neck",rot,s*.084,-.09,1.5,.081,.091,.091)
            lump("Neck",fire,s*.103,-.147,1.5,.043,.039,.049)
            for i in range(5):
                lump(skull,0x769113,s*rng.uniform(.01,.082),-.078+i*.01,1.779,
                     .046,.056,.058)
        for i in range(5):
            x=.019*(i-2)
            loft("Jaw",fire,[(1.383+rng.random()*.1,.003,.003,x,-.242),
                 (1.491,.008,.011,x,-.236),(1.56,.01,.009,x,-.224)],6)
        for i in range(4):
            lump("Chest",fire,(i%2-.5)*.068,-.135,1.238+i*.04,.024,.021,.028)

    if boss:
        # Broken crown, calcified shoulder spurs and an exposed heart.
        carapace=0x352434
        lump("Chest",carapace,0,.068,1.324,.279,.186,.238,n=14)
        lump("Chest",void,0,-.12,1.307,.171,.055,.188,n=13)
        lump("Chest",fire,0,-.143,1.321,.092,.047,.104,n=13)
        lump("Spine",carapace,0,0,1.017,.186,.14,.122,n=11)
        for s,k in [(-1,"R"),(1,"L")]:
            for i in range(5):
                x=s*(.093+i*.002)
                lump("Chest",bone,x,-.165,1.179+i*.057,.091,.033,.022,s*.049)
                lump("Chest",rot,x,-.132,1.17+i*.056,.109,.042,.039,s*.041)
            loft(skull,bone,[(1.664,.038,.051,s*.078,-.077),
                 (1.759,.046,.058,s*.109,-.054),(1.819,.031,.038,s*.15,-.018),
                 (1.926,.005,.006,s*.161,.05)],9)
            lump(skull,carapace,s*.057,-.185,1.699,.063,.042,.033,s*.028)
            lump("Arm"+k,carapace,s*.238,0,1.389,.148,.169,.166,n=12)
            for i in range(8):
                a=i*tau/8
                x=s*(.238+.104*cos(a))
                y=.133*sin(a)
                z=1.447-.021*cos(a)
                lump("Arm"+k,red,x,y,z,.067,.056,.069)
                loft("Arm"+k,bone,[(z-.036,.053,.047,x,y),
                    (z+.041,.046,.044,x+s*.032,y*.99),
                    (z+rng.uniform(.11,.214),.004,.005,x+s*.122,y*1.41)],8)
            lump("Elbow"+k,rot,s*.283,-.018,.956,.112,.098,.171,n=11)
            for i in range(3):
                lump("Elbow"+k,carapace,s*.297,-.025,.851+.075*i,.125,.119,.046,s*.044,n=11)
            lump("Hand"+k,red,s*.297,-.062,.799,.059,.079,.093)
            for i in range(4):
                y= -.12+i*.028
                x=s*(.27+i*.003)
                loft("Hand"+k,bone,[(.58,.003,.003,x-.066*s,y),
                    (.66,.016,.016,x,y),(.74,.021,.019,x+.02*s,y)],7)
            lump("Knee"+k,carapace,s*.123,-.065,.437,.09,.087,.167)
            for i in range(3):
                lump("Knee"+k,bone,s*.125,-.117,.346+i*.073,.067,.041,.024,s*.021)

    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    for m in [skin,acid if spitter else eyes]: mesh.materials.append(m)
    for f,lit in zip(mesh.polygons,emit):
        f.material_index=int(lit)
    col=mesh.color_attributes.new("Pigment","FLOAT_COLOR","POINT")
    for v,c in zip(col.data,tints): v.color=c
    for b in arm.bones: obj.vertex_groups.new(name=b.name)
    for i,weights in enumerate(groups):
        for group,w in weights.items():
            if w>0: obj.vertex_groups[group].add([i],w,"REPLACE")
    print(name,len(mesh.loop_triangles),"tris")
    assert len(mesh.loop_triangles) <= (12000 if boss else 6000)
    lod=obj.copy()
    lod.name=name+"_LOD1"
    lod.data=mesh.copy()
    lod.data.name=lod.name
    scene.collection.objects.link(lod)
    bpy.context.view_layer.objects.active=lod
    dec=lod.modifiers.new("Reduce","DECIMATE")
    dec.ratio=.4
    bpy.ops.object.modifier_apply(modifier=dec.name)
    lod.data.validate()
    for m in [mesh,lod.data]:
        assert all(abs(sum(g.weight for g in v.groups)-1)<.001 for v in m.vertices)
    for instance in [obj,lod]:
        instance.parent=rig
        instance.modifiers.new("Skin","ARMATURE").object=rig
    lod.hide_render=True

for kind in ["Walker","Runner","Tank","Spitter","Boss"]:
    character(kind)

def clip(name,length):
    ad=rig.animation_data_create()
    action=ad.action=bpy.data.actions.new(name)
    action.use_fake_user=True
    run=name=="run"
    gait=1 if run else .63 if name=="walk" else 0
    dead=name.startswith("death")
    front=name=="death2"
    for i in range(9):
        t=i/8
        f=1+round(length*t)
        scene.frame_set(f)
        phase=t*tau
        sway=sin(phase)
        fall=(1-cos(min(1,t*1.35)*tau*.5))*.5 if dead else 0
        attack=(0,-.22,-.4,.2,1,.86,.52,.17,0)[i] if name.startswith("attack") else 0
        hit=(0,.83,1,.86,.6,.42,.27,.14,0)[i] if name in ("stagger","hit_front") else 0
        hurt=hit*(1.65 if name=="stagger" else 1)
        def pose(key,x=0,y=0,z=0):
            b=rig.pose.bones[key]
            q=b.bone.matrix_local.to_quaternion()
            r=Euler(tuple(radians(v) for v in (x,y,z))).to_quaternion()
            b.rotation_quaternion=q.inverted() @ r @ q
            b.keyframe_insert("rotation_quaternion",frame=f)
        hip=rig.pose.bones["Hips"]
        hip.location=hip.bone.matrix_local.to_quaternion().inverted() @ Vector((
            .021*sway*gait,(-.45 if front else .49)*fall,
            -.015+.015*gait*cos(2*phase)-.75*fall-.075*hurt))
        hip.keyframe_insert("location",frame=f)
        pose("Hips",(87 if front else -92)*fall,3*sway*gait,7*gait*sway)
        pose("Spine",(1-fall)*(7+4*gait+2*sway-18*hurt+9*attack),4-12*hurt,-11*gait*sway)
        pose("Chest",4-11*hit+6*attack,2*sway,attack*(25 if name=="attack1" else -25))
        pose("Neck",2+5*attack)
        pose("Head",-11-4*gait+3*cos(phase)-24*hit-23*fall,-12+6*sway+24*hit,7*cos(phase)+45*fall)
        pose("Jaw",6+5*cos(phase)+15*attack+9*hit)
        for s,k in [(-1,"R"),(1,"L")]:
            swing=gait*s*sway
            bend=max(0,s*cos(phase))*gait
            lead=1 if (s==1)==(name=="attack1") else .44
            pose("Thigh"+k,-39*swing-12*bend-6-13*hurt+fall*5,0,-3*s)
            pose("Knee"+k,11+49*bend+26*hurt-7*fall)
            pose("Foot"+k,22*swing-22*bend-6+(78 if front else 0)*fall)
            pose("Shoulder"+k,0,0,-s*15*attack*lead)
            pose("Arm"+k,(-37+16*s)*(1-fall)+24*swing-72*lead*attack+35*hit,
                 -s*(7+24*hit+47*fall),-9*s)
            pose("Elbow"+k,(-37-14*s)*(1-fall)-15*gait+28*lead*attack)
            pose("Hand"+k,26+11*sway-22*attack,0,-9*s)
        # Plant each pose using its evaluated contact point. Allow airtime
        # mid-stride in the run cycle, and use the torso after collapse.
        scene.frame_set(f)
        geo=bpy.data.objects["Walker"].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        floor=min(v.co.z for v in geo.vertices)
        hip.location.y += (.06*sway*sway if run else 0)-floor
        hip.keyframe_insert("location",frame=f)
    ad.action=None

for name,length in [("walk",28),("run",16),("attack1",18),("attack2",18),
                    ("hit_front",8),("stagger",16),("death1",26),("death2",23),("idle",56)]:
    clip(name,length)
rig.animation_data.action=bpy.data.actions["idle"]
finish("infected",animated=True)

