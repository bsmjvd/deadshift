// burst is rounds per trigger pull. auto keeps pulling while the trigger is held.
export const weapons = [
  {id:'pistol', name:'K9 Pistol', damage:42,rpm:345,mag:14,reload:1.35,kick:.029,range:50,spread:.007,reserve:112,head:2.5,auto:false,burst:1,pellets:1,sight:.091,muzzle:.194},
  {id:'shotgun',name:'M12 Pump',damage:23,rpm:77,mag:7,reload:2.3,kick:.092,range:26,spread:.083,reserve:49,head:1.6,auto:false,burst:1,pellets:9,sight:.097,muzzle:.745},
  {id:'rifle',name:'AR-6 Carbine',damage:34,rpm:620,mag:30,reload:1.85,kick:.024,range:72,spread:.016,reserve:210,head:2.4,auto:true,burst:1,pellets:1,sight:.12,muzzle:.605},
  {id:'smg',name:'Viper SMG',damage:24,rpm:870,mag:36,reload:1.6,kick:.016,range:38,spread:.024,reserve:252,head:2,auto:true,burst:1,pellets:1,sight:.119,muzzle:.3},
  {id:'sniper',name:'R90 Marksman',damage:155,rpm:58,mag:6,reload:2.55,kick:.105,range:130,spread:.003,reserve:48,head:3,auto:false,burst:1,pellets:1,sight:.111,muzzle:.85},
  {id:'revolver',name:'Bulldog .44',damage:78,rpm:150,mag:6,reload:2.4,kick:.072,range:60,spread:.005,reserve:54,head:3.4,auto:false,burst:1,pellets:1,sight:.1,muzzle:.279},
  {id:'burst',name:'TR-3 Burst',damage:40,rpm:900,mag:30,reload:2.05,kick:.021,range:85,spread:.009,reserve:210,head:2.6,auto:false,burst:3,pellets:1,sight:.143,muzzle:.415},
  {id:'lmg',name:'Hammer LMG',damage:31,rpm:720,mag:100,reload:4.2,kick:.036,range:70,spread:.028,reserve:300,head:2,auto:true,burst:1,pellets:1,sight:.15,muzzle:.8},
]
export class Arsenal {
  slot=0
  ammo=weapons.map(w=>w.mag)
  reserve=weapons.map(w=>w.reserve)
  levels=weapons.map(()=>0)
  cooldown=0
  reload=0
  swap=0
  kick=0
  aim=0
  queued=0
  get current(){return weapons[this.slot]}
  select(index:number){
    if(!weapons[index]||index===this.slot)return
    this.slot=index
    this.reload=this.aim=this.kick=this.queued=0
    this.swap=.29
    if(this.cooldown<0)this.cooldown=0
  }
  refill(){
    if(this.reload||!this.reserve[this.slot]||this.ammo[this.slot]===this.current.mag)return false
    this.reload=this.current.reload
    if(this.cooldown<0)this.cooldown=0
    return true
  }
  tick(dt:number,aiming:boolean,continuous=false){
    this.cooldown-=dt
    if(!continuous&&this.cooldown<0)this.cooldown=0
    this.swap=Math.max(0,this.swap-dt)
    this.kick*=Math.exp(-dt*15)
    this.aim+=((aiming&&!this.reload&&!this.swap?1:0)-this.aim)*Math.min(1,dt*17)
    if(this.reload){
      this.reload=Math.max(0,this.reload-dt)
      if(!this.reload){
        const i=this.slot,n=Math.min(this.reserve[i],this.current.mag-this.ammo[i])
        this.ammo[i]+=n;this.reserve[i]-=n
      }
    }
  }
}
