import {Player} from './player'
import {Horde} from './ai'
import {Director} from './waves'
import {collect,drop,type Item} from './items'
import {wallDistance} from './world'
import {rayEnemy} from './hitboxes'
import {Arsenal,weapons} from './weapons'
import {Enemy,type Kind} from './enemy'

export type Impact={x:number,y:number,z:number,blood:boolean,head?:boolean}
export class Game {
  player=new Player()
  guns=new Arsenal()
  director:Director
  horde=new Horde()
  cash=0
  message=''
  messageUntil=0
  items:Item[]=[drop('Armor',-2,1),drop('Ammo',3,-8),drop('Medkit',10,1)]
  enemies:Enemy[]
  byType:Record<Kind,number>={Walker:0,Runner:0,Tank:0,Spitter:0,Boss:0}
  used=new Set<string>()
  owned=weapons.map((_,i)=>!i)
  constructor(difficulty=1){
    this.director=new Director(difficulty)
    this.enemies=[new Enemy(0,-4,1,'Walker',this.director.mode.hp)]
  }
  hurt(amount:number){
    this.player.hurt(Math.round(amount*this.director.mode.damage*this.director.current.damage))
    this.damage=.49;this.sound('hurt')
  }
  get remaining(){return this.director.pending+this.enemies.filter(e=>e.health>0).length}
  impacts:Impact[]=[]
  sound=(name:string,pan=0,distance=0)=>{}
  time=0
  hit=0
  head=false
  damage=0
  shots=0
  kills=0
  nextStep=0
  announced=0
  firing=false
  aiming=false
  get won(){return this.director.won}
  select(slot:number){
    if(slot!==this.guns.slot&&this.owned[slot]){this.guns.select(slot);this.sound('switch')}
  }
  reload(){if(this.guns.refill())this.sound('reload')}
  private trace(yaw:number,pitch:number){
    const p=this.player,a=this.guns,w=a.current
    const dir={x:-Math.sin(yaw),z:-Math.cos(yaw)}
    const slope=Math.tan(pitch)
    let t=Math.min(wallDistance(p,dir,p.eye,slope),w.range*Math.cos(pitch),slope<0?-p.eye/slope:Infinity)
    let target:Enemy|undefined,head=false
    for(const e of this.enemies){
      if(e.health<=0)continue
      const hit=rayEnemy(e,p.x,p.eye,p.z,dir.x,dir.z,slope,t,this.time)
      if(hit){target=e;head=hit.head;t=hit.t}
    }
    if(target){
      const damage=w.damage*(head?w.head:1)*(1+a.levels[a.slot]*.25)
      target.health-=damage;target.stun(damage,this.time)
      this.hit=.16;this.head=head
      if(target.health<=0){
        this.kills++;this.cash+=target.spec.bounty
        this.byType[target.model]++
        if(this.kills%3===0)this.items.push(drop(this.kills%9===0?'Medkit':this.kills%6===0?'Armor':'Ammo',target.x,target.z))
        this.sound('death',0,t)
      }
    }
    this.impacts.push({x:p.x+dir.x*t,y:p.eye+t*slope,z:p.z+dir.z*t,blood:!!target,head})
  }
  fire(){
    const a=this.guns
    if(a.cooldown>1e-9||a.swap||a.reload||a.queued)return
    if(!a.ammo[a.slot]){
      a.cooldown=.28;this.sound('empty');this.reload();return
    }
    a.queued=a.current.burst
    this.shoot()
  }
  // One round of a trigger pull. The last round of a burst holds the trigger for one cycle per round.
  private shoot(){
    const p=this.player,a=this.guns,w=a.current
    a.ammo[a.slot]--;this.shots++;this.horde.noise={x:p.x,z:p.z,t:this.time};this.used.add(w.name)
    const interval=60/w.rpm,q=--a.queued
    if(q)a.cooldown+=interval
    else if(w.burst>1)a.cooldown=interval*w.burst
    else a.cooldown+=interval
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
    const continuous=!a.reload&&!a.swap&&(a.queued>0||(this.firing&&a.current.auto&&a.ammo[a.slot]>0))
    a.tick(dt,this.aiming,continuous)
    this.damage=Math.max(0,this.damage-dt);this.hit=Math.max(0,this.hit-dt)
    if(a.queued&&a.cooldown<=1e-9){if(a.ammo[a.slot]&&!a.reload)this.shoot();else{a.queued=0;if(a.cooldown<0)a.cooldown=0}}
    if(this.firing&&a.current.auto)this.fire()
    if(p.moving&&!p.y&&this.time>this.nextStep){
      this.sound(p.sprinting?'run':'foot');this.nextStep=this.time+(p.sprinting?.28:.41)
    }
    this.horde.step(this,dt)
    collect(this,dt)
    const d=this.director,{completed}=d,count=this.enemies.length
    if(p.health>0){
      this.cash+=d.update(dt,p,this.enemies)
      if(d.completed>completed)this.sound('clear')
      if(d.wave>this.announced){this.announced=d.wave;this.sound('wave')}
    }
    const boss=this.enemies[count]
    if(boss?.model==='Boss'){
      const dx=p.x-boss.x,dz=p.z-boss.z
      this.sound('roar',-(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))/(Math.hypot(dx,dz)||1))
    }
  }
}
