import {Actor,loader,Viewmodel,type Detail} from './models'
import {Effects} from './fx'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import {buildCity,lightCity} from './city'
import type {Game} from '../sim/game'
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
  actors:Actor[]=[]
  items=new Map<string,T.Object3D[]>()
  fx=new Effects(this.scene,this.camera,this.renderer)
  gun:Viewmodel
  detail:Detail=presets[1].detail
  frustum=new T.Frustum()
  bound=new T.Sphere()
  constructor(readonly infected:GLTF,weapons:GLTF,readonly supplies:GLTF,city:GLTF[]){
    const {scene,camera,renderer}=this
    this.gun=new Viewmodel(weapons)
    camera.add(this.gun.root)
    document.body.append(renderer.domElement)
    scene.add(camera)
    buildCity(scene,city)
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
  }
  draw(g:Game,dt:number,menu=false){
    const p=g.player
    this.camera.position.set(p.x,p.eye,p.z)
    this.sky.position.copy(this.camera.position)
    this.camera.rotation.set(p.pitch,p.yaw,0,'YXZ')
    this.camera.fov=68-g.guns.aim*(g.guns.slot===4?46:18)
    this.camera.updateProjectionMatrix()
    this.camera.updateWorldMatrix(false,false)
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse))
    // Skinned meshes skip three's culling, so cull whole actors here. Off-screen ones are detached and not animated.
    for(let i=0;i<Math.max(g.enemies.length,this.actors.length);i++){
      const e=g.enemies[i],actor=this.actors[i]??=new Actor(this.infected),root=actor.root
      if(e){this.bound.center.set(e.x,e.scale*.9,e.z);this.bound.radius=e.scale*2.2}
      const seen=!!e&&this.frustum.intersectsSphere(this.bound)
      if(seen!==!!root.parent)seen?this.scene.add(root):root.removeFromParent()
      if(seen)actor.update(e,g.time,Math.hypot(p.x-e.x,p.z-e.z),this.detail)
    }
    const counts=new Map<string,number>()
    for(const pool of this.items.values())for(const m of pool)m.visible=false
    for(const item of g.items){
      const key=item.type,j=counts.get(key)??0
      counts.set(key,j+1)
      if(!this.items.has(key))this.items.set(key,[])
      const pool=this.items.get(key)!
      if(!pool[j]){
        const group=new T.Group()
        group.add(this.supplies.scene.getObjectByName(key)!.clone())
        this.scene.add(group);pool.push(group)
      }
      const obj=pool[j]
      obj.visible=true;obj.rotation.y=g.time*1.8
      obj.position.set(item.x,item.y+Math.sin(g.time*3)*.07,item.z)
    }
    this.gun.update(g)
    if(menu)this.gun.root.visible=false
    this.fx.step(g,dt,this.gun.flash)
    this.renderer.render(this.scene,this.camera)
  }
}
