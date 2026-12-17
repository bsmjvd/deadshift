import * as T from 'three'
import {blocks} from '../sim/world'
import type {Game} from '../sim/game'
export class View {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(68,1,.03,160)
  renderer=new T.WebGLRenderer({antialias:true})
  zombie=new T.Group()
  gun=new T.Group()
  constructor(){
    const {scene,camera,renderer,gun,zombie}=this
    document.body.append(renderer.domElement)
    scene.background=new T.Color(0xffc597)
    scene.fog=new T.FogExp2(0xffc597,.035)
    scene.add(camera,zombie,new T.HemisphereLight(0xfff3db,0x757e87,1.6))
    const sun=new T.DirectionalLight(0xffdfb0,2)
    sun.position.set(4,8,-3);scene.add(sun)
    const box=(o:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
      const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:c}))
      m.position.set(x,y,z);o.add(m)
    }
    box(scene,0,-.1,0,100,.2,100,0x454849)
    for(const b of blocks) box(scene,b.x,b.h/2,b.z,b.w,b.h,b.d,0x72635a)
    for(let z=-40;z<45;z+=6) box(scene,0,0,z,.14,.01,3,0xffc762)
    box(zombie,0,1.1,0,.62,.74,.4,0x723935)
    box(zombie,0,1.65,0,.39,.4,.36,0x829366)
    for(const s of [-1,1]){
      box(zombie,.16*s,.4,0,.26,.8,.3,0x233039)
      box(zombie,.35*s,1.3,.26,.18,.2,.74,0x849568)
    }
    camera.add(gun)
    box(gun,.19,-.19,-.39,.09,.11,.34,0x232527)
    box(gun,.19,-.28,-.26,.08,.2,.09,0x111315)
    const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)}
    addEventListener('resize',resize);resize()
  }
  draw(g:Game){
    const p=g.player, e=g.enemy
    this.camera.position.set(p.x,p.eye,p.z)
    this.camera.rotation.set(p.pitch,p.yaw,0,'YXZ')
    this.zombie.position.set(e.x,0,e.z)
    this.zombie.rotation.y=Math.atan2(p.x-e.x,p.z-e.z)
    this.zombie.visible=e.health>0
    this.gun.position.z=g.flash*.4
    this.renderer.render(this.scene,this.camera)
  }
}
