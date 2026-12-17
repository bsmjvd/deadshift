export const species={
  Walker:{hp:87,speed:1.57,damage:17,range:1.43,delay:1.26,vision:22,hearing:38,bounty:35,scale:1,walk:'walk'},
  Runner:{hp:102,speed:3.85,damage:12,range:1.34,delay:.91,vision:28,hearing:49,bounty:50,scale:.96,walk:'run'},
  Tank:{hp:365,speed:1.23,damage:32,range:1.92,delay:1.8,vision:24,hearing:40,bounty:100,scale:1.23,walk:'walk'},
  Spitter:{hp:145,speed:2.04,damage:16,range:15,delay:2.65,vision:32,hearing:50,bounty:70,scale:1.05,walk:'walk'},
  Boss:{hp:2300,speed:2.18,damage:39,range:2.35,delay:1.6,vision:80,hearing:120,bounty:1500,scale:1.65,walk:'walk'}
}
export type Kind=keyof typeof species
export class Enemy {
  cooldown=0
  hit=0
  dead=0
  yaw=0
  clip='idle'
  nextThink=0
  visible=false
  state='roam'
  alert=false
  attackAt=0
  attacks=0
  special=4
  enraged=false
  voice=0
  age=0
  get spec(){return species[this.model]}
  get scale(){return this.spec.scale}
  health:number
  max:number
  constructor(public x:number,public z:number,public id:number,public model:Kind='Walker',factor=1){
    this.health=this.max=Math.round(this.spec.hp*factor)
  }
}
