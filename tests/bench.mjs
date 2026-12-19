// node tests/bench.mjs [url] [presets=0,1,2] [counts=20,30,50,75,100,150,200] [seconds=10] [uncapped=1] [loads=0] [out=name]
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import os from 'node:os'
const opt=Object.fromEntries(process.argv.slice(2).map(a=>a.includes('=')?a.split('='):['url',a]))
const url=opt.url??'http://localhost:5183',seconds=+(opt.seconds??10)
const presets=(opt.presets??'0,1,2').split(',').map(Number),counts=(opt.counts??'20,30,50,75,100,150,200').split(',').map(Number)
const browser=await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']})
const results=[],loads=[],names=['Low','Medium','High']
let host
// Fresh context (empty cache) per page. load = ms from navigation start to the end of the first menu draw.
async function open(quality){
  const context=await browser.newContext({viewport:{width:1920,height:1080}})
  // Seed the saved preset and stamp the end of the first menu draw.
  await context.addInitScript(([quality,uncapped])=>{
    localStorage.setItem('deadshift.profile.v1',JSON.stringify({quality}))
    // uncapped=1 runs frames back to back instead of at vsync, so FPS shows CPU/GPU headroom.
    // A fence keeps at most two frames queued on the GPU, like a swap chain.
    if(uncapped){
      const queue=[],fences=[],channel=new MessageChannel(),getContext=HTMLCanvasElement.prototype.getContext
      let gl
      HTMLCanvasElement.prototype.getContext=function(...a){const c=getContext.apply(this,a);if(a[0]==='webgl2'&&(!gl||gl.isContextLost()))gl=c;return c}
      channel.port1.onmessage=()=>{
        if(fences.length>1){
          if(gl.getSyncParameter(fences[0],gl.SYNC_STATUS)!==gl.SIGNALED)return channel.port2.postMessage(0)
          gl.deleteSync(fences.shift())
        }
        const t=performance.now()
        for(const f of queue.splice(0))f(t)
        if(gl){fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0));gl.flush()}
      }
      window.requestAnimationFrame=f=>{if(!queue.length)channel.port2.postMessage(0);return queue.push(f)}
    }
    Object.defineProperty(window,'view',{configurable:true,set(v){
      Object.defineProperty(window,'view',{value:v,writable:true,configurable:true})
      const draw=v.draw
      v.draw=function(...a){draw.apply(this,a);window.loaded??=performance.now()}
    }})
  },[quality,!!+(opt.uncapped??0)])
  const page=await context.newPage()
  page.on('pageerror',e=>console.error(e))
  await page.goto(url)
  await page.waitForFunction(()=>window.loaded,null,{timeout:60000})
  return {context,page,load:await page.evaluate(()=>window.loaded)}
}
try{
for(let i=0;i<+(opt.loads??0);i++){const {context,load}=await open(1);loads.push(Math.round(load));await context.close()}
for(const quality of presets){
  const {context,page,load}=await open(quality)
  await page.click('[data-id=loadout]');await page.click('[data-id=start]')
  await page.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
  host??=await page.evaluate(()=>{
    const gl=view.renderer.getContext(),d=gl.getExtension('WEBGL_debug_renderer_info')
    return {gpu:gl.getParameter(d.UNMASKED_RENDERER_WEBGL),timer:!!gl.getExtension('EXT_disjoint_timer_query_webgl2'),threads:navigator.hardwareConcurrency}
  })
  await page.evaluate(()=>{
    const r=view.renderer,gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const s={sim:0,on:false,frames:[],cpu:[],simT:[],gpu:[],calls:0,tris:0,draws:0,active:0,ticks:0},queries=[]
    const proto=Object.getPrototypeOf(debugGame()),step=proto.step
    proto.step=function(...a){const t=performance.now();step.apply(this,a);s.sim+=performance.now()-t}
    const draw=view.draw
    view.draw=function(...a){
      const t=performance.now();draw.apply(this,a)
      if(s.on){s.cpu.push(s.sim+performance.now()-t);s.simT.push(s.sim);s.calls+=r.info.render.calls;s.tris+=r.info.render.triangles;s.draws++}
      s.sim=0
    }
    const render=r.render
    r.render=function(...a){
      const q=ext&&queries.length<8?gl.createQuery():null
      if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
      render.apply(this,a)
      if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push([q,s.on])}
    }
    const poll=()=>{
      while(queries.length&&gl.getQueryParameter(queries[0][0],gl.QUERY_RESULT_AVAILABLE)){
        const [q,on]=queries.shift(),ns=gl.getQueryParameter(q,gl.QUERY_RESULT)
        if(on&&ns<1e9&&!gl.getParameter(ext.GPU_DISJOINT_EXT))s.gpu.push(ns/1e6)
        gl.deleteQuery(q)
      }
    }
    const entries=[[0,-20],[-3,-27],[3,-36],[-25,0],[24,2],[2,32],[-24,-23],[24,-24],[-24,24],[24,24],[0,-40],[-41,1],[39,-2]]
    const kinds=['Walker','Runner','Walker','Tank','Walker','Spitter','Runner','Walker']
    let k=0
    const place=e=>{const [x,z]=entries[k%13];e.x=x+(k/13|0)%4*.4-.6;e.z=z+(k/52|0)%4*.4-.6;k++}
    window.bench=(n,seconds)=>new Promise(done=>{
      const g=debugGame(),p=g.player
      g.director.index=g.director.current.queue.length
      g.enemies=Array.from({length:n},(_,i)=>{const e=g.director.spawn(0,0,kinds[i%8]);place(e);e.alert=true;return e})
      let start=0,last=0
      const tick=t=>{
        poll()
        p.x=0;p.z=6;p.yaw=-(t/1000)*Math.PI*2/seconds;p.pitch=0;p.health=p.armor=100
        // Zombies that reach the player re-enter from a street entry so all n keep chasing.
        for(const e of g.enemies)if(Math.hypot(e.x-p.x,e.z-p.z)<3){place(e);Object.assign(e,{state:'chase',attackAt:0,cooldown:0,hit:0})}
        start||=t+2000
        if(t>=start&&!s.on){Object.assign(s,{on:true,frames:[],cpu:[],simT:[],gpu:[],calls:0,tris:0,draws:0,active:0,ticks:0});last=t}
        else if(s.on){s.frames.push(t-last);last=t;for(const e of g.enemies)s.active+=+(e.health>0);s.ticks++}
        if(s.on&&t-start>=seconds*1000){
          s.on=false
          const f=[...s.frames].sort((a,b)=>a-b),pct=x=>+f[Math.min(f.length-1,Math.floor(x*f.length))].toFixed(2)
          const mean=a=>a.reduce((x,y)=>x+y,0)/(a.length||1),worst=f.slice(-Math.max(1,Math.ceil(f.length/100)))
          return done({fps:+(1000*f.length/f.reduce((x,y)=>x+y,0)).toFixed(1),low1:+(1000/mean(worst)).toFixed(1),p50:pct(.5),p95:pct(.95),p99:pct(.99),
            cpu:+mean(s.cpu).toFixed(2),sim:+mean(s.simT).toFixed(2),gpu:s.gpu.length?+mean(s.gpu).toFixed(2):null,gpuSamples:s.gpu.length,
            calls:Math.round(s.calls/s.draws),tris:Math.round(s.tris/s.draws),active:Math.round(s.active/s.ticks),
            heap:+(performance.memory.usedJSHeapSize/1048576).toFixed(1),buffer:r.domElement.width+'x'+r.domElement.height})
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  })
  for(const n of counts){
    const r=await page.evaluate(([n,seconds])=>window.bench(n,seconds),[n,seconds])
    if(await page.evaluate(()=>!document.pointerLockElement))throw Error('Run stopped during measurement')
    results.push({preset:names[quality],load:Math.round(load),n,...r})
    console.log(JSON.stringify(results.at(-1)))
  }
  await context.close()
}
const env={cpu:os.cpus()[0].model.trim(),threads:os.cpus().length,ram:(os.totalmem()/2**30).toFixed(1)+' GiB',chrome:browser.version(),os:os.version(),...host}
console.log(JSON.stringify(env))
console.log('| Preset | Zombies | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | Sim ms | GPU ms | Draw calls | Triangles | Heap MB |')
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for(const r of results)console.log(`| ${r.preset} | ${r.active} | ${r.fps} | ${r.low1} | ${r.p50} | ${r.p95} | ${r.p99} | ${r.cpu} | ${r.sim} | ${r.gpu??'n/a'} | ${r.calls} | ${r.tris} | ${r.heap} |`)
console.log('Load to first menu frame ms: '+presets.map(q=>names[q]+' '+results.find(r=>r.preset===names[q])?.load).join(', ')+(loads.length?' | Medium repeats '+loads.join(', '):''))
if(opt.out){mkdirSync('test-results',{recursive:true});writeFileSync(`test-results/bench-${opt.out}.json`,JSON.stringify({env,url,seconds,uncapped:!!+(opt.uncapped??0),loads,results},null,1))}
}finally{await browser.close()}
