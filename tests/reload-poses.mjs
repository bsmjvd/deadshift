import {chromium} from 'playwright'

// Exercise the actual glove geometry and track evaluator without waiting for
// the simulation clock or loading the city. Run against the Vite dev server.
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.goto((process.env.BASE_URL??'http://localhost:5183')+'/src/render/models.ts')
  const count=await page.evaluate(async()=>{
    const {loader}=await import('/src/render/models.ts')
    const {Viewmodel}=await import('/src/render/viewmodel.ts')
    const {weapons,Arsenal}=await import('/src/sim/weapons.ts')
    const vm=new Viewmodel(...await Promise.all(['/assets/weapons.glb','/FPS/Karambit/Karambit.glb'].map(url=>loader.loadAsync(url))))
    let frames=0
    for(const [slot,w] of weapons.entries())for(const rounds of (w.tube?[0,1,2]:[0,1])){
      const guns=new Arsenal()
      guns.slot=slot
      guns.ammo[slot]=rounds
      guns.refill()
      if(w.tube&&rounds===2){
        guns.reload-=w.tube.raise+.1
        guns.interrupt()
      }
      const rig=vm.rigs.get(w.id),{arm,held}=rig,{bolt}=vm.parts.get(w.id)
      const previous=arm.userData.rest.p.clone()
      const wrist=arm.quaternion.clone()
      const state={guns,shots:0,time:0,player:{}}
      const steps=Math.ceil(guns.total*240)
      let engaged=false,cycled=false
      const end=steps+60
      for(let i=0;i<=end;i++){
        const p=i/steps
        state.time=p*guns.total
        guns.reload=Math.max(0,guns.total*(1-p))
        vm.update(state,false)
        frames++
        const check=(ok,msg)=>{if(!ok)throw Error(w.id+' rounds='+rounds+' phase='+p+' '+msg)}
        check(arm.visible&&!held.visible,'duplicate or missing support hand')
        check(arm.position.distanceTo(previous)<.055,'hand jumped '+arm.position.distanceTo(previous))
        check(wrist.angleTo(arm.quaternion)<.2,'wrist jumped')
        wrist.copy(arm.quaternion)
        previous.copy(arm.position)
        const grip=rig.fingers[0][0]
        check(grip>=0&&grip<=1,'invalid morph')
        if(grip===1&&w.id!=='shotgun'&&p>.32&&p<.5){
          check(arm.position.distanceTo(held.position.clone().applyQuaternion(held.parent.quaternion).add(held.parent.position))<.0001,'lost magazine')
          check(arm.quaternion.angleTo(held.parent.quaternion)<.001,'wrist slipped')
          engaged=true
        }
        if(bolt.position.distanceTo(bolt.userData.rest.p)>.001)cycled=true
        if(i===end)check(grip===0&&arm.position.distanceTo(arm.userData.rest.p)<.0001,'failed to return')
      }
      if(rig.tactical&&(!engaged||cycled!==(rounds===0)))throw Error(w.id+' incorrect magazine or action sequence')
    }
    return frames
  })
  console.log('PASS empty and partial reloads across all weapons, '+count+' frames')
}finally{await browser.close()}
