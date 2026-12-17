import {Player} from './player'
import {move,wallDistance} from './world'

export class Game {
  player = new Player()
  enemy = {x:0,z:-4,health:100,cooldown:0}
  flash = 0
  fire(){
    const p=this.player,e=this.enemy
    if(this.flash>0 || e.health<=0) return
    this.flash=.21
    const dir={x:-Math.sin(p.yaw),z:-Math.cos(p.yaw)}
    const dx=e.x-p.x, dz=e.z-p.z
    const t=dir.x*dx+dir.z*dz, height=p.eye+t*Math.tan(p.pitch)
    if(t>0 && t<wallDistance(p,dir) && Math.abs(dir.z*dx-dir.x*dz)<.35 && height>0 && height<1.85)
      e.health-=50
  }
  step(keys:Set<string>,dt:number){
    this.player.step(keys,dt)
    this.flash=Math.max(0,this.flash-dt)
    const e=this.enemy,p=this.player
    if(e.health<=0) return
    const dx=p.x-e.x,dz=p.z-e.z,d=Math.hypot(dx,dz)
    e.cooldown-=dt
    if(d>1) move(e,dx/d*dt*2,dz/d*dt*2,.35)
    else if(e.cooldown<=0){p.hurt(25);e.cooldown=.85}
  }
}
