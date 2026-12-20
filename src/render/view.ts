import {Actor,loader,Viewmodel,type Detail} from './models'
import {Effects} from './fx'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import {buildCity,lightCity} from './city'
import type {Game} from '../sim/game'
import type {Enemy} from '../sim/enemy'
// Low, Medium, High: sun shadow map size (0 = off), LOD1 distance, full-rate animation radius and distant update interval.
const presets=[
  {shadow:0,detail:{lod:9,near:12,rate:.1}},
  {shadow:1024,detail:{lod:18,near:22,rate:.07}},
  {shadow:2048,detail:{lod:28,near:34,rate:.033}},
]
const matrix=new T.Matrix4()
export class View {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(68,1,.03,160)
  renderer=new T.WebGLRenderer({antialias:true})
  sky:T.Mesh
  sun:T.DirectionalLight
  // Actors follow their enemy until it leaves the list, then wait in spare for the next one.
  actors=new Map<Enemy,Actor>()
  spare:Actor[]=[]
  frame=0
  game?:Game
  items=new Map<string,{n:number,list:T.Object3D[]}>()
  fx=new Effects(this.scene,this.camera,this.renderer)
  gun:Viewmodel
  detail:Detail=presets[1].detail
  frustum=new T.Frustum()
  bound=new T.Sphere()
  release=(actor:Actor,e:Enemy)=>{
    if(actor.frame===this.frame)return
    e.pose=undefined
    actor.root.removeFromParent();this.actors.delete(e);this.spare.push(actor)
  }
  constructor(readonly infected:GLTF,readonly roadworker:GLTF,weapons:GLTF,reaver:GLTF,readonly supplies:GLTF,city:GLTF[],asphalt:HTMLImageElement){
    const {scene,camera,renderer}=this
    Actor.prepare(infected)
    Actor.prepare(roadworker)
    this.gun=new Viewmodel(weapons,reaver)
    camera.add(this.gun.root)
    document.body.append(renderer.domElement)
    scene.add(camera)
    buildCity(scene,city,asphalt)
    const [sky,sun]=lightCity(scene,renderer)
    this.sky=sky;this.sun=sun
    const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
    addEventListener('resize',resize);resize()
  }
  preset(quality:number){
    const p=presets[quality],scale=[.62,.85,Math.min(devicePixelRatio,1.5)][quality],shadow=this.sun.shadow
    if(this.renderer.getPixelRatio()!==scale)this.renderer.setPixelRatio(scale)
    this.detail=p.detail
    this.fx.quality(quality)
    this.sun.castShadow=p.shadow>0
    // A wider PCF disk softens edges but misses the texture cache more, so only High gets it.
    shadow.radius=quality>1?1.6:1
    if(p.shadow&&shadow.mapSize.x!==p.shadow){shadow.map?.dispose();shadow.map=null;shadow.mapSize.setScalar(p.shadow)}
    shadow.needsUpdate=true
    this.warm()
  }
  // Shadows on or off change every lit shader, so after each preset compile everything a run can show:
  // the scene (effects and all weapons included while hidden), every zombie variant and every supply.
  // Programs that already exist are only looked up, and new ones link in the background.
  warm(){
    const r=this.renderer
    for(const o of [this.scene,this.infected.scene,this.roadworker.scene,this.supplies.scene])r.compile(o,this.camera,this.scene)
    // Canvas textures upload on first use too: the effect atlas and the muzzle flash.
    r.initTexture((this.fx.points.material as T.ShaderMaterial).uniforms.map.value);r.initTexture(this.gun.flash.material.map!)
  }
  draw(g:Game,dt:number,menu=false){
    // A different Game is a new run (or the title after one): clear its blood and bullet marks.
    if(g!==this.game){this.game=g;this.fx.reset()}
    const p=g.player
    this.camera.position.set(p.x,p.eye,p.z)
    this.sky.position.copy(this.camera.position)
    this.camera.rotation.set(p.pitch,p.yaw,0,'YXZ')
    this.camera.fov=68-g.guns.aim*(g.guns.slot===4?46:18)
    this.camera.updateProjectionMatrix()
    this.camera.updateWorldMatrix(false,false)
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse))
    // Skinned meshes skip three's culling, so cull whole actors here. Off-screen ones are detached and not animated.
    const frame=++this.frame
    // Index loop: for-of here allocated an iterator result per enemy (heap profile).
    for(let i=0;i<g.enemies.length;i++){
      const e=g.enemies[i]
      let actor=this.actors.get(e)
      if(!actor){
        const source=e.model==='Walker'&&e.id%3===2?this.roadworker:this.infected
        const spare=this.spare.findIndex(a=>a.source===source)
        actor=spare===-1?new Actor(source):this.spare.splice(spare,1)[0]
        this.actors.set(e,actor)
      }
      const root=actor.root
      actor.frame=frame
      this.bound.center.set(e.x,e.scale*.9,e.z);this.bound.radius=e.scale*2.2
      const seen=this.frustum.intersectsSphere(this.bound)
      if(seen!==!!root.parent)seen?this.scene.add(root):root.removeFromParent()
      if(seen)actor.update(e,g.time,Math.sqrt((p.x-e.x)**2+(p.z-e.z)**2),this.detail)
      else if(e.pose)e.pose=undefined
    }
    this.actors.forEach(this.release)
    for(const pool of this.items.values()){pool.n=0;for(const m of pool.list)m.visible=false}
    for(const item of g.items){
      let pool=this.items.get(item.type)
      if(!pool)this.items.set(item.type,pool={n:0,list:[]})
      if(pool.n===pool.list.length){
        const group=new T.Group()
        group.add(this.supplies.scene.getObjectByName(item.type)!.clone())
        this.scene.add(group);pool.list.push(group)
      }
      const obj=pool.list[pool.n++]
      obj.visible=true;obj.rotation.y=g.time*1.8
      obj.position.set(item.x,item.y+Math.sin(g.time*3)*.07,item.z)
    }
    this.gun.update(g,menu)
    this.fx.step(g,dt,this.gun.flash)
    this.renderer.render(this.scene,this.camera)
  }
}
