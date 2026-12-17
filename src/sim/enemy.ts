export class Enemy {
  health=100
  cooldown=0
  hit=0
  dead=0
  yaw=0
  scale=1
  model='Walker'
  clip='walk'
  constructor(public x:number,public z:number,public id:number){}
}
