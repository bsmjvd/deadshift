import assert from 'node:assert/strict'
import {Navigation} from '../src/sim/navigation.ts'
import {blocks} from '../src/sim/world.ts'
const nav=new Navigation()
// Every open start reaches the player, and the last case a heard shot while the player stands elsewhere.
const home={x:0,z:6}
for(const [p,player=p] of [[{x:0,z:6}],[{x:44,z:44}],[{x:6.14,z:-15}],[{x:14,z:14}],[{x:-24,z:24},home]]){
let count=0,failed=[]
for(let x=-44;x<=44;x+=4)for(let z=-44;z<=44;z+=4){
if(blocks.some(b=>Math.abs(x-b.x)<b.w/2+.53&&Math.abs(z-b.z)<b.d/2+.53))continue
const e={x,z,health:100,id:count,scale:count%3===0?1.65:1}
nav.update(player,[e],0)
count++
for(let i=0;i<2500&&Math.hypot(e.x-p.x,e.z-p.z)>1.25;i++)nav.chase(e,p,.1,p)
if(Math.hypot(e.x-p.x,e.z-p.z)>1.25)failed.push([x,z,e.scale,e.x,e.z])
}
console.log(p,count,failed.length,failed.slice(0,4))
assert.ok(count>250);assert.deepEqual(failed,[])
}
const p={x:0,z:6}
const crowd=Array.from({length:24},(_,id)=>({x:0,z:-8,id,health:100,scale:1}))
for(let i=0;i<1200;i++){
 nav.update(p,crowd,i/60)
 for(const e of crowd)if(Math.hypot(e.x-p.x,e.z-p.z)>1.25)nav.chase(e,p,.04)
}
const spread=crowd.map(e=>Math.hypot(e.x-p.x,e.z-p.z))
console.log('Min/max player distance',Math.min(...spread),Math.max(...spread))
assert.ok(Math.min(...spread)>.7&&Math.max(...spread)<2.5)
