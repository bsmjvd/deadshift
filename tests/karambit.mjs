import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:1100,height:620}})
 await page.goto(process.env.BASE_URL??'http://localhost:5183')
 await page.click('[data-id=loadout]');await page.click('[data-id=start]')
 await page.waitForFunction(()=>document.pointerLockElement)
 const {pictures,travel,names,trail,finish}=await page.evaluate(()=>{
  const g=debugGame(),v=view.gun,k=v.karambit,a=g.guns
  g.knife();a.swap=0
  const pictures={},names=[],trail=[]
  function tick(time,capture){
   g.time=time;v.update(g,false)
   const name=k.current.getClip().name
   if(names.at(-1)!==name)names.push(name)
   if(capture){
    view.renderer.render(view.scene,view.camera)
    pictures[capture]=view.renderer.domElement.toDataURL()
    if(capture.startsWith('Combo'))trail.push(k.trail.mesh.visible)
   }
  }
  tick(0);a.inspect=2.2
  const socket=k.blade.parent,prev=socket.quaternion.clone()
  let travel=0
  for(let f=0;f<=132;f++){
   a.inspect=2.2-f/60
   tick(1+f/60,f===53?'Spin':'')
   travel+=prev.angleTo(socket.quaternion);prev.copy(socket.quaternion)
  }
  g.player.sprinting=true;tick(3.3);tick(3.5,'Sprint');g.player.sprinting=false
  a.inspect=1.3;tick(4);a.inspect=1.25;tick(4.05)
  for(let j=0;j<3;j++){
   g.time=4.07+j*.46;a.cooldown=0
   g.melee('slash');if(a.swingAt!==g.time)throw Error('slash rejected')
   for(let i=0;i<=26;i++)tick(a.swingAt+i/60,i===13?'Combo'+(j+1):'')
  }
  tick(6)
  return {pictures,travel,names,trail,finish:socket.parent.name}
 })
 mkdirSync('test-results/karambit',{recursive:true})
 for(const [name,url] of Object.entries(pictures))writeFileSync('test-results/karambit/'+name+'.png',Buffer.from(url.split(',')[1],'base64'))
 console.log({travel,names,trail,finish})
 assert.ok(Math.abs(travel-2*Math.PI)<.05)
 assert.deepEqual(trail,[true,true,true])
 assert.deepEqual(names.map(n=>n.slice(9)),['Idle','Inspect','Idle','Sprint','Inspect','Slash_01','Slash_02','Slash_03','Idle'])
 assert.equal(finish,'right_hand')
}finally{await browser.close()}
