import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try {
const p=await browser.newPage({viewport:{width:960,height:540}})
p.on('pageerror',e=>{console.error(e);process.exitCode=1})
p.on('console',m=>{if(m.type()==='error'){console.error(m.text());process.exitCode=1}})
p.on('dialog',d=>d.accept())
await p.goto('http://localhost:5183')
p.setDefaultTimeout(16000)
const playing=()=>p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
await p.click('[data-id=loadout]')
await p.click('[data-id=start]')
await playing()
// Hold further spawns so wandering infected can't absorb the scripted shots below.
await p.evaluate(()=>debugGame().director.next=1e9)
await p.keyboard.down('w')
await p.waitForFunction(()=>debugGame().player.z<5)
await p.keyboard.up('w')
// Crouch defaults to C so Ctrl+W can't close the tab mid-run.
await p.keyboard.down('c')
await p.waitForFunction(()=>debugGame().player.eye<1.2)
await p.keyboard.up('c')
await p.waitForFunction(()=>debugGame().player.eye>1.55)
const center=await p.evaluate(()=>({x:innerWidth/2,y:innerHeight/2}))
await p.mouse.move(center.x+60,center.y)
await p.waitForFunction(()=>Math.abs(debugGame().player.yaw)>.02)
const delta=await p.evaluate(()=>debugGame().player)
await p.mouse.move(center.x+60+delta.yaw/.002,center.y+delta.pitch/.002)

await p.screenshot({path:'test-results/combat.png'})
// Real mouse-aimed headshot: aim at the visible Walker's animated eye glow (skinned vertex
// centroid in world space, never the hit solver). Playwright tracks the pointer-locked mouse in
// absolute pixels and Chromium turns each move into movementX/Y from the previous position, so
// the yaw-restore move leaves it at that restore pixel; deltas are applied from there.
let mouseX=center.x+60+delta.yaw/.002,mouseY=center.y+delta.pitch/.002
const aimAtWalker=()=>p.evaluate(()=>{
  const g=debugGame(),e=g.enemies[0],actor=view.actors.get(e)
  if(!actor)throw new Error('[play] no active actor for enemies[0]')
  const glow=[]
  actor.root.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const mats=Array.isArray(o.material)?o.material:[o.material]
    for(const m of mats)if(/Glow/.test(m?.name??''))glow.push({mesh:o,material:m})
  })
  if(glow.length!==1)throw new Error('[play] expected one glow SkinnedMesh, got '+glow.length)
  const {mesh,material}=glow[0]
  const pos=mesh.geometry.attributes.position
  const tmp=view.camera.position.clone()
  mesh.updateMatrixWorld()
  mesh.skeleton.update()
  let sx=0,sy=0,sz=0
  for(let i=0;i<pos.count;i++){
    mesh.getVertexPosition(i,tmp)
    tmp.applyMatrix4(mesh.matrixWorld)
    sx+=tmp.x;sy+=tmp.y;sz+=tmp.z
  }
  const eye={x:sx/pos.count,y:sy/pos.count,z:sz/pos.count}
  const pl=g.player,dx=eye.x-pl.x,dz=eye.z-pl.z,dist=Math.hypot(dx,dz)
  const desiredYaw=Math.atan2(-dx,-dz),desiredPitch=Math.atan2(eye.y-pl.eye,dist)
  return{
    dxMouse:-(desiredYaw-pl.yaw)/.002,
    dyMouse:-(desiredPitch-pl.pitch)/.002,
    desiredYaw,desiredPitch,yaw:pl.yaw,pitch:pl.pitch,
    eye,id:e.id,model:e.model,material:material.name,vertices:pos.count,glow:glow.length,
  }
})
let aim=await aimAtWalker()
mouseX+=aim.dxMouse;mouseY+=aim.dyMouse
await p.mouse.move(mouseX,mouseY)
// The Walker keeps walking: one quick correction pass recomputes the residual after a frame.
await p.waitForTimeout(20)
aim=await aimAtWalker()
mouseX+=aim.dxMouse;mouseY+=aim.dyMouse
await p.mouse.move(mouseX,mouseY)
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
for(let i=4;i<12;i++){
  await p.keyboard.press('Digit'+(i%8+1))
  await p.waitForFunction(i=>debugGame().guns.slot===i%8&&!debugGame().guns.swap,i)
  await p.screenshot({path:'test-results/weapon-'+await p.evaluate(()=>debugGame().guns.current.id)+'.png'})
}
// A burst weapon fires exactly three rounds per click, however long the trigger is held.
await p.keyboard.press('Digit7')
await p.waitForFunction(()=>debugGame().guns.current.burst===3&&!debugGame().guns.swap)
const burst=()=>p.evaluate(()=>[debugGame().shots,debugGame().guns.ammo[debugGame().guns.slot]])
const [shots,ammo]=await burst()
await p.mouse.down();await p.waitForTimeout(500);await p.mouse.up()
await p.waitForTimeout(300)
assert.deepEqual(await burst(),[shots+3,ammo-3])
await p.mouse.down();await p.mouse.up()
await p.waitForTimeout(500)
assert.deepEqual(await burst(),[shots+6,ammo-6])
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




