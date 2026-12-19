// Captures every weapon viewmodel idle, firing (flash held on), aiming and mid-reload.
// Needs the dev server on http://localhost:5183. Writes test-results/quaternius-guns/.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const out='test-results/quaternius-guns'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(20000)
  await page.goto('http://localhost:5183')
  await page.click('[data-id=loadout]')
  await page.click('[data-id=start]')
  await page.waitForFunction(()=>document.pointerLockElement)
  const ids=await page.evaluate(async()=>{
    const {weapons}=await import('/src/sim/weapons.ts')
    const game=debugGame()
    game.enemies=[]
    game.director.next=Infinity
    game.owned=game.owned.map(()=>true)
    Object.assign(game.player,{x:3.36,z:-9,yaw:0,pitch:-.05})
    // Optional side-on pose: keeps the live magazine/bolt motion but turns the whole viewmodel
    // broadside in front of the camera so a dropped magazine stays in frame.
    const gun=view.gun,update=gun.update.bind(gun)
    gun.update=(g,menu)=>{
      update(g,menu)
      if(window.sideOn){gun.root.position.set(.12,-.06,-.62);gun.root.rotation.set(0,-Math.PI/2,0)}
    }
    return weapons.map(w=>w.id)
  })
  const side=on=>page.evaluate(on=>{window.sideOn=on},on)
  const settle=seconds=>page.evaluate(s=>new Promise(done=>{
    const until=debugGame().time+s
    const wait=()=>debugGame().time>=until?done():requestAnimationFrame(wait)
    wait()
  }),seconds)
  const parts=[]
  for(const [slot,id] of ids.entries()){
    await page.evaluate(slot=>{const g=debugGame();g.guns.select(slot);g.guns.ammo[slot]=g.guns.current.mag},slot)
    await settle(.6)
    await page.screenshot({path:`${out}/${id}-idle.png`})
    await side(true);await settle(.05)
    await page.screenshot({path:`${out}/${id}-idle-side.png`})
    await side(false)
    await page.mouse.down();await page.mouse.up()
    await page.waitForFunction(()=>debugGame().shots>0)
    // Let the viewmodel see the shot first, then hold its flash on for the capture.
    await settle(.03)
    await page.evaluate(()=>{view.gun.until=debugGame().time+999})
    await settle(.5)
    await page.screenshot({path:`${out}/${id}-flash.png`})
    await page.evaluate(()=>{view.gun.until=0;debugGame().aiming=true})
    await settle(.6)
    await page.screenshot({path:`${out}/${id}-ads.png`})
    await page.evaluate(()=>{debugGame().aiming=false})
    await settle(.5)
    // lift=sin(pi*left/total). At lift 0.7 the magazine hangs about 8 cm below the gun.
    await page.evaluate(()=>{const a=debugGame().guns;a.ammo[a.slot]=0;a.refill()})
    await page.waitForFunction(()=>{const a=debugGame().guns;return a.reload<=a.current.reload*.77})
    const drop=await page.evaluate(id=>{const {mag}=view.gun.parts.get(id);return mag.userData.home-mag.position.y},id)
    await page.screenshot({path:`${out}/${id}-reload.png`})
    await side(true);await settle(.02)
    await page.screenshot({path:`${out}/${id}-reload-side.png`})
    await side(false)
    parts.push(await page.evaluate(([id,drop])=>{
      const {mag,bolt}=view.gun.parts.get(id)
      return {id,mag:mag.name,bolt:bolt.name,drop:+drop.toFixed(3)}
    },[id,drop]))
    await page.waitForFunction(()=>!debugGame().guns.reload)
  }
  console.table(parts)
  for(const {id,mag,bolt,drop} of parts){
    assert.equal(mag,id+'_mag');assert.equal(bolt,id+'_slide')
    assert.ok(drop>.01,id+' magazine should be out mid-reload')
  }
  assert.deepEqual(errors,[])
  console.log('PASS viewmodel screenshots in '+out)
} finally {
  await browser.close()
}
