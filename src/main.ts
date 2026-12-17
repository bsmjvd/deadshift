import {AudioEngine} from './audio/synth/audio'
import {loader} from './render/models'
const audio=new AudioEngine()
const [infected,weapons,supplies,...city]=await Promise.all(['infected','weapons','supplies','city','vehicles','props'].map(n=>loader.loadAsync('/assets/'+n+'.glb')))
import './style.css'
import {View} from './render/view'
import {Game} from './sim/game'
let game=new Game()
const view=new View(infected,weapons,supplies,city),keys=new Set<string>()
const menu=document.querySelector('main')!,hud=document.querySelector<HTMLElement>('#hud')!
let playing=false
function show(title:string,action:string){
  game.aiming=game.firing=playing=false;audio.pause(true);keys.clear();hud.textContent=''
  menu.innerHTML='<h1>'+title+'</h1><button>'+action+'</button>'
  menu.querySelector('button')!.onclick=()=>{
    if(action==='RESTART') game=new Game()
    game.sound=audio.play.bind(audio);audio.start()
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
window.onkeydown=e=>{if(playing){keys.add(e.code)
  if(e.code==='KeyR')game.reload()
  if(/^Digit[1-5]$/.test(e.code))game.select(+e.code.slice(-1)-1)
  if(e.code==='Escape') pause()}}
window.onkeyup=e=>keys.delete(e.code)
window.onmousemove=e=>{if(playing) game.player.look(e.movementX,e.movementY,1)}
window.onmousedown=e=>{if(!playing)return
  if(!e.button){game.firing=true;game.fire()}
  if(e.button===2)game.aiming=true
}
window.oncontextmenu=e=>e.preventDefault()
window.onmouseup=e=>{if(!e.button)game.firing=false;if(e.button===2)game.aiming=false}
show('DEADSHIFT','PLAY')
let last=performance.now(),acc=0
function frame(time:number){
  const dt=Math.max(0,Math.min(.15,(time-last)/1000));acc+=dt;last=time
  while(acc>=1/60){if(playing)game.step(keys,1/60);acc-=1/60}
  if(playing){
    const a=game.guns
    hud.textContent='WAVE '+game.director.wave+' · '+game.remaining+' left / '+game.kills+' kills / $'+game.cash+' / Armor '+game.player.armor+' / HP '+game.player.health+'  /  '+a.current.name+'   '+a.ammo[a.slot]+' | '+a.reserve[a.slot]+(a.reload?' RELOADING':'')
    hud.style.color=game.hit?'orange':'ivory'
    hud.style.boxShadow='0 0 0 15vw rgba(180,0,0,'+game.damage+')'
    hud.classList.toggle('scope',a.slot===4&&a.aim>.88)
    if(game.player.health<=0||game.won){
      show(game.player.health<=0?'YOU DIED':'CLEAR','RESTART');document.exitPointerLock()
    }
  }
  view.draw(game,playing?dt:0)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
if(import.meta.env.DEV)Object.assign(window,{debugGame:()=>game,view})

