import type {Game} from '../sim/game'
import {offers,profile} from '../sim/progression'
import {weapons,knife} from '../sim/weapons'
import {waves} from '../sim/waves'
import {thumbs} from '../render/thumbs'
import {silhouettes} from './hud'
import {icon} from './identity'
import './shop.css'

// Between-wave buy screen: weapon columns by category, a gear column and a live stat readout.
// Buttons keep the menu's data-id actions: buy:<offer index> and equip:<weapon index>.
const columns:[string,string[]][][]=[
  [['Sidearms',['pistol','revolver']]],
  [['SMGs',['smg']],['Shotguns',['shotgun']]],
  [['Rifles',['rifle','burst']]],
  [['Snipers',['sniper']],['Heavy',['lmg']]],
]
const glyph=(d:string)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd"><path d="${d}"/></svg>`
const glyphs={
  upgrade:glyph('M12 2L20 10H15V16H9V10H4ZM4 18H20V20H4ZM4 21H20V23H4Z'),
  armor:glyph('M3 5L12 2L21 5V11Q21 17 12 22Q3 17 3 11ZM12 5V18Q18 14 18 11V7Z'),
  health:glyph('M9 2H15V9H22V15H15V22H9V15H2V9H9Z'),
  refill:glyph('M2 21V9L5 3L8 9V21ZM10 21V9L13 3L16 9V21ZM18 21V9L20 4L22 9V21Z'),
}
const picture=(id:string)=>thumbs[id]?`<img class="gun" alt="" src="${thumbs[id]}">`:`<svg class="gun" aria-hidden="true" viewBox="0 0 60 26" fill="currentColor"><path d="${silhouettes[id]}"/></svg>`
const damage=(w:typeof weapons[number],level=0)=>Math.round(w.damage*(1+level*.25))+(w.pellets>1?'×'+w.pellets:'')
const mode=(w:typeof weapons[number])=>w.auto?'Auto':w.burst>1?w.burst+'-round burst':w.pellets>1?'Pump':'Semi'
const plural:Record<string,string>={Walker:'Walkers',Runner:'Runners',Tank:'Tanks',Spitter:'Spitters',Boss:'Brute'}

// Offer order mirrors progression.offers(): four gear offers, then each unowned weapon in slot order.
const keys=(g:Game)=>['upgrade','armor','health','refill',...weapons.filter((_,i)=>!g.owned[i]).map(w=>w.id)]
let flash={key:'',ok:false,text:''}
export function purchase(g:Game,index:number){
  const o=offers(g)[index],key=keys(g)[index]
  if(!o)return
  const cash=g.cash
  o.buy()
  const ok=g.cash<cash,name=weapons.find(w=>w.id===key)?.name??o.label
  flash={key,ok,text:ok?`Purchased <b>${name}</b> &minus;$${o.price}`:cash<o.price?`Need <b>$${o.price-cash}</b> more for ${name}`:`${name} <b>${key==='upgrade'?'is maxed':'is full'}</b>`}
}

const info:Record<string,string>={}
let home=''
// Fallback removal for the purchase toast when reduced motion disables its animationend.
let toastTimer=0
const stat=(label:string,value:string|number)=>`<div><small>${label}</small><b>${value}</b></div>`
function weaponInfo(g:Game,i:number){
  const w=weapons[i],level=g.owned[i]?g.guns.levels[i]:0
  return `<h3>${w.name}<span>${mode(w)}</span></h3><div class="stats">${stat('Damage',damage(w,level)+(level?' <em>+'+level*25+'%</em>':''))}${stat('Headshot','×'+w.head)}${stat('Fire rate',w.rpm+' rpm')}${stat('Magazine',w.mag)}${stat('Reserve',w.reserve)}${stat('Reload',w.reload+'s')}${stat('Range',w.range+'m')}</div>`
}

export function shop(g:Game){
  const list=offers(g),order=keys(g),a=g.guns,p=g.player,cash=g.cash
  const at=(key:string)=>order.indexOf(key)
  const fx=(key:string)=>flash.key===key?(flash.ok?' flash':' deny'):''
  const price=(o:{price:number})=>cash<o.price?`<span class="cost short">$${o.price}</span><span class="need">Need $${o.price-cash} more</span>`:`<span class="cost">$${o.price}</span>`
  for(const k in info)delete info[k]
  const card=(id:string)=>{
    const i=weapons.findIndex(w=>w.id===id),w=weapons[i]
    if(i<0)return ''
    const line=`<span class="line">${damage(w)} dmg · ${w.rpm} rpm · ${w.mag} mag</span>`
    if(g.owned[i]){
      const equipped=i===a.slot&&!a.knife,level=a.levels[i]
      info['equip:'+i]=weaponInfo(g,i)
      return `<button data-id="equip:${i}" class="card owned${equipped?' equipped':''}${fx(id)}"><span class="tag">${equipped?'Equipped':'Owned'}${level?' · +'+level*25+'%':''}</span>${picture(id)}<span class="name">${w.name}</span>${line}<span class="price"><span class="cost">${equipped?'In hand':'Click to equip'}</span></span></button>`
    }
    const k=at(id),o=list[k]
    info['buy:'+k]=weaponInfo(g,i)
    return `<button data-id="buy:${k}" class="card ${o.disabled?'locked':'ready'}${fx(id)}"${o.disabled?' aria-disabled="true"':''}>${picture(id)}<span class="name">${w.name}</span>${line}<span class="price">${price(o)}</span></button>`
  }
  const level=a.levels[a.slot],armorState=p.armor>=100,healthState=p.health>=100
  const refillFull=!weapons.some((w,i)=>g.owned[i]&&a.reserve[i]<w.reserve)
  const gear=(key:keyof typeof glyphs,title:string,note:string,full:boolean,fullText:string,extra='',detail='')=>{
    const k=at(key),o=list[k]
    info['buy:'+k]=`<h3>${title}<span>Gear</span></h3><p>${detail}</p>`
    const state=full?'maxed':o.disabled?'locked':'ready'
    return `<button data-id="buy:${k}" class="gear ${state}${fx(key)}"${o.disabled?' aria-disabled="true"':''}>${glyphs[key]}<span class="name">${title}${extra}</span><span class="line">${note}</span><span class="price">${full?`<span class="cost">${fullText}</span>`:price(o)}</span></button>`
  }
  const pips='<span class="pips">'+[0,1,2].map(n=>`<i class="${n<level?'on':''}"></i>`).join('')+'</span>'
  const next=waves[g.director.wave],counts:Record<string,number>={}
  for(const kind of next?.queue??[])counts[kind]=(counts[kind]??0)+1
  const mix=Object.entries(counts).map(([k,n])=>n+' '+(n>1?plural[k]:k==='Boss'?'Brute':k)).join(', ')
  const hint=next?`Next · Wave ${g.director.wave+1} &nbsp;<b>${next.queue.length} infected</b> &nbsp;<span class="mix">${mix}</span>`:''
  const held=a.knife?-1:a.slot
  const toast=flash.text?`<div class="toast ${flash.ok?'ok':'no'}" role="status">${flash.text}</div>`:''
  if(toast){
    clearTimeout(toastTimer)
    toastTimer=window.setTimeout(()=>{document.querySelector('main.shop .toast')?.remove()},2300)
  }
  flash={key:'',ok:false,text:''}
  const store=columns.map(col=>'<div class="col">'+col.map(([name,ids])=>`<div class="cat">${name}</div>`+ids.map(card).join('')).join('')+'</div>').join('')
  const gearCol=`<div class="col gearcol"><div class="cat">Gear</div>
    ${gear('upgrade',a.current.name,level===3?'Damage maxed':`Damage +25% · ${level}/3`,level===3,'MAX',pips,`Permanently raises ${a.current.name} damage by 25% for this run. Level ${level} of 3.`)}
    ${gear('armor','Armor +40',`Armor ${Math.round(p.armor)} / 100`,armorState,'Full','','Absorbs incoming damage before health. Caps at 100.')}
    ${gear('health','Health +40',`Health ${Math.round(p.health)} / 100`,healthState,'Full','','Restores 40 health. Caps at 100.')}
    ${gear('refill','Refill reserves',refillFull?'All reserves full':'Tops up owned guns',refillFull,'Full','','Refills the reserve ammo of every weapon you own.')}</div>`
  const first=held>=0?weaponInfo(g,held):`<h3>${knife.name}<span>Melee</span></h3><p>Your knife is always with you.</p>`
  home=first
  return `<section class="panel"><header class="bar">
      <div class="title"><h2>Supply drop</h2><span>Wave ${g.director.wave} cleared</span></div>
      <div class="hintbox"><div class="hint">${hint}</div>${toast}</div>
      <div class="cash"><small>Cash</small><b>$${cash}</b></div>
    </header>
    <div class="store">${store}${gearCol}</div>
    <footer class="foot">
      <div class="detail" aria-live="polite">${first}</div>
      <div class="go"><button data-id="resume" class="primary">${icon('play')}Return to street</button><p><kbd>${keyName(profile.bindings.KeyE)}</kbd> or <kbd>Esc</kbd> to close · Upgrades last this run</p></div>
    </footer></section>`
}
const keyName=(code:string)=>({ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'} as Record<string,string>)[code]??code.replace(/^(Digit|Key)/,'').replace(/(Left|Right)$/,'')

// Hover or focus shows a card's full stats; leaving the cards restores the weapon in hand.
const main=document.querySelector('main')!
function show(e:Event){
  if(main.className!=='shop')return
  const box=main.querySelector('.detail'),id=(e.target as Element).closest?.('button')?.getAttribute('data-id')
  const key=id&&info[id]?id:''
  if(box&&box.getAttribute('data-for')!==key){box.innerHTML=key?info[key]:home;box.setAttribute('data-for',key)}
}
// The toast's animation ends, then removed, so the wave hint underneath returns (and stays stable between purchases).
main.addEventListener('animationend',e=>{
  const t=e.target as HTMLElement
  if(t.classList?.contains('toast'))t.remove()
})
main.addEventListener('mouseover',show)
main.addEventListener('focusin',show)
