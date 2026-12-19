import * as T from 'three'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import type {Game} from '../sim/game'
import {knife as knifeSpec} from '../sim/weapons'
import {motions,type Track} from './motions'

const HIP=[.13,-.222,-.405] as const,NONE=[0,0,0] as const,FADE=.06,SETTLE=.2,EMPTY:readonly number[]=[]
// A compiled track: the node it moves and, per key, its anchor and the 7 numbers (t, pos, rot).
type Anchor={node:T.Object3D|null,kind:0|1|2|3|4}   // 0 own rest, 1 current, 2 rest of node, 3 own rest + node displacement, 4 held-magazine hand
type Compiled={node:T.Object3D,keys:Float32Array,anchors:Anchor[]}
type Rig={gun:T.Object3D,frame?:T.Object3D,nodes:T.Object3D[],reload:Compiled[],cycle:Compiled[],fire?:{node:T.Object3D,v:number[]},arm?:T.Object3D,held?:T.Object3D,armMats:T.Material[],heldMats:T.Material[],tube?:{raise:Compiled[],insert:Compiled[],pump:Compiled[]}}
const rest=(o:T.Object3D)=>o.userData.rest as {p:T.Vector3,r:T.Euler}
const smooth=(x:number)=>x*x*(3-2*x)
const held=new T.Vector3()
const clamp01=(x:number)=>x<0?0:x>1?1:x
// Smooth bump: 0 before a, rises a..b, holds b..c, falls c..d, 0 after d (knife swing envelopes).
const bell=(x:number,a:number,b:number,c:number,d:number)=>x<=a||x>=d?0:x<b?smooth((x-a)/(b-a)):x<=c?1:smooth((d-x)/(d-c))
// Eased 0..1 ramp across a..b (the inspect spin clock).
const glide=(x:number,a:number,b:number)=>smooth(clamp01((x-a)/(b-a)))

export class Viewmodel {
  root:T.Group
  flash:T.Sprite
  light=new T.PointLight(0xff982b,0,7)
  // Kept for tests and tools: each weapon's magazine and slide (or cylinder and hammer, box and bolt).
  parts=new Map<string,{mag:T.Object3D,bolt:T.Object3D}>()
  rigs=new Map<string,Rig>()
  shots=0
  until=0
  shotAt=-9
  settle=0
  last=0
  // Knife inspect flourish: progress 0..1 while a.inspect runs, plus a short fade when it is cancelled.
  inspectP=0
  inspectFade=0
  constructor(readonly source:GLTF){
    const root=this.root=source.scene
    for(const m of root.children){
      const motion=motions[m.name]
      if(!motion)continue
      const get=(n:string)=>n==='gun'?m:root.getObjectByName(m.name+'_'+n)
      const mag=get('mag'),bolt=get('slide')
      if(mag&&bolt)this.parts.set(m.name,{mag,bolt})
      const nodes=new Set<T.Object3D>([m])
      const frame=get('frame')
      if(frame)nodes.add(frame)
      const compile=(tracks:readonly Track[])=>tracks.map(track=>{
        const node=get(track.node)
        if(!node)throw new Error(`weapons.glb has no ${m.name}_${track.node}`)
        nodes.add(node)
        const keys=new Float32Array(track.keys.length*7)
        const anchors=track.keys.map((k,i)=>{
          keys.set([k[0],k[2],k[3],k[4],k[5],k[6],k[7]],i*7)
          const a=k[1],kind=a===''?0:a==='~'?4:a[0]==='@'?2:a[0]==='+'?3:1
          const other=kind===4?get('arm_l_mag'):kind?get(kind===1?a:a.slice(1)):null
          if(kind&&!other)throw new Error(`weapons.glb has no ${m.name}_${a}`)
          if(other)nodes.add(other)
          return {node:other??null,kind} as Anchor
        })
        return {node,keys,anchors}
      })
      const arm=get('arm_l'),held=get('arm_l_mag')
      const rig:Rig={gun:m,frame:get('frame'),nodes:[],reload:compile(motion.reload),cycle:compile(motion.cycle??[]),arm,held,armMats:[],heldMats:[],
        tube:motion.tube&&{raise:compile(motion.tube.raise),insert:compile(motion.tube.insert),pump:compile(motion.tube.pump)}}
      // The two off-hand meshes cross-fade (~60 ms) when the hand takes or lets go of the magazine, so each
      // gets its own copy of the arm material; transparent with depth writes kept, opacity 1 the rest of the time.
      // One-handed weapons (the knife) have no arm_l / held: their knife_arm_r just rides on the knife root.
      for(const [node,list] of [[arm,rig.armMats],[held,rig.heldMats]] as const)if(node)node.traverse(o=>{
        const mesh=o as T.Mesh
        if(!mesh.isMesh)return
        const mat=(mesh.material as T.Material).clone();mat.transparent=true;mesh.material=mat;list.push(mat)
      })
      if(motion.fire){const node=get(motion.fire[0])!;nodes.add(node);rig.fire={node,v:motion.fire.slice(1) as number[]}}
      rig.nodes=[...nodes]
      // Illuminated optic reticle (dot and ring): drawn unlit, unfogged and untonemapped so it stays
      // red against bright sky and dark walls; the sight window itself is open.
      if(motion.reticle){
        const [x,y,z,s]=motion.reticle
        const c=document.createElement('canvas');c.width=c.height=128
        const g=c.getContext('2d')!
        // Dark halo under the red so the reticle stays legible on bright sky and dark walls alike;
        // normal (alpha) blending keeps it red instead of washing toward white when added to the sky.
        g.strokeStyle='rgba(24,4,0,.62)';g.lineWidth=12;g.beginPath();g.arc(64,64,50,0,Math.PI*2);g.stroke()
        g.fillStyle='rgba(24,4,0,.62)';g.beginPath();g.arc(64,64,13,0,Math.PI*2);g.fill()
        g.strokeStyle='#ff3b1f';g.lineWidth=6;g.beginPath();g.arc(64,64,50,0,Math.PI*2);g.stroke()
        g.fillStyle='#ff4b25';g.beginPath();g.arc(64,64,8,0,Math.PI*2);g.fill()
        g.fillStyle='#ffe6d0';g.beginPath();g.arc(64,64,2.6,0,Math.PI*2);g.fill()
        const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
        const dot=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,fog:false,toneMapped:false}))
        dot.position.set(x,y,z);dot.scale.setScalar(s);dot.renderOrder=2;m.add(dot)
      }
      for(const n of rig.nodes)n.userData.rest={p:n.position.clone(),r:n.rotation.clone()}
      this.rigs.set(m.name,rig)
    }
    root.traverse(o=>o.receiveShadow=true)
    // Metal needs something to reflect. The city has no scene environment, so the viewmodel gets a small
    // image-based dusk cube of its own (image data, so the loadout's separate renderer can use it too).
    const env=new T.CubeTexture([0,1,2,3,4,5].map(face=>{
      const c=document.createElement('canvas');c.width=c.height=32
      const x=c.getContext('2d')!,g=x.createLinearGradient(0,0,0,32)
      if(face===2){x.fillStyle='#d8c4a8'}else if(face===3){x.fillStyle='#2a2420'}
      else{g.addColorStop(0,'#c8b49c');g.addColorStop(.5,'#8a7c70');g.addColorStop(.55,'#4a4038');g.addColorStop(1,'#2a2420');x.fillStyle=g}
      x.fillRect(0,0,32,32)
      return c
    }))
    env.colorSpace=T.SRGBColorSpace;env.needsUpdate=true
    root.traverse(o=>{
      const m=(o as T.Mesh).material as T.MeshStandardMaterial|undefined
      if(m?.isMeshStandardMaterial){m.envMap=env;m.envMapIntensity=.75}
    })
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=128
    const ctx=canvas.getContext('2d')!
    ctx.translate(64,64)
    const glow=ctx.createRadialGradient(0,0,1,0,0,62)
    glow.addColorStop(0,'white');glow.addColorStop(.24,'#ffcd48');glow.addColorStop(1,'#ff500000')
    ctx.fillStyle=glow;ctx.fillRect(-64,-64,128,128)
    for(let i=0;i<9;i++){ctx.rotate(.698);ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(64,0);ctx.lineTo(0,6);ctx.fill()}
    this.flash=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(canvas),blending:T.AdditiveBlending,depthWrite:false}))
    this.flash.scale.setScalar(.28)
    this.root.add(this.flash,this.light)
  }
  // Evaluates tracks at time p (0..1). Allocation free: reads anchors' live positions directly.
  play(tracks:Compiled[],p:number){
    // Index loops: for-of allocated iterator results in the frame loop (see View.draw).
    for(let ti=0;ti<tracks.length;ti++){
      const {node,keys,anchors}=tracks[ti],n=anchors.length
      let i=0
      while(i<n-2&&keys[(i+1)*7]<=p)i++
      const t0=keys[i*7],t1=keys[(i+1)*7]
      const s=n<2||p<=t0?0:p>=t1?1:smooth((p-t0)/(t1-t0))
      const j=n<2?i:i+1
      const own=rest(node)
      let x=0,y=0,z=0
      for(let side=0;side<2;side++){
        const k=side?j:i,w=side?s:1-s,a=anchors[k],o=k*7
        if(!w)continue
        let bx=own.p.x,by=own.p.y,bz=own.p.z
        if(a.kind===1){bx=a.node!.position.x;by=a.node!.position.y;bz=a.node!.position.z}
        else if(a.kind===2){const r=rest(a.node!).p;bx=r.x;by=r.y;bz=r.z}
        else if(a.kind===3){const r=rest(a.node!).p,c=a.node!.position;bx+=c.x-r.x;by+=c.y-r.y;bz+=c.z-r.z}
        else if(a.kind===4){const h=a.node!,m=h.parent!;held.copy(h.position).applyQuaternion(m.quaternion).add(m.position);bx=held.x;by=held.y;bz=held.z}
        x+=(bx+keys[o+1])*w;y+=(by+keys[o+2])*w;z+=(bz+keys[o+3])*w
      }
      node.position.set(x,y,z)
      const a=i*7,b=j*7
      node.rotation.set(own.r.x+keys[a+4]+(keys[b+4]-keys[a+4])*s,own.r.y+keys[a+5]+(keys[b+5]-keys[a+5])*s,own.r.z+keys[a+6]+(keys[b+6]-keys[a+6])*s)
    }
  }
  // Hides the weapon, not the root: the muzzle light stays in the scene so lit shaders keep one variant.
  update(g:Game,menu:boolean){
    const a=g.guns,w=a.current,t=g.time,bob=g.player.moving?.009:.002,hip=1-a.aim
    const knifeOn=a.knife,id=knifeOn?'knife':w.id
    let spin=0
    const root=this.root,hide=menu||!knifeOn&&a.aim>.88&&w.id==='sniper'
    for(let i=0;i<root.children.length;i++){const m=root.children[i];m.visible=!hide&&m.name===id}
    const rig=this.rigs.get(id)!,motion=motions[id],h=motion.hip??HIP
    if(g.shots!==this.shots){
      this.until=g.shots?t+.05:0;this.shots=g.shots;this.shotAt=g.shots?t:-9
      this.flash.material.rotation=Math.random()*7;this.flash.scale.setScalar((w.pellets>1?.36:.24)+Math.random()*.08)
    }
    // The weapon rides on the glTF scene root in camera space: the guns get hip sway, aim and recoil on the
    // root and their reload on the weapon node; the knife gets its rest pose, sway, swap drop, slash, stab and
    // inspect spin here. Everything is scalar maths into the existing vectors, so the frame loop stays
    // allocation free.
    if(knifeOn){
      const dt=Math.min(.1,Math.max(0,t-this.last))
      if(a.inspect>0){this.inspectP=1-a.inspect/knifeSpec.inspect;this.inspectFade=1}
      else if(this.inspectFade>0){
        // At the natural end the pose is already at rest and the spin is a full turn (2π ≡ 0), so drop
        // straight out instead of fading the spin back through a full reverse whip. Cancels still fade.
        if(this.inspectP>=.97)this.inspectFade=0
        else this.inspectFade=Math.max(0,this.inspectFade-dt*8)
      }
      let kx=0,ky=0,kz=0,krx=0,kry=0,krz=0
      // Inspect: raise the blade toward the middle of the screen and twirl it a full turn around the
      // handle/blade axis (the knife_frame's local z, applied after the node reset below) so the arm stays
      // put while the blade flashes round; a cancel fades the lingering pose out quickly.
      const kf=this.inspectFade
      if(kf>0){
        const q=this.inspectP,up=bell(q,.02,.16,.78,.97)*kf
        spin=Math.PI*2*glide(q,.16,.80)*kf
        kx-=.06*up;ky+=.08*up;kz+=.025*up
        krx+=.05*up;kry-=.08*up;krz-=.10*up
      }
      // Slash (0.45 s) and stab (1 s) follow the sim's swing clock: wind-up, swing/thrust, recover to rest.
      if(a.swap<=0){
        const kind=a.swing,dur=kind==='slash'?knifeSpec.slash.cooldown:kind==='stab'?knifeSpec.stab.cooldown:0
        const u=dur>0?(t-a.swingAt)/dur:2
        if(u>=0&&u<1){
          if(kind==='slash'){
            const wind=bell(u,.02,.10,.14,.26),sweep=bell(u,.14,.36,.44,.96)
            kx+=.04*wind-.30*sweep;ky+=.028*wind+.05*sweep;kz+=.02*wind-.09*sweep
            krx+=-.18*wind+.32*sweep;kry+=.30*wind-.95*sweep;krz+=.16*wind+.92*sweep
          }else{
            const wind=bell(u,.02,.09,.12,.22),thrust=bell(u,.12,.22,.32,.86)
            kx+=.05*wind-.09*thrust;ky+=.024*wind+.07*thrust;kz+=.05*wind-.17*thrust
            krx+=-.26*wind+.36*thrust;kry+=.16*wind-.24*thrust;krz+=.14*wind-.18*thrust
          }
        }
      }
      root.position.set(h[0]+bob*Math.sin(t*8)*.7+kx,h[1]+bob*Math.cos(t*16)*.7-a.swap+ky,h[2]+kz)
      const r=motion.hipRot??NONE
      root.rotation.set(r[0]+krx,r[1]+kry,r[2]+krz)
    }else{
      this.inspectP=this.inspectFade=0
      root.position.set((h[0]+bob*Math.sin(t*8))*hip,h[1]*hip-(w.sight+(motion.drop??.011))*a.aim+bob*Math.cos(t*16)*hip-a.swap,h[2]*hip+(motion.ads??h[2])*a.aim+a.kick)
      const r=motion.hipRot??NONE
      root.rotation.set(a.kick*1.55+(.045+r[0])*hip,(.075+r[1])*hip,(r[2]-.05)*hip)
    }
    for(let i=0;i<rig.nodes.length;i++){const n=rig.nodes[i],r=rest(n);n.position.copy(r.p);n.rotation.copy(r.r)}
    // Knife inspect twirl: the frame mesh's pivot is its quantisation centre, not the grip, so orbit that
    // centre round the blade axis (local z) through the grip while rolling the mesh the same amount.
    if(knifeOn&&rig.frame&&spin){
      const f=rig.frame,p=rest(f).p,c=Math.cos(spin),s=Math.sin(spin)
      f.position.set(p.x*c-p.y*s,p.x*s+p.y*c,p.z);f.rotation.z=spin
    }
    const cycle=(t-this.shotAt)*w.rpm/60
    let p=a.reload?1-a.reload/a.total:-1,clip=rig.reload,win:readonly number[]=motion.hold,span=a.total
    // Tube reloads follow the sim: raise, one insert per shell being loaded, then the pump if the tube was empty
    // (or the gun coming back up after an interrupt). After the last insert the raise plays backwards briefly.
    const tube=rig.tube,tt=w.tube
    if(tube&&tt){
      if(a.reload){
        const done=a.total-a.reload,inserts=tt.raise+a.shells*tt.insert
        if(done<tt.raise){clip=tube.raise;p=done/tt.raise;win=EMPTY}
        else if(done<inserts){clip=tube.insert;p=(done-tt.raise)/tt.insert%1;win=motion.tube!.hold;span=tt.insert}
        else if(a.pump){clip=tube.pump;p=Math.min(1,(done-inserts)/tt.pump);win=EMPTY}
        else{clip=tube.raise;p=1-Math.min(1,(done-inserts)/tt.ready);win=EMPTY}
        this.settle=a.pump?0:SETTLE
      }else if(this.settle>0){this.settle=Math.max(0,this.settle-(t-this.last));clip=tube.raise;p=this.settle/SETTLE;win=EMPTY}
    }
    // The hand holding the magazine stands in for the off hand inside the motion's hold windows.
    // Cross-fade over FADE seconds centred on each window edge instead of popping between the two poses.
    let fade=0
    const d=FADE/span
    for(let i=0;i<win.length;i+=2)fade=Math.max(fade,Math.min(1,Math.max(0,(p-win[i])/d+.5),Math.max(0,(win[i+1]-p)/d+.5)))
    if(rig.held)rig.held.visible=fade>0
    if(rig.arm)rig.arm.visible=fade<1&&(!motion.hideArm||a.reload>0)
    for(let i=0;i<rig.heldMats.length;i++)rig.heldMats[i].opacity=fade
    for(let i=0;i<rig.armMats.length;i++)rig.armMats[i].opacity=1-fade
    this.last=t
    if(p>=0)this.play(clip,p)
    else if(rig.cycle.length&&cycle>0&&cycle<1)this.play(rig.cycle,cycle)
    if(rig.fire&&w.kick){
      const k=Math.min(1,a.kick/w.kick)*w.kick,v=rig.fire.v,n=rig.fire.node
      n.position.x+=v[0]*k;n.position.y+=v[1]*k;n.position.z+=v[2]*k
      n.rotation.x+=v[3]*k;n.rotation.y+=v[4]*k;n.rotation.z+=v[5]*k
    }
    this.light.visible=true
    this.flash.visible=!hide&&!knifeOn&&t<this.until&&!!g.shots
    this.flash.position.set(0,.075,-w.muzzle-.038)
    this.light.position.copy(this.flash.position);this.light.intensity=this.flash.visible?7:0
  }
}
