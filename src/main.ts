import './style.css'
import {ImageLoader} from 'three'
import {AudioEngine} from './audio/synth/audio'
import {loader} from './render/models'
import {View} from './render/view'
import {Game} from './sim/game'
import {Enemy} from './sim/enemy'
import {prepare,finish,profile} from './sim/progression'
import {Menus,type Screen} from './ui/menus'
import {hud} from './ui/hud'
import {overlays} from './ui/overlays'
import {snapshot} from './render/thumbs'
import {weapons} from './sim/weapons'

const audio=new AudioEngine()
const overlay=document.querySelector<HTMLElement>('#hud')!
const view=await Promise.all([
  Promise.all(['infected','walker-baku','weapons','supplies','city','vehicles','props'].map(n=>loader.loadAsync('/assets/'+n+'.glb'))),
  new ImageLoader().loadAsync('/assets/textures/asphalt-02.webp'),
])
  .then(([[infected,roadworker,weapons,supplies,...city],asphalt])=>new View(infected,roadworker,weapons,supplies,city,asphalt))
  .catch(e=>{
    const main=document.querySelector('main')!
    main.innerHTML='<section class="panel"><h2>Could not start</h2><p></p></section>'
    main.querySelector('p')!.textContent='The city failed to load. Check your connection and that WebGL 2 is enabled, then reload. ('+(e?.message??e)+')'
    throw e
  })
const keys=new Set<string>()
let game=new Game(),playing=false
const title=new Game()
title.items=[]
title.enemies=[[.67,4.66],[-.25,.8],[2.65,2],[-2.3,-2],[1.75,-4],[.65,-1.6],[-1,-6],[0,-10]].map(([x,z],i)=>{
  const e=new Enemy(x,z,100+i,i===2?'Tank':i===4?'Runner':'Walker')
  e.yaw=-Math.atan2(x,6-z)-(i===0?.16:0)
  e.clip=i===0?'idle':i%2?'walk':'idle'
  return e
})
function settings(){
  audio.volume(profile.volume)
  view.preset(profile.quality)
}
let quiet=0
function run(reset:boolean){
  clearTimeout(quiet)
  if(reset){game=new Game(profile.difficulty);prepare(game)}
  game.assist=profile.assist
  game.sound=audio.play.bind(audio);audio.start()
  void view.renderer.domElement.requestPointerLock()?.catch(()=>{
    audio.pause(true)
    document.querySelector('.lock-error')?.remove()
    document.querySelector('main section')?.insertAdjacentHTML('beforeend','<p class="lock-error">Click again to capture the mouse. Allow pointer lock in your browser.</p>')
  })
}
const menus=new Menus(run,settings,()=>game)
function stop(screen:Screen){
  if(!playing)return
  playing=game.aiming=game.firing=false;keys.clear()
  // Let the death or victory cue ring out before the engine suspends.
  if(screen==='end')quiet=setTimeout(()=>{if(!playing)audio.pause(true)},2200)
  else audio.pause(true)
  overlay.replaceChildren();finish(game);menus.show(screen)
  if(document.pointerLockElement)document.exitPointerLock()
}
document.onpointerlockchange=()=>{
  if(document.pointerLockElement){menus.clear();playing=true}
  else stop('pause')
}
window.onblur=()=>stop('pause')
document.onvisibilitychange=()=>{if(document.hidden)stop('pause')}
const canonical=(code:string)=>Object.keys(profile.bindings).find(k=>profile.bindings[k]===code)
window.onkeydown=e=>{
  if(!playing){menus.keydown(e);return}
  if(e.code==='Escape')return stop('pause')
  const code=canonical(e.code)
  if(!code)return
  e.preventDefault()
  if(e.repeat&&keys.has(code))return
  keys.add(code)
  if(code==='KeyR')game.reload()
  if(code==='KeyV')game.knife()
  if(code==='KeyF')game.inspect()
  if(code==='KeyE'){
    if(game.director.wait>0)stop('shop')
    else {game.message='Shop opens between waves';game.messageUntil=game.time+1.4}
  }
  if(/^Digit[1-9]$/.test(code))game.select(+code.slice(-1)-1)
}
window.onkeyup=e=>keys.delete(canonical(e.code)??'')
// Scroll cycles through owned guns; the gap keeps one trackpad flick from skipping several.
let wheelAt=0
window.addEventListener('wheel',e=>{
  if(!playing||!e.deltaY||performance.now()-wheelAt<150)return
  wheelAt=performance.now()
  const n=game.owned.length,step=e.deltaY>0?1:-1
  for(let i=1;i<n;i++){const s=(game.guns.slot+step*i+n)%n;if(game.owned[s]){game.select(s);break}}
},{passive:true})
window.onmousemove=e=>{if(playing)game.player.look(e.movementX,e.movementY,profile.sensitivity*(1-game.guns.aim*(game.guns.slot===4?.71:.27)))}
window.onmousedown=e=>{
  if(!playing)return
  if(!e.button){game.firing=true;game.fire()}
  if(e.button===2){if(game.guns.knife)game.melee('stab');else game.aiming=true}
}
// Scroll wheel cycles through the owned guns and the knife (the knife sits after the last gun).
window.onwheel=e=>{
  if(!playing||!e.deltaY)return
  const a=game.guns,list=[...weapons.keys()].filter(i=>game.owned[i]),at=a.knife?list.length:list.indexOf(a.slot)
  const next=(at+(e.deltaY>0?1:-1)+list.length+1)%(list.length+1)
  if(next===list.length){if(!a.knife)game.knife()}else game.select(list[next])
}
window.oncontextmenu=e=>e.preventDefault()
// Browser shortcuts such as Ctrl+W can't be blocked, so ask before leaving a run.
window.onbeforeunload=e=>{if(playing||menus.paused||menus.screen==='shop')e.preventDefault()}
window.onmouseup=e=>{if(!e.button)game.firing=false;if(e.button===2)game.aiming=false}
settings();menus.show('home')
// Gun pictures render after the first menu frame and refresh the loadout if it is already open.
setTimeout(()=>{snapshot(view.gun.source,weapons.map(w=>w.id));if(menus.screen==='loadout')menus.show('loadout')},300)
let last=performance.now(),acc=0,previous=0
function frame(time:number){
  const dt=Math.max(0,Math.min(.15,(time-last)/1000));last=time
  if(playing){
    acc+=dt
    while(acc>=1/60){
      const completed=game.director.completed
      game.step(keys,1/60);acc-=1/60
      if(completed!==game.director.completed)finish(game)
      if(game.player.health<=0||game.won){stop('end');break}
    }
    if(playing)hud(game)
    view.draw(game,dt)
    if(playing)overlays(game,view.camera,overlay)
  }else if(time-previous>=32){
    previous=time
    if(menus.paused||menus.screen==='end'||menus.screen==='shop')view.draw(game,0)
    else{
      title.time=time*.00068
      title.enemies[0].x=Math.min(1.08,innerWidth/innerHeight*.37)
      view.draw(title,0,true)
    }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
if(import.meta.env.DEV)Object.assign(window,{debugGame:()=>game,view,title,audio})
