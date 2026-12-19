import {Navigation} from './navigation'
import {wallDistance} from './world'
import {entries} from './waves'
import type {Game} from './game'
import type {Enemy} from './enemy'

export const CORPSE_TIME=3

export class Horde {
  nav=new Navigation()
  noise={x:0,z:0,t:-1}
  spit(g:Game,e:Enemy,offset:number){
    const a=e.yaw+offset
    g.items.push({type:'Acid',x:e.x,z:e.z,y:1.35,dx:Math.sin(a)*8,dz:Math.cos(a)*8,life:3,amount:e.model==='Boss'?23:e.spec.damage})
  }
  step(g:Game,dt:number){
    const p=g.player,dir=g.director
    this.nav.update(p,g.enemies,g.time)
    for(let i=g.enemies.length-1;i>=0;i--){
      const e=g.enemies[i],s=e.spec,boss=e.model==='Boss'
      if(e.health<=0){
        e.dead+=dt;e.clip=e.id%2?'death1':'death2'
        // Corpses finish their fall (about 2 s), rest on the ground, then sink away (models.ts) and are removed.
        if(e.dead>CORPSE_TIME)g.enemies.splice(i,1)
        continue
      }
      const dx=p.x-e.x,dz=p.z-e.z,d=Math.hypot(dx,dz),now=g.time
      e.age+=dt;e.hit-=dt
      if(!e.attackAt&&now>=e.nextThink){
        e.nextThink=now+(d<6?.055:d<16?.15:.38)+.025*(e.id%3)
        e.visible=wallDistance(e,{x:dx,z:dz})>=1
        if((e.visible&&d<s.vision)||e.health<e.max)e.alert=true
        // Unalerted infected walk to gunfire within earshot. Newcomers roam 5 s, then catch where the player is
        // (again after 20 s without a lead), so far entrances still converge. Reaching the spot unseen resumes roaming.
        const n=this.noise,heard=now-n.t<.5&&Math.hypot(n.x-e.x,n.z-e.z)<s.hearing
        if(e.alert)e.state='chase'
        else if(heard||e.age>=e.scent){e.goal=heard?n:{x:p.x,z:p.z};e.state='investigate';e.scent=e.age+20}
        else if(e.goal&&Math.hypot(e.goal.x-e.x,e.goal.z-e.z)<2){e.goal=null;e.state='roam'}
        if(now>e.voice&&d<20&&e.alert){
          g.sound('growl',-(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))/(d||1),d)
          e.voice=now+4+e.id%5
        }
      }
      e.yaw=Math.atan2(dx,dz)
      if(boss&&!e.enraged&&e.health<e.max*.5){
        // Second phase: one roar and three runners from the far entrances.
        e.enraged=true
        g.sound('roar',-(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))/(d||1))
        g.message='The brute calls the horde';g.messageUntil=now+2.5
        for(const [x,z] of entries.filter(([x,z])=>Math.hypot(p.x-x,p.z-z)>=10).slice(0,3)){
          const r=dir.spawn(x,z,'Runner');r.alert=true;g.enemies.push(r)
        }
      }
      if(e.hit>0&&!boss){
        e.state='stagger';e.clip=e.flinch;e.attackAt=0;continue
      }
      if(e.attackAt){
        if(now>=e.attackAt){
          if(wallDistance(e,{x:dx,z:dz})>=1){
            if(e.model==='Spitter')this.spit(g,e,0)
            else if(boss&&e.state==='barrage'){
              for(let j=-2;j<=2;j++)this.spit(g,e,j*.17)
              g.sound('volley',-(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))/(d||1),d)
            }else if(d<s.range+.34&&p.y<.87)g.hurt(s.damage)
          }
          e.attackAt=0;e.state='recover';e.cooldown=now+s.delay
        }
        continue
      }
      if(e.cooldown>now+s.delay-.43){e.clip='idle';continue}
      const barrage=boss&&now>e.special&&d<22
      if(e.visible&&(d<s.range||barrage)&&now>=e.cooldown){
        if(barrage)e.special=now+5
        e.state=barrage?'barrage':'attack'
        e.clip=++e.attacks%2?'attack1':'attack2'
        e.attackAt=now+(boss?.52:.32)
        g.sound('bite',0,d)
        continue
      }
      if(e.visible&&d<Math.min(s.range,6)){e.clip='idle';continue}
      const goal=e.alert?p:e.goal
      if(!goal&&e.age<.5){e.clip='idle';continue}
      const frenzy=boss&&e.health<e.max*.5
      const speed=s.speed*dir.mode.speed*dir.current.speed*(goal?frenzy?1.68:1:.47)
      e.clip=frenzy?'run':s.walk
      this.nav.chase(e,goal??{x:e.x+Math.sin(e.id),z:e.z+Math.cos(e.id)},speed*dt,goal??p)
    }
  }
}
