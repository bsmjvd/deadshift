import {profile,available,cleared,unlockAt,save,defaults} from '../sim/progression'
import {difficulties} from '../sim/waves'
import {weapons} from '../sim/weapons'
import type {Game} from '../sim/game'
import {icon,print} from './identity'
import {silhouettes} from './hud'
import {thumbs} from '../render/thumbs'
import {shop,purchase} from './shop'
const logo=print()
const menu=document.querySelector('main')!
const actions=['Forward','Back','Left','Right','Reload','Trade','Jump','Sprint','Crouch',...weapons.map((_,i)=>'Slot '+(i+1)),'Knife','Inspect']
const arrows:Record<string,string>={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'}
const key=(s:string)=>arrows[s]??s.replace(/^(Digit|Key)/,'').replace(/(Left|Right)$/,'')
const button=(id:string,text:string,cls='',disabled=false)=>`<button data-id="${id}" class="${cls}" ${disabled?'disabled':''}>${text}</button>`
// The rendered gun once its thumbnail exists, the HUD silhouette until then.
const picture=(id:string)=>thumbs[id]?`<img class="gun" alt="" src="${thumbs[id]}">`:`<svg class="gun" viewBox="0 0 60 26" fill="currentColor"><path d="${silhouettes[id]}"/></svg>`
const back=button('back',icon('back')+'Back','back')
const start=button('start',icon('play')+'Start run','primary')
const links=['loadout','settings','controls','credits'].map(x=>button(x,icon(x)+x,'link')).join('')
export type Screen='home'|'loadout'|'controls'|'settings'|'credits'|'pause'|'end'|'shop'
export class Menus{
  screen:Screen='home'
  paused=false
  rebind=''
  constructor(readonly run:(reset:boolean)=>void,readonly settings:()=>void,readonly game:()=>Game){
    menu.onclick=e=>{
      const id=(e.target as Element).closest('button')?.dataset.id
      if(!id)return
      const g=game(),[action,arg]=id.split(':')
      this.rebind=''
      switch(action){
        case 'back':this.show(this.paused?'pause':'home');return
        case 'start':run(true);return
        case 'resume':run(false);return
        case 'full':if(document.fullscreenElement)void document.exitFullscreen();else void document.documentElement.requestFullscreen();return
        case 'sound':profile.volume=profile.volume?0:.65;break
        case 'slot':profile.slot=+arg;break
        case 'quality':profile.quality=+arg;break
        case 'assist':profile.assist=+arg;break
        case 'bars':profile.healthBars=+arg;break
        case 'minimap':profile.minimap=+arg;break
        case 'mode':profile.difficulty=+arg;break
        case 'bind':this.rebind=arg;break
        case 'reset':Object.assign(profile.bindings,defaults);break
        case 'buy':purchase(g,+arg);break
        case 'equip':g.select(+arg);break
        default:this.show(id as Screen);return
      }
      save();settings();this.show(this.screen)
    }
    menu.oninput=e=>{
      const el=e.target as HTMLInputElement
      if(el.name==='volume')profile.volume=el.valueAsNumber
      else profile.sensitivity=el.valueAsNumber
      el.nextElementSibling!.textContent=el.name==='volume'?Math.round(profile.volume*100)+'%':profile.sensitivity.toFixed(2)
      save();settings()
    }
  }
  keydown(e:KeyboardEvent){
    if(this.rebind){
      e.preventDefault()
      const b=profile.bindings
      if(e.code!=='Escape'&&/^(Key[A-Z]|Digit[0-9]|Space|ShiftLeft|ControlLeft|Arrow(Up|Down|Left|Right))$/.test(e.code)){
        const old=Object.keys(b).find(k=>b[k]===e.code)
        if(old)b[old]=b[this.rebind]
        b[this.rebind]=e.code;save()
      }
      this.rebind='';this.show('controls');return
    }
    // The trade key or Esc leaves the supply drop, like Return to street.
    if(this.screen==='shop'&&!e.repeat&&(e.code==='Escape'||e.code===profile.bindings.KeyE)){e.preventDefault();this.run(false);return}
    if(e.code==='Escape'&&!['home','end','pause','shop'].includes(this.screen))this.show(this.paused?'pause':'home')
  }
  clear(){menu.innerHTML='';menu.className=''}
  show(screen:Screen){
    const g=this.game(),p=profile
    this.screen=screen
    if(screen==='home')this.paused=false
    if(screen==='pause')this.paused=true
    menu.className=screen
    if(screen==='home'){
      menu.innerHTML=`<section class="splash"><h1><img alt="Deadshift" src="${logo}"></h1>
        <div class="subtitle"><i></i>City survival<i></i></div>
        <nav>${button('loadout',icon('play')+'Play','primary')}${links}</nav></section>
        <footer><div>${icon('trophy')} Best wave <strong>${String(p.best).padStart(2,'0')}</strong></div><div>${icon('skull')} Most kills <strong>${p.record}</strong></div>${cleared()?'<div>'+icon('trophy')+' Brute Down</div>':''}</footer>
        <aside><button data-id="sound" aria-label="${p.volume?'Mute':'Enable sound'}">${icon(p.volume?'sound':'mute')}</button><button data-id="full" aria-label="Toggle fullscreen">${icon('expand')}</button></aside>`
      return
    }
    const choices=(list:string[],sel:number,id:string)=>'<div class="choices">'+list.map((x,i)=>button(id+':'+i,x,sel===i?'selected':'')).join('')+'</div>'
    let body='',title:string=screen
    if(screen==='loadout'){
      const w=weapons[p.slot]
      title='Loadout'
      body=`<label>Difficulty</label>${choices(difficulties.map(m=>m.name),p.difficulty,'mode')}
        <label>Starting weapon</label><div class="options">${weapons.map((w,i)=>button('slot:'+i,picture(w.id)+'<span>'+w.name+'<small>'+(available(i)?w.mag+' rounds':'Survive wave '+unlockAt[i])+'</small></span>',i===p.slot?'selected':'',!available(i))).join('')}</div>
        <p>${w.damage}${w.pellets>1?' × '+w.pellets:''} damage &nbsp; / &nbsp; ${w.rpm} RPM &nbsp; / &nbsp; ${w.reload}s reload</p>
        <p>Survive 10 waves. Buy gear between waves with <kbd>${key(p.bindings.KeyE)}</kbd>.</p>${start}${back}`
    }else if(screen==='pause'){
      title='Paused'
      body=button('resume',icon('play')+'Resume','primary')+button('settings','Settings','link')+button('controls','Controls','link')+button('start','Restart','link')+button('home','Main menu','link')
    }else if(screen==='controls'){
      const bindings=Object.keys(p.bindings)
      body=`<p>Mouse to look &nbsp; / &nbsp; Left click to fire &nbsp; / &nbsp; Right click to aim &nbsp; / &nbsp; Esc to pause</p><div class="mapping">${bindings.map((k,i)=>button('bind:'+k,actions[i]+'<kbd>'+(this.rebind===k?'Press key':key(p.bindings[k]))+'</kbd>')).join('')}</div><p>Select an action to change its key.</p>${button('reset','Restore defaults','back')}${back}`
    }else if(screen==='settings'){
      body=`<label>Graphics</label>${choices(['Low','Medium','High'],p.quality,'quality')}
        <label>Aim assist</label>${choices(['Off','Low','Medium','High'],p.assist,'assist')}
        <label>Enemy health bars</label>${choices(['Off','On'],p.healthBars,'bars')}
        <label>Minimap</label>${choices(['Off','On'],p.minimap,'minimap')}
        <label>Sound volume</label><div class="range"><input aria-label="Sound volume" name="volume" type="range" min="0" max="1" step=".01" value="${p.volume}"><b>${Math.round(p.volume*100)}%</b></div>
        <label>Mouse sensitivity</label><div class="range"><input aria-label="Mouse sensitivity" name="sensitivity" type="range" min=".1" max="5" step=".05" value="${p.sensitivity}"><b>${p.sensitivity.toFixed(2)}</b></div>${back}`
    }else if(screen==='shop'){
      menu.innerHTML=shop(g);return
    }else if(screen==='end'){
      title=g.won?'City cleared':'You died'
      const minutes=Math.floor(g.time/60),seconds=String(Math.floor(g.time%60)).padStart(2,'0')
      body=`<label>Waves survived &nbsp; ${g.director.completed}/10 &nbsp; · &nbsp; Best ${p.best}</label>${g.won?'<label>'+icon('trophy')+' Brute Down</label>':''}
      <p>${g.kills} kills &nbsp; / &nbsp; ${minutes}:${seconds} survived</p><div class="summary">${Object.entries(g.byType).map(([k,n])=>'<div>'+k+'<b>'+n+'</b></div>').join('')}</div>
      <p>Weapons used &nbsp; ${[...g.used].join(', ')||'None'}</p>${button('start','Restart','primary')}${button('home','Main menu','back')}`
    }else{
      body='<label>Deadshift · City Survival</label><p>An original browser game built by Codex agents using TypeScript and Three.js.</p><p>Models, rigs and animations created with Blender. Mesh compression by glTF Transform and Meshoptimizer. Ambience, music and wave cues synthesized with Web Audio.</p><p>Recorded sounds (CC0, Freesound): michorvath, serøutōnin--deprivəd, qubodup, Shark_Anthony, db465, tonsil5, Lukeo135, Go2SleepD, angelkunev, Thanra, NicknameLarry, TheSoundBandit, florianreichelt, YannSauvin, nioczkus, SamsterBirdies, nebulasnails, Metrolynn, u1769092, Pablobd, MadPanCake, MrFossy, micahlg, vmgraw, NeoSpica, Qvantor, minituffy, Kreastricon62, loudernoises, magnuswaker, Blazewasbored.</p><p>Street and vehicle models (CC0): Quaternius.</p><p>Infected bodies, clothes and rig (CC0): MakeHuman Community. Zombie idle, walk, attack, run, hit and fall animations (CC0): Quaternius Universal Animation Library. Motion capture: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), created with funding from NSF EIA-0196217.</p><p>Service pistol and bolt-action rifle models, road texture (CC0, Poly Haven): Mateusz Sadek, Rob Tuytel. Arm and skin assets (CC0): MakeHuman Community.</p>'+back
    }
    menu.innerHTML='<section class="panel"><h2>'+title+'</h2>'+body+'</section>'
  }
}
