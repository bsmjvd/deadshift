import {Player} from './player'
import {move,wallDistance} from './world'
import {Arsenal} from './weapons'
import {Enemy} from './enemy'

export type Impact={x:number,y:number,z:number,blood:boolean}
export class Game {
  player=new Player()
  guns=new Arsenal()
  enemies=[new Enemy(0,-4,1)]
  impacts:Impact[]=[]
  sound=(name:string,pan=0,distance=0)=>{}
  time=0
  hit=0
  head=false
  damage=0
  shots=0
  kills=0
  nextStep=0
  firing=false
  aiming=false
  get won(){return this.enemies.length===0}
  select(slot:number){
    if(slot!==this.guns.slot){this.guns.select(slot);this.sound('switch')}
  }
  reload(){if(this.guns.refill())this.sound('reload')}
  private trace(yaw:number,pitch:number){
    const p=this.player,a=this.guns,w=a.current
    const dir={x:-Math.sin(yaw),z:-Math.cos(yaw)}
    const slope=Math.tan(pitch)
    let t=Math.min(wallDistance(p,dir),w.range*Math.cos(pitch),slope<0?-p.eye/slope:Infinity)
    let target:Enemy|undefined,head=false
    for(const e of this.enemies){
      if(e.health<=0)continue
      const dx=e.x-p.x,dz=e.z-p.z
      const along=dir.x*dx+dir.z*dz,height=(p.eye+along*slope)/e.scale
      if(along<=0||along>t||height<0||height>1.89)continue
      const high=height>1.45
      if(Math.abs(dir.z*dx-dir.x*dz)>(high?.185:.345)*e.scale)continue
      target=e;head=high;t=along
    }
    if(target){
      target.health-=w.damage*(head?w.head:1)*(1+a.levels[a.slot]*.25)
      target.hit=.2
      this.hit=.16;this.head=head
      if(target.health<=0){
        this.kills++
        this.sound('death',0,t)
      }
    }
    this.impacts.push({x:p.x+dir.x*t,y:p.eye+t*slope,z:p.z+dir.z*t,blood:!!target})
  }
  fire(){
    const p=this.player,a=this.guns,w=a.current
    if(a.cooldown||a.swap||a.reload)return
    if(!a.ammo[a.slot]){
      a.cooldown=.28;this.sound('empty');this.reload();return
    }
    a.ammo[a.slot]--;this.shots++
    a.cooldown=60/w.rpm
    const spread=w.spread*(1-a.aim*(w.pellets>1?.28:.92))*(p.moving?1.5:1)
    for(let i=0;i<w.pellets;i++){
      const angle=i*2.4+this.shots,r=(w.pellets>1?Math.sqrt(i/w.pellets):Math.random())*spread
      this.trace(p.yaw+r*Math.cos(angle),p.pitch+r*Math.sin(angle))
    }
    a.kick+=w.kick*(1-.45*a.aim)
    p.pitch=Math.min(1.54,p.pitch+a.kick*.4)
    this.sound(w.id);this.sound('shell')
    if(this.hit>.14)this.sound(this.head?'head':'hit')
  }
  step(keys:Set<string>,dt:number){
    this.time+=dt
    const p=this.player,a=this.guns
    p.step(keys,dt)
    p.pitch-=a.kick*(1-Math.exp(-15*dt))*.36
    a.tick(dt,this.aiming)
    this.damage=Math.max(0,this.damage-dt);this.hit=Math.max(0,this.hit-dt)
    if(this.firing&&a.current.auto)this.fire()
    if(p.moving&&!p.y&&this.time>this.nextStep){
      this.sound('foot');this.nextStep=this.time+(p.sprinting?.28:.41)
    }
    for(const e of this.enemies){
      if(e.health<=0){
        e.dead+=dt;e.clip='death1'
        if(e.dead>1.65)this.enemies=[]
        continue
      }
      const dx=p.x-e.x,dz=p.z-e.z,d=Math.hypot(dx,dz)
      e.yaw=Math.atan2(dx,dz)
      e.cooldown-=dt;e.hit-=dt
      if(e.hit>0)e.clip='hit_front'
      else if(d>1.25){move(e,dx/d*dt*1.6,dz/d*dt*1.6,.35);e.clip='walk'}
      else if(e.cooldown<=0){p.hurt(25);e.cooldown=1;this.sound('hurt');this.damage=.4;e.clip='attack1'}
    }
  }
}
