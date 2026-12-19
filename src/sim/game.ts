import {Player} from './player'
import {Horde} from './ai'
import {Director} from './waves'
import {collect,drop,type Item} from './items'
import {wallDistance} from './world'
import {rayEnemy} from './hitboxes'
import {Arsenal,weapons,knife,type Strike} from './weapons'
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
  pending=false  // a shot asked for during a tube reload, fired once the gun is back up
  aiming=false
  assist=0
  get won(){return this.director.won}
  // Aim assist bends the shot toward the nearest head or chest inside a small cone. Level 0 is off.
  private aimed(){
    const p=this.player,range=this.guns.current.range,level=this.assist
    let yaw=p.yaw,pitch=p.pitch
    if(!level)return {yaw,pitch}
    const pull=[0,.7,.85,1][level]
    let best=[0,.03,.055,.085][level]
    for(const e of this.enemies){
      if(e.health<=0)continue
      const dx=e.x-p.x,dz=e.z-p.z,d=Math.hypot(dx,dz)
      if(d<.5||d>range)continue
      let dyaw=Math.atan2(-dx,-dz)-p.yaw
      dyaw-=Math.round(dyaw/(2*Math.PI))*2*Math.PI
      for(let k=0;k<2;k++){
        const h=k?e.spec.hit.top*e.scale*.8:e.spec.hit.y*e.scale
        const dpitch=Math.atan2(h-p.eye,d)-p.pitch,miss=Math.hypot(dyaw,dpitch)
        if(miss<best){best=miss;yaw=p.yaw+dyaw*pull;pitch=p.pitch+dpitch*pull}
      }
    }
    return {yaw,pitch}
  }
  select(slot:number){
    const a=this.guns
    if((slot!==a.slot||a.knife)&&this.owned[slot]){a.select(slot);this.pending=false;this.sound('switch')}
  }
  // Knife key: draw the knife, or put it away and return to the gun.
  knife(){const on=!this.guns.knife;this.guns.holster(on);this.sound(on?'draw':'switch')}
  inspect(){
    const a=this.guns
    if(!a.reload&&!a.swap&&!a.inspect&&a.cooldown<=1e-9){
      a.inspect=a.knife?knife.inspect:1.8
      if(a.knife)this.sound('spin')
    }
  }
  reload(){if(this.guns.refill()){this.guns.inspect=0;this.sound('reload')}}
  // Kill bookkeeping shared by bullets and the knife.
  private wound(target:Enemy,damage:number,head:boolean,t:number){
    target.health-=damage;target.stun(damage,this.time)
    this.hit=.16;this.head=head
    if(target.health<=0){
      this.kills++;this.cash+=target.spec.bounty
      this.byType[target.model]++
      if(this.kills%3===0)this.items.push(drop(this.kills%9===0?'Medkit':this.kills%6===0?'Armor':'Ammo',target.x,target.z))
      this.sound('death',0,t)
    }
  }
  // Knife slash (left click) or stab (right click): short rays fanned across the strike's arc; the nearest
  // enemy they meet takes one hit. Swings are silent; a hit makes enough noise to turn heads nearby.
  melee(kind:'slash'|'stab'){
    const a=this.guns,p=this.player
    if(!a.knife||a.swap||a.cooldown>1e-9)return false
    const s:Strike=knife[kind]
    a.cooldown=s.cooldown;a.inspect=0;a.swing=kind;a.swingAt=this.time
    const slope=Math.tan(p.pitch)
    let target:Enemy|undefined,head=false,best=Infinity,hx=0,hz=0
    for(let i=0;i<s.rays;i++){
      const yaw=p.yaw+(s.rays>1?(i/(s.rays-1)-.5)*s.arc:0)
      const dx=-Math.sin(yaw),dz=-Math.cos(yaw)
      const reach=Math.min(s.reach*Math.cos(p.pitch),wallDistance(p,{x:dx,z:dz},p.eye,slope))
      for(const e of this.enemies){
        if(e.health<=0)continue
        const hit=rayEnemy(e,p.x,p.eye,p.z,dx,dz,slope,reach,this.time)
        if(hit&&hit.t<best){best=hit.t;target=e;head=hit.head;hx=dx;hz=dz}
      }
    }
    this.sound(kind)
    if(!target)return false
    this.wound(target,s.damage*(head?s.head:1),head,best)
    this.impacts.push({x:p.x+hx*best,y:p.eye+best*slope,z:p.z+hz*best,blood:true,head})
    this.horde.noise={x:p.x,z:p.z,t:this.time}
    this.sound('stabhit')
    return true
  }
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
    if(target)this.wound(target,w.damage*(head?w.head:1)*(1+a.levels[a.slot]*.25),head,t)
    this.impacts.push({x:p.x+dir.x*t,y:p.eye+t*slope,z:p.z+dir.z*t,blood:!!target,head})
  }
  fire(){
    const a=this.guns
    if(a.knife){this.melee('slash');return}
    a.inspect=0
    // Tube reload: keep the shells already in, finish the one in hand and shoot once the gun is up.
    if(a.reload&&a.interrupt()){this.pending=true;return}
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
    const spread=w.spread*(1-a.aim*(w.pellets>1?.28:.92))*(p.moving?1.5:1),aim=this.aimed()
    for(let i=0;i<w.pellets;i++){
      const angle=i*2.4+this.shots,r=(w.pellets>1?Math.sqrt(i/w.pellets):Math.random())*spread
      this.trace(aim.yaw+r*Math.cos(angle),aim.pitch+r*Math.sin(angle))
    }
    a.kick+=w.kick*(1-.45*a.aim)
    p.pitch=Math.min(1.54,p.pitch+a.kick*.4)
    this.sound(w.id);this.sound('shell')
    if(this.hit>.14)this.sound(this.head?'head':'hit')
  }
  step(keys:Set<string>,dt:number){
    this.time+=dt
    const p=this.player,a=this.guns
    p.speed=a.knife?knife.speed:1
    p.step(keys,dt)
    p.pitch-=a.kick*(1-Math.exp(-15*dt))*.36
    const continuous=!a.knife&&!a.reload&&!a.swap&&(a.queued>0||(this.firing&&a.current.auto&&a.ammo[a.slot]>0))
    a.tick(dt,this.aiming,continuous)
    if(this.pending&&!a.reload){this.pending=false;this.fire()}
    this.damage=Math.max(0,this.damage-dt);this.hit=Math.max(0,this.hit-dt)
    if(a.queued&&a.cooldown<=1e-9){if(a.ammo[a.slot]&&!a.reload)this.shoot();else{a.queued=0;if(a.cooldown<0)a.cooldown=0}}
    if(a.knife){/* the knife swings once per click */}
    else if(this.firing&&a.current.auto)this.fire()
    // Auto reload once the magazine is empty and the last shot has cycled; refill() declines with no reserve.
    else if(!a.ammo[a.slot]&&!a.reload&&!a.swap&&!a.queued&&a.cooldown<=1e-9)this.reload()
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
