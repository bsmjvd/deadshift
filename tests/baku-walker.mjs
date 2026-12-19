import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:960,height:540}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(16000)
  await page.goto('http://localhost:5183')
  await page.click('[data-id=loadout]')
  await page.click('[data-id=start]')
  await page.waitForFunction(()=>document.pointerLockElement)
  const id=await page.evaluate(()=>{
    const game=debugGame()
    game.director.next=Infinity
    const roadworker=game.director.spawn(.12,game.player.z-4.8,'Walker')
    game.enemies=[roadworker]
    return roadworker.id
  })
  const readActor=id=>{
    const game=debugGame()
    const enemy=game.enemies.find(e=>e.id===id)
    const actor=view.actors.get(enemy)
    if(!actor?.action)return null
    return {
      clip:actor.action.getClip().name,
      roadworker:actor.source===view.roadworker,
      distance:Math.hypot(enemy.x-game.player.x,enemy.z-game.player.z),
      health:game.player.health,
    }
  }
  await page.waitForFunction(id=>{
    const enemy=debugGame().enemies.find(e=>e.id===id)
    const actor=view.actors.get(enemy)
    return actor?.action?.getClip().name==='walk'&&actor.action.time>.12
  },id)
  const walk=await page.evaluate(readActor,id)
  assert.equal(walk.roadworker,true)
  assert.ok(walk.distance<4.8)
  const skin=await page.evaluate(id=>{
    const actor=view.actors.get(debugGame().enemies.find(e=>e.id===id))
    const lengths=[]
    actor.root.traverse(node=>{if(node.isSkinnedMesh)lengths.push(node.skeleton.bones.length)})
    return lengths
  },id)
  assert.deepEqual(skin,[16,16])
  mkdirSync('test-results/baku-zombie',{recursive:true})
  await page.screenshot({path:'test-results/baku-zombie/walk.png'})
  for(const clip of ['attack1','attack2']){
    await page.waitForFunction(({id,clip})=>{
      const enemy=debugGame().enemies.find(e=>e.id===id)
      const actor=view.actors.get(enemy)
      return actor?.action?.getClip().name===clip&&actor.action.time>.08
    },{id,clip})
    assert.equal((await page.evaluate(readActor,id)).roadworker,true)
  }
  await page.waitForFunction(health=>debugGame().player.health<health,walk.health)
  assert.deepEqual(errors,[])
  console.log('PASS Baku Walker rig, walk, and both attacks')
} finally {
  await browser.close()
}
