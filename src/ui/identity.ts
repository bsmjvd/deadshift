import {random} from '../render/surface'
const paths:Record<string,string>={
  play:'M5 3L21 12 5 21Z',
  loadout:'M3 8h18v12H3zM8 8V5h8v3M3 13h18M7 12v3m10-3v3',
  settings:'M9 5l1-3h4l1 3 2 1 3-.4 2 3.5-2.2 2v2l2.2 2-2 3.5-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5-2-3.5 2.2-2v-2L2 9l2-3.5L7 6z M15.4 12a3.4 3.4 0 1 0-6.8 0 3.4 3.4 0 1 0 6.8 0',
  controls:'M2 5h20v14H2z M5 9h1m2 0h1m2 0h1m2 0h1m2 0h1M5 12h1m2 0h1m2 0h1m2 0h1m2 0h1M8 15.5h8',
  credits:'M12 3a9 9 0 1 1-0.01 0M12 10v7m0-11v2',
  trophy:'M7 3h10v6q0 6-5 6T7 9z M7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-5 1h10',
  skull:'M7 17Q3 16 3 11a9 8 0 1 1 18 0q0 5-4 6v4H7zM10 18v3m4-3v3M7 11l3 1-2 1zm10 0-3 1 2 1z',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  back:'M21 12H3l8-8M3 12l8 8',
  sound:'M3 9h4l5-5v16l-5-5H3zM15 8q5 4 0 8m3-11q8 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6'
}
export const icon=(name:string)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${name==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`

// Distress the lettering once at high resolution. Keep navigation text intact.
export function print(){
  const rng=random(93)
  const tile=document.createElement('canvas'),c=tile.getContext('2d')!
  tile.width=512;tile.height=512
  const pixels=c.createImageData(512,512)
  for(let i=0;i<pixels.data.length;i+=4)pixels.data.set([255,239,214,Math.floor(rng()*46)],i)
  c.putImageData(pixels,0,0)
  document.body.style.setProperty('--grain','url('+tile.toDataURL()+')')
  tile.width=1800;tile.height=400
  c.font='392px Impact, sans-serif'
  c.fillStyle='#f5f1e4'
  const metrics=c.measureText('DEADSHIFT')
  c.save()
  c.scale(1796/metrics.width,385/(metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent))
  c.fillText('DEADSHIFT',0,metrics.actualBoundingBoxAscent+3)
  c.restore()
  c.globalCompositeOperation='destination-out'
  for(let i=0;i<32000;i++){
    const x=rng()*1800,y=rng()*400
    const r=rng()**8*(1+y/105)+.45
    c.globalAlpha=.2+rng()*.8
    c.fillRect(x,y,r*1.56,r)
    if(i%115===0){
      c.beginPath();c.moveTo(x,y);c.lineTo(x+130*rng(),y-rng()*25);c.lineTo(x+3,y+2);c.fill()
    }
  }
  return tile.toDataURL()
}
