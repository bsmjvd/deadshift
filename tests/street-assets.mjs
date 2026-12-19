import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:1100,height:650}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(16000)
  await page.goto('http://localhost:5183')
  await page.click('[data-id=loadout]')
  await page.click('[data-id=start]')
  await page.waitForFunction(()=>document.pointerLockElement)

  const street=await page.evaluate(async()=>{
    const {placements}=await import('/src/sim/layout.ts')
    const names=['Sedan','Patrol','Ambulance','Barrier','Bench','Cone','Crate','Lamp','Rubbish','Signal']
    return names.map(name=>({
      name,
      expected:placements.filter(([asset])=>asset===name).length,
      groups:view.scene.children.filter(o=>o.isInstancedMesh&&(o.name===name||o.name.startsWith(name+' part ')))
        .map(o=>({count:o.count,textured:!!o.material.map})),
    }))
  })
  for(const {name,expected,groups} of street){
    assert.ok(groups.length,name+' missing from rendered scene')
    for(const {count} of groups)assert.equal(count,expected,name+' placement count')
  }
  const ambulance=street.find(({name})=>name==='Ambulance')
  assert.ok(ambulance.groups.length>1,'the ambulance must render its separate mesh primitives')
  assert.ok(ambulance.groups.some(({textured})=>textured),'the source texture must reach the renderer')

  await page.evaluate(()=>{
    const game=debugGame()
    game.enemies=[]
    game.director.next=Infinity
    Object.assign(game.player,{x:3.36,z:-9,yaw:0,pitch:-.14})
  })
  await page.keyboard.down('w')
  await page.waitForFunction(()=>debugGame().player.z<-10.2)
  const first=await page.evaluate(()=>debugGame().time)
  await page.waitForFunction(first=>debugGame().time-first>.6,first)
  await page.keyboard.up('w')
  const front=await page.evaluate(()=>debugGame().player.z)
  assert.ok(front>=-10.31&&front<=-10.25,'the sedan should still block movement, z='+front)
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction(()=>debugGame().shots===1)
  assert.deepEqual(errors,[])
  console.log('PASS imported street assets, instancing, sedan collision and live input')
} finally {
  await browser.close()
}
