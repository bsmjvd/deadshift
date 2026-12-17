import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try {
const p=await browser.newPage({viewport:{width:960,height:540}})
p.on('pageerror',console.error)
p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
await p.goto('http://localhost:5183')
p.setDefaultTimeout(16000)
const playing=()=>p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
await p.click('[data-id=loadout]')
await p.click('[data-id=start]')
await playing()
await p.keyboard.down('w')
await p.waitForFunction(()=>debugGame().player.z<5)
await p.keyboard.up('w')
const center=await p.evaluate(()=>({x:innerWidth/2,y:innerHeight/2}))
await p.mouse.move(center.x+60,center.y)
await p.waitForFunction(()=>Math.abs(debugGame().player.yaw)>.02)
const delta=await p.evaluate(()=>debugGame().player)
await p.mouse.move(center.x+60+delta.yaw/.002,center.y+delta.pitch/.002)

await p.screenshot({path:'test-results/combat.png'})
await p.mouse.down();await p.mouse.up()
await p.waitForFunction(()=>debugGame().kills===1&&debugGame().head)
await p.keyboard.press('r')
await p.waitForFunction(()=>debugGame().guns.ammo[0]===14)
assert.equal(await p.evaluate(()=>debugGame().cash),35)
// Unowned weapons stay locked until bought in the shop.
await p.keyboard.press('Digit4')
await p.waitForTimeout(300)
assert.equal(await p.evaluate(()=>debugGame().guns.slot),0)
await p.evaluate(()=>Object.assign(debugGame().director,{wait:10}))
await p.evaluate(()=>debugGame().cash=600)
await p.keyboard.press('e')
await p.getByText('Supply drop').waitFor()
await p.screenshot({path:'test-results/shop.png'})
await p.getByRole('button',{name:/Viper SMG/}).click()
assert.deepEqual(await p.evaluate(()=>[debugGame().owned[3],debugGame().guns.slot,debugGame().cash]),[true,3,275])
await p.click('[data-id=resume]')
await playing()
await p.evaluate(()=>debugGame().owned.fill(true))
for(let i=2;i<=5;i++){
  await p.keyboard.press('Digit'+i)
  await p.waitForFunction(i=>debugGame().guns.slot===i-1&&!debugGame().guns.swap,i)
  await p.screenshot({path:'test-results/slot'+i+'.png'})
}
await p.evaluate(()=>{const g=debugGame();g.enemies.push(g.director.spawn(g.player.x,g.player.z-1,'Walker'));g.player.health=10})
await p.getByText('You died').waitFor()
await p.screenshot({path:'test-results/end.png'})
await p.click('[data-id=start]')
await playing()
assert.equal(await p.evaluate(()=>debugGame().player.health),100)
await p.reload()
await p.getByText('Most kills').waitFor()
assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('deadshift.profile.v1')).record),1)
await p.screenshot({path:'test-results/home.png'})
console.log('PASS')
}finally {await browser.close()}




