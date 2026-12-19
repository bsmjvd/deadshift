// Captures every weapon viewmodel idle, firing (flash held on), aiming and four frames through the reload,
// plus the loadout screen. Needs the dev server on http://localhost:5183 (or BASE_URL). Writes test-results/realistic-guns/.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const out='test-results/realistic-guns'
const phases=[.15,.35,.6,.85]
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(20000)
  await page.goto(process.env.BASE_URL??'http://localhost:5183')
  await page.click('[data-id=loadout]')
  // Thumbnails are rendered from weapons.glb shortly after the first menu frame.
  await page.waitForTimeout(1500)
  await page.screenshot({path:`${out}/loadout.png`})
  await page.click('[data-id=start]')
  await page.waitForFunction(()=>document.pointerLockElement)
  const ids=await page.evaluate(async()=>{
    const {weapons}=await import('/src/sim/weapons.ts')
    const game=debugGame()
    game.enemies=[]
    game.director.next=Infinity
    game.owned=game.owned.map(()=>true)
    Object.assign(game.player,{x:3.36,z:-9,yaw:0,pitch:-.05})
    return weapons.map(w=>w.id)
  })
  const settle=seconds=>page.evaluate(s=>new Promise(done=>{
    const until=debugGame().time+s
    const wait=()=>debugGame().time>=until?done():requestAnimationFrame(wait)
    wait()
  }),seconds)
  const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const parts=[]
  for(const [slot,id] of ids.entries()){
    await page.evaluate(slot=>{const g=debugGame();g.guns.select(slot);g.guns.ammo[slot]=g.guns.current.mag},slot)
    await settle(.6)
    await page.screenshot({path:`${out}/${id}-idle.png`})
    await page.mouse.down();await page.mouse.up()
    await page.waitForFunction(()=>debugGame().shots>0)
    // Let the viewmodel see the shot first, then hold its flash on for the capture.
    await settle(.03)
    await page.evaluate(()=>{view.gun.until=debugGame().time+999})
    await settle(.05)
    await page.screenshot({path:`${out}/${id}-fire.png`})
    await page.evaluate(()=>{view.gun.until=0})
    await settle(1.2)
    await page.evaluate(()=>{debugGame().aiming=true})
    await settle(.6)
    await page.screenshot({path:`${out}/${id}-ads.png`})
    await page.evaluate(()=>{debugGame().aiming=false})
    await settle(.5)
    await page.evaluate(()=>{const a=debugGame().guns;a.ammo[a.slot]=0;a.refill()})
    const moved=[]
    for(const p of phases){
      // Pin the reload clock at this phase for the capture (the sim ticks it down by one frame at most).
      await page.evaluate(p=>{const a=debugGame().guns;a.reload=a.current.reload*(1-p)},p)
      await frame()
      moved.push(await page.evaluate(id=>{
        const {mag,bolt}=view.gun.parts.get(id),r=o=>o.userData.rest.p
        return {mag:+mag.position.distanceTo(r(mag)).toFixed(3),bolt:+bolt.position.distanceTo(r(bolt)).toFixed(3),
          rot:+(Math.abs(mag.rotation.z-mag.userData.rest.r.z)+Math.abs(bolt.rotation.z-bolt.userData.rest.r.z)).toFixed(2)}
      },id))
      await page.screenshot({path:`${out}/${id}-reload-${Math.round(p*100)}.png`})
    }
    parts.push(await page.evaluate(([id,moved])=>{
      const {mag,bolt}=view.gun.parts.get(id)
      return {id,mag:mag.name,bolt:bolt.name,magOut:Math.max(...moved.map(m=>m.mag+m.rot)),boltMoved:Math.max(...moved.map(m=>m.bolt+m.rot))}
    },[id,moved]))
    await page.evaluate(()=>{const a=debugGame().guns;a.reload=.01})
    await page.waitForFunction(()=>!debugGame().guns.reload)
  }
  console.table(parts)
  for(const {id,mag,bolt,magOut} of parts){
    assert.equal(mag,id+'_mag');assert.equal(bolt,id+'_slide')
    assert.ok(magOut>.01,id+' magazine (or cylinder) should move during the reload')
  }
  assert.deepEqual(errors,[])
  console.log('PASS viewmodel screenshots in '+out)
} finally {
  await browser.close()
}
