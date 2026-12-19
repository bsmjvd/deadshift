import {Vector3,type PerspectiveCamera} from 'three'
import type {Game} from '../sim/game'
import {blocks,buildings} from '../sim/world'
import {entries} from '../sim/waves'
import {profile} from '../sim/progression'

// Enemy health bars on one full-screen canvas and a rotating radar on a second, both inside #hud.
// Everything below reuses module state: no per-frame allocations and no per-enemy DOM.
const NEAR=25,HOLD=3,FADE=1.2,RADIUS=40,EDGE=47,PPM=4,RATE=.05
// Health fraction in 5% steps, red through yellow to green.
const colours=Array.from({length:21},(_,i)=>`hsl(${i*6},88%,${48+Math.sin(i/20*Math.PI)*6}%)`)
const colour=(f:number)=>colours[Math.max(0,Math.min(20,Math.round(f*20)))]
const v=new Vector3()
let bars:HTMLCanvasElement|undefined,radar:HTMLCanvasElement|undefined
let bx:CanvasRenderingContext2D,rx:CanvasRenderingContext2D
let ratio=1,size=0,drawn=false,next=0,lastTime=-1
// Dirty rectangle of last frame's bars, in canvas pixels.
let x0=0,y0=0,x1=0,y1=0

// The static city, prerendered once at PPM pixels per metre over [-EDGE,EDGE] in x and z.
let city:HTMLCanvasElement|undefined
function prerender(){
  const c=document.createElement('canvas'),n=EDGE*2*PPM
  c.width=c.height=n
  const x=c.getContext('2d')!
  x.scale(PPM,PPM);x.translate(EDGE,EDGE)
  // Streets: everything inside the perimeter walls.
  x.fillStyle='#3f4649';x.fillRect(-45,-45,90,90)
  // Lane markings on the two main avenues.
  x.strokeStyle='#ffbc5640';x.lineWidth=.35;x.setLineDash([2,2])
  x.beginPath();x.moveTo(0,-45);x.lineTo(0,45);x.moveTo(-45,0);x.lineTo(45,0);x.stroke()
  x.setLineDash([])
  // Props (cars, barriers, trees) faint; buildings solid with a lit edge.
  for(const b of blocks){
    if(b.h>5||b.w>40||b.d>40)continue
    x.fillStyle='#24282999';x.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
  }
  for(const b of buildings){
    x.fillStyle='#16191a';x.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
    x.strokeStyle='#7a7d77';x.lineWidth=.45;x.strokeRect(b.x-b.w/2+.2,b.z-b.d/2+.2,b.w-.4,b.d-.4)
  }
  // Perimeter walls.
  x.strokeStyle='#0c0d0e';x.lineWidth=2;x.strokeRect(-46,-46,92,92)
  // Spawn entrances: faint gold rings. Red is kept for live enemies so dots stay readable.
  x.strokeStyle='#ffbc5638';x.lineWidth=.5
  for(const [ex,ez] of entries){x.beginPath();x.arc(ex,ez,1.4,0,Math.PI*2);x.stroke()}
  return c
}

function mount(root:HTMLElement){
  bars=document.createElement('canvas');bars.dataset.ui='bars'
  radar=document.createElement('canvas');radar.dataset.ui='radar'
  root.prepend(bars);root.append(radar)
  bx=bars.getContext('2d')!;rx=radar.getContext('2d')!
  size=0;drawn=false;next=0
  city??=prerender()
}
function fit(){
  const r=Math.min(devicePixelRatio||1,2),w=Math.round(innerWidth*r),h=Math.round(innerHeight*r)
  if(bars!.width!==w||bars!.height!==h){bars!.width=w;bars!.height=h;drawn=false}
  ratio=r
  const s=Math.round(radar!.clientWidth*r)
  if(s&&s!==size){size=radar!.width=radar!.height=s;next=0}
}

// Building footprints between the eye and the bar hide it. Props never do.
function hidden(ax:number,az:number,bx:number,bz:number){
  const dx=bx-ax,dz=bz-az
  for(let i=0;i<buildings.length;i++){
    const b=buildings[i],hw=b.w/2,hd=b.d/2
    let near=0,far=1
    if(dx){const t0=(b.x-hw-ax)/dx,t1=(b.x+hw-ax)/dx;near=Math.max(near,Math.min(t0,t1));far=Math.min(far,Math.max(t0,t1))}
    else if(Math.abs(ax-b.x)>hw)continue
    if(dz){const t0=(b.z-hd-az)/dz,t1=(b.z+hd-az)/dz;near=Math.max(near,Math.min(t0,t1));far=Math.min(far,Math.max(t0,t1))}
    else if(Math.abs(az-b.z)>hd)continue
    if(near<=far)return true
  }
  return false
}

function healthBars(g:Game,camera:PerspectiveCamera){
  const W=bars!.width,H=bars!.height,p=g.player
  if(drawn){bx.clearRect(x0-2,y0-2,x1-x0+4,y1-y0+4);drawn=false}
  if(!profile.healthBars)return
  x0=W;y0=H;x1=0;y1=0
  // Pixels per metre at one metre away, for the current (ADS-narrowed) field of view.
  const focal=H/(2*Math.tan(camera.fov*Math.PI/360))
  for(let i=0;i<g.enemies.length;i++){
    const e=g.enemies[i]
    if(e.health<=0)continue
    const dx=e.x-p.x,dz=e.z-p.z,d=Math.hypot(dx,dz)
    const since=g.time-e.struck
    const hitAlpha=e.struck<0||since<0?0:since<HOLD?1:Math.max(0,1-(since-HOLD)/FADE)
    const nearAlpha=d>=NEAR?0:Math.min(1,(NEAR-d)/6)*(e.health<e.max?1:.6)
    let alpha=Math.max(hitAlpha,nearAlpha)
    if(alpha<=.02)continue
    const fresh=e.pose&&g.time-e.pose.t<.25
    const head=fresh?e.pose!.y:e.spec.hit.y*e.scale
    const y=head+.24*e.scale
    v.set(e.x,y,e.z).project(camera)
    if(v.z>1||v.x<-1.1||v.x>1.1||v.y<-1.1||v.y>1.1)continue
    if(hidden(p.x,p.z,e.x,e.z))continue
    if(d>NEAR)alpha*=Math.max(.45,1-(d-NEAR)/60)
    const sx=(v.x+1)*W/2,sy=(1-v.y)*H/2
    const ppm=focal/Math.max(d,.5)
    const w=Math.round(Math.max(30*ratio,Math.min(84*ratio,(e.model==='Boss'?1.3:.78)*e.scale*ppm)))
    const h=Math.round(Math.max(4*ratio,Math.min(7*ratio,w*.08)))
    const left=Math.round(sx-w/2),top=Math.round(sy-h/2),f=Math.max(0,e.health/e.max)
    bx.globalAlpha=alpha
    bx.fillStyle='#101213d9';bx.fillRect(left-ratio,top-ratio,w+2*ratio,h+2*ratio)
    bx.fillStyle='#ffffff1f';bx.fillRect(left,top,w,h)
    bx.fillStyle=colour(f);bx.fillRect(left,top,Math.max(ratio,Math.round(w*f)),h)
    // Tick marks every 25% for bigger bars, like the HUD's segmented vitals.
    if(w>50*ratio){bx.fillStyle='#10121399';for(let k=1;k<4;k++)bx.fillRect(left+Math.round(w*k/4),top,ratio,h)}
    drawn=true
    if(left-ratio<x0)x0=left-ratio
    if(top-ratio<y0)y0=top-ratio
    if(left+w+ratio>x1)x1=left+w+ratio
    if(top+h+ratio>y1)y1=top+h+ratio
  }
  bx.globalAlpha=1
}

function minimap(g:Game){
  const s=size,c=s/2,r=c-2*ratio,k=r/RADIUS,p=g.player
  const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw)
  rx.clearRect(0,0,s,s)
  rx.save()
  rx.beginPath();rx.arc(c,c,r,0,Math.PI*2);rx.fillStyle='#101213ed';rx.fill();rx.clip()
  // Rotate the world so the player's facing points up: x' = x cos(yaw) - z sin(yaw), y' = x sin(yaw) + z cos(yaw).
  rx.translate(c,c);rx.rotate(p.yaw);rx.scale(k,k);rx.translate(-p.x,-p.z)
  rx.globalAlpha=.92
  rx.drawImage(city!,-EDGE,-EDGE,EDGE*2,EDGE*2)
  rx.globalAlpha=1
  rx.setTransform(1,0,0,1,0,0)
  // View cone.
  const fov=.6
  rx.beginPath();rx.moveTo(c,c);rx.arc(c,c,r,-Math.PI/2-fov,-Math.PI/2+fov);rx.closePath()
  rx.fillStyle='#f4f0df14';rx.fill()
  // Pickups.
  for(let i=0;i<g.items.length;i++){
    const it=g.items[i],dx=it.x-p.x,dz=it.z-p.z
    if(dx*dx+dz*dz>RADIUS*RADIUS)continue
    const x=c+(dx*cos-dz*sin)*k,y=c+(dx*sin+dz*cos)*k
    if(it.type==='Acid'){rx.fillStyle='#a6e33a';rx.fillRect(x-ratio,y-ratio,2*ratio,2*ratio);continue}
    const a=2.6*ratio,b=.9*ratio
    rx.fillStyle='#101213';rx.fillRect(x-a-ratio,y-a-ratio,2*a+2*ratio,2*a+2*ratio)
    rx.fillStyle=it.type==='Medkit'?'#f4f0df':it.type==='Armor'?'#96d8de':'#ffbc56'
    if(it.type==='Medkit'){rx.fillRect(x-a,y-b,2*a,2*b);rx.fillRect(x-b,y-a,2*b,2*a);rx.fillStyle='#ff4529';rx.fillRect(x-b,y-b,2*b,2*b)}
    else rx.fillRect(x-a,y-a,2*a,2*a)
  }
  // Zombies: dots inside the radius, pips on the rim beyond it.
  for(let i=0;i<g.enemies.length;i++){
    const e=g.enemies[i]
    if(e.health<=0)continue
    const dx=e.x-p.x,dz=e.z-p.z,d=Math.hypot(dx,dz)
    let x=(dx*cos-dz*sin)/(d||1),y=(dx*sin+dz*cos)/(d||1)
    const boss=e.model==='Boss'
    rx.fillStyle=e.model==='Spitter'?'#b6e04a':boss?'#ff2a12':'#ff4529'
    rx.strokeStyle='#101213'
    rx.lineWidth=ratio
    rx.beginPath()
    if(d<=RADIUS){
      // Dots stop short of the rim so the border never clips a marker.
      const dd=Math.min(d*k,r-(boss?5:3.6)*ratio)
      x=c+x*dd;y=c+y*dd
      rx.arc(x,y,(boss?5:e.model==='Tank'?3.6:2.8)*ratio,0,Math.PI*2)
    }else{
      // Rim pip: a small triangle pointing outward. Bigger enemies sit further in so the tip stays inside the ring.
      const rr=r-(boss?6:4)*ratio,ox=c+x*rr,oy=c+y*rr,t=(boss?6:3.6)*ratio
      rx.moveTo(c+x*(rr+t*.9),c+y*(rr+t*.9));rx.lineTo(ox-y*t*.7,oy+x*t*.7);rx.lineTo(ox+y*t*.7,oy-x*t*.7);rx.closePath()
    }
    rx.fill();rx.stroke()
    if(boss&&d<=RADIUS){rx.beginPath();rx.arc(x,y,8*ratio,0,Math.PI*2);rx.strokeStyle='#ff452999';rx.stroke()}
  }
  rx.restore()
  // Rim, north tick and player arrow. The N sits clear of the rim pips and gets a dark edge over the map.
  rx.beginPath();rx.arc(c,c,r,0,Math.PI*2);rx.lineWidth=1.5*ratio;rx.strokeStyle='#f4f0df4d';rx.stroke()
  const nx=c-sin*(r-11*ratio),ny=c-cos*(r-11*ratio)
  rx.font=`700 ${Math.round(9*ratio)}px Arial,sans-serif`;rx.textAlign='center';rx.textBaseline='middle'
  rx.lineWidth=2*ratio;rx.strokeStyle='#101213';rx.strokeText('N',nx,ny)
  rx.fillStyle='#ffbc56';rx.fillText('N',nx,ny)
  const a=6*ratio
  rx.beginPath();rx.moveTo(c,c-a*1.3);rx.lineTo(c+a*.8,c+a);rx.lineTo(c,c+a*.45);rx.lineTo(c-a*.8,c+a);rx.closePath()
  rx.fillStyle='#f4f0df';rx.fill();rx.lineWidth=ratio;rx.strokeStyle='#101213';rx.stroke()
}

// Call after view.draw so the camera matrices match the rendered frame.
export function overlays(g:Game,camera:PerspectiveCamera,root:HTMLElement){
  if(!bars||!bars.isConnected||!radar!.isConnected){if(!root.firstChild)return;mount(root)}
  const showMap=!!profile.minimap
  if(radar!.hidden===showMap)radar!.hidden=!showMap
  fit()
  healthBars(g,camera)
  // A new run (time went backwards) redraws the radar at once.
  if(g.time<lastTime)next=0
  lastTime=g.time
  if(showMap&&size&&performance.now()>=next){next=performance.now()+RATE*1000;minimap(g)}
}
