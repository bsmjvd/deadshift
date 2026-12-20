import bpy as b, bmesh, os,sys,math,json,struct
from math import *
from mathutils import Vector as V,Matrix as M,Euler,Quaternion
from mathutils.bvhtree import BVHTree
out=os.path.abspath('Karambit')
s=b.context.scene
def rot(a):return Euler(tuple(map(radians,a))).to_matrix()
def link(n,d):
 o=b.data.objects.new(n,d);s.collection.objects.link(o);return o
def active(o):
 b.ops.object.select_all(action='DESELECT');o.select_set(True);b.context.view_layer.objects.active=o
knife=[o for o in s.objects if o.type=='MESH']
active(knife[0])
for o in knife:o.select_set(True)
b.ops.object.convert(target='MESH');b.ops.object.join()
k=b.context.object;k.name='Reaver_Karambit'
pivot=V((0,27,35))*.001
K=rot((-16,0,0))@M(((0,0,-1),(-1,0,0),(0,1,0)))
k.data.transform(K.to_4x4()@M.Translation(V((-.00216,-.05535,0)))@k.matrix_world);k.parent=None;k.matrix_world=M.Identity(4)
for o in list(s.objects):
 if o!=k:b.data.objects.remove(o,do_unlink=True)
def mat(n,c,r,m=0):
 a=b.data.materials.new(n);a.use_nodes=True;a.diffuse_color=(*c,1)
 p=a.node_tree.nodes.get('Principled BSDF')
 for key,val in [('Base Color',a.diffuse_color),('Roughness',r),('Metallic',m)]:p.inputs[key].default_value=val
 return a
skin=mat('Sienna',(.54,.245,.15),.49)
nail=mat('Rose quartz',(.68,.326,.238),.36)
cloth=mat('Night weave',(.011,.016,.023),.73)
hide=mat('Graphite',(.038,.053,.066),.38,.21)
metal=mat('Palladium',(.38,.415,.51),.28,.8)
ruby=mat('Lacquer',(.42,.008,.024),.29,.45)
trim=mat('Glacier enamel',(.028,.58,.58),.3,.32)
pad=mat('Graphite armour',(.091,.124,.149),.41,.32)
mats=[skin,nail,cloth,hide,metal,ruby,trim,pad]
p=skin.node_tree.nodes.get('Principled BSDF')
vc=skin.node_tree.nodes.new('ShaderNodeVertexColor');vc.layer_name='Tone'
skin.node_tree.links.new(vc.outputs[0],p.inputs['Base Color'])
ad=b.data.armatures.new('Viewmodel');rig=link('FPS',ad);active(rig);b.ops.object.mode_set(mode='EDIT')
def bone(n,a,c,parent=None):
 e=ad.edit_bones.new(n);e.head=a;e.tail=c
 if parent:e.parent=ad.edit_bones[parent]
 return n
root=bone('viewmodel_root',V(),V((0,.04,0)))
hands=[];ctrl={};wrist={};bases={};axis={}
def mix(a,c,t):return {a:1-t,c:t}
def unit(x):return x.normalized()
def interpolate(arr,t):
 i=min(int(t),len(arr)-2);x=t-i
 a,d=arr[max(i-1,0)],arr[min(i+2,len(arr)-1)];b0,c=arr[i:i+2]
 return b0+.5*x*(c-a+x*(2*a-5*b0+4*c-d+x*(3*(b0-c)+d-a)))
digits=['index','middle','ring','pinky']
for R in (True,False):
 pre='right_' if R else 'left_'
 B=rot((38,0,49) if R else (13,24,-23))
 A=B@(M(((0,0,1),(0,1,0),(-1,0,0))) if R else M.Diagonal((-1,1,1)))
 O=V((161,328,-73) if R else (-167,328,-116))*.001
 bases[R]=(O,B)
 def P(a):
  h=max(0,-a[1]-58)
  return O+(A@V(a)+V((-.18 if R else .06,-.19,-.54 if R else -.22))*h)*.001
 W=V((4,-73,25 if R else 0));wrist[R]=P(W)
 ctl=bone(pre+'arm_ctrl',P(W),P(W+V((0,30,0))),root);ctrl[R]=ctl
 fore=bone(pre+'forearm',P(W+V((0,-300,0))),P(W),ctl)
 hand=bone(pre+'hand',P(W),P((0,7,W.z)),fore)
 if R:bone('weapon_socket',O+B@pivot,O+B@(pivot+V((0,.03,0))),hand)
 vs=[];fs=[];weights=[];tones=[];mi=[]
 def pt(a,g,t=0):
  vs.append(P(a));weights.append(g);tones.append(t);return len(vs)-1
 def face(f,m=0):fs.append(f);mi.append(m)
 def bridge(a,c,m=0):
  for j in range(len(a)):face((a[j-1],a[j],c[j],c[j-1]),m)
 def loft(rows,m):
  face(rows[0],m);face(rows[-1],m)
  for a,c in zip(rows,rows[1:]):bridge(a,c,m)
 def ring(y,u,w,ru,rw,g,powr=.86,t=0,n=32):
  def q(x):return copysign(abs(x)**powr,x)
  return [pt((u+ru*q(sin(a)),y,w+rw*q(cos(a))),g,t) for a in [2*pi*j/n-pi*.375 for j in range(n)]]
 F={fore:1};H={hand:1}
 # perimeter of four adjoining finger sockets
 ends=[-39,-17,5,25,43] if R else [-39,-16.9,2.5,21.3,38]
 heights=[8,12,10,6] if R else [9,12,9,1]
 mid=[27,26,25,24] if R else [0,2,1,-2]
 def grid(i,j):
  d=min(i//6,3);x=i/6-d
  u=ends[d]*(1-x)+ends[d+1]*x
  v=interpolate(heights,max(0,min(3,i/6-.5)))-4
  w=interpolate(mid,max(0,min(3,i/6-.5)))+(2-j)*(4.95 if d<3 else 4.45)
  return pt((u,v,w),H,.2)
 ids={(i,j):grid(i,j) for i in range(25) for j in range(5) if i%6==0 or j in (0,4)}
 def perimeter(a,c):
  return [ids[i,0] for i in range(a,c)]+[ids[c,j] for j in range(4)]+[ids[i,4] for i in range(c,a,-1)]+[ids[a,j] for j in range(4,0,-1)]
 glove={};hems=[]
 # palm rings resampled to 56
 rows=[]
 for y,u,w,ru,rw,h in [(-369,3,1,39,34,0),(-226,3,2,41,34,0),(-144,4,0,32,24,0),(-100,4,0,29,20,0),(-83,4,0,28,19,.08),(-74,4,0,28,18,.44),(-68,4,0,29,18,.75),(-58,3,0,33,18.5,1),(-44,2,0,38,18,1),(-32,1,1,39,16,1),(-19,0,1,40,15,1),(-10,0,0,40,14,1)]:
  row=[]
  for i in range(56):
   j=i if i<=28 else 56-i
   x=(j-12)/12 if j<=24 else 1
   z=1 if j<=24 else (26-j)/2
   if i>28:x=-x;z=-z
   # opposing side shares same perimeter winding
   if i>28:
    j=i-28;x=(12-j)/12 if j<=24 else -1;z=-1 if j<=24 else (j-26)/2
   U=u+ru*x*(1-.11*z*z);D=w+rw*z*(1-.37*x*x)
   if R:D=max(12.45,D+25-2*x)
   elif z>0:
    D+=z*sum(exp(-((U-c*(1+.005*y))/4.2)**2)*(1.45 if y>-45 else .5) for c in (-29,-9,11,29))*exp(-((y+12)/45)**2)
   row.append(pt((U,y,D),mix(fore,hand,h),.12+.22*max(0,-z)))
  rows.append(row)
 face(rows[0])
 rows.append(perimeter(0,24))
 for j,(a,c) in enumerate(zip(rows,rows[1:])):
  for i in range(56):
   if 6<=j<10 and 48<=i<54:continue
   if j>=5:glove[len(fs)]=3 if 2<i<23 or 28<i<46 else 2
   h=(i+1)%56;face((a[i],a[h],c[h],c[i]))
 hole=rows[6][48:54]+[rows[j][54] for j in range(6,10)]+rows[10][54:48:-1]+[rows[j][48] for j in range(10,6,-1)]
 # sculpted phalanges
 for d,digit in enumerate(digits+['thumb']):
  th=d==4
  if th:
   points=([(-13,-61,23),(-29,-47,15),(-29,-36,6),(-24,-24,-3),(-17,-13.4,-9.2),(-12,-8,-14.1),(-8,-2,-18.1),(-6,1.5,-20.1),(-5,3,-21.1)] if R else [(-12,-60,0),(-32,-46,-8),(-43,-34,-12),(-53,-18,-16),(-56,-4,-24),(-56,4,-33),(-55,8,-38)])
   radii=[11,15,14,12,10.8,9.2,4];joints=[1.5,4,6];start=0
   if R:radii=[11,15,14,12,10.6,10.1,8.6,5.6,1.6];joints=[1.5,4,8]
  else:
   u=(ends[d]+ends[d+1])/2;v=heights[d];w=mid[d];r=[9.85,9.64,9.12,8.15][d]
   if R:
    y=[27,39.1,38.8,37.6][d]
    z=[-35,-3,16.5,34.7][d]
    points=[(u,v,w),((u+z)/2,v+11,w-1),(z,y-4,15),(z,y,1),(z,y-2,-11),(z,y-12,-18.3),(z,y-21,-19),(z,y-30,-19.4),(z,y-34,-18)]
    if d==0:points=[(u,v,w),(-32,20,23),(-35,26,15),(-35,27,3),(-35,27,-9),(-35,27,-20),(-35,26,-29),(-34,22,-36),(-33,18,-39)]
   else:
    l=[1,1.08,.99,.8][d];a=[-.21,-.045,.11,.29][d]
    points=[(u+a*h*l,v+h*l,w-z*l*(1+d*.24)) for h,z in [(0,0),(10,-1),(23,0),(38,4),(48,9),(59,17),(66,25),(70,32),(71,36)]]
   radii=[r*x for x in (1.02,.98,.91,.96,.82,.84,.78,.66,.31)];joints=[0,3,5,8];start=0
  pts=list(map(V,points));bs=[hand]
  for j,(a,c) in enumerate(zip(joints,joints[1:])):
   n=bone(pre+digit+'_%02d'%(j+1),P(interpolate(pts,a)),P(interpolate(pts,c)),bs[-1]);bs.append(n)
   axis[n]=A@V((0,1,0) if th else (1,0,0))
  last=None if th else perimeter(d*6,d*6+6)
  def section(t):
   C=interpolate(pts,t);T=unit(interpolate(pts,min(t+.05,len(pts)-1))-interpolate(pts,max(0,t-.05)))
   if th:
    N=V((-.32,-.57,-1) if R else (-1,0,.3));U=unit(T.cross(N));N=U.cross(T)
   else: N=unit(V((1,0,0)).cross(T));U=T.cross(N)
   return C,U,N,interpolate(radii,t)
  rings={}
  for step in range(3 if th else 0,(len(pts)-1)*2+1):
   t=step*.5;C,U,N,r=section(t)
   g=H
   for j,q in enumerate(joints[:-1]):
    if t>=q-.8:g=mix(bs[j],bs[j+1],max(0,min(1,.5+(t-q)*.625)))
   row=[]
   for i in range(20):
    a=(i-3)*pi/10;z=cos(a)
    h=r*z*(.91 if z>0 else 1)
    if t>=len(pts)-3 and z>.75:h=min(h,.79*r)
    X=C+U*r*sin(a)+N*h
    if not th and t<1:X.x=u+(X.x-u)*(.91+.09*t)
    row.append(pt(X,g,.22+.48*max(0,1-abs(t-joints[-2]))+.24*(1-z)))
   rings[step]=row
   stop=6 if th else (3 if R and d==0 else 4)
   if step<=stop:
    for i in range(20):glove[len(fs)+i]=3 if step==stop or (i<7 and step<stop-1) else 2
   if step==stop:hems.append((rings[step-1],row))
   if last:bridge(last,row)
   else:
    start=min(([hole[(j+sg*i)%20] for i in range(20)] for sg in (-1,1) for j in range(20)),key=lambda a:sum((vs[i]-vs[h]).length_squared for i,h in zip(a,row)))
    bridge(start,row)
   last=row
  face(last)
  if R and th:
   # Rounded thumbnail follows the distal pad and shares its skinning.
   nailrows=[]
   for t,width in [(4.49,.22),(4.59,.43),(4.8,.54),(5.15,.58),(5.55,.58),(5.95,.56),(6.25,.52),(6.44,.42),(6.51,.25)]:
    C,U,N,r=section(t)
    row=[]
    for side in (1,-1):
     for i in range(-4,5):
      a=i*width*side/4
      h=.93-.34*a*a if side>0 else .66-.32*a*a
      row.append(pt(C+r*(a*U+h*N),{bs[-1]:1}))
    nailrows.append(row)
   loft(nailrows,1)
   continue
  # curved nail plates following dorsal loops
  rr=[]
  for step in range(2*len(pts)-7,2*len(pts)-2):
   t=step/2;C,U,N,r=section(t)
   row=[]
   for i in range(-2,3):
    idx=rings[step][3+i];v=vs[idx]
    h=.54-.075*i*i
    if step in [2*len(pts)-7,2*len(pts)-3]:h-=.32
    row.append(pt(C,H));vs[-1]=v+A@N*(.001*h);weights[-1]=weights[idx]
   for i in reversed(range(-2,3)):
    idx=rings[step][3+i];row.append(pt(C,H));vs[-1]=vs[idx]-A@N*.0016;weights[-1]=weights[idx]
   rr.append(row)
  loft(rr,1)
 # fitted sleeve, stepped bracer and narrow inset piping
 for m,profile in [(2,[(-370,44,39),(-245,47,41),(-202,45,38),(-174,41,34),(-158,42,33),(-147,37,31),(-110,32,26)]),(3,[(-161,41,34),(-159,43,36),(-151,42,35),(-144,39,32),(-111,35,28),(-101,35,27),(-98,33,25)]),(4,[(-158,43,36),(-157,44,37),(-153,43.4,36.4),(-152,42,35)]),(6,[(-120,36,29),(-118,37,30),(-111,36,29),(-110,35,28)]),(4,[(-105,35,27),(-104,36,28),(-101,36,28),(-100,34,26)])]:
  loft([ring(y,4,W.z,ru,rw,F,.78) for y,ru,rw in profile],m)
 # Relax the finger webs, thumb saddle and wrist transition
 neighbors=[set() for v in vs]
 for f,m in zip(fs,mi):
  if m!=0 or len(f)!=4:continue
  for i,q in enumerate(f):neighbors[q].update((f[i-1],f[(i+1)%4]))
 for _ in range(7):
  copies=vs.copy()
  for i,adj in enumerate(neighbors):
   if not adj:continue
   pos=A.inverted()@(copies[i]-O)*1000
   if pos.y< -120:continue
   if weights[i].get(hand,0)>.25 or (-62<pos.y<-25 and pos.x<-18):
    vs[i]=copies[i].lerp(sum((copies[j] for j in adj),V())/len(adj),.48)
 # Fingerless shell shares the underlying topology and weight gradients.
 for i,finish in glove.items():mi[i]=finish
 def seam(loop1,loop2,profile,m):
  center1=sum((vs[q] for q in loop1),V())/len(loop1)
  center2=sum((vs[q] for q in loop2),V())/len(loop2)
  line=[]
  for t,h in profile:
   outline=[]
   for a,c in zip(loop1,loop2):
    v=vs[a].lerp(vs[c],t)
    g={n:weights[a].get(n,0)*(1-t)+weights[c].get(n,0)*t for n in weights[a].keys()|weights[c].keys()}
    outline.append(pt(W,g));vs[-1]=v+unit(v-center1.lerp(center2,t))*(h*.001)
   line.append(outline)
  for a,c in zip(line,line[1:]+line[:1]):bridge(a,c,m)
 for d,(a,c) in enumerate(hems):
  seam(a,c,[(.24,-.32),(.24,.39),(.39,.73),(.87,.73),(1,.4),(1,-.28)],3)
 seam(rows[4],rows[5],[(.04,-.6),(.06,1.6),(.24,2.3),(.91,2.3),(1,1.7),(1,-.6)],2)
 seam(rows[4],rows[5],[(.33,2.1),(.36,2.55),(.63,2.55),(.67,2.1)],6)
 seam(rows[5],rows[6],[(0,-.3),(0,1.5),(.19,2.1),(.73,2.1),(1,1.5),(1,-.3)],3)
 # Project the faceted back plate, inlaid chevrons and knuckle pads onto the glove.
 surf=BVHTree.FromPolygons([A.inverted()@(p-O)*1000 for p in vs],[fs[i] for i in glove])
 def shell(path,finish,base,height,bevel=.12):
  center=sum((V(p) for p in path),V((0,0)))/len(path)
  line=[]
  for scale,dz in [(1,base-.65),(1,base+height*.45),(1-bevel,base+height)]:
   faceband=[]
   for p in path:
    u,y=center.lerp(V(p),scale)
    v=surf.ray_cast(V((u,y,85)),V((0,0,-1)))[0]
    if v is None:raise ValueError((u,y))
    faceband.append(pt(v+V((0,0,dz)),H))
   line.append(faceband)
  for a,c in zip(line,line[1:]):bridge(a,c,finish)
  face(line[0],finish)
  v=surf.ray_cast(V((*center,85)),V((0,0,-1)))[0]
  top=pt(v+V((0,0,base+height+.35)),H)
  for j,q in enumerate(line[-1]):face([line[-1][j-1],q,top],finish)
 shield=[(-23,-21),(-16,-14),(15,-14),(27,-23),(20,-48),(9,-58),(-8,-58),(-20,-48)]
 shell(shield,2,0,2)
 shell([(u*.92,-35+(y+35)*.91) for u,y in shield],7,2,1.65,.09)
 for sign in (-1,1):
  shell([(sign*u,y) for u,y in [(1,-22),(11,-37),(7,-45),(1,-33)]],4,4.15,.72)
  shell([(sign*u,y) for u,y in [(13,-32),(16,-28),(13,-42),(11,-44)]],6,4,.63)
 for j,u in enumerate([-26,-9,9,26]):
  y=-5-(3 if j in (0,3) else 0)
  shape=[(-7,-2),(-5,5),(4,6),(7,3),(6,-4),(2,-7),(-5,-6)]
  shell([(u+x,y+h) for x,h in shape],3,0,2.5,.18)
  shell([(u+x*.64,y+h*.59) for x,h in shape],2,2.7,.7)
 mesh=b.data.meshes.new(pre+'surface');mesh.from_pydata(vs,[],fs);mesh.update()
 for m in mats:mesh.materials.append(m)
 for f,m in zip(mesh.polygons,mi):f.material_index=m;f.use_smooth=True
 bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));assert all(e.is_manifold for e in bm.edges);bm.to_mesh(mesh);bm.free()
 attr=mesh.color_attributes.new(name='Tone',type='FLOAT_COLOR',domain='POINT')
 for i,t in enumerate(tones):attr.data[i].color=(.55+.06*t,.255-.056*t,.154-.039*t,1)
 hands.append((link(pre+'hand_surface',mesh),weights))
b.ops.object.mode_set(mode='OBJECT')
for o,weights in hands:
 o.parent=rig
 for i,g in enumerate(weights):
  for name,w in g.items():
   if w>0:(o.vertex_groups.get(name) or o.vertex_groups.new(name=name)).add([i],w,'REPLACE')
 o.modifiers.new('Skin','ARMATURE').object=rig
 active(o);b.ops.object.mode_set(mode='EDIT');b.ops.mesh.select_all(action='SELECT');b.ops.mesh.delete_loose();b.ops.object.mode_set(mode='OBJECT')
O,B=bases[True];k.parent=rig;k.parent_type='BONE';k.parent_bone='weapon_socket'
b.context.view_layer.update();k.matrix_world=M.Translation(O+B@pivot)@B.to_4x4()
s.render.fps=60;s.frame_start=0
rig.animation_data_create()
zero=(0,)*10
clips={
'Idle':[(0,*zero),(46,2,-2,3,1,0,-.6,1,.3,2,2),(95,-1,2,-1,-.5,.5,0,-1,0,-2,-1),(139,-2,0,1,0,-1,.4,0,.45,0,1),(180,*zero)],
'Equip':[(0,55,-48,-195,-32,22,-28,-19,0,-42,-18),(6,24,-28,-70,-17,19,-22,-10,0,-22,-9),(13,-9,8,14,9,-5,7,5,0,4,3),(18,*zero)],
'Inspect':[(0,*zero),(9,13,-7,-12,-5,4,-6,-4,0,-12,-3),(24,-59,6,36,6,12,10,7,0,-36,-7),(35,-69,32,17,-9,-6,13,-6,0,-51,-11),(45,-92,44,29,-12,-15,19,-6,0,-63,-15),(54,-108,51,32,1,-8,21,1,0,-71,-18),(64,-91,52,43,9,6,13,7,0,-67,-15),(73,-71,38,26,2,14,7,4,0,-52,-11),(82,-80,17,18,-9,4,11,-5,0,-41,-7),(96,-105,-15,57,8,7,18,7,0,-30,-7),(110,-69,-24,37,-8,-12,-10,-4,0,-19,-2),(125,4,4,-2,1,2,1,1,0,2,1),(132,*zero)],
'Slash_02':[(0,*zero),(7,-183,-5,-40,-13,-24,26,-9,0,-65,-11),(12,-73,121,2,9,0,6,7,0,-95,-21),(16,63,62,47,16,18,-25,9,0,-84,-12),(20,53,21,16,8,12,-19,6,0,-43,-5),(27,*zero)],
'Slash_03':[(0,*zero),(6,77,-26,-28,-17,18,-36,-9,0,-34,-10),(11,-58,125,29,13,-7,12,7,0,-96,-20),(16,-297,68,33,22,-14,50,17,0,-112,-32),(21,-180,18,-23,4,-16,29,6,0,-62,-12),(27,*zero)],
'Slash_01':[(0,*zero),(6,67,-26,34,-16,16,-19,-10,0,-17,-6),(12,-92,101,28,2,-25,22,12,0,-83,-24),(16,-236,68,-19,12,-36,34,18,0,-112,-32),(20,-174,14,-56,16,-25,28,10,0,-96,-19),(27,*zero)],
'Stab':[(0,*zero),(11,53,-61,-24,-5,13,-16,-12,0,7,8),(19,-103,226,50,29,-4,-28,11,0,-76,-29),(24,-102,206,44,25,-3,-26,9,0,-83,-22),(38,10,-9,-32,-12,5,3,-7,0,-31,-12),(51,-3,3,4,2,0,0,2,0,2,1),(60,*zero)],
'Sprint':[(i*5,-25+10*sin(i*pi/2),-15+37*cos(i*pi/4),-28+13*sin(i*pi/2),-12+5*cos(i*pi/4),-9,10+4*sin(i*pi/4),4*sin(i*pi/2),0,-31-18*cos(i*pi/4),-13+8*sin(i*pi/4)) for i in range(9)]}
def key(n,f,v,loc=False):
 pb=rig.pose.bones[n];pb.rotation_quaternion=v;pb.keyframe_insert('rotation_quaternion',frame=f)
 if loc:pb.keyframe_insert('location',frame=f)
for title,frames in clips.items():
 act=b.data.actions.new('Karambit_'+title);act.use_fake_user=True;rig.animation_data.action=act
 for f,x,y,z,rx,ry,rz,tw,flex,l,cl in frames:
  for R in (True,False):
   n=ctrl[R];L=ad.bones[n].matrix_local.to_3x3()
   full=rot((rx*.65,ry,rz))
   limit=.31 if title=='Stab' else (.41 if title.startswith('Slash') else 1)
   rotw=rot((rx*.65*limit,ry*limit,rz*limit) if R else (cl*.57,-ry*.24,-rz*.32))
   rig.pose.bones[n].location=L.inverted()@V((x,y,z) if R else ((-abs(x)*.39,-y*.29+l*.66,l*1.75) if title.startswith("Slash") else (-x*.13,-y*.29,l)))*.001
   key(n,f,(L.inverted()@rotw@L).to_quaternion(),True)
   hn=('right_' if R else 'left_')+'hand';L=ad.bones[hn].matrix_local.to_3x3()
   key(hn,f,(L.inverted()@(rotw.inverted()@full if R else M.Identity(3))@rot((tw if R else cl*.32,tw*.31,tw*.42))@L).to_quaternion())
   for name,ax in axis.items():
    if name.startswith(hn[:4]):
     j=int(name[-1]);fac=next(i for i,v in enumerate(digits+['thumb']) if v in name)
     angle=(flex*[.15,.06,.23,.65,.4][fac] if R else (cl*.34+flex)*[.65,.85,1,1.25,.45][fac])*(1 if j==1 else .6)
     if R:continue
     key(name,f,Quaternion(ad.bones[name].matrix_local.to_3x3().inverted()@ax,radians(angle)))
 def ramp(f,a,c):
  t=max(0,min(1,(f-a)/(c-a)));return t*t*(3-2*t)
 for f in range(frames[-1][0]+1):
  spin=shift=op=0
  if title=='Inspect':
   op=ramp(f,22,35)-ramp(f,74,86)
   shift=20*(ramp(f,32,38)-ramp(f,71,77))
   # Integrate a cosine acceleration and braking profile around a steady turn.
   t=max(0,min(1,(f-37)/35));edge=.26
   def ease(q):return .5*(q-edge/pi*sin(pi*q/edge))
   spin=360*(ease(t) if t<edge else 1-edge-ease(1-t) if t>1-edge else t-edge/2)/(1-edge)
  if title=='Equip':
   op=1-ramp(f,8,14);shift=52*(1-ramp(f,0,9))
  if title=='Idle':op=.004*(1-cos(2*pi*f/180))
  for name,ax in axis.items():
   if not name.startswith('right_'):continue
   fac=next(i for i,v in enumerate(digits+['thumb']) if v in name);j=int(name[-1])
   a=V((0,0,1));angle=0
   if 0<fac<4:angle=-op*[[0,0,0],[44,63,23],[42,59,22],[40,57,23]][fac][j-1]
   if fac==0 and j==3:angle=38*(1-op)
   if fac==4:a=unit(V((1,-.36+1.19*op**1.6,0)));angle=-op*[43,9][j-1]
   key(name,f,Quaternion(ad.bones[name].matrix_local.to_3x3().inverted()@B@a,radians(angle)))
  n='weapon_socket';local=ad.bones[n].matrix_local.to_3x3().inverted()@B
  rig.pose.bones[n].location=local@V((-shift*.001,0,0))
  tilt=-12*sin(pi*spin/360)**2
  key(n,f,Quaternion(local@V((0,0,1)),radians(tilt))@Quaternion(local@V((1,0,0)),radians(spin)),True)
def pose(title,f):
 rig.animation_data.action=b.data.actions['Karambit_'+title];s.frame_end=clips[title][-1][0];s.frame_set(f);b.context.view_layer.update()
pose('Idle',0)
cam=link('FPS camera',b.data.cameras.new('68 degrees'));s.camera=cam;cam.data.clip_start=.01
cam.rotation_euler=(pi/2,0,0);cam.data.sensor_fit='VERTICAL';cam.data.angle_y=radians(68)
s.render.resolution_x=1600;s.render.resolution_y=900;s.render.resolution_percentage=70
s.render.engine='CYCLES';s.cycles.samples=5;s.cycles.use_denoising=True;s.render.film_transparent=False
s.world=b.data.worlds.new('Indigo');s.world.color=(.019,.024,.044)
s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
def light(pos,c,power,size):
 a=b.data.lights.new('Softbox','AREA');a.energy=power;a.color=c;a.shape='DISK';a.size=size
 o=link('Softbox',a);o.location=pos;o.rotation_euler=(V((0,.33,-.08))-V(pos)).to_track_quat('-Z','Y').to_euler()
light((-.38,-.14,.62),(1,.83,.71),10,.55)
light((.3,.72,.29),(.53,.69,1),15,.44)
light((.65,-.18,.05),(.94,.81,1),4,.48)
light((-.48,.5,-.32),(1,.19,.13),5,.34)
def tree(o):
 me=o.evaluated_get(b.context.evaluated_depsgraph_get()).data
 return BVHTree.FromPolygons([o.matrix_world@v.co for v in me.vertices],[list(p.vertices) for p in me.polygons])
from collections import Counter
def test():
 me=hands[0][0].data;o=hands[0][0];me.calc_loop_triangles();k.data.calc_loop_triangles();kf=[list(p.vertices) for p in k.data.loop_triangles];hf=[list(p.vertices) for p in me.loop_triangles]
 steel=BVHTree.FromPolygons([p.co for p in k.data.vertices],kf,all_triangles=True)
 for title,fr in [('Idle',[0]),('Equip',[i/4 for i in range(60)]),('Inspect',[i/4 for i in range(100,320)])]:
  for f in fr:
   pose(title,int(f));s.frame_set(int(f),subframe=f%1)
   dg=b.context.evaluated_depsgraph_get()
   inv=k.matrix_world.inverted()
   v=[inv@p.co for p in o.evaluated_get(dg).data.vertices]
   hits=steel.overlap(BVHTree.FromPolygons(v,hf))
   if title=='Idle':
    gap={}
    for q in me.vertices:
     group=o.vertex_groups[max(q.groups,key=lambda g:g.weight).group].name.split('_')[1]
     gap[group]=min(gap.get(group,1000),steel.find_nearest(v[q.index])[3]*1000)
    print('Gap',gap)
   if hits:
    def name(j):
     q=me.vertices[hf[j][0]]
     return o.vertex_groups[max(q.groups,key=lambda g:g.weight).group].name[6:]
    print('HIT',title,f,len(hits),Counter(name(j) for i,j in hits),flush=True)
test()
def render(t,f,n):
 pose(t,f);s.render.filepath=(os.path.abspath(n) if '/' in n else out+'_'+n)+'.png';b.ops.render.render(write_still=True)
s.render.resolution_percentage=45;s.cycles.samples=4
if 'thumb' in sys.argv:
 cam.rotation_euler=(V((.151,.336,-.072))).to_track_quat('-Z','Y').to_euler()
 cam.data.angle_y=radians(24);s.render.resolution_percentage=50
 render('Idle',0,'Thumb');cam.rotation_euler=(pi/2,0,0);cam.data.angle_y=radians(55);render('Inspect',54,'Open')
if 'look' in sys.argv:
 for t,f in [('Idle',0),('Inspect',53),('Inspect',91),('Inspect',41),('Slash_01',14),('Stab',19)]:render(t,f,t+str(f))
if 'final' in sys.argv:
 pose('Idle',0)
 b.context.preferences.filepaths.save_version=0
 active(rig);k.select_set(True)
 for o,w in hands:o.select_set(True)
 s.render.resolution_percentage=100;s.cycles.samples=16
 for a in b.context.screen.areas:
  if a.type=='VIEW_3D':
   sp=a.spaces.active;sp.region_3d.view_perspective='CAMERA';sp.overlay.show_overlays=False;sp.clip_start=.001;sp.shading.color_type='MATERIAL'
 b.ops.wm.save_as_mainfile(filepath=out+'.blend')
 b.ops.export_scene.gltf(filepath=out+'.glb',use_selection=True,export_format='GLB',export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_range=False,export_armature_object_remove=True)
 s.render.resolution_percentage=60;s.cycles.samples=7
 for t,f in [('Idle',0),('Equip',8),('Inspect',41),('Inspect',48),('Inspect',53),('Inspect',59),('Inspect',67),('Inspect',79),('Inspect',91),('Slash_01',13),('Slash_02',12),('Slash_03',15),('Stab',19),('Sprint',6)]:
  render(t,f,'Renders/Karambit_'+t+str(f))
 cam.rotation_euler=V((.151,.336,-.072)).to_track_quat('-Z','Y').to_euler();cam.data.angle_y=radians(24);render('Idle',0,'Thumb')



