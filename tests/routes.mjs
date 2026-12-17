import {Navigation} from '../src/sim/navigation.ts'
import {blocks} from '../src/sim/world.ts'
const nav=new Navigation()
for(const p of [{x:0,z:6},{x:44,z:44},{x:6.14,z:-15},{x:14,z:14}]){
let count=0,failed=[]
for(let x=-44;x<=44;x+=4)for(let z=-44;z<=44;z+=4){
if(blocks.some(b=>Math.abs(x-b.x)<b.w/2+.53&&Math.abs(z-b.z)<b.d/2+.53))continue
const e={x,z,health:100,id:count,scale:count%3===0?1.65:1}
nav.update(p,[e],0)
count++
for(let i=0;i<2500&&Math.hypot(e.x-p.x,e.z-p.z)>1.25;i++)nav.chase(e,p,.1)
if(Math.hypot(e.x-p.x,e.z-p.z)>1.25)failed.push([x,z,e.scale,e.x,e.z])
}
console.log(p,count,failed.length,failed.slice(0,4))
}
const p={x:0,z:6}
const crowd=Array.from({length:24},(_,id)=>({x:0,z:-8,id,health:100,scale:1}))
for(let i=0;i<1200;i++){
 nav.update(p,crowd,i/60)
 for(const e of crowd)if(Math.hypot(e.x-p.x,e.z-p.z)>1.25)nav.chase(e,p,.04)
}
console.log('Min/max player distance',Math.min(...crowd.map(e=>Math.hypot(e.x-p.x,e.z-p.z))),Math.max(...crowd.map(e=>Math.hypot(e.x-p.x,e.z-p.z))))
