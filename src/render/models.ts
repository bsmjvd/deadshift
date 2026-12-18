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

export const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
export type Detail={lod:number,near:number,rate:number}
const far:Record<string,string>={}
export class Actor {
  root:T.Object3D
  carrier:T.Object3D
  meshes=new Map<string,T.Object3D>()
  model=''
  mixer:T.AnimationMixer
  action?:T.AnimationAction
  head:T.Object3D
  headCenterLocal:T.Vector3
  headWorld=new T.Vector3()
  last=-1
  enemy?:Enemy
  frame=0
  // Flags set on the source carry into every clone, and View.warm compiles the same shader variant.
  static prepare(source:GLTF){
    source.scene.traverse(o=>{if(o instanceof T.SkinnedMesh){o.frustumCulled=false;o.receiveShadow=true}})
  }
  constructor(readonly source:GLTF){
    this.root=clone(source.scene)
    this.root.add(shadow.clone())
    this.mixer=new T.AnimationMixer(this.root)
    this.head=this.root.getObjectByName('Head')!
    this.root.updateMatrixWorld(true)
    const restPos=new T.Vector3().setFromMatrixPosition(this.head.matrixWorld)
    const desired=restPos.add(new T.Vector3(0,.14,.02))
    this.headCenterLocal=desired.applyMatrix4(this.head.matrixWorld.clone().invert())
    // Only the active variant stays attached, so the other nine skip matrix and skeleton updates.
    this.carrier=this.root.getObjectByName('Carrier')!
    for(const m of [...this.carrier.children])if(!('isBone' in m)){this.meshes.set(m.name,m);m.removeFromParent()}
  }
  update(e:Enemy,time:number,d:number,detail:Detail){
    const r=this.root
    r.position.set(e.x,0,e.z)
    r.rotation.y=e.yaw
    r.scale.setScalar(e.scale)
    const model=d>detail.lod?far[e.model]??=e.model+'_LOD1':e.model
    if(model!==this.model){
      this.meshes.get(this.model)?.removeFromParent()
      this.carrier.add(this.meshes.get(model)!);this.model=model
    }
    const changed=this.enemy!==e||time<this.last
    if(changed){
      if(this.enemy&&this.enemy!==e)this.enemy.pose=undefined
      this.mixer.stopAllAction();this.enemy=e;this.action=undefined
    }
    const dt=changed?0:time-this.last
    if(!(d>detail.near&&dt<detail.rate&&this.action)){
      if(this.action?.getClip().name!==e.clip){
        const prev=this.action
        const clip=this.source.animations.find(c=>c.name===e.clip)!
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
      if(!e.dead)this.head.rotateY(Math.sin(time*2+e.id)*.09)
    }
    this.head.updateWorldMatrix(true,false)
    const c=this.headWorld.copy(this.headCenterLocal).applyMatrix4(this.head.matrixWorld)
    const pose=e.pose
    if(pose){pose.t=time;pose.x=c.x;pose.y=c.y;pose.z=c.z}
    else e.pose={t:time,x:c.x,y:c.y,z:c.z}
  }
}

export class Viewmodel {
  root:T.Group
  flash:T.Sprite
  light=new T.PointLight(0xff982b,0,7)
  parts=new Map<string,{mag:T.Object3D,bolt:T.Object3D}>()
  shots=0
  until=0
  constructor(source:GLTF){
    const root=this.root=source.scene
    for(const m of root.children)this.parts.set(m.name,{mag:root.getObjectByName(m.name+'_mag')!,bolt:root.getObjectByName(m.name+'_slide')!})
    root.traverse(o=>o.receiveShadow=true)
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
  // Hides the weapon, not the root: the muzzle light stays in the scene so lit shaders keep one variant.
  update(g:Game,menu:boolean){
    const a=g.guns,w=a.current,t=g.time,bob=g.player.moving?.009:.002,hip=1-a.aim
    const lift=Math.sin(Math.PI*a.reload/w.reload)
    const root=this.root,hide=menu||a.aim>.88&&w.id==='sniper'
    for(const m of root.children)m.visible=!hide&&m.name===w.id
    root.position.set((.144+bob*Math.sin(t*8))*hip,-.213*hip-(w.sight+.011)*a.aim+bob*Math.cos(t*16)*hip-lift*.05-a.swap,-.405+a.kick+lift*.08)
    root.rotation.set(a.kick*1.55+.045*hip+lift*.42,.075*hip-lift*.32,-.05*hip+lift*.74)
    const {mag,bolt}=this.parts.get(w.id)!
    mag.userData.home??=mag.position.y
    bolt.userData.home??=bolt.position.z
    mag.position.y=mag.userData.home-lift**4*.33
    bolt.position.z=bolt.userData.home+Math.min(.043,a.kick)
    if(g.shots!==this.shots){
      this.until=g.shots?t+.05:0;this.shots=g.shots
      this.flash.material.rotation=Math.random()*7;this.flash.scale.setScalar((w.pellets>1?.36:.24)+Math.random()*.08)
    }
    this.light.visible=true
    this.flash.visible=!hide&&t<this.until&&!!g.shots
    this.flash.position.set(0,.075,-w.muzzle-.038)
    this.light.position.copy(this.flash.position);this.light.intensity=this.flash.visible?7:0
  }
}
