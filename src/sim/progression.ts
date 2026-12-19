import type {Game} from './game'
import {weapons} from './weapons'
import {waves, difficulties} from './waves'

const storageKey = 'deadshift.profile.v1'
const actions = ['KeyW','KeyS','KeyA','KeyD','KeyR','KeyE','Space','ShiftLeft','ControlLeft',
  ...weapons.map((_, i) => 'Digit' + (i + 1)), 'KeyV', 'KeyF']   // ... Knife, Inspect
export const unlockAt = [0,0,0,2,4,3,5,7]
// Crouch defaults to C: browsers never let a page block Ctrl+W, so Ctrl+forward would close the tab.
export const defaults = Object.fromEntries(actions.map(code => [code, code === 'ControlLeft' ? 'KeyC' : code])) as Record<string,string>
export const profile = {
  best: 0, record: 0, difficulty: 1, slot: 0, quality: 1, volume: .65, sensitivity: 1, assist: 0,
  healthBars: 1, minimap: 1,
  bindings: {...defaults}
}

export function available(slot: number) {
  return profile.best >= unlockAt[slot]
}
// Classic ten-wave clear mark derived from the saved best-wave record; no separate persisted field.
export const cleared = () => profile.best >= waves.length

function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!stored || typeof stored !== 'object') return
    function read(key: Exclude<keyof typeof profile,'bindings'>, max: number, min=0, integer=true) {
      const n = stored[key]
      if (Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n))) profile[key] = n
    }
    read('best', waves.length)
    read('record', Number.MAX_SAFE_INTEGER)
    read('difficulty', difficulties.length - 1)
    read('quality', 2)
    read('assist', 3)
    read('healthBars', 1)
    read('minimap', 1)
    read('volume', 1, 0, false)
    read('sensitivity', 5, .1, false)
    read('slot', weapons.length - 1)
    if (!available(profile.slot)) profile.slot = 0
    // Older saves lack newer actions. Those keep their defaults unless a saved key displaces one,
    // which then takes the key the displacing action vacated, as a rebind swap would.
    const saved = actions.filter(action => stored.bindings?.[action] !== undefined)
    const codes = saved.map(action => stored.bindings[action]), b = profile.bindings
    if (new Set(codes).size === codes.length &&
        codes.every(c => typeof c === 'string' && /^[A-Za-z][A-Za-z0-9]{0,31}$/.test(c) && c !== 'Escape')) {
      saved.forEach((action,i) => {
        const old = actions.find(k => b[k] === codes[i])
        if (old) b[old] = b[action]
        b[action] = codes[i]
      })
    }
  } catch { /* Missing or corrupt storage leaves playable defaults. */ }
}
load()

export function save() {
  try {
    // Another tab may have raised the records since this page loaded. Never lower them.
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Number.isInteger(stored?.best)) profile.best = Math.max(profile.best, Math.min(stored.best, waves.length))
    if (Number.isSafeInteger(stored?.record)) profile.record = Math.max(profile.record, stored.record)
  } catch { /* Corrupt storage is overwritten below. */ }
  try { localStorage.setItem(storageKey, JSON.stringify(profile)) }
  catch { /* Private browsing may limit records to the current page. */ }
}

export function finish(g: Game) {
  profile.best = Math.max(profile.best, g.director.completed)
  profile.record = Math.max(profile.record, g.kills)
  save()
}

// Unlocks grant a starting choice. In-run purchases never change that choice.
export function prepare(g: Game) {
  g.guns.slot = available(profile.slot) ? profile.slot : 0
  g.owned = weapons.map((_, i) => i === g.guns.slot)
}

export function offers(g: Game) {
  const p = g.player, a = g.guns, slot = a.slot, level = a.levels[slot]
  function offer(label: string, price: number, useful: () => boolean, apply: () => void) {
    const enabled = () => p.health > 0 && g.cash >= price && useful()
    return {label, price, disabled: !enabled(), buy() {
      if (!enabled()) return
      g.cash -= price
      apply()
    }}
  }
  const list = [
    offer(a.current.name + (level === 3 ? ' · MAX' : ' +25% damage'), 200 + level * 175,
      () => a.slot === slot && level < 3 && a.levels[slot] === level,
      () => a.levels[slot]++),
    offer('Armor +40', 120, () => p.armor < 100, () => p.armor = Math.min(100,p.armor + 40)),
    offer('Health +40', 100, () => p.health < 100, () => p.health = Math.min(100,p.health + 40)),
    offer('Refill reserves', 80, () => weapons.some((w,i) => g.owned[i] && a.reserve[i] < w.reserve),
      () => weapons.forEach((w,i) => { if (g.owned[i]) a.reserve[i] = w.reserve }))
  ]
  const prices = [100,250,300,325,500,350,425,600]
  weapons.forEach((w,i) => {
    if (!g.owned[i]) list.push(offer(w.name, prices[i], () => !g.owned[i], () => {
      g.owned[i] = true
      g.select(i)
    }))
  })
  return list
}
