import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try {
const p=await browser.newPage({viewport:{width:960,height:540}})
p.on('pageerror',console.error)
p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
await p.goto('http://localhost:5183')
p.setDefaultTimeout(16000)
await p.click('button')
await p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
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
for(let i=2;i<=5;i++){
  await p.keyboard.press('Digit'+i)
  await p.waitForTimeout(450);console.log(i,await p.evaluate(()=>[debugGame().guns.slot,debugGame().guns.swap,debugGame().time,document.body.innerText]));await p.waitForFunction(i=>debugGame().guns.slot===i-1&&!debugGame().guns.swap,i)
  await p.screenshot({path:'test-results/slot'+i+'.png'})
}
await p.evaluate(()=>{const g=debugGame(),e=g.enemies[0];Object.assign(g.player,{x:e.x,z:e.z+1,health:10})})
await p.getByText('YOU DIED').waitFor()
await p.click('button')
await p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
assert.equal(await p.evaluate(()=>debugGame().player.health),100)
console.log('PASS')
}finally {await browser.close()}




