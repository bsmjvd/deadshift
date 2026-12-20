import * as T from 'three'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import type {Game} from '../sim/game'
import {knife} from '../sim/weapons'

// A short ribbon in view space. Coordinates are blade tip and inner edge
// relative to the bore in the exported Reaver mesh, in metres.
class EdgeTrail {
  private positions=new T.BufferAttribute(new Float32Array(12*6),3)
  private colors=new T.BufferAttribute(new Float32Array(12*8),4)
  private times=new Float64Array(12)
  private count=0
  private matrix=new T.Matrix4()
  private v=new T.Vector3()
  mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    color:0x950622,transparent:true,vertexColors:true,depthWrite:false,
    side:T.DoubleSide,toneMapped:false,fog:false
  }))
  constructor(){
    const g=this.mesh.geometry,indices:number[]=[]
    for(let i=0;i<22;i+=2)indices.push(i,i+1,i+2,i+1,i+3,i+2)
    g.setIndex(indices);g.setAttribute('position',this.positions);g.setAttribute('color',this.colors)
    this.mesh.frustumCulled=false;this.mesh.visible=false
  }
  clear(){this.count=0;this.mesh.visible=false}
  draw(scene:T.Object3D,blade:T.Object3D,time:number,spin=false){
    if(this.count&&time===this.times[0])return
    blade.updateWorldMatrix(true,false)
    this.matrix.copy(scene.matrixWorld).invert().multiply(blade.matrixWorld)
    this.positions.array.copyWithin(6,0);this.times.copyWithin(1,0);this.times[0]=time
    this.count=Math.min(12,this.count+1)
    const lifetime=spin?.058:.088
    while(this.count>1&&time-this.times[this.count-1]>lifetime)this.count--
    for(let i=0;i<2;i++){
      const v=this.v.set(0,i?-.114:-.164,i?-.006:-.088).applyMatrix4(this.matrix)
      this.positions.setXYZ(i,v.x,v.y,v.z)
    }
    for(let i=0;i<this.count;i++){
      const a=(1-(time-this.times[i])/lifetime)**2*(spin?.55:1)
      this.colors.setXYZW(i*2,1,1,1,.52*a)
      this.colors.setXYZW(i*2+1,1,1,1,.025*a)
    }
    this.mesh.geometry.setDrawRange(0,(this.count-1)*6)
    this.mesh.visible=this.count>1
    this.positions.needsUpdate=this.colors.needsUpdate=true
  }
}

export class Karambit {
  readonly scene:T.Group
  readonly blade:T.Object3D
  private mixer:T.AnimationMixer
  private actions=new Map<string,T.AnimationAction>()
  private trail=new EdgeTrail()
  private poses:{node:T.Object3D,p:T.Vector3,q:T.Quaternion,grip:boolean}[]=[]
  private current?:T.AnimationAction
  private start=0
  private catchFrom=0
  private lastSwing=-Infinity
  private combo=0
  constructor(asset:GLTF){
    this.scene=asset.scene
    this.scene.name='knife'
    this.blade=this.scene.getObjectByName('Reaver_Karambit')!
    this.mixer=new T.AnimationMixer(this.scene)
    for(const clip of asset.animations){
      const action=this.mixer.clipAction(clip)
      action.paused=true
      action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true
      this.actions.set(clip.name.replace(/^Karambit_/,''),action)
    }
    this.scene.traverse(node=>{
      const mesh=node as T.SkinnedMesh
      if(mesh.isSkinnedMesh){
        mesh.frustumCulled=false
        // Preserve the cool, contrasting glove panels under the sunset key light.
        const m=mesh.material
        if(m instanceof T.MeshStandardMaterial){
          if(m.name==='Glacier enamel')m.emissive.setRGB(.004,.22,.25)
          if(m.name==='Graphite armour')m.emissive.setRGB(.022,.043,.056)
          if(m.name==='Graphite')m.emissive.setRGB(.009,.016,.023)
          if(m.name==='Palladium')m.emissive.setRGB(.16,.19,.22)
        }
      }
      if((node as T.Bone).isBone)this.poses.push({node,p:new T.Vector3(),q:new T.Quaternion(),
        grip:/^right_(thumb|index|middle|ring|pinky)_|^weapon_socket$/.test(node.name)})
    })
    this.scene.add(this.trail.mesh)
  }
  hide(){
    if(!this.current)return
    this.current.stop();this.current=undefined;this.trail.clear()
    this.lastSwing=-Infinity;this.combo=0;this.catchFrom=0
  }
  private sample(action:T.AnimationAction,time:number){
    action.time=Math.min(time,action.getClip().duration)
    action.paused=true;action.play();this.mixer.update(0)
  }
  update(g:Game){
    const a=g.guns,t=g.time,elapsed=t-a.swingAt
    let name=g.player.sprinting?'Sprint':'Idle',time=t
    if(a.swap>0){name='Equip';time=.3*(1-a.swap/.29)}
    else if(a.inspect>0){name='Inspect';time=knife.inspect-a.inspect}
    else if(a.swing&&elapsed>=0&&elapsed<(a.swing==='stab'?knife.stab.cooldown:knife.slash.cooldown)){
      if(a.swingAt!==this.lastSwing){
        this.combo=a.swing==='stab'?0:a.swingAt-this.lastSwing<.84?this.combo%3+1:1
        this.lastSwing=a.swingAt
      }
      name=a.swing==='stab'?'Stab':'Slash_0'+this.combo;time=elapsed
    }
    const next=this.actions.get(name)!
    if(next!==this.current){
      const old=this.current
      this.start=old?t:t-1
      this.catchFrom=old&&old===this.actions.get('Inspect')&&old.time>22/60&&old.time<86/60?old.time:0
      for(const {node,p,q} of this.poses){p.copy(node.position);q.copy(node.quaternion)}
      old?.stop();this.current=next
    }
    const age=t-this.start
    // On interruption, complete the finger trick on its original path while
    // the wrist starts the attack. Blending the socket alone cuts through fingers.
    if(this.catchFrom&&age<.105){
      const inspect=this.actions.get('Inspect')!
      next.stop()
      this.sample(inspect,T.MathUtils.lerp(this.catchFrom,86/60,age/.105))
      for(const {node,p,q,grip} of this.poses)if(grip){p.copy(node.position);q.copy(node.quaternion)}
      inspect.stop()
    }
    if(name==='Idle'||name==='Sprint')time%=next.getClip().duration
    this.sample(next,Math.max(0,time))
    if(age<.105){
      const weight=1-T.MathUtils.smoothstep(age,0,.065)
      for(const {node,p,q,grip} of this.poses){
        const w=grip?(this.catchFrom?1:0):weight
        node.position.lerp(p,w);node.quaternion.slerp(q,w)
      }
    }
    if(name.startsWith('Slash')&&time>.105&&time<.33)this.trail.draw(this.scene,this.blade,t)
    else if(name==='Inspect'&&time>39/60&&time<71/60)this.trail.draw(this.scene,this.blade,t,true)
    else this.trail.clear()
  }
}
