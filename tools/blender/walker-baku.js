/* Baku Psychoscript. Run in an empty session, with --root set to the workspace. */
const scene = C.scene;
scene.render.fps = 30;
const rig = D.objects.new('Carrier', D.armatures.new('Roadworker skeleton'));
scene.collection.objects.link(rig);
C.view_layer.objects.active = rig;
rig.select_set(true);

const joints = [];
function joint(name, parent, head, tail) {
  joints.push({name, parent, head, tail});
}
joint('Root', null, [0,0,0], [0,0,.17]);
joint('Hips', 'Root', [0,0,.83], [0,0,1.03]);
joint('Chest', 'Hips', [0,0,1.03], [0,0,1.44]);
joint('Head', 'Chest', [0,-.012,1.47], [0,-.012,1.70]);
for (const side of ['L', 'R']) {
  const sign = side === 'L' ? 1 : -1;
  const x = sign * .112;
  const shoulder = sign * .235;
  joint('Thigh.'+side, 'Hips', [x,0,.83], [x,0,.414]);
  joint('Shin.'+side, 'Thigh.'+side, [x,0,.414], [x,0,.014]);
  joint('Foot.'+side, 'Shin.'+side, [x,0,.014], [x,-.17,.014]);
  joint('UpperArm.'+side, 'Chest', [shoulder,0,1.414], [shoulder,0,1.141]);
  joint('Forearm.'+side, 'UpperArm.'+side, [shoulder,0,1.141], [shoulder,0,.898]);
  joint('Hand.'+side, 'Forearm.'+side, [shoulder,0,.898], [shoulder,0,.76]);
}
bpy.ops.object.mode_set({mode:'EDIT'});
for (const {name, parent, head, tail} of joints) {
  const bone = rig.data.edit_bones.new(name);
  bone.head = head;
  bone.tail = tail;
  if (parent) bone.parent = rig.data.edit_bones.get(parent);
}
bpy.ops.object.mode_set({mode:'OBJECT'});

const palette = [];
function color(rgb) {
  palette.push([...rgb,1]);
  return palette.length - 1;
}
function material(name, rgb, roughness, emission = 0) {
  const surface = D.materials.new(name);
  surface.diffuse_color = [...rgb,1];
  surface.use_nodes = true;
  const shader = surface.node_tree.nodes.get('Principled BSDF');
  shader.inputs.get('Base Color').default_value = [...rgb,1];
  shader.inputs.get('Roughness').default_value = roughness;
  if (emission) {
    shader.inputs.get('Emission Color').default_value = [...rgb,1];
    shader.inputs.get('Emission Strength').default_value = emission;
  }
  return surface;
}
const skin = color([.19,.24,.14]);
const pale = color([.31,.33,.20]);
const shadow = color([.047,.027,.022]);
const glow = color([1,1,1]);
const teeth = color([.60,.56,.34]);
const hoodie = color([.079,.089,.096]);
const vest = color([.62,.16,.035]);
const stripe = color([.62,.60,.40]);
const denim = color([.075,.126,.144]);
const boots = color([.046,.052,.048]);
const blood = color([.126,.029,.025]);
const hair = color([.059,.055,.035]);

const vertices = [], faces = [], slots = [], skinWeights = [];
function vertex(position, influence) {
  vertices.push(position);
  skinWeights.push(typeof influence === 'string' ? [[influence,1]] : influence);
  return vertices.length - 1;
}
function face(indices, surface) {
  faces.push(indices);
  slots.push(surface);
}
// Horizontal polygon rings. Axial loops around joints mix the two adjacent bones.
function shell(x, rings, surface, sides = 8, faceSurface) {
  const start = vertices.length;
  for (const [z,y,width,depth,influence] of rings) {
    for (let i=0; i<sides; i++) {
      const angle = (i+.5)*2*Math.PI/sides;
      vertex([x + width*Math.cos(angle), y + depth*Math.sin(angle), z], influence);
    }
  }
  face(Array.from({length:sides},(_,i)=>start+sides-1-i), surface);
  for (let r=0; r<rings.length-1; r++) {
    for (let i=0; i<sides; i++) {
      const p = start+sides*r+i;
      const next = start+sides*r+(i+1)%sides;
      face([p,next,next+sides,p+sides], faceSurface ? faceSurface(r,i) : surface);
    }
  }
  const top = start+sides*(rings.length-1);
  face(Array.from({length:sides},(_,i)=>top+i), surface);
}
function patch(points, influence, surface) {
  face(points.map(point=>vertex(point,influence)), surface);
}
function lump(x,y,z,w,d,h,influence,surface,sides=8) {
  shell(x,[[z-h*.8,y,w*.6,d*.65,influence],[z-h*.22,y,w,d,influence],
    [z+h*.35,y,w*.91,d*.95,influence],[z+h*.83,y,w*.56,d*.60,influence]],surface,sides);
}

shell(0, [[.762,.01,.197,.106,'Hips'],[.884,.012,.213,.132,'Hips'],
  [.998,.012,.175,.107,[['Hips',.6],['Chest',.4]]],
  [1.102,0,.191,.113,'Chest'],[1.32,.004,.224,.122,'Chest'],
  [1.405,.009,.234,.105,'Chest'],[1.459,.003,.138,.080,'Chest']], hoodie,
  12,(row,side)=>row>=2&&row<5&&side!==8 ? vest : hoodie);
for (const sign of [-1,1]) {
  const points = [[sign*.08,-.124,1.367],[sign*.117,-.124,1.391],
    [sign*.154,-.123,1.145],[sign*.117,-.123,1.139]];
  patch(sign===1 ? points.reverse() : points, 'Chest', stripe);
}
patch([[-.172,-.112,1.215],[-.164,-.124,1.328],[-.122,-.129,1.30],[-.138,-.127,1.229]],
  'Chest', blood);
lump(0,-.01,1.464,.063,.064,.071,'Head',skin);

shell(0,[[1.491,-.021,.060,.048,'Head'],[1.531,-.043,.085,.083,'Head'],
  [1.591,-.014,.110,.109,'Head'],[1.667,-.009,.115,.117,'Head'],
  [1.734,-.004,.101,.102,'Head'],[1.772,.012,.065,.068,'Head']],skin,12,
  (row,side)=>row===4&&side<7 ? hair : skin);
lump(-.056,-.104,1.591,.028,.029,.034,'Head',pale);
lump(.052,-.105,1.588,.033,.025,.025,'Head',skin);
lump(.003,-.125,1.616,.025,.023,.040,'Head',pale);
lump(0,-.117,1.546,.046,.018,.024,'Head',shadow);
for (const x of [-.023,-.005,.014,.032]) lump(x,-.132,1.552,.008,.005,.008,'Head',teeth,6);
for (const sign of [-1,1]) {
  const x = sign*.054;
  lump(x,-.110,1.643,.039,.026,.026,'Head',shadow);
  lump(x,-.132,1.643,.015,.009,.010,'Head',glow,6);
  lump(sign*.108,.003,1.604,.017,.025,.043,'Head',skin,6);
  lump(x,-.112,1.669,.048,.022,.013,'Head',skin);
}

for (const side of ['L','R']) {
  const sign = side==='L' ? 1 : -1;
  const arm=sign*.235, leg=sign*.112;
  const upper='UpperArm.'+side, fore='Forearm.'+side, hand='Hand.'+side;
  const thigh='Thigh.'+side, shin='Shin.'+side, foot='Foot.'+side;
  shell(arm,[[.885,0,.043,.047,hand],[.93,0,.042,.043,fore],[1.072,0,.054,.053,fore],
    [1.132,0,.057,.057,[[upper,.47],[fore,.53]]],[1.195,0,.066,.06,upper],
    [1.392,0,.075,.073,upper],[1.454,0,.057,.06,upper]],hoodie,8,
    (row,segment)=>row<2 ? skin : row===2&&side==='R' ? blood : row===4&&side==='L'&&segment>3 ? vest : hoodie);
  lump(arm,-.01,.851,.044,.032,.063,hand,skin);
  for (const digit of [-1,0,1]) lump(arm+digit*.025,-.023,.805,.013,.016,.038,hand,pale,6);
  lump(arm-sign*.035,-.025,.854,.016,.024,.028,hand,skin,6);

  shell(leg,[[.105,.004,.054,.061,shin],[.236,.009,.063,.066,shin],
    [.366,.01,.066,.072,shin],[.420,.002,.074,.081,[[thigh,.5],[shin,.5]]],
    [.482,0,.081,.080,thigh],[.752,.009,.091,.097,thigh],[.849,.012,.095,.102,thigh]],
    denim,8,(row,segment)=>side==='L'&&row===3&&segment>=5 ? blood : denim);
  shell(leg, [[.024,-.059,.071,.116,foot],[.050,-.064,.075,.126,foot],
    [.104,-.063,.070,.117,foot],[.147,-.016,.063,.074,[[foot,.82],[shin,.18]]]], boots);
}

const mesh = D.meshes.new('Roadworker mesh');
mesh.from_pydata(vertices,[],faces);
mesh.update();
// Two render primitives keep the variant inexpensive when several Walkers are visible.
const surface = material('Roadworker palette', [1,1,1], .85);
const tint = surface.node_tree.nodes.new('ShaderNodeVertexColor');
tint.layer_name = 'Palette';
surface.node_tree.links.new(tint.outputs.get('Color'),
  surface.node_tree.nodes.get('Principled BSDF').inputs.get('Base Color'));
mesh.materials.append(surface);
mesh.materials.append(material('Roadworker Glow', [1,.48,.075], .42, 2.4));
const colors = mesh.color_attributes.new({name:'Palette',type:'FLOAT_COLOR',domain:'CORNER'});
mesh.color_attributes.active_color = colors;
for (let i=0; i<faces.length; i++) {
  const polygon = mesh.polygons[i];
  polygon.material_index = slots[i]===glow ? 1 : 0;
  for (let j=0; j<polygon.loop_total; j++) colors.data[polygon.loop_start+j].color = palette[slots[i]];
}
const body = D.objects.new('Walker', mesh);
scene.collection.objects.link(body);
body.parent = rig;
body.modifiers.new('Skin', 'ARMATURE').object = rig;
for (const {name} of joints) {
  const group = body.vertex_groups.new({name});
  const full = [];
  for (let i=0; i<skinWeights.length; i++) {
    for (const [bone,weight] of skinWeights[i]) {
      if (bone===name) {
        if (weight===1) full.push(i);
        else group.add([i],weight,'REPLACE');
      }
    }
  }
  if (full.length) group.add(full,1,'REPLACE');
}

const pose = new Map(joints.map(({name})=>[name,rig.pose.bones.get(name)]));
for (const bone of pose.values()) bone.rotation_mode = 'XYZ';
const animation = rig.animation_data_create();
let idle;
function clip(name, end, stride, sample) {
  const action = D.actions.new(name);
  action.use_fake_user = true;
  animation.action = action;
  for (let frame=1; frame<=end; frame+=stride) {
    scene.frame_set(frame);
    for (const bone of pose.values()) {
      bone.rotation_euler = [0,0,0];
      bone.location = [0,0,0];
    }
    sample((frame-1)/(end-1),frame);
    for (const bone of pose.values()) {
      bone.keyframe_insert('rotation_euler',{frame});
    }
    pose.get('Hips').keyframe_insert('location',{frame});
    pose.get('Root').keyframe_insert('location',{frame});
  }
  if (name==='idle') idle=action;
}
function turn(bone,x=0,y=0,z=0) {
  pose.get(bone).rotation_euler = [x,y,z];
}
function shift(bone,x=0,z=0,y=0) {
  // The upright Root and Hips bones map local Y to world Z.
  pose.get(bone).location = [x,z,-y];
}
function base(breath=0) {
  shift('Hips',0,breath);
  turn('Chest',.16+breath*2);
  turn('Head',-.08);
  turn('UpperArm.L',-.18,.05,-.09);
  turn('UpperArm.R',-.31,-.09,.12);
  turn('Forearm.L',-.21);
  turn('Forearm.R',-.36);
}
function legPose(side,forward,lift,bob) {
  const thigh=.416, shin=.400;
  const down=.83+bob-lift;
  const distance=Math.hypot(forward,down);
  const knee=Math.acos(Math.max(-1,Math.min(1,(distance**2-thigh**2-shin**2)/(2*thigh*shin))));
  const hip=Math.atan2(-forward,down)-Math.atan2(shin*Math.sin(knee),thigh+shin*Math.cos(knee));
  turn('Thigh.'+side,hip);
  turn('Shin.'+side,knee);
  turn('Foot.'+side,-hip-knee);
}
clip('idle',61,5,t=>{
  base(.009*Math.sin(2*Math.PI*t));
  turn('Head',-.09,.09*Math.sin(2*Math.PI*t));
});
clip('walk',25,2,t=>{
  const phase=2*Math.PI*t;
  const bob=-.071+.012*Math.cos(2*phase);
  base(bob);
  turn('Chest',.25,.12*Math.sin(phase),.07*Math.cos(phase));
  turn('Head',-.15,-.08*Math.sin(phase),-.04*Math.cos(phase));
  for (const side of ['L','R']) {
    const offset=side==='L' ? 0 : .5;
    const loop=(t+offset)%1;
    const stance=loop<.5;
    const f=(loop-(stance?0:.5))*2;
    const step=stance ? .29*(1-2*f) : -.29*Math.cos(Math.PI*f);
    const lift=stance ? 0 : (side==='L'?.081:.145)*Math.sin(Math.PI*f);
    legPose(side,step,lift,bob);
    const sign=side==='L' ? 1 : -1;
    turn('UpperArm.'+side,-.34+sign*.31*Math.cos(phase),sign*.10,-sign*.11);
    turn('Forearm.'+side,-.34-sign*.19*Math.cos(phase));
  }
});
// The strike peaks just before the Walker's .32 s damage event.
const attackFrames=[[1,0],[4,-.29],[6,-.53],[8,.31],[10,1],[12,.82],[15,.35],[19,0]];
function curve(anchors, frame) {
  for (let i=1; i<anchors.length; i++) {
    const [end,next]=anchors[i];
    if (frame<=end) {
      const [start,previous]=anchors[i-1];
      const amount=(frame-start)/(end-start);
      return previous+(next-previous)*amount;
    }
  }
  return anchors[anchors.length-1][1];
}
for (const [name,side,sign] of [['attack1','R',-1],['attack2','L',1]]) {
  const other=side==='L' ? 'R' : 'L';
  clip(name,19,1,(_,frame)=>{
    const strike=curve(attackFrames,frame);
    const bob=-.019-.049*Math.max(strike,0);
    base(bob);
    turn('Chest',.17+.41*strike,-sign*.24*strike,sign*.10*strike);
    turn('Head',-.08-.25*strike,sign*.13*strike);
    turn('UpperArm.'+side,-.3-1.17*strike,sign*.34*(1-strike),-sign*(.24-.20*strike));
    turn('Forearm.'+side,-.34+.23*strike);
    turn('Hand.'+side,-.21*strike);
    turn('UpperArm.'+other,-.30-.56*Math.max(0,strike),0,sign*.16);
    legPose(side,.11*Math.max(0,strike),0,bob);
    legPose(other,-.10*Math.max(0,strike),0,bob);
  });
}
for (const [name,end,strength] of [['hit_front',7,.24],['stagger',19,.57]]) {
  clip(name,end,2,t=>{
    const recoil=Math.sin(Math.PI*t)*strength;
    base(-.07*recoil);
    turn('Chest',.16-recoil,.31*recoil);
    turn('Head',-.08-.66*recoil);
    turn('UpperArm.R',-.31-.72*recoil,0,.14+.32*recoil);
  });
}
for (const [name,sign] of [['death1',1],['death2',-1]]) {
  clip(name,31,2,t=>{
    const drop=Math.sin(Math.PI*.5*t)**2;
    base(-.046*drop);
    turn('Root',sign*1.52*drop,0,.13*drop);
    shift('Root',sign*.09*drop,.16*drop);
    turn('Chest',.16-.22*drop,.14*drop);
    turn('UpperArm.L',-.18-.72*drop,.06,-.34);
    turn('UpperArm.R',-.31-1.01*drop,-.07,.24);
  });
}
animation.action = idle;
scene.frame_end = 61;
scene.frame_set(1);
return await ba.asset.export({
  path:'public/assets/walker-baku.glb', format:'GLB', export_animations:true,
  gltf_compression:'none',
});


