import type {Point} from './world'
// hit: head sphere (centre height y, radius r) and torso cylinder (top, radius) at scale 1, calibrated to the
// Quaternius rigs by tools/blender/quaternius_infected.py (skull centre, head reach, shoulder line, torso reach).
export const species={
  Walker:{hp:87,speed:1.57,damage:17,range:1.43,delay:1.26,vision:22,hearing:38,bounty:35,scale:1,walk:'walk',hit:{y:1.5,r:.3,top:1.16,girth:.31}},
  Runner:{hp:102,speed:3.85,damage:12,range:1.34,delay:.91,vision:28,hearing:49,bounty:50,scale:.96,walk:'run',hit:{y:1.55,r:.26,top:1.2,girth:.26}},
  Tank:{hp:365,speed:1.23,damage:32,range:1.92,delay:1.8,vision:24,hearing:40,bounty:100,scale:1.23,walk:'walk',hit:{y:1.62,r:.27,top:1.43,girth:.44}},
  Spitter:{hp:145,speed:2.04,damage:16,range:15,delay:2.65,vision:32,hearing:50,bounty:70,scale:1.05,walk:'walk',hit:{y:1.62,r:.21,top:1.43,girth:.31}},
  Boss:{hp:2300,speed:2.18,damage:39,range:2.35,delay:1.6,vision:80,hearing:120,bounty:0,scale:1.65,walk:'walk',hit:{y:1.64,r:.28,top:1.41,girth:.28}}
}
export type Kind=keyof typeof species
export class Enemy {
  cooldown=0
  hit=0
  flinch='hit_front'
  stunned=-9
  struck=-1
  blow=0
  goal:Point|null=null
  scent=5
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
  // Rendered head centre; hit overrides the species head radius and torso top (scale 1) for rigs that differ.
  pose?: {t:number, x:number, y:number, z:number, hit?:{r:number, top:number}}
  get spec(){return species[this.model]}
  get scale(){return this.spec.scale}
  health:number
  max:number
  constructor(public x:number,public z:number,public id:number,public model:Kind='Walker',factor=1){
    this.health=this.max=Math.round(this.spec.hp*factor)
  }
  // Light hits flinch; heavy blows stagger, and the pellets of one shot add up. Stuns start at least 0.8 s apart
  // and never break a wind-up past halfway, so sustained fire cannot pin a target. Tanks only flinch, at heavy blows.
  stun(amount:number,now:number){
    this.blow=(now===this.struck?this.blow:0)+amount;this.struck=now
    const heavy=this.blow>=75&&this.model!=='Tank'
    if(this.model==='Boss'||this.model==='Tank'&&this.blow<75||now>this.stunned&&now<this.stunned+.8||this.attackAt&&this.attackAt-now<.16)return
    this.stunned=now;this.hit=heavy?.6:.2;this.flinch=heavy?'stagger':'hit_front'
  }
}
