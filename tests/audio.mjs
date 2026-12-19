// Every gun, both footstep gaits and the zombie voice cues play recorded CC0 clips, not the synth fallback.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try {
const p=await browser.newPage({viewport:{width:960,height:540}})
const problems=[]
p.on('pageerror',e=>problems.push('pageerror: '+e.message))
p.on('console',m=>{if(m.type()==='error'||/synthesized/.test(m.text()))problems.push('console: '+m.text())})
p.on('requestfailed',r=>problems.push('requestfailed: '+r.url()+' '+r.failure()?.errorText))
p.on('response',r=>{if(r.status()>=400)problems.push('http '+r.status()+': '+r.url())})
p.on('dialog',d=>d.accept())
p.setDefaultTimeout(16000)
await p.goto('http://localhost:5183')
const playing=()=>p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
await p.click('[data-id=loadout]')
await p.click('[data-id=start]')
await playing()
// All 50 takes decode before the checks start.
await p.waitForFunction(()=>[...audio.takes.values()].reduce((n,t)=>n+t.length,0)===50)
// Cues that fired while the takes were still decoding used the synth fallback. Count from here.
await p.evaluate(()=>{const g=debugGame();g.director.next=1e9;g.owned.fill(true);g.player.health=1e6;for(const k in audio.plays)delete audio.plays[k]})
const plays=()=>p.evaluate(()=>JSON.parse(JSON.stringify(audio.plays)))
const heard=cue=>p.waitForFunction(cue=>audio.plays[cue]?.recorded>0,cue)

// Walk, then sprint.
await p.keyboard.down('w')
await heard('foot')
await p.keyboard.down('Shift')
await heard('run')
await p.keyboard.up('Shift')
await p.keyboard.up('w')

// Fire every weapon once.
for(let i=0;i<8;i++){
  await p.keyboard.press('Digit'+(i+1))
  await p.waitForFunction(i=>{const a=debugGame().guns;return a.slot===i&&!a.swap&&!a.reload&&a.cooldown<=1e-9},i)
  const id=await p.evaluate(()=>debugGame().guns.current.id)
  await p.mouse.down();await p.mouse.up()
  await heard(id)
  await p.waitForFunction(()=>!debugGame().guns.queued)
}
await p.keyboard.press('r')
await heard('reload')
await p.waitForFunction(()=>!debugGame().guns.reload)
await p.evaluate(()=>{const g=debugGame();g.guns.ammo[g.guns.slot]=0})
await p.mouse.down();await p.mouse.up()
await heard('empty')

// A Walker in front of the player growls, bites, then dies to the pistol.
await p.keyboard.press('Digit1')
await p.waitForFunction(()=>debugGame().guns.slot===0&&!debugGame().guns.swap&&!debugGame().guns.reload)
await p.evaluate(()=>{
  const g=debugGame(),pl=g.player
  for(const e of g.enemies)e.health=0
  g.enemies=g.enemies.filter(e=>e.health>0)
  const e=g.director.spawn(pl.x-Math.sin(pl.yaw)*2.5,pl.z-Math.cos(pl.yaw)*2.5,'Walker')
  e.alert=true;g.enemies.push(e)
})
await heard('growl')
await heard('bite')
await heard('hurt')
for(let k=0;k<40&&!(await plays()).death;k++){
  await p.evaluate(()=>{
    const g=debugGame(),pl=g.player,e=g.enemies.find(e=>e.health>0)
    if(!e)return
    e.health=Math.min(e.health,1)
    const dx=e.x-pl.x,dz=e.z-pl.z
    pl.yaw=Math.atan2(-dx,-dz);pl.pitch=Math.atan2(1.1-pl.eye,Math.hypot(dx,dz))
    g.guns.ammo[g.guns.slot]=14
  })
  await p.mouse.down();await p.mouse.up()
  await p.waitForTimeout(250)
}
await heard('death')

const result=await plays()
console.table(result)
for(const cue of ['pistol','shotgun','rifle','smg','sniper','revolver','burst','lmg','foot','run','growl','bite','death','shell','switch','reload','empty','hurt']){
  assert.ok(result[cue]?.recorded>0,cue+' played no recording')
  assert.equal(result[cue].synth,0,cue+' fell back to the synth')
}
assert.deepEqual(problems,[])
console.log('PASS')
}finally {await browser.close()}
