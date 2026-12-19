import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:960,height:540}})
 page.on('pageerror',console.error)
 await page.goto('http://localhost:5183')
 await page.waitForFunction(()=>window.debugGame)
 const result=await page.evaluate(async()=>{
   const {Game}=await import('/src/sim/game.ts')
   const g=new Game(),keys=new Set()
   // Accelerate survival with unlimited precision ammo. The director and enemies step normally.
   g.guns.slot=4
   for(let i=0;i<60000&&!g.won;i++){
     const p=g.player
     for(const e of g.enemies){
       if(e.health<=0)continue
       p.yaw=Math.atan2(p.x-e.x,p.z-e.z)
       p.pitch=Math.atan2(e.scale*e.spec.hit.y-p.eye,Math.hypot(e.x-p.x,e.z-p.z))
       g.guns.ammo[4]=6;g.guns.cooldown=0
       g.fire()
     }
     g.step(keys,1/60);g.impacts.length=0
   }
   const test=new Game()
   test.player.x=-2;test.player.z=1;test.step(keys,1/60)
   const b=test.director.spawn(0,-4,'Boss')
   test.enemies=[b];b.special=0
   for(let i=0;i<34;i++)test.step(keys,1/60)
   const acid=test.items.filter(i=>i.type==='Acid').length
   b.health=b.max*.4
   for(let i=0;i<3;i++)test.step(keys,1/60)
   return [g.director.completed,g.byType,g.player.health,test.player.armor,acid,test.enemies.filter(e=>e.model==='Runner').length,Math.round(g.time)]
 })
 console.log(result)
 assert.equal(result[0],10);assert.equal(result[1].Boss,1);assert.ok(result[2]>0)
 assert.equal(result[3],40);assert.equal(result[4],5);assert.equal(result[5],3)
 const ai=await page.evaluate(async()=>{
   const {Game}=await import('/src/sim/game.ts')
   const keys=new Set(),setup=(kind,x,z)=>{const g=new Game(),e=g.director.spawn(x,z,kind);g.enemies=[e];return [g,e]}
   // Sustained pistol fire to the body slows but never pins: seconds until a Tank and a Walker land a blow from 7 m.
   const pinned=['Tank','Walker'].map(kind=>{
     const [g,e]=setup(kind,0,-1),p=g.player;e.health=e.max=1e6
     let i=0
     for(;i<900&&p.health===100;i++){
       p.yaw=Math.atan2(p.x-e.x,p.z-e.z);p.pitch=Math.atan2(e.scale*1.1-p.eye,Math.hypot(e.x-p.x,e.z-p.z))
       g.guns.ammo[0]=14;g.fire();g.step(keys,1/60)
     }
     return i/60
   })
   // At 2.5 m a revolver round or a shotgun blast staggers; a pistol round only flinches.
   const clips=[5,1,0].map(slot=>{
     const [g,e]=setup('Walker',0,3.5);e.health=e.max=1e6
     g.guns.slot=slot;g.player.pitch=Math.atan2(1.1-g.player.eye,2.5);g.fire();g.step(keys,1/60)
     return e.clip
   })
   // No age trigger: unseen and unheard for 16 s, a far walker roams, catches the player's position at 5 s and
   // walks there, not after the player.
   const [quiet,w]=setup('Walker',-24,-24)
   for(let i=0;i<240;i++)quiet.step(keys,1/60)
   const roam=[w.alert,w.state]
   for(let i=0;i<120;i++)quiet.step(keys,1/60)
   Object.assign(quiet.player,{x:24,z:24})
   for(let i=0;i<600;i++)quiet.step(keys,1/60)
   const scent=[...roam,w.alert,w.state,w.goal?.x,w.goal?.z,38.4-Math.hypot(w.x,w.z-6)]
   // A shot within earshot draws it to the shot. Finding nobody there, it roams again.
   const [loud,r]=setup('Walker',-24,-24)
   Object.assign(loud.player,{x:-24,z:0,pitch:1});loud.fire()
   Object.assign(loud.player,{x:24,z:24});loud.step(keys,1/60)
   const heard=[r.goal?.x,r.goal?.z]
   let k=1
   for(;k<1500&&r.state==='investigate';k++)loud.step(keys,1/60)
   return {pinned,clips,scent,heard:[...heard,k/60,r.alert,r.state,Math.hypot(r.x+24,r.z)]}
 })
 console.log(ai)
 assert.ok(ai.pinned.every(t=>t<7))
 assert.deepEqual(ai.clips,['stagger','stagger','hit_front'])
 assert.deepEqual(ai.scent.slice(0,6),[false,'roam',false,'investigate',0,6]);assert.ok(ai.scent[6]>5)
 assert.deepEqual(ai.heard.slice(0,2),[-24,0])
 assert.ok(ai.heard[2]<20&&!ai.heard[3]&&ai.heard[4]==='roam'&&ai.heard[5]<2.5)
 await page.click('[data-id=loadout]')
 await page.click('[data-id=start]')
 await page.waitForFunction(()=>document.pointerLockElement)
 await page.evaluate(()=>{
   const g=debugGame()
   g.enemies=['Tank','Runner','Boss','Spitter','Walker'].map((type,i)=>g.director.spawn(i*2-4,-2,type))
   g.time=2
 })
 await page.waitForTimeout(300)
 await page.screenshot({path:'test-results/horde.png'})
}finally{await browser.close()}
