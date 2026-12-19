// burst is rounds per trigger pull. auto keeps pulling while the trigger is held.
export const weapons = [
  {id:'pistol', name:'K9 Pistol', damage:42,rpm:345,mag:14,reload:1.35,kick:.029,range:50,spread:.007,reserve:112,head:2.5,auto:false,burst:1,pellets:1,sight:.092,muzzle:.182},
  {id:'shotgun',name:'M12 Pump',damage:23,rpm:77,mag:7,reload:2.3,kick:.092,range:26,spread:.083,reserve:49,head:1.6,auto:false,burst:1,pellets:9,tube:{raise:.25,insert:.42,pump:.35,ready:.15},sight:.092,muzzle:.808},
  {id:'rifle',name:'AR-6 Carbine',damage:34,rpm:620,mag:30,reload:1.85,kick:.024,range:72,spread:.016,reserve:210,head:2.4,auto:true,burst:1,pellets:1,sight:.128,muzzle:.575},
  {id:'smg',name:'Viper SMG',damage:24,rpm:870,mag:36,reload:1.6,kick:.016,range:38,spread:.024,reserve:252,head:2,auto:true,burst:1,pellets:1,sight:.12,muzzle:.414},
  {id:'sniper',name:'R90 Marksman',damage:155,rpm:58,mag:6,reload:2.55,kick:.105,range:130,spread:.003,reserve:48,head:3,auto:false,burst:1,pellets:1,sight:.095,muzzle:.946},
  {id:'revolver',name:'Bulldog .44',damage:78,rpm:150,mag:6,reload:2.4,kick:.072,range:60,spread:.005,reserve:54,head:3.4,auto:false,burst:1,pellets:1,sight:.106,muzzle:.267},
  {id:'burst',name:'TR-3 Burst',damage:40,rpm:900,mag:30,reload:2.05,kick:.021,range:85,spread:.009,reserve:210,head:2.6,auto:false,burst:3,pellets:1,sight:.131,muzzle:.357},
  {id:'lmg',name:'Hammer LMG',damage:31,rpm:720,mag:100,reload:4.2,kick:.036,range:70,spread:.028,reserve:300,head:2,auto:true,burst:1,pellets:1,sight:.146,muzzle:.755},
]
// The always-owned melee knife (an original design). Slash sweeps 3 rays across a 50 degree arc.
export const knife={id:'knife',name:'Wraith Karambit',speed:1.08,inspect:2.2,
  slash:{damage:35,cooldown:.45,reach:1.9,arc:50*Math.PI/180,rays:3,head:1.5},
  stab:{damage:85,cooldown:1,reach:1.6,arc:0,rays:1,head:1.5}}
export type Strike=typeof knife.slash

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
  knife=false
  // Time left on the inspect animation (knife 2.2 s, guns 1.8 s); any action cancels it.
  inspect=0
  // Last melee swing for the viewmodel: 'slash' or 'stab' and the game time it started.
  swing=''
  swingAt=-9
  // Tube-fed reloads (the pump shotgun) load one shell at a time: 	otal is this reload's length,
  // shells how many it inserts, loaded how many are in so far, pump whether it ends with a pump.
  total=0
  shells=0
  loaded=0
  pump=false
  get current(){return weapons[this.slot]}
  // Knife in or out. Gun state (ammo, reload) is kept; a swap plays like a weapon switch.
  holster(on:boolean){
    if(on===this.knife)return
    this.knife=on
    this.reload=this.aim=this.kick=this.queued=this.inspect=0
    this.swap=.29
    if(this.cooldown<0)this.cooldown=0
  }
  select(index:number){
    if(!weapons[index])return
    if(this.knife){this.knife=false;this.swap=.29;this.inspect=0}
    if(index===this.slot)return
    this.slot=index
    this.reload=this.aim=this.kick=this.queued=0
    this.swap=.29
    if(this.cooldown<0)this.cooldown=0
  }
  refill(){
    if(this.knife||this.reload||!this.reserve[this.slot]||this.ammo[this.slot]===this.current.mag)return false
    const w=this.current,i=this.slot,tube=w.tube
    this.shells=this.loaded=0;this.pump=false
    if(tube){
      // Raise, one insert per missing shell (capped by reserve), and a pump only if nothing was chambered.
      this.shells=Math.min(this.reserve[i],w.mag-this.ammo[i]);this.pump=!this.ammo[i]
      this.total=tube.raise+this.shells*tube.insert+(this.pump?tube.pump:0)
    }else this.total=w.reload
    this.reload=this.total
    if(this.cooldown<0)this.cooldown=0
    return true
  }
  // Fire pressed mid tube reload: finish the shell in hand, skip the rest (and the pump), bring the gun up.
  // Returns false when there is nothing to interrupt.
  interrupt(){
    const tube=this.current.tube
    if(!tube||!this.reload)return false
    const done=this.total-this.reload,inHand=done<tube.raise?0:Math.min(this.shells,this.loaded+1)
    if(inHand===this.shells&&!this.pump)return true
    this.shells=inHand;this.pump=false
    const end=Math.max(done,tube.raise+inHand*tube.insert)+tube.ready
    this.reload=end-done;this.total=end
    return true
  }
  tick(dt:number,aiming:boolean,continuous=false){
    this.cooldown-=dt
    if(!continuous&&this.cooldown<0)this.cooldown=0
    this.swap=Math.max(0,this.swap-dt)
    this.kick*=Math.exp(-dt*15)
    this.aim+=((aiming&&!this.knife&&!this.reload&&!this.swap?1:0)-this.aim)*Math.min(1,dt*17)
    if(aiming&&!this.knife)this.inspect=0
    this.inspect=Math.max(0,this.inspect-dt)
    if(this.reload){
      this.reload=Math.max(0,this.reload-dt)
      const i=this.slot,tube=this.current.tube
      if(tube){
        // Each shell counts the moment its insert finishes, so the HUD counts up 4, 5, 6, 7.
        const done=this.total-this.reload
        const due=Math.min(this.shells,Math.max(0,Math.floor((done-tube.raise)/tube.insert+1e-6)))
        while(this.loaded<due&&this.reserve[i]&&this.ammo[i]<this.current.mag){this.ammo[i]++;this.reserve[i]--;this.loaded++}
      }else if(!this.reload){
        const n=Math.min(this.reserve[i],this.current.mag-this.ammo[i])
        this.ammo[i]+=n;this.reserve[i]-=n
      }
    }
  }
}
