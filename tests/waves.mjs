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
       p.pitch=Math.atan2(e.scale*1.63-p.eye,Math.hypot(e.x-p.x,e.z-p.z))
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
   return [g.director.completed,g.byType,g.player.health,test.player.armor,acid,test.enemies.filter(e=>e.model==='Runner').length]
 })
 console.log(result)
 assert.equal(result[0],10);assert.equal(result[1].Boss,1);assert.ok(result[2]>0)
 assert.equal(result[3],40);assert.equal(result[4],5);assert.equal(result[5],3)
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
