import type {Game} from './game'
import {wallDistance} from './world'
import {weapons} from './weapons'
export type Item={x:number,z:number,y:number,dx:number,dz:number,type:'Medkit'|'Ammo'|'Armor'|'Acid',life:number,amount:number}
export function drop(type:Item['type'],x:number,z:number):Item{
  return {type,x,z,y:.44,dx:0,dz:0,life:90,amount:0}
}
export function collect(g:Game,dt:number){
  const p=g.player,a=g.guns
  // Advance every item once; resolve all acid damage before any beneficial pickup so death wins the tick.
  for(let i=g.items.length-1;i>=0;i--){
    const item=g.items[i]
    item.life-=dt
    if(item.type==='Acid'){
      if(wallDistance(item,{x:item.dx,z:item.dz})<=dt)item.life=0
      item.x+=dt*item.dx;item.z+=dt*item.dz
      if(item.life>0&&Math.hypot(p.x-item.x,p.z-item.z)<.6){
        if(p.eye>=1.25)g.hurt(item.amount)
        g.items.splice(i,1)
        continue
      }
    }
    if(item.life<=0)g.items.splice(i,1)
  }
  if(p.health<=0)return
  for(let i=g.items.length-1;i>=0;i--){
    const item=g.items[i]
    if(item.type==='Acid'||Math.hypot(p.x-item.x,p.z-item.z)>=1.55)continue
    switch(item.type){
      case 'Medkit':if(p.health===100)continue;p.health=Math.min(100,p.health+38);break
      case 'Armor':if(p.armor===100)continue;p.armor=Math.min(100,p.armor+40);break
      case 'Ammo':{
        if(!weapons.some((w,j)=>g.owned[j]&&a.reserve[j]<w.reserve))continue
        weapons.forEach((w,j)=>{if(g.owned[j])a.reserve[j]=Math.min(w.reserve,a.reserve[j]+2*w.mag)})
        break
      }
    }
    g.sound('switch');g.message=item.type+' collected';g.messageUntil=g.time+1.3
    g.items.splice(i,1)
  }
}
