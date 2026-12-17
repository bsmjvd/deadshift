import {Actor,loader,Viewmodel} from './models'
import {Effects} from './fx'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import {blocks} from '../sim/world'
import type {Game} from '../sim/game'
export class View {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(68,1,.03,160)
  renderer=new T.WebGLRenderer({antialias:true})
  actors:Actor[]=[]
  items=new Map<string,T.Object3D[]>()
  fx=new Effects(this.scene)
  gun:Viewmodel
  constructor(readonly infected:GLTF,weapons:GLTF,readonly supplies:GLTF){
    const {scene,camera,renderer}=this
    this.gun=new Viewmodel(weapons)
    camera.add(this.gun.root)
    document.body.append(renderer.domElement)
    scene.background=new T.Color(0xffc597)
    scene.fog=new T.FogExp2(0xffc597,.035)
    scene.add(camera,new T.HemisphereLight(0xfff3db,0x757e87,1.6))
    const sun=new T.DirectionalLight(0xffdfb0,2)
    sun.position.set(4,8,-3);scene.add(sun)
    const box=(o:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
      const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:c}))
      m.position.set(x,y,z);o.add(m)
    }
    box(scene,0,-.1,0,100,.2,100,0x454849)
    for(const b of blocks) box(scene,b.x,b.h/2,b.z,b.w,b.h,b.d,0x72635a)
    for(let z=-40;z<45;z+=6) box(scene,0,0,z,.14,.01,3,0xffc762)
    const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
    addEventListener('resize',resize);resize()
  }
  draw(g:Game,dt:number){
    const p=g.player
    this.camera.position.set(p.x,p.eye,p.z)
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
    this.fx.step(g,dt)
    this.renderer.render(this.scene,this.camera)
  }
}
