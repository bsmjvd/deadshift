import type {Game} from '../sim/game'
import {profile} from '../sim/progression'
import {waves} from '../sim/waves'
import {weapons,knife} from '../sim/weapons'
import './hud.css'

const root = document.querySelector<HTMLElement>('#hud')!
const el: Record<string, HTMLElement> = {}
const icon = (d:string) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="${d}"/></svg>`
const skull = icon('M3 9Q3 2 12 2T21 9V15L17 17V21H14V18H13V21H11V18H10V21H7V17L3 15ZM6 9V14H10V11ZM18 9L14 11V14H18Z')
const cross = icon('M9 2H15V9H22V15H15V22H9V15H2V9H9Z')
const shield = icon('M3 5L12 2L21 5V11Q21 17 12 22Q3 17 3 11ZM12 5V18Q18 14 18 11V7Z')
const cartridges = icon('M2 21V9L5 3L8 9V21ZM10 21V9L13 3L16 9V21ZM18 21V9L20 4L22 9V21Z')
const lock = icon('M5 10H7V7A5 5 0 0 1 17 7V10H19V21H5ZM10 10H14V7A2 2 0 0 0 10 7Z')
export const silhouettes:Record<string,string> = {
  pistol:'M12 6H44V13H30L28 18H23L22 15L20 24H12L15 13H11ZM24 13V16H27L28 13Z',
  shotgun:'M1 15L14 10H28V8H59V11H49V15H29L26 14H21L19 17H15L14 15L2 22Z',
  rifle:'M1 10H15L16 8H21V5H27V8H43V11H56V10H59V14H44V15H32L35 22L28 24L25 15H20L17 23H12L14 15H10L1 20Z',
  smg:'M6 10H20L22 7H41V10H49V14H39V17H33L34 24H28L27 16H23L20 23H14L17 14H9V19H6Z',
  sniper:'M1 13H16L20 10H24V8H19V4H25V5H30V3H36V9H30V8H28V10H42V12H53V11H60V15H32V19H26V15H21L18 21H14L15 16L1 21Z',
  revolver:'M11 9L15 6H30V7H51V5H53V11H30V15H25L24 19H20L19 17L16 24H9L13 14L11 12ZM21 15V17H23L24 15Z',
  burst:'M2 8H22V5H30V8H44V10H58V12H44V14H34V16H28L26 23H22L24 16H18L19 23H13L12 16H6L5 21H2Z',
  lmg:'M1 9H14L16 7H19V5H31V7H44V10H59V12H56V14H44V15H33V24H22V15H19L18 23H14L15 15H13L1 19Z',
  knife:'M25 10C20 9 16 8 12 5C8 3 5 2 2 2C4 5 5 10 6 14C7 17 9 19 11 20L25 19H46V10ZM43 14.5A7 7 0 1 1 57 14.5A7 7 0 1 1 43 14.5ZM46.5 14.5A3.5 3.5 0 1 0 53.5 14.5A3.5 3.5 0 1 0 46.5 14.5Z'
}

function key(code:string) {
  const bound = profile.bindings[code]
  return bound.replace(/^ArrowLeft$/, '←').replace(/^ArrowRight$/, '→')
    .replace(/^ArrowUp$/, '↑').replace(/^ArrowDown$/, '↓').replace(/^(Key|Digit)/,'')
}

function mount() {
  const slots = weapons.map((w,i)=>`
    <div data-ui="slot${i}" title="${w.name}">
      <b>${key('Digit'+(i+1))}</b>
      <svg viewBox="0 0 60 26" fill="currentColor"><path fill-rule="evenodd" d="${silhouettes[w.id]}"/></svg>${lock}
    </div>`).join('') + `
    <div data-ui="slotKnife" title="${knife.name}">
      <b>${key('KeyV')}</b>
      <svg viewBox="0 0 60 26" fill="currentColor"><path fill-rule="evenodd" d="${silhouettes.knife}"/></svg><svg></svg>
    </div>`
  root.innerHTML = `
    <div data-ui="scope"></div><div data-ui="damage"></div>
    <div data-ui="wave"><span>Wave <b data-ui="number"></b></span><span><b data-ui="remaining"></b> left</span></div>
    <div data-ui="score">${skull}<b data-ui="kills"></b> kills <b data-ui="cash"></b></div>
    <div data-ui="boss">${skull} The Brute <i><i data-ui="bossHealth"></i></i></div>
    <div data-ui="break"><b data-ui="clear"></b><span data-ui="next"></span><strong>[${key('KeyE')}] Shop</strong></div>
    <div data-ui="reticle"><i></i><i></i><i></i><i></i></div>
    <div data-ui="impact"></div>
    <div data-ui="warning"><svg viewBox="0 0 40 16" fill="currentColor"><path d="M0 15L20 1L40 15L20 10Z"/></svg></div>
    <div data-ui="message"></div>
    <div data-ui="vitals">
      ${cross}<b data-ui="health"></b><i><i data-ui="hpBar"></i></i>
      ${shield}<b data-ui="armor"></b><i><i data-ui="armorBar"></i></i>
    </div>
    <div data-ui="rack">${slots}</div>
    <div data-ui="gun">
      <span data-ui="weapon"></span>
      <div>${cartridges}<b data-ui="mag"></b><span data-ui="reserve"></span></div>
      <i><i data-ui="ammoBar"></i></i>
    </div>
    <div data-ui="reload"></div>`
  root.querySelectorAll<HTMLElement>('[data-ui]').forEach(node => el[node.dataset.ui!] = node)
}

function show(node:HTMLElement,visible:boolean) {
  if (node.hidden === visible) node.hidden = !visible
}
function text(node:HTMLElement, value:string|number) {
  if (node.textContent !== String(value)) node.textContent = String(value)
}
function bar(node:HTMLElement, amount:number) {
  node.style.transform = 'scaleX('+Math.max(0,amount)+')'
}

// Warn about the nearest living threat within eight metres outside the forward arc.
function threats(g:Game) {
  const p=g.player, s=Math.sin(p.yaw), c=Math.cos(p.yaw)
  let distance=64, heading=0, boss=false, left=g.director.pending
  for (const e of g.enemies) {
    if (e.health<=0) continue
    left++
    if (e.model==='Boss') {
      boss=true
      bar(el.bossHealth,e.health/e.max)
    }
    const x=e.x-p.x,z=e.z-p.z,d=x*x+z*z
    if (d>=distance) continue
    const ahead=-x*s-z*c
    if (ahead>0 && ahead*ahead>d*.25) continue
    distance=d
    heading=Math.atan2(x*c-z*s,ahead)
  }
  text(el.remaining,left)
  show(el.boss,boss)
  show(el.warning,distance<64)
  if (distance<64) {
    el.warning.style.transform='translate(-50%,-50%) rotate('+heading+'rad)'
    el.warning.style.opacity=String(1-distance*.011)
  }
}

export function hud(g:Game) {
  if (!root.firstChild) mount()
  const {player:p,guns:a,director:d}=g
  const n=a.slot, w=a.current, ammo=a.ammo[n], reserve=a.reserve[n]
  threats(g)
  text(el.number,String(d.wave).padStart(2,'0'))
  text(el.kills,g.kills)
  text(el.cash,'$'+g.cash)
  show(el.break,d.wait>0)
  if (d.wait>0) {
    text(el.clear,'Wave '+d.wave+' clear  +$'+d.current.reward)
    const next=waves[d.wave]
    text(el.next,(next.queue.includes('Boss')?'Boss wave':'Wave '+(d.wave+1))+' in '+Math.ceil(d.wait)+'s')
  }
  text(el.health,p.health)
  text(el.armor,p.armor)
  bar(el.hpBar,p.health/100)
  bar(el.armorBar,p.armor/100)
  el.vitals.classList.toggle('critical',p.health<=25)
  text(el.mag,a.knife?'—':ammo)
  text(el.reserve,a.knife?'':'/ '+reserve)
  text(el.weapon,a.knife?knife.name:w.name+'  '+'+'.repeat(a.levels[n]))
  el.gun.classList.toggle('low',!a.knife&&ammo<=w.mag*.2)
  bar(el.ammoBar,a.knife?1:a.reload?1-a.reload/a.total:ammo/w.mag)
  text(el.reload,a.knife?'':a.reload?'Reloading':!ammo&&!reserve?'Out of ammo':ammo<=w.mag*.2&&reserve?'['+key('KeyR')+'] Reload':'')
  for (let i=0;i<weapons.length;i++) {
    const slot=el['slot'+i]
    slot.classList.toggle('active',!a.knife&&i===n)
    slot.classList.toggle('locked',!g.owned[i])
  }
  el.slotKnife.classList.toggle('active',a.knife)
  text(el.message,g.time<g.messageUntil?g.message:'')
  const scoped=w.id==='sniper' && a.aim>.88
  show(el.scope,scoped)
  el.damage.style.opacity=String(Math.min(1,g.damage*2+(p.health<26?.28:0)))
  el.reticle.style.setProperty('--gap',Math.round((5+(p.moving?3:0)+w.spread*75)*(1-a.aim)+a.kick*180)+'px')
  el.reticle.classList.toggle('ads',a.aim>.85)
  show(el.impact,g.hit>0)
  if (g.hit) el.impact.classList.toggle('head',g.head)
}
