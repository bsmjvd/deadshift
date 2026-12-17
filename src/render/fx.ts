import * as T from 'three'
import type {Game} from '../sim/game'
export class Effects {
  geometry=new T.IcosahedronGeometry(.017)
  materials=[0x851010,0xffc762,0xb99143].map(color=>new T.MeshBasicMaterial({color}))
  pool=Array.from({length:120},()=>({mesh:new T.Mesh(this.geometry,this.materials[0]),v:new T.Vector3(),life:0}))
  cursor=0
  shots=0
  constructor(scene:T.Scene){
    for(const item of this.pool){scene.add(item.mesh);item.mesh.visible=false}
  }
  emit(x:number,y:number,z:number,type:number){
    const q=this.pool[this.cursor++%this.pool.length]
    q.life=type===2?.8:.25+Math.random()*.25
    q.mesh.material=this.materials[type]
    q.mesh.position.set(x,y,z)
    q.v.set(Math.random()*4-2,Math.random()*3,Math.random()*4-2)
    q.mesh.scale.set(1,type===2?2:1,1)
    if(type===2)q.v.y=1.4
  }
  step(g:Game,dt:number){
    for(const i of g.impacts)for(let j=0;j<7;j++)this.emit(i.x,i.y,i.z,i.blood?0:1)
    g.impacts.length=0
    if(g.shots!==this.shots&&g.shots){
      const p=g.player,c=Math.cos(p.yaw),s=Math.sin(p.yaw)
      this.emit(p.x+c*.17-s*.43,p.eye-.12,p.z-c*.43-s*.17,2)
      this.pool[(this.cursor-1)%this.pool.length].v.set(c*1.7,1.3,-s*1.7)
    }
    this.shots=g.shots
    for(const q of this.pool){
      q.mesh.visible=(q.life-=dt)>0
      if(!q.mesh.visible)continue
      q.v.y-=12*dt;q.mesh.position.addScaledVector(q.v,dt);q.mesh.rotation.x+=dt*18
    }
  }
}
