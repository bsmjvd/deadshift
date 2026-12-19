// Enemy health bars and minimap: they draw in a run, the Settings toggles hide them, they cost little with 50 zombies.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const URL=process.argv[2]??'http://localhost:5183'
const out='test-results/hud-overlays/'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const errors=[]
try {
for(const [width,height] of [[1280,720],[1920,1080],[960,540],[1500,816]]){
  const p=await browser.newPage({viewport:{width,height}})
  p.on('pageerror',e=>errors.push(String(e)))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  p.on('dialog',d=>d.accept())
  p.setDefaultTimeout(20000)
  await p.goto(URL)
  await p.evaluate(()=>localStorage.clear())
  await p.reload()
  const playing=()=>p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
  await p.click('[data-id=loadout]')
  await p.click('[data-id=start]')
  await playing()
  // A frozen street fight ahead of the spawn: one Walker and the boss damaged, others full, two behind for rim pips.
  await p.evaluate(()=>{
    const g=debugGame(),d=g.director
    d.next=1e9;g.horde.step=()=>{}
    g.enemies=[['Walker',1.3,1],['Runner',-2.2,-3],['Tank',2.6,-7],['Spitter',-1.6,-11],['Walker',.6,-16],['Boss',-.5,-22],
      ['Walker',-1,40],['Runner',30,30],['Walker',24,-14]].map(([k,x,z])=>{const e=d.spawn(x,z,k);e.clip='walk';e.yaw=Math.atan2(-x,6-z)+Math.PI;return e})
    const hurt=(e,f)=>{e.health=Math.round(e.max*f);e.struck=g.time}
    hurt(g.enemies[0],.38);hurt(g.enemies[5],.64)
    g.player.yaw=.05;g.player.pitch=.04
    g.keepAlive=setInterval(()=>{g.player.health=100},200)
  })
  await p.waitForTimeout(400)
  const pixels=()=>p.evaluate(()=>{
    const count=c=>{
      if(!c||c.hidden||!c.isConnected)return 0
      const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data
      let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>8)n++
      return n
    }
    const bars=document.querySelector('[data-ui=bars]'),radar=document.querySelector('[data-ui=radar]')
    return {bars:count(bars),radar:count(radar),radarShown:!!radar&&!radar.hidden&&radar.getBoundingClientRect().width>0,boss:!document.querySelector('[data-ui=boss]').hidden}
  })
  const on=await pixels()
  assert.ok(on.bars>200,`bars canvas must draw (${width}x${height}): ${JSON.stringify(on)}`)
  assert.ok(on.radarShown&&on.radar>1000,`radar must draw (${width}x${height}): ${JSON.stringify(on)}`)
  assert.ok(on.boss,'the boss bar shows with a boss alive')
  // Nothing in the HUD may overlap the radar.
  const overlaps=await p.evaluate(()=>{
    const r=document.querySelector('[data-ui=radar]').getBoundingClientRect(),hit=[]
    for(const n of document.querySelectorAll('#hud > div')){
      if(n.hidden||!n.getBoundingClientRect().width||['damage','scope','reticle','impact','warning'].includes(n.dataset.ui))continue
      const b=n.getBoundingClientRect()
      if(b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top&&b.height)hit.push(n.dataset.ui)
    }
    return hit
  })
  assert.deepEqual(overlaps,[],`radar overlaps ${overlaps} at ${width}x${height}`)
  await p.screenshot({path:out+`fight-${width}x${height}.png`})
  console.log(`ok - ${width}x${height} bars ${on.bars}px radar ${on.radar}px`)
  if(width!==1280){await p.close();continue}

  // Settings: both toggles off hide the overlays, and the choice persists.
  await p.keyboard.press('Escape')
  await p.getByText('Paused').waitFor()
  await p.click('[data-id=settings]')
  await p.click('[data-id="bars:0"]')
  await p.click('[data-id="minimap:0"]')
  await p.screenshot({path:out+'settings.png'})
  await p.click('[data-id=back]')
  await p.click('[data-id=resume]')
  await playing()
  await p.evaluate(()=>{const g=debugGame();g.enemies[1].health=10;g.enemies[1].struck=g.time})
  await p.waitForTimeout(300)
  const off=await pixels()
  assert.equal(off.bars,0,'bars hidden when the setting is off')
  assert.equal(off.radarShown,false,'radar hidden when the setting is off')
  assert.deepEqual(await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('deadshift.profile.v1'));return [s.healthBars,s.minimap]}),[0,0])
  console.log('ok - settings toggles hide both overlays and persist')
  await p.keyboard.press('Escape')
  await p.getByText('Paused').waitFor()
  await p.click('[data-id=settings]')
  await p.click('[data-id="bars:1"]')
  await p.click('[data-id="minimap:1"]')
  await p.click('[data-id=back]')
  await p.click('[data-id=resume]')
  await playing()

  // Cost with 50 zombies: overlays() timed directly (same Vite module instance), and the real frame interval with it on and off.
  const perf=await p.evaluate(async()=>{
    const g=debugGame(),d=g.director,{entries}=await import('/src/sim/waves.ts')
    const {overlays}=await import('/src/ui/overlays.ts'),{profile}=await import('/src/sim/progression.ts')
    const kinds=['Walker','Walker','Walker','Walker','Runner','Runner','Tank','Spitter']
    g.enemies=Array.from({length:50},(_,i)=>{const [x,z]=entries[i%entries.length];const e=d.spawn(x+(i%3)*.8,z+(i>>4)*.8,kinds[i%8]);e.clip='walk';e.health=e.max*(.2+(i%5)*.2);e.struck=g.time;return e})
    for(let i=0;i<12;i++){const e=d.spawn(-2+i*.4,-2-i*1.3,kinds[i%8]);e.health*=.5;e.struck=g.time;g.enemies.push(e)}
    const hud=document.querySelector('#hud'),cam=view.camera
    const time=(n,force)=>{const t0=performance.now();for(let i=0;i<n;i++){if(force)g.time-=1e-6;overlays(g,cam,hud)}return (performance.now()-t0)/n}
    time(30,true)
    const bars=time(400,false),map=time(200,true)
    const frames=async ms=>{let n=0;const t0=performance.now();await new Promise(r=>{const f=()=>{n++;performance.now()-t0<ms?requestAnimationFrame(f):r()};requestAnimationFrame(f)});return (performance.now()-t0)/n}
    profile.healthBars=0;profile.minimap=0
    const offFrame=await frames(3000)
    profile.healthBars=1;profile.minimap=1
    const onFrame=await frames(3000)
    return {enemies:g.enemies.length,bars,map,offFrame,onFrame}
  })
  console.log(`perf - ${perf.enemies} zombies: overlays ${perf.bars.toFixed(3)} ms/frame (bars + throttled map), forced map redraw ${perf.map.toFixed(3)} ms; frame ${perf.offFrame.toFixed(2)} ms off -> ${perf.onFrame.toFixed(2)} ms on`)
  assert.ok(perf.bars<1.5&&perf.map<2.5,'overlays stay cheap')
  await p.screenshot({path:out+'fifty-1280x720.png'})
  await p.close()
}
assert.deepEqual(errors,[],'no console errors')
console.log('PASS')
}finally{await browser.close()}
