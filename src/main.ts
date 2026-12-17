import './style.css'
import {View} from './render/view'
import {Game} from './sim/game'
let game=new Game()
const view=new View(),keys=new Set<string>()
const menu=document.querySelector('main')!,hud=document.querySelector('#hud')!
let playing=false
function show(title:string,action:string){
  playing=false;keys.clear();hud.textContent=''
  menu.innerHTML='<h1>'+title+'</h1><button>'+action+'</button>'
  menu.querySelector('button')!.onclick=()=>{
    if(action==='RESTART') game=new Game()
    view.renderer.domElement.requestPointerLock()
  }
}
function pause(){if(playing){show('PAUSED','RESUME');document.exitPointerLock()}}
document.onpointerlockchange=()=>{
  if(document.pointerLockElement){menu.innerHTML='';playing=true}
  else pause()
}
window.onblur=pause
document.onvisibilitychange=()=>{if(document.hidden) pause()}
window.onkeydown=e=>{if(playing){keys.add(e.code);if(e.code==='Escape') pause()}}
window.onkeyup=e=>keys.delete(e.code)
window.onmousemove=e=>{if(playing) game.player.look(e.movementX,e.movementY,1)}
window.onmousedown=e=>{if(playing && !e.button)game.fire()}
show('DEADSHIFT','PLAY')
let last=performance.now(),acc=0
function frame(time:number){
  acc+=Math.min(.15,(time-last)/1000);last=time
  while(acc>=1/60){if(playing)game.step(keys,1/60);acc-=1/60}
  if(playing){
    hud.textContent='HP '+game.player.health+'  /  WALKER '+game.enemy.health
    if(game.player.health<=0||game.enemy.health<=0){
      show(game.player.health<=0?'YOU DIED':'CLEAR','RESTART');document.exitPointerLock()
    }
  }
  view.draw(game)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
if(import.meta.env.DEV)Object.assign(window,{debugGame:()=>game,view})
