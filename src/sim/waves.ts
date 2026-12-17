import {Enemy,type Kind} from './enemy'
import type {Point} from './world'

export const difficulties=[
  {name:'Recruit',hp:.76,speed:.84,damage:.6},
  {name:'Survivor',hp:1,speed:1,damage:1},
  {name:'Nightmare',hp:1.25,speed:1.14,damage:1.28},
]
const types:Kind[]=['Walker','Runner','Tank','Spitter','Boss']
export const waves=[
  [6],[7,2],[8,4],[8,4,1],[9,5,1,2],[10,6,2,2],[11,8,3,2],[12,9,3,3],[13,10,4,4],[10,9,3,4,1]
].map((counts,i)=>{
  const queue:Kind[]=[]
  for(let n=0;n<counts[0];n++)counts.forEach((c,k)=>{if(n<c)queue.push(types[k])})
  return {queue,delay:1.55-i*.102,hp:1+i*.044,speed:1+i*.024,damage:1+i*.035,reward:90+i*25}
})
export const entries=[[0,-20],[-3,-27],[3,-36],[-25,0],[24,2],[2,32],[-24,-23],[24,-24],[-24,24],[24,24],[0,-40],[-41,1],[39,-2]]
export class Director {
  wave=1
  completed=0
  wait=0
  index=1
  serial=1
  next=2.3
  constructor(public difficulty=1){}
  get current(){return waves[this.wave-1]}
  get mode(){return difficulties[this.difficulty]}
  get pending(){return this.current.queue.length-this.index}
  get won(){return this.completed===waves.length}
  spawn(x:number,z:number,kind:Kind){
    return new Enemy(x,z,++this.serial,kind,this.mode.hp*this.current.hp)
  }
  update(dt:number,player:Point,enemies:Enemy[]){
    if(this.won)return 0
    if(this.wait>0){
      this.wait=Math.max(0,this.wait-dt)
      if(!this.wait){this.wave++;this.index=0;this.next=0}
      return 0
    }
    if(!this.pending){
      if(!enemies.length){
        this.completed++
        if(!this.won)this.wait=14
        return this.current.reward
      }
      return 0
    }
    this.next-=dt
    if(this.next<=0){
      const kind=this.current.queue[this.index]
      let i=this.wave===1?this.index-1:(this.serial*7+this.wave)%entries.length
      if(kind==='Boss')i=0
      for(let tries=0;tries<entries.length;tries++,i=(i+1)%entries.length){
        const [x,z]=entries[i]
        if(Math.hypot(player.x-x,player.z-z)<10||enemies.some(e=>Math.hypot(e.x-x,e.z-z)<2))continue
        enemies.push(this.spawn(x,z,kind))
        this.index++;this.next=this.current.delay
        break
      }
    }
    return 0
  }
}
