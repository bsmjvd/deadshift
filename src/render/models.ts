import * as T from 'three'
import {GLTFLoader, type GLTF} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {texture} from './surface'
const shadowMap=texture(64,64,c=>{
  const fade=c.createRadialGradient(32,32,0,32,32,32)
  fade.addColorStop(0,'#120d13d9');fade.addColorStop(1,'#120d1300')
  c.fillStyle=fade;c.fillRect(0,0,64,64)
})
const shadow=new T.Mesh(new T.PlaneGeometry(1.62,1.2),new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false}))
shadow.rotation.x=-Math.PI/2;shadow.position.y=.018
import type {Enemy} from '../sim/enemy'
import type {Game} from '../sim/game'
import {LEGACY_HIT} from '../sim/hitboxes'
import {CORPSE_TIME} from '../sim/ai'

export const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
export type Detail={lod:number,near:number,rate:number}
const far:Record<string,string>={}
// One skeleton with its clips. The realistic MakeHuman archetypes each bring their own rig (`<Name>Rig`, clips `<Name>/<clip>`,
// a Skull bone at the cranium centre); the Baku roadworker keeps the single `Carrier` rig with bare clip names.
type Kit={rig:T.Object3D,mixer:T.AnimationMixer,head:T.Object3D,center:T.Object3D,shoulders:T.Object3D[],offset:T.Vector3,prefix:string,legacy:boolean}
export class Actor {
  root:T.Object3D
  carrier!:T.Object3D
  meshes=new Map<string,T.Object3D>()
  kits=new Map<string,Kit>()
  kit?:Kit
  model=''
  action?:T.AnimationAction
  headWorld=new T.Vector3()
  neckWorld=new T.Vector3()
  last=-1
  enemy?:Enemy
  frame=0
  get mixer(){return this.kit!.mixer}
  get head(){return this.kit!.head}
  // Flags set on the source carry into every clone, and View.warm compiles the same shader variant.
  static prepare(source:GLTF){
    source.scene.traverse(o=>{if(o instanceof T.SkinnedMesh){o.frustumCulled=false;o.receiveShadow=true}})
    // Rigs share bone names, which the loader suffixes (Head_1). Each rig animates under its own mixer, so restore them.
    for(const rig of source.scene.children)if(rig.name.endsWith('Rig'))rig.traverse(o=>{if((o as T.Bone).isBone)o.name=o.name.replace(/_\d+$/,'')})
    for(const clip of source.animations)if(clip.name.includes('/'))for(const t of clip.tracks)t.name=t.name.replace(/_\d+(?=\.)/,'')
  }
  constructor(readonly source:GLTF){
    this.root=clone(source.scene)
    this.root.add(shadow.clone())
    this.root.updateMatrixWorld(true)
    for(const rig of this.root.children.filter(o=>o.name==='Carrier'||o.name.endsWith('Rig'))){
      const head=rig.getObjectByName('Head')!,skull=rig.getObjectByName('Skull'),legacy=!skull
      // The roadworker has no Skull bone: its head centre sits 14 cm above the Head joint at rest.
      const offset=legacy?new T.Vector3().setFromMatrixPosition(head.matrixWorld).add(new T.Vector3(0,.14,.02)).applyMatrix4(head.matrixWorld.clone().invert()):new T.Vector3()
      const kit={rig,mixer:new T.AnimationMixer(rig),head,center:skull??head,shoulders:skull?['neck','upperarm_l','upperarm_r'].map(n=>rig.getObjectByName(n)!):[],offset,prefix:legacy?'':rig.name.slice(0,-3)+'/',legacy}
      // Only the active rig and variant stay attached, so the others skip matrix and skeleton updates.
      rig.removeFromParent()
      for(const m of [...rig.children])if(!('isBone' in m)){this.meshes.set(m.name,m);this.kits.set(m.name,kit);m.removeFromParent()}
    }
  }
  update(e:Enemy,time:number,d:number,detail:Detail){
    const r=this.root
    // A corpse sinks out of sight over its last 0.45 s instead of popping away.
    r.position.set(e.x,-Math.max(0,e.dead-CORPSE_TIME+.45)*.9,e.z)
    r.rotation.y=e.yaw
    r.scale.setScalar(e.scale)
    const lod=far[e.model]??=e.model+'_LOD1'
    const model=d>detail.lod&&this.meshes.has(lod)?lod:e.model
    if(model!==this.model){
      this.meshes.get(this.model)?.removeFromParent()
      const kit=this.kits.get(model)!
      if(kit!==this.kit){
        if(this.kit){this.kit.mixer.stopAllAction();this.kit.rig.removeFromParent()}
        this.kit=kit;this.carrier=kit.rig;r.add(kit.rig);this.action=undefined
      }
      this.carrier.add(this.meshes.get(model)!);this.model=model
    }
    const kit=this.kit!
    const changed=this.enemy!==e||time<this.last
    if(changed){
      if(this.enemy&&this.enemy!==e)this.enemy.pose=undefined
      this.mixer.stopAllAction();this.enemy=e;this.action=undefined
    }
    const dt=changed?0:time-this.last
    if(!(d>detail.near&&dt<detail.rate&&this.action)){
      const name=kit.prefix+e.clip
      if(this.action?.getClip().name!==name){
        const prev=this.action
        const clip=this.source.animations.find(c=>c.name===name)!
        const a=this.action=this.mixer.clipAction(clip).reset()
        if(/^(death|hit|stagger)/.test(e.clip)){
          a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true
        }else if(changed)a.time=e.id*.317%clip.duration
        a.timeScale=1+.06*Math.sin(e.id)
        a.play()
        if(prev)a.crossFadeFrom(prev,.105,false)
      }
      this.mixer.update(dt)
      this.last=time
      if(!e.dead)kit.head.rotateY(Math.sin(time*2+e.id)*.09)
    }
    kit.center.updateWorldMatrix(true,false)
    const c=this.headWorld.copy(kit.offset).applyMatrix4(kit.center.matrixWorld)
    // Kit rigs use the species hit volumes; the roadworker keeps its realistic head and shoulder line.
    const h=kit.legacy?LEGACY_HIT:undefined
    // The shoulder line (the highest of the neck base and shoulder joints, plus the trapezius above them) bounds
    // the torso volume of hunched bodies.
    const neck=kit.shoulders.length?Math.max(...kit.shoulders.map(o=>o.getWorldPosition(this.neckWorld).y))+.06*e.scale:undefined
    const pose=e.pose
    if(pose){pose.t=time;pose.x=c.x;pose.y=c.y;pose.z=c.z;pose.neck=neck;pose.hit=h}
    else e.pose={t:time,x:c.x,y:c.y,z:c.z,neck,hit:h}
  }
}

// The first-person viewmodel and its per-weapon motion data live in viewmodel.ts and motions.ts.
export {Viewmodel} from './viewmodel'
