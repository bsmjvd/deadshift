import {gunHands} from './gunHands'
import * as T from 'three'
import {Karambit} from './karambit'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import type {Game} from '../sim/game'
import {motions,tacticalReload,type Track} from './motions'

const HIP=[.13,-.222,-.405] as const,NONE=[0,0,0] as const,SETTLE=.2,EMPTY:readonly number[]=[]
// A compiled track: the node it moves and, per key, its anchor and the 7 numbers (t, pos, rot).
type Anchor={node:T.Object3D|null,kind:0|1|2|3|4|5}   // 0 own rest, 1 current, 2 rest of node, 3 own rest + node displacement, 4 held-magazine hand, 5 local point
type Compiled={node:T.Object3D,keys:Float32Array,tangent:Float32Array,anchors:Anchor[]}
type Rig={gun:T.Object3D,frame?:T.Object3D,nodes:T.Object3D[],reload:Compiled[],tactical?:Compiled[],cycle:Compiled[],fire?:{node:T.Object3D,v:number[]},arm?:T.Object3D,held?:T.Object3D,fingers:number[][],tube?:{raise:Compiled[],insert:Compiled[],pump:Compiled[]}}
const rest=(o:T.Object3D)=>o.userData.rest as {p:T.Vector3,r:T.Euler}
const smooth=(x:number)=>x*x*(3-2*x)
const held=new T.Vector3()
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
  readonly karambit:Karambit
  constructor(readonly source:GLTF,reaver:GLTF){
    const root=this.root=source.scene
    root.getObjectByName('knife')?.removeFromParent()
    this.karambit=new Karambit(reaver)
    root.add(this.karambit.scene)
    const fitHand=gunHands(this.karambit.scene)
    for(const m of root.children){
      if(m===this.karambit.scene)continue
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
          const a=k[1],kind=a===''?0:a==='~'?4:a[0]==='@'?2:a[0]==='+'?3:a[0]==='*'?5:1
          const other=kind===4?get('arm_l_mag'):kind?get(kind===1?a:a.slice(1)):null
          if(kind&&!other)throw new Error(`weapons.glb has no ${m.name}_${a}`)
          if(other)nodes.add(other)
          return {node:other??null,kind} as Anchor
        })
        // Monotone cubic tangents carry motion through intermediate waypoints
        // without overshooting at a stop, reversal or change of reference frame.
        const tangent=new Float32Array(anchors.length*3)
        for(let i=1;i<anchors.length-1;i++){
          if(anchors[i-1].kind||anchors[i].kind||anchors[i+1].kind)continue
          const k=i*7,dt=keys[k]-keys[k-7],next=keys[k+7]-keys[k]
          if(!dt||!next)continue
          for(let j=0;j<3;j++){
            const c=k+1+j,u=(keys[c]-keys[c-7])/dt,v=(keys[c+7]-keys[c])/next
            if(u*v>0)tangent[i*3+j]=2*u*v/(u+v)
          }
        }
        return {node,keys,anchors,tangent}
      })
      const arm=get('arm_l'),held=get('arm_l_mag')
      fitHand(m.name,get('arm_r')!,'trigger')
      if(arm)fitHand(m.name,arm,'support')
      if(held)fitHand(m.name,held,'reload')
      const tactical=tacticalReload(m.name,motion)
      const rig:Rig={gun:m,frame:get('frame'),nodes:[],reload:compile(motion.reload),tactical:tactical&&compile(tactical),cycle:compile(motion.cycle??[]),arm,held,fingers:[],
        tube:motion.tube&&{raise:compile(motion.tube.raise),insert:compile(motion.tube.insert),pump:compile(motion.tube.pump)}}
      // Both poses share vertex order. Blend positions and normals on one
      // opaque glove so there is never a second wrist at the handoff.
      if(arm&&held){
        held.visible=false
        const target=held.children[0].children as T.Mesh[]
        for(const [i,mesh] of (arm.children[0].children as T.Mesh[]).entries()){
          const g=mesh.geometry,pose=target[i].geometry.attributes
          g.morphAttributes.position=[pose.position]
          g.morphAttributes.normal=[pose.normal]
          g.computeBoundingSphere()
          mesh.updateMorphTargets()
          rig.fingers.push(mesh.morphTargetInfluences!)
        }
      }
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
      if(m?.isMeshStandardMaterial){m.envMap=env;m.envMapIntensity=o.parent===this.karambit.blade?2.6:.75}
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
      const {node,keys,anchors,tangent}=tracks[ti],n=anchors.length
      let i=0
      while(i<n-2&&keys[(i+1)*7]<=p)i++
      const t0=keys[i*7],t1=keys[(i+1)*7]
      const u=n<2||p<=t0?0:p>=t1?1:(p-t0)/(t1-t0),s=smooth(u)
      const j=n<2?i:i+1
      const own=rest(node)
      let x=0,y=0,z=0,contact=0
      for(let side=0;side<2;side++){
        const k=side?j:i,w=side?s:1-s,a=anchors[k],o=k*7
        if(!w)continue
        let bx=own.p.x,by=own.p.y,bz=own.p.z
        if(a.kind===5){
          const part=a.node!
          held.fromArray(keys,o+1).applyQuaternion(part.quaternion).add(part.position)
          x+=held.x*w;y+=held.y*w;z+=held.z*w
          continue
        }
        if(a.kind===1){bx=a.node!.position.x;by=a.node!.position.y;bz=a.node!.position.z}
        else if(a.kind===2){const r=rest(a.node!).p;bx=r.x;by=r.y;bz=r.z}
        else if(a.kind===3){const r=rest(a.node!).p,c=a.node!.position;bx+=c.x-r.x;by+=c.y-r.y;bz+=c.z-r.z}
        else if(a.kind===4){contact+=w;const h=a.node!,m=h.parent!;held.copy(h.position).applyQuaternion(m.quaternion).add(m.position);bx=held.x;by=held.y;bz=held.z}
        x+=(bx+keys[o+1])*w;y+=(by+keys[o+2])*w;z+=(bz+keys[o+3])*w
      }
      const h=u*(1-u)*(t1-t0),left=h*(1-u),right=-h*u
      node.position.set(x+left*tangent[i*3]+right*tangent[j*3],
        y+left*tangent[i*3+1]+right*tangent[j*3+1],
        z+left*tangent[i*3+2]+right*tangent[j*3+2])
      const a=i*7,b=j*7
      node.rotation.set(own.r.x+keys[a+4]+(keys[b+4]-keys[a+4])*s,own.r.y+keys[a+5]+(keys[b+5]-keys[a+5])*s,own.r.z+keys[a+6]+(keys[b+6]-keys[a+6])*s)
      // Use the same anchor weight for position and orientation. A dropped
      // magazine can spin freely before the fresh one reaches the palm.
      if(contact){
        const hand=anchors[i].kind===4?anchors[i].node!:anchors[j].node!
        node.quaternion.slerp(hand.parent!.quaternion,contact)
      }
    }
  }
  // Hides the weapon, not the root: the muzzle light stays in the scene so lit shaders keep one variant.
  update(g:Game,menu:boolean){
    const a=g.guns,w=a.current,t=g.time,bob=g.player.moving?.009:.002,hip=1-a.aim
    const knifeOn=a.knife,id=knifeOn?'knife':w.id
    const root=this.root,hide=menu||!knifeOn&&a.aim>.88&&w.id==='sniper'
    for(let i=0;i<root.children.length;i++){const m=root.children[i];m.visible=!hide&&m.name===id}
    if(knifeOn){
      root.position.set(0,0,0);root.rotation.set(0,0,0)
      this.flash.visible=false;this.light.visible=true;this.light.intensity=0
      this.karambit.update(g);this.last=t
      return
    }
    this.karambit.hide()
    const rig=this.rigs.get(id)!,motion=motions[id],h=motion.hip??HIP
    if(g.shots!==this.shots){
      this.until=g.shots?t+.05:0;this.shots=g.shots;this.shotAt=g.shots?t:-9
      this.flash.material.rotation=Math.random()*7;this.flash.scale.setScalar((w.pellets>1?.36:.24)+Math.random()*.08)
    }
    {
      root.position.set((h[0]+bob*Math.sin(t*8))*hip,h[1]*hip-(w.sight+(motion.drop??.011))*a.aim+bob*Math.cos(t*16)*hip-a.swap,h[2]*hip+(motion.ads??h[2])*a.aim+a.kick)
      const r=motion.hipRot??NONE
      root.rotation.set(a.kick*1.55+(.045+r[0])*hip,(.075+r[1])*hip,(r[2]-.05)*hip)
    }
    for(let i=0;i<rig.nodes.length;i++){const n=rig.nodes[i],r=rest(n);n.position.copy(r.p);n.rotation.copy(r.r)}
    const cycle=(t-this.shotAt)*w.rpm/60
    let p=a.reload?1-a.reload/a.total:-1,clip=rig.reload,win:readonly number[]=motion.hold,span=a.total
    if(a.reload&&rig.tactical&&a.ammo[a.slot]>0)clip=rig.tactical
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
        // An interrupted reload already includes the return clip in its duration.
        this.settle=!a.pump&&a.total<=inserts?SETTLE:0
      }else if(this.settle>0){this.settle=Math.max(0,this.settle-(t-this.last));clip=tube.raise;p=this.settle/SETTLE;win=EMPTY}
    }
    // Close the fingers during the reach, stay locked through insertion,
    // then unwind the wrist on the way back to the fore-end.
    let grip=0
    if(p>=0)for(let i=0;i<win.length;i+=2){
      const reach=Math.min(.15,.22/span)
      grip=Math.max(grip,smooth(T.MathUtils.clamp(Math.min(p,1-p,reach+p-win[i],reach+win[i+1]-p)/reach,0,1)))
    }
    for(let i=0;i<rig.fingers.length;i++)rig.fingers[i][0]=grip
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
