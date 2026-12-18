import * as T from 'three'
import type {Game} from '../sim/game'
import {blocks,wallDistance} from '../sim/world'
import {placements,sizes} from '../sim/layout'
import {random} from './surface'
import {glow} from './city'

const rand=Math.random,spread=(k:number)=>(rand()-.5)*k
// Collision block surfaces: 2 masonry, 3 vehicle metal, 4 other props.
const props=placements.filter(([n])=>sizes[n]).map(([n])=>/Sedan|Patrol|Ambulance/.test(n)?3:4)
const solid=blocks.map((_,i):number=>props[i-blocks.length+props.length]??2)
// r, g, b, start size, end size, opacity, gravity, drag, mode (0 soft, 1 solid, 2 additive), life
const looks=[
  [.26,.01,.008,.024,.018,1,9.8,.4,1,.7],     // blood drop
  [.36,.028,.02,.1,.42,.7,-.3,5,0,.3],        // blood mist
  [.1,.025,.02,.042,.036,1,9.8,.2,1,.9],      // gore
  [5,2,.5,.018,.006,1,4,1,2,.14],             // spark
  [.2,.18,.15,.07,.55,.42,-.25,3.5,0,.9],     // dust
  [.06,.055,.05,.028,.024,1,9.8,.3,1,.7],     // chip
  [.32,.31,.3,.04,.3,.09,-.5,2.4,0,.8],       // muzzle smoke
  [.5,.32,.1,.013,.013,1,9.8,0,1,.75],        // brass
  [.55,.05,.035,.15,.75,.8,-.2,4.5,0,.42],    // headshot mist
]
const Drop=0,Mist=1,Gore=2,Spark=3,Dust=4,Chip=5,Smoke=6,Brass=7,HeadMist=8
// Atlas cells: 0 splat, 1 directional spatter, 2 bullet hole, 3 soft puff. Coverage is stored in red.
function atlas(){
  const canvas=document.createElement('canvas'),h=128,r=random(5)
  canvas.width=canvas.height=2*h
  const c=canvas.getContext('2d')!
  c.fillStyle='#000';c.fillRect(0,0,2*h,2*h)
  const dot=(x:number,y:number,rx:number,ry=rx,a=0,alpha=1)=>{c.globalAlpha=alpha;c.beginPath();c.ellipse(x,y,rx,ry,a,0,7);c.fill()}
  const soft=(x:number,y:number,rad:number,alpha:number)=>{
    const g=c.createRadialGradient(x,y,0,x,y,rad);g.addColorStop(0,`rgba(255,255,255,${alpha})`);g.addColorStop(1,'rgba(255,255,255,0)')
    c.globalAlpha=1;c.fillStyle=g;c.fillRect(x-rad,y-rad,2*rad,2*rad);c.fillStyle='#fff'
  }
  const cells=[
    ()=>{
      for(let k=0;k<16;k++){const a=r()*7,d=r()*16;dot(Math.cos(a)*d,Math.sin(a)*d,10+r()*14,8+r()*12,r()*3)}
      for(let k=0;k<34;k++){const a=r()*7,d=26+r()*30;dot(Math.cos(a)*d,Math.sin(a)*d,1+r()*3.5)}
      for(let k=0;k<7;k++){const a=r()*7,d=24+r()*12;dot(Math.cos(a)*d,Math.sin(a)*d,9+r()*7,2+r()*2,a,.9)}
    },
    ()=>{
      dot(-36,0,13,10)
      for(let k=0;k<60;k++){const d=r()**.7*92,y=spread(1)*(10+d*.45),s=(1-d/110)*(1+r()*4);dot(-40+d,y,s*(1+d/40),s,Math.atan2(y,d+20),.95)}
    },
    ()=>{
      soft(0,0,44,.55)
      c.strokeStyle='#fff';c.lineWidth=2.2;c.globalAlpha=.8
      for(let k=0;k<9;k++){const a=r()*7,d=16+r()*20;c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(a)*d*.5+r()*6-3,Math.sin(a)*d*.5+r()*6-3);c.lineTo(Math.cos(a)*d,Math.sin(a)*d);c.stroke()}
      dot(0,0,17,17,0,.75);dot(0,0,11)
    },
    ()=>{
      soft(0,0,40,.3)
      for(let k=0;k<22;k++){const a=r()*7,d=r()**.6*30;soft(Math.cos(a)*d,Math.sin(a)*d,10+r()*18,.25+r()*.3)}
    },
  ]
  c.fillStyle='#fff'
  cells.forEach((paint,i)=>{c.save();c.translate((i%2+.5)*h,(1.5-(i>>1))*h);paint();c.restore()})
  const t=new T.CanvasTexture(canvas);t.anisotropy=4
  return t
}
const map=atlas()
const fog=()=>T.UniformsUtils.clone(T.UniformsLib.fog)

export class Effects {
  cap=480
  limit=320
  share=.8
  cursor=0
  shots=0
  clock=0
  live=0
  age=new Float32Array(this.cap)
  life=new Float32Array(this.cap)
  kind=new Uint8Array(this.cap)
  scale=new Float32Array(this.cap)
  vel=new Float32Array(this.cap*3)
  points:T.Points
  decals:T.InstancedMesh
  marks=0
  dust:T.Points
  dead=new WeakSet<object>()
  normal=new T.Vector3()
  at={x:0,z:0}
  ray={x:0,z:0}
  m=new T.Matrix4()
  q=new T.Quaternion()
  spin=new T.Quaternion()
  v=new T.Vector3()
  s=new T.Vector3()
  constructor(scene:T.Scene,readonly camera:T.PerspectiveCamera,readonly renderer:T.WebGLRenderer){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(this.cap*3),3).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('tint',new T.BufferAttribute(new Float32Array(this.cap*4),4).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('shape',new T.BufferAttribute(new Float32Array(this.cap*2),2).setUsage(T.DynamicDrawUsage))
    // Premultiplied output: alpha 0 adds light (sparks), alpha 1 covers (blood, dust).
    this.points=new T.Points(geo,new T.ShaderMaterial({
      uniforms:{...fog(),map:{value:map},scale:{value:1}},fog:true,transparent:true,depthWrite:false,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
      vertexShader:`attribute vec4 tint;attribute vec2 shape;uniform float scale;varying vec4 vTint;varying float vMode;varying vec2 vTurn;
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
        float size=shape.x*scale/-mvPosition.z;gl_PointSize=max(size,1.5);
        vTint=vec4(tint.rgb,tint.a*min(1.,size/1.5)*(shape.y>0.?1.:smoothstep(.2,.9,-mvPosition.z)));
        vMode=shape.y;float a=float(gl_VertexID)*2.4;vTurn=vec2(cos(a),sin(a));
        #include <fog_vertex>
      }`,
      fragmentShader:`uniform sampler2D map;varying vec4 vTint;varying float vMode;varying vec2 vTurn;
      #include <fog_pars_fragment>
      void main(){
        vec2 p=gl_PointCoord-.5;float a;
        if(vMode==1.)a=smoothstep(.5,.38,length(p));
        else a=texture2D(map,vec2(.75)+mat2(vTurn.x,vTurn.y,-vTurn.y,vTurn.x)*p*.5).r;
        gl_FragColor=vec4(vTint.rgb,vTint.a*a);
        if(gl_FragColor.a<.004)discard;
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*gl_FragColor.a,vMode==2.?0.:gl_FragColor.a);
      }`
    }))
    this.points.frustumCulled=false;this.points.renderOrder=2
    // Ground and wall marks multiply what is already lit, so they sit in shadow correctly.
    const quad=new T.PlaneGeometry(1,1)
    quad.setAttribute('info',new T.InstancedBufferAttribute(new Float32Array(128*4),4))
    quad.setAttribute('tint',new T.InstancedBufferAttribute(new Float32Array(128*3),3))
    this.decals=new T.InstancedMesh(quad,new T.ShaderMaterial({
      uniforms:{map:{value:map},time:{value:0}},transparent:true,depthWrite:false,
      blending:T.CustomBlending,blendSrc:T.ZeroFactor,blendDst:T.SrcColorFactor,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4,
      vertexShader:`attribute vec4 info;attribute vec3 tint;uniform float time;varying vec2 vUv;varying vec4 vTint;
      void main(){
        float age=time-info.y,grow=info.w>0.?1.-.7*pow(1.-min(age/info.w,1.),2.):1.;
        vUv=(uv+vec2(mod(info.x,2.),floor(info.x/2.)))*.5;
        vec4 mv=modelViewMatrix*instanceMatrix*vec4(position*grow,1.);
        float fog=.019*mv.z;vTint=vec4(tint,(1.-smoothstep(info.z*.7,info.z,age))*exp(-fog*fog));
        gl_Position=projectionMatrix*mv;
      }`,
      fragmentShader:`uniform sampler2D map;varying vec2 vUv;varying vec4 vTint;
      void main(){gl_FragColor=vec4(mix(vec3(1.),vTint.rgb,texture2D(map,vUv).r*vTint.a),1.);}`
    }),128)
    this.decals.count=0;this.decals.visible=this.decals.frustumCulled=false;this.decals.renderOrder=1
    // Drifting sunlit dust and falling ash in a box that wraps around the camera. Animated on the GPU.
    const seeds=new Float32Array(900*3),r=random(9)
    for(let i=0;i<seeds.length;i++)seeds[i]=r()
    const motes=new T.BufferGeometry()
    motes.setAttribute('position',new T.BufferAttribute(seeds,3))
    this.dust=new T.Points(motes,new T.ShaderMaterial({
      uniforms:{time:{value:0},scale:{value:1}},transparent:true,depthWrite:false,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
      vertexShader:`uniform float time,scale;varying vec4 vTint;varying float vAsh;
      void main(){
        float w=fract(dot(position,vec3(71.3,53.9,37.1))),ash=step(.75,w);vAsh=ash;
        vec3 box=vec3(26.,8.,26.),p=position.xyz*box+time*vec3(.32,-.03-.22*ash,.16)*(1.+w)+.25*sin(time*vec3(.7,.9,.6)+w*40.);
        p.xz=mod(p.xz-cameraPosition.xz+box.xz*.5,box.xz)-box.xz*.5+cameraPosition.xz;p.y=mod(p.y,box.y);
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float d=-mv.z,lit=pow(max(dot(normalize(p-cameraPosition),vec3(${glow.toArray().map(n=>n.toFixed(4))})),0.),5.);
        float size=mix(.014,.03,ash)*(.6+w)*scale/d;gl_PointSize=max(size,1.2);
        float a=smoothstep(.4,1.6,d)*(1.-smoothstep(7.,12.,length(p.xz-cameraPosition.xz)))*min(1.,size/1.2);
        vTint=ash>0.?vec4(.11,.1,.1,.5*a):vec4(vec3(1.,.7,.42)*(.25+1.8*lit),(.16+.5*lit)*a);
      }`,
      fragmentShader:`varying vec4 vTint;varying float vAsh;
      void main(){
        gl_FragColor=vec4(vTint.rgb,vTint.a*smoothstep(.5,.15,length(gl_PointCoord-.5)));
        #include <colorspace_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*gl_FragColor.a,gl_FragColor.a*vAsh);
      }`
    }))
    this.dust.frustumCulled=false;this.dust.renderOrder=2
    scene.add(this.points,this.decals,this.dust)
  }
  // Low, Medium, High: particle pool, share of each burst and number of dust motes.
  quality(q:number){
    this.limit=[160,320,480][q];this.share=[.5,.8,1][q]
    this.dust.geometry.setDrawRange(0,[150,450,900][q])
    const geo=this.points.geometry
    geo.setDrawRange(0,this.limit);(geo.attributes.shape.array as Float32Array).fill(0);geo.attributes.shape.needsUpdate=true
    this.life.fill(0);this.cursor=0
  }
  // New run: drop live particles and every decal.
  reset(){
    const shape=this.points.geometry.attributes.shape
    ;(shape.array as Float32Array).fill(0);shape.needsUpdate=true
    this.life.fill(0);this.cursor=this.live=this.marks=this.decals.count=0
    this.points.visible=this.decals.visible=false
  }
  emit(kind:number,x:number,y:number,z:number,vx:number,vy:number,vz:number,size=1){
    const i=this.cursor++%this.limit,p=this.points.geometry.attributes.position.array as Float32Array
    this.kind[i]=kind;this.age[i]=0;this.life[i]=looks[kind][9]*(.75+rand()*.5);this.scale[i]=size
    p[i*3]=x;p[i*3+1]=y;p[i*3+2]=z;this.vel[i*3]=vx;this.vel[i*3+1]=vy;this.vel[i*3+2]=vz
  }
  burst(n:number,kind:number,x:number,y:number,z:number,vx:number,vy:number,vz:number,jitter:number,size=1){
    for(let k=Math.round(n*this.share);k>0;k--)this.emit(kind,x,y,z,vx*(.5+rand())+spread(jitter),vy*(.5+rand())+spread(jitter),vz*(.5+rand())+spread(jitter),size*(.7+rand()*.6))
  }
  mark(cell:number,x:number,y:number,z:number,size:number,life:number,r:number,g:number,b:number,angle=rand()*7,grow=0){
    const i=this.marks++%128,d=this.decals,n=this.normal,info=d.geometry.attributes.info as T.InstancedBufferAttribute,tint=d.geometry.attributes.tint as T.InstancedBufferAttribute
    this.q.setFromUnitVectors(this.v.set(0,0,1),n).multiply(this.spin.setFromAxisAngle(this.v,angle))
    // Facade meshes stand up to 8 cm proud of the collision face.
    const o=n.y>.5?.008:.09
    d.setMatrixAt(i,this.m.compose(this.v.set(x+n.x*o,y+n.y*o,z+n.z*o),this.q,this.s.set(size,size,1)))
    info.setXYZW(i,cell,this.clock,life,grow);tint.setXYZ(i,r,g,b)
    d.instanceMatrix.needsUpdate=info.needsUpdate=tint.needsUpdate=true
    d.count=Math.min(128,this.marks);d.visible=true
  }
  // Surface at a shot's end point. Sets this.normal. 0 air, 1 ground, else a solid kind.
  surface(x:number,y:number,z:number){
    const n=this.normal.set(0,1,0)
    if(y<.03)return 1
    for(let i=0;i<blocks.length;i++){
      const b=blocks[i],dx=x-b.x,dz=z-b.z,ex=Math.abs(dx)-b.w/2,ez=Math.abs(dz)-b.d/2
      if(ex>.03||ez>.03||y>b.h+.03)continue
      ex>ez?n.set(Math.sign(dx),0,0):n.set(0,0,Math.sign(dz))
      return solid[i]
    }
    return 0
  }
  step(g:Game,dt:number,muzzle:T.Object3D){
    this.clock+=dt
    const p=g.player
    let splat=false
    for(const i of g.impacts){
      const h=Math.hypot(i.x-p.x,i.z-p.z),l=Math.hypot(h,i.y-p.eye)||1,dx=(i.x-p.x)/l,dy=(i.y-p.eye)/l,dz=(i.z-p.z)/l
      if(i.blood){
        // Entry puff on the shooter's side, exit spray behind. Headshots add a plume and fragments.
        const head=!!i.head,x=i.x-dx*.3,y=i.y,z=i.z-dz*.3
        this.burst(head?2:1,head?HeadMist:Mist,x,y,z,-dx*.4,head?.5:.2,-dz*.4,head?.9:.6)
        if(head)this.burst(2,HeadMist,i.x+dx*.15,y+.05,i.z+dz*.15,dx*1.3,.9,dz*1.3,.6)
        this.burst(head?16:7,Drop,i.x,y,i.z,dx*2,head?2.2:1.2,dz*2,2.4)
        this.burst(head?5:3,Drop,x,y,z,-dx*.9,1,-dz*.9,1.4)
        if(head)this.burst(4,Gore,i.x,y,i.z,dx*1.8,2.4,dz*1.8,1.6)
        if(splat&&!head)continue
        splat=true
        // Ground splat around the feet, and exit spatter on a wall just behind the target.
        const k=l/(h||1),t=.1+rand()*.8,ray=this.ray
        this.normal.set(0,1,0)
        this.mark(head?0:1,x+dx*k*t,0,z+dz*k*t,head?1+rand()*.3:.6+rand()*.35,32,.42,.07,.06,Math.atan2(-dz,dx))
        this.at.x=x;this.at.z=z;ray.x=dx*k;ray.z=dz*k
        const w=wallDistance(this.at,ray,y,dy*k)
        if(w<2.6&&this.surface(x+ray.x*w,y+dy*k*w,z+ray.z*w)===2)this.mark(1,x+ray.x*w,y+dy*k*w,z+ray.z*w,.7+rand()*.4,32,.45,.08,.07)
        continue
      }
      const kind=this.surface(i.x,i.y,i.z),n=this.normal
      if(!kind)continue
      const nx=n.x*1.2+dx*-.3,ny=n.y*1.2+.4,nz=n.z*1.2+dz*-.3,x=i.x+n.x*.1,y=i.y+.02,z=i.z+n.z*.1
      if(kind===3){this.burst(8,Spark,x,y,z,nx*3,ny*3,nz*3,4);this.burst(1,Dust,x,y,z,nx*.5,ny*.5,nz*.5,.2,.6);continue}
      this.burst(kind===2?2:1,Dust,x,y,z,nx*.7,ny*.6,nz*.7,.4,kind===2?1.1:.9)
      this.burst(4,Chip,x,y,z,nx*1.8,ny*2+1,nz*1.8,2)
      if(rand()<.5)this.burst(2,Spark,x,y,z,nx*2.5,ny*2.5,nz*2.5,3)
      if(kind<4)this.mark(2,i.x,i.y,i.z,kind===2?.2+rand()*.06:.15,24,kind===2?.16:.24,kind===2?.15:.22,kind===2?.14:.2)
    }
    g.impacts.length=0
    // Corpses leave a slowly spreading pool.
    for(const e of g.enemies)if(e.health<=0&&!this.dead.has(e)){
      this.dead.add(e);this.normal.set(0,1,0)
      this.mark(0,e.x-Math.sin(e.yaw)*.5,0,e.z-Math.cos(e.yaw)*.5,1.5*e.scale,45,.34,.05,.045,rand()*7,6)
    }
    if(g.shots!==this.shots&&g.shots){
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw),w=g.guns.current,v=muzzle.getWorldPosition(this.v)
      this.emit(Brass,p.x+c*.17-s*.43,p.eye-.12,p.z-c*.43-s*.17,c*1.7,1.3,-s*1.7)
      if(rand()<(w.auto?.35:1))this.burst(w.pellets>1?3:1,Smoke,v.x,v.y,v.z,-s*.8,.3,-c*.8,.3,w.pellets>1?1.5:1)
    }
    this.shots=g.shots
    const geo=this.points.geometry,pos=geo.attributes.position.array as Float32Array,tint=geo.attributes.tint.array as Float32Array,shape=geo.attributes.shape.array as Float32Array
    let live=0
    for(let i=0;i<this.limit;i++){
      if(this.life[i]<=0)continue
      const f=(this.age[i]+=dt)/this.life[i],L=looks[this.kind[i]],j=i*3
      if(f>=1){this.life[i]=0;tint[i*4+3]=shape[i*2]=0;live++;continue}
      live++
      const drag=Math.exp(-L[7]*dt),v=this.vel
      v[j]*=drag;v[j+1]=v[j+1]*drag-L[6]*dt;v[j+2]*=drag
      pos[j]+=v[j]*dt;pos[j+1]+=v[j+1]*dt;pos[j+2]+=v[j+2]*dt
      if(pos[j+1]<.015){pos[j+1]=.015;v[j]=v[j+1]=v[j+2]=0}
      shape[i*2]=(L[3]+(L[4]-L[3])*Math.sqrt(f))*this.scale[i];shape[i*2+1]=L[8]
      tint[i*4]=L[0];tint[i*4+1]=L[1];tint[i*4+2]=L[2];tint[i*4+3]=L[5]*(L[8]===1?Math.min(1,(1-f)*5):(1-f)*(1-f))
    }
    if(live||this.live)geo.attributes.position.needsUpdate=geo.attributes.tint.needsUpdate=geo.attributes.shape.needsUpdate=true
    this.live=live
    this.points.visible=live>0
    const scale=this.camera.projectionMatrix.elements[5]*this.renderer.domElement.height/2
    ;(this.points.material as T.ShaderMaterial).uniforms.scale.value=scale
    const dust=(this.dust.material as T.ShaderMaterial).uniforms
    dust.scale.value=scale;dust.time.value=performance.now()/1000
    ;(this.decals.material as T.ShaderMaterial).uniforms.time.value=this.clock
  }
}
