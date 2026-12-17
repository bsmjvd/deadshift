import {Actor,loader,Viewmodel} from './models'
import {Effects} from './fx'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import {buildCity,lightCity} from './city'
import type {Game} from '../sim/game'
export class View {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(68,1,.03,160)
  renderer=new T.WebGLRenderer({antialias:true})
  sky:T.Mesh
  actors:Actor[]=[]
  items=new Map<string,T.Object3D[]>()
  fx=new Effects(this.scene)
  gun:Viewmodel
  constructor(readonly infected:GLTF,weapons:GLTF,readonly supplies:GLTF,city:GLTF[]){
    const {scene,camera,renderer}=this
    this.gun=new Viewmodel(weapons)
    camera.add(this.gun.root)
    document.body.append(renderer.domElement)
    scene.add(camera)
    buildCity(scene,city)
    this.sky=lightCity(scene,renderer)
    const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
    addEventListener('resize',resize);resize()
  }
  draw(g:Game,dt:number,menu=false){
    const p=g.player
    this.camera.position.set(p.x,p.eye,p.z)
    this.sky.position.copy(this.camera.position)
    this.camera.rotation.set(p.pitch,p.yaw,0,'YXZ')
    this.camera.fov=68-g.guns.aim*(g.guns.slot===4?46:18)
    this.camera.updateProjectionMatrix()
    for(let i=0;i<g.enemies.length;i++){
      const e=g.enemies[i]
      if(!this.actors[i]){
        const actor=new Actor(this.infected)
        this.actors.push(actor);this.scene.add(actor.root)
      }
      this.actors[i].update(e,g.time,Math.hypot(p.x-e.x,p.z-e.z))
    }
    for(let i=g.enemies.length;i<this.actors.length;i++)this.actors[i].root.visible=false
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
    this.fx.step(g,dt)
    this.renderer.render(this.scene,this.camera)
  }
}
