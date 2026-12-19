import * as T from 'three'
import {buildings} from '../sim/world'
import {placements,sizes} from '../sim/layout'

export function random(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

export function texture(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  paint(canvas.getContext('2d')!)
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4
  return t
}

export function road(asphalt:HTMLImageElement){
  const rand=random(717)
  const map=texture(2048,2048,c=>{
    c.translate(1024,1024);c.scale(20,20)
    const rect=(x:number,z:number,w:number,d:number,fill:string)=>{
      c.fillStyle=fill;c.fillRect(x,z,w,d)
    }
    rect(-52,-52,104,104,'#535254')
    // Bake the CC0 aggregate into the existing atlas before painting sidewalks and markings.
    const pattern=c.createPattern(asphalt,'repeat')
    if(pattern){
      const meterScale=4.5/asphalt.naturalWidth
      pattern.setTransform(new DOMMatrix().scale(meterScale))
      c.globalAlpha=.82
      c.fillStyle=pattern
      c.fillRect(-52,-52,104,104)
      c.globalAlpha=1
    }
    for(const b of [...buildings,{x:14,z:14,w:15,d:14}]){
      c.save()
      c.beginPath();c.roundRect(b.x-b.w/2-1.68,b.z-b.d/2-1.98,b.w+3.36,b.d+3.96,.8)
      c.fillStyle='#99958b';c.fill();c.clip()
      for(let j=-10;j<=10;j++){
        rect(b.x+j*1.6,b.z-10,.045,20,'#15121988')
        rect(b.x-10,b.z+j*1.6,20,.045,'#15121988')
      }
      c.restore()
    }
    for(let side=0;side<4;side++){
      c.rotate(Math.PI/2)
      for(let j=-4;j<4;j++)rect(j+.2,4,.53,1.8,'#c8bda9')
      rect(-4,6.24,8,.2,'#c8bda9')
      for(const s of [-1,1]){
        if(side%2===0)rect(s*.16-.067,6.65,.134,40,'#deb052')
        rect(s*4.37,6.4,.084,39,'#c4b899')
        for(let i=0;i<67;i++)rect(s*(1.9+.83*Math.sin(i*32)+rand()*.14),rand()*37,.09,8,'#120c1106')
      }
      if(side%2)for(let j=0;j<8;j++)rect(-.08,7+j*5,.16,3,'#d9b75f')
      for(let j=0;j<3;j++)for(let k=0;k<8;k++)rect(3.68+k*.058,8+j*14,.04,.73,'#1f1d20')
    }
    for(let i=0;i<12000;i++){
      const x=rand()*90-45,z=rand()*90-45
      rect(x,z,.14+rand()**6*.8,rand()*.14,rand()>.5?'#23242755':'#b5a18c34')
      if(i%18===0){
        c.beginPath();c.moveTo(x,z)
        for(let j=0;j<9;j++)c.lineTo(x+j*.23+rand()*.23,z+j*Math.sin(i)*.35+rand()*.37)
        c.lineWidth=rand()*.049;c.strokeStyle='#15111288';c.stroke()
      }
    }
    for(let j=0;j<60;j++){
      const x=j%2?rand()*8-4:rand()*80-40,z=j%2?rand()*80-40:rand()*8-4
      for(let k=0;k<40;k++){
        const r=rand()
        c.fillStyle=j%3?'#231d1870':'#510d08a8';c.beginPath()
        c.arc(x+Math.sin(k)*r,z+Math.cos(k)*r*.7,.018+rand()**4*(1-r)*.44,0,7);c.fill()
      }
    }
    for(const b of buildings)for(let j=1;j<22;j++){
      const pad=j*.11
      rect(b.x-b.w/2-pad,b.z-b.d/2-pad,b.w+2*pad,b.d+2*pad,'#13132310')
    }
    for(const [name,x,z,a] of placements){
      if(!sizes[name])continue
      const [w,d]=sizes[name]
      c.save();c.translate(x,z);c.rotate(-a)
      for(let j=0;j<14;j++){
        const pad=(j-6)*.098
        rect(-(w+pad)*.5,-(d+pad)*.5,w+pad,d+pad,'#0c0b1426')
      }
      c.restore()
    }
    const img=c.getImageData(0,0,2048,2048),data=img.data
    for(let i=0;i<data.length;i+=4){
      const n=rand()*24-12
      data[i]+=n;data[i+1]+=n;data[i+2]+=n
    }
    c.putImageData(img,0,0)
  })
  const ground=new T.Mesh(new T.PlaneGeometry(102.4,102.4),new T.MeshStandardMaterial({map,roughness:.77}))
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true
  return ground
}
