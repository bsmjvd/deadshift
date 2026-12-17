import type {Game} from './game'
import {wallDistance} from './world'
import {weapons} from './weapons'
export type Item={x:number,z:number,y:number,dx:number,dz:number,type:'Medkit'|'Ammo'|'Armor'|'Acid',life:number,amount:number}
export function drop(type:Item['type'],x:number,z:number):Item{
  return {type,x,z,y:.44,dx:0,dz:0,life:90,amount:0}
}
export function collect(g:Game,dt:number){
  const p=g.player,a=g.guns
  for(let i=g.items.length-1;i>=0;i--){
    const item=g.items[i]
    item.life-=dt
    if(item.type==='Acid'){
      if(wallDistance(item,{x:item.dx,z:item.dz})<=dt)item.life=0
      item.x+=dt*item.dx;item.z+=dt*item.dz
    }
    if(item.life>0&&Math.hypot(p.x-item.x,p.z-item.z)<(item.type==='Acid'?.6:1.55)){
      switch(item.type){
        case 'Acid': if(p.eye>=1.25)g.hurt(item.amount);break
        case 'Medkit':if(p.health===100)continue;p.health=Math.min(100,p.health+38);break
        case 'Armor':if(p.armor===100)continue;p.armor=Math.min(100,p.armor+40);break
        case 'Ammo':weapons.forEach((w,i)=>a.reserve[i]=Math.min(w.reserve,a.reserve[i]+2*w.mag));break
      }
      if(item.type!=='Acid'){g.sound('switch');g.message=item.type+' collected';g.messageUntil=g.time+1.3}
    }else if(item.life>0)continue
    g.items.splice(i,1)
  }
}
