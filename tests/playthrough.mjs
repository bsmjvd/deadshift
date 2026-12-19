// 7H playthrough test: BOT RUN (input-driven, NOT human play).
//
// ALLOWED CONTROL SURFACE (everything this driver is permitted to touch):
//   - new Game(1) (Survivor) and, once before the run, profile.slot = starter + prepare(g) for loadout setup
//   - keyboard: the Set passed to g.step(keys, 1/60) (KeyW/KeyA/KeyS/KeyD/ShiftLeft)
//   - mouse look: p.look(dx, dy, sensitivity)
//   - mouse buttons: input flags g.aiming and g.firing
//   - trigger/actions: g.fire(), g.reload(), g.select(slot)
//   - shop: offers(g)[i].buy() (driver only reads labels/prices/disabled)
//
// The driver NEVER writes player health/armor/position, ammo/reserve/cooldowns/levels,
// weapon ownership, enemies, director wave/completed/wait/index, cash, kills, byType or shots.
// All state changes happen inside production code through the normal game clock.
// The only property assignments on game objects in this file are g.aiming and g.firing;
// assertDriverSourcePurity() below enforces that before any run.
//
// Math.random is seeded per run with a fixed LCG ONLY for harness determinism, then restored.
// The bot is a scripted player, not evidence of human play.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {Game} from '../src/sim/game.ts'
import {weapons} from '../src/sim/weapons.ts'
import {waves} from '../src/sim/waves.ts'
import {offers, prepare, profile} from '../src/sim/progression.ts'
import {wallDistance} from '../src/sim/world.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const REPORT_DIR = path.join(ROOT, 'test-results', 'playthrough')
const DT = 1 / 60
const DIFFICULTY = 1
const DIFFICULTY_NAME = 'Survivor'
const MAX_SECONDS = 1200
const WAVE_COUNT = waves.length
const EXPECTED_KILLS = 189
const EXPECTED_BY_TYPE = {Walker: 94, Runner: 60, Tank: 17, Spitter: 17, Boss: 1}

const STARTERS = {
  2: {key: 'carbine', name: 'AR-6 Carbine', seed: 42},
  0: {key: 'pistol', name: 'K9 Pistol', seed: 7},
}

const round = (value, digits = 2) => {
  if (!Number.isFinite(value)) return value
  const factor = 10 ** digits
  const result = Math.round((value + Number.EPSILON) * factor) / factor
  return result === 0 ? 0 : result
}

function lcg(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

// Static proof that the driver source only assigns the two allowed input flags.
function assertDriverSourcePurity() {
  const source = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8')
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
  const assignment = /\b(g|p|d|a)((?:\.[A-Za-z_$][\w$]*)+)(\s*\[[^\]]*\])?\s*=(?!=)/g
  const allowed = new Set(['g.aiming', 'g.firing'])
  const violations = []
  let match
  while ((match = assignment.exec(code))) {
    const target = match[1] + match[2] + (match[3] ?? '')
    if (!allowed.has(match[1] + match[2])) violations.push(target.trim())
  }
  if (violations.length) {
    throw new Error(`driver source writes forbidden game state: ${violations.join(', ')}`)
  }
  return true
}

function assertFiniteNumber(value, label) {
  assert.equal(typeof value, 'number', `${label} must be a number`)
  assert.ok(Number.isFinite(value), `${label} must be finite; got ${value}`)
}

function runBot(starterId, seed, maxSeconds = MAX_SECONDS) {
  const cfg = STARTERS[starterId]
  if (!cfg) throw new Error(`unsupported starter ${starterId}`)
  assert.equal(weapons[starterId].name, cfg.name, 'starter config must match weapons table')

  const g = new Game(DIFFICULTY)
  profile.slot = starterId
  prepare(g) // production loadout setup: slot + ownership only; no direct state writes by driver
  assert.equal(g.guns.slot, starterId, 'prepare(g) must equip the requested starter')
  assert.equal(g.owned[starterId], true, 'prepare(g) must own the requested starter')

  const p = g.player
  const a = g.guns
  const d = g.director
  const keys = new Set()
  const maxTicks = Math.round(maxSeconds / DT)

  const wavesLog = []
  const purchasesLog = []
  const purchasesByWave = new Map()
  const recent = []

  let tick = 0
  let activeWave = d.wave
  let lastCompleted = d.completed
  let lastShopCompleted = -1
  let waveStartTime = 0
  let waveStartKills = g.kills
  let waveStartShots = g.shots
  let waveDamageDealt = 0
  let waveDamageTaken = 0
  let waveHits = 0
  let waveHeadHits = 0
  let totalDamageDealt = 0
  let totalDamageTaken = 0
  let totalHits = 0
  let totalHeadHits = 0
  let inBreak = false
  let breakStart = null
  let pendingRecord = null

  const orbitRadius = 3.8
  let orbitDir = 1

  function lookAt(tx, ty, tz) {
    const dx = tx - p.x
    const dz = tz - p.z
    const dist = Math.hypot(dx, dz)
    if (dist < 1e-6) return
    const yaw = Math.atan2(-dx, -dz)
    const pitch = Math.atan2(ty - p.eye, dist)
    p.look((p.yaw - yaw) / 0.002, (p.pitch - pitch) / 0.002, 1)
  }

  function chooseTarget() {
    let best = null
    let bestScore = Infinity
    for (const e of g.enemies) {
      if (e.health <= 0) continue
      const dx = e.x - p.x
      const dz = e.z - p.z
      const dist = Math.hypot(dx, dz)
      if (dist > 45) continue
      // Aim at the species head height (realistic hunched rigs carry their heads well below 1.6 m).
      const headY = e.spec.hit.y * e.scale
      const yaw = Math.atan2(-dx, -dz)
      const dir = {x: -Math.sin(yaw), z: -Math.cos(yaw)}
      const slope = Math.tan(Math.atan2(headY - p.eye, dist))
      const wall = Math.min(wallDistance(p, dir, p.eye, slope), 70)
      if (wall < dist - 0.6) continue
      const priority = e.model === 'Runner' ? 0.7 : e.model === 'Spitter' ? 0.8 : e.model === 'Boss' ? 1.1 : 1
      const score = dist * priority
      if (score < bestScore) {
        bestScore = score
        best = e
      }
    }
    return best
  }

  function recordPurchase(o) {
    if (!o || o.disabled) return false
    const before = g.cash
    o.buy()
    const spent = before - g.cash
    if (spent <= 0) return false
    const afterWave = d.completed
    purchasesLog.push({afterWave, item: o.label, price: spent, time: round(g.time, 2)})
    let list = purchasesByWave.get(afterWave)
    if (!list) {
      list = []
      purchasesByWave.set(afterWave, list)
    }
    list.push({item: o.label, price: spent})
    return true
  }

  function shop() {
    if (d.wait <= 0 || lastShopCompleted === d.completed) return
    lastShopCompleted = d.completed
    let bought = true
    let guard = 0
    while (bought && guard++ < 24) {
      bought = false
      const list = offers(g)
      const find = prefix => list.find(o => o.label.startsWith(prefix))
      // 1. buy the rifle when it is not owned yet (starter pistol/shotgun)
      if (!g.owned[2] && g.guns.slot !== 2) {
        const o = find('AR-6 Carbine')
        if (o && !o.disabled && recordPurchase(o)) {
          bought = true
          continue
        }
      }
      // 2. emergency health / armor top-ups
      const hp = find('Health +40')
      if (p.health < 70 && hp && !hp.disabled && recordPurchase(hp)) {
        bought = true
        continue
      }
      const armor = find('Armor +40')
      if (p.armor < 60 && armor && !armor.disabled && recordPurchase(armor)) {
        bought = true
        continue
      }
      // 3. damage upgrade for the active weapon
      const dmg = list.find(o => o.label.includes('damage') && !o.label.includes('MAX'))
      if (dmg && !dmg.disabled && recordPurchase(dmg)) {
        bought = true
        continue
      }
      // 4. refill reserves when low
      const w = g.guns.current
      if (g.guns.reserve[g.guns.slot] < w.reserve * 0.35) {
        const refill = find('Refill reserves')
        if (refill && !refill.disabled && recordPurchase(refill)) {
          bought = true
          continue
        }
      }
      // 5. buffer health / armor
      const hp2 = find('Health +40')
      if (p.health < 100 && hp2 && !hp2.disabled && recordPurchase(hp2)) {
        bought = true
        continue
      }
      const armor2 = find('Armor +40')
      if (p.armor < 100 && armor2 && !armor2.disabled && recordPurchase(armor2)) {
        bought = true
        continue
      }
    }
  }

  let outcome = 'running'
  for (; tick < maxTicks && p.health > 0 && !g.won; tick++) {
    if (d.wait > 0) shop()

    // Observation snapshot before any input for this tick.
    const prevEnemies = new Map()
    for (const e of g.enemies) prevEnemies.set(e, e.health)
    const prevPlayerTotal = p.health + p.armor
    const prevShots = g.shots
    const prevKills = g.kills
    const prevImpacts = g.impacts.length

    const actions = {reload: false, select: null, fire: false}
    const curW = a.current

    // ---- inputs only (allowed control surface) ----
    if (!a.reload && !a.swap && a.ammo[a.slot] === 0 && a.reserve[a.slot] > 0) {
      g.reload()
      actions.reload = true
    }
    if (g.owned[2] && a.slot !== 2 && !a.swap) {
      g.select(2)
      actions.select = 2
    }

    const target = chooseTarget()
    if (target) {
      lookAt(target.x, target.spec.hit.y * target.scale, target.z)
      g.aiming = true
    } else {
      g.aiming = false
    }

    // Kiting orbit around the open central intersection + enemy avoidance + useful pickups.
    const ang = Math.atan2(p.z, p.x)
    let tx = -Math.sin(ang) * orbitDir
    let tz = Math.cos(ang) * orbitDir
    const r = Math.hypot(p.x, p.z)
    if (r > orbitRadius + 1) {
      tx += -p.x / r * 1.2
      tz += -p.z / r * 1.2
    } else if (r < orbitRadius - 1) {
      tx += p.x / r * 0.6
      tz += p.z / r * 0.6
    }
    for (const e of g.enemies) {
      if (e.health <= 0) continue
      const dx = p.x - e.x
      const dz = p.z - e.z
      const dd = Math.hypot(dx, dz)
      if (dd < 6) {
        const f = (6 - dd) / 6
        tx += dx / (dd || 1) * (2.5 * f)
        tz += dz / (dd || 1) * (2.5 * f)
      }
    }
    for (const it of g.items) {
      if (it.type === 'Acid' || it.life <= 0) continue
      const want = (it.type === 'Medkit' && p.health < 95) ||
        (it.type === 'Armor' && p.armor < 95) ||
        (it.type === 'Ammo' && a.reserve[a.slot] < curW.reserve * 0.5)
      if (!want) continue
      const dx = it.x - p.x
      const dz = it.z - p.z
      const dd = Math.hypot(dx, dz)
      if (dd < 10) {
        const f = (10 - dd) / 10
        tx += dx / (dd || 1) * 2.2 * f
        tz += dz / (dd || 1) * 2.2 * f
      }
    }
    if (Math.abs(p.x) > 40 || Math.abs(p.z) > 40) orbitDir *= -1
    const tl = Math.hypot(tx, tz) || 1
    tx /= tl
    tz /= tl
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const fwd = tx * (-s) + tz * (-c)
    const rgt = tx * c + tz * (-s)
    keys.clear()
    const dead = 0.35
    if (fwd > dead) keys.add('KeyW')
    else if (fwd < -dead) keys.add('KeyS')
    if (rgt > dead) keys.add('KeyD')
    else if (rgt < -dead) keys.add('KeyA')
    if (keys.size) keys.add('ShiftLeft')

    const canShoot = !!(target && !a.reload && !a.swap && a.ammo[a.slot] > 0 && !a.queued)
    if (canShoot) {
      if (curW.auto) {
        g.firing = true
      } else {
        g.firing = false
        g.fire()
        actions.fire = true
      }
    } else {
      g.firing = false
    }

    g.step(keys, DT)

    // ---- measure this tick from observed state changes ----
    let tickDamageDealt = 0
    const present = new Set()
    for (const e of g.enemies) {
      present.add(e)
      if (prevEnemies.has(e)) {
        const before = Math.max(0, prevEnemies.get(e))
        const after = Math.max(0, e.health)
        if (before > after) tickDamageDealt += before - after
      }
    }
    for (const [e, beforeRaw] of prevEnemies) {
      if (!present.has(e)) {
        const before = Math.max(0, beforeRaw)
        if (before > 0) tickDamageDealt += before
      }
    }
    const tickDamageTaken = Math.max(0, prevPlayerTotal - (p.health + p.armor))
    const tickShots = g.shots - prevShots
    const tickKills = g.kills - prevKills
    let tickHits = 0
    let tickHeadHits = 0
    if (g.impacts.length > prevImpacts) {
      for (let i = prevImpacts; i < g.impacts.length; i++) {
        const imp = g.impacts[i]
        if (imp.blood) {
          tickHits++
          if (imp.head) tickHeadHits++
        }
      }
    }

    totalDamageDealt += tickDamageDealt
    totalDamageTaken += tickDamageTaken
    totalHits += tickHits
    totalHeadHits += tickHeadHits

    if (inBreak && pendingRecord) {
      if (tickKills) pendingRecord.kills += tickKills
      if (tickShots) {
        pendingRecord.shots += tickShots
        pendingRecord.ammoUsed += tickShots
      }
      if (tickDamageDealt) pendingRecord.damageDealt = round(pendingRecord.damageDealt + tickDamageDealt, 3)
      if (tickDamageTaken) pendingRecord.damageTaken = round(pendingRecord.damageTaken + tickDamageTaken, 3)
      if (tickHits) pendingRecord.hits += tickHits
      if (tickHeadHits) pendingRecord.headHits += tickHeadHits
    } else {
      waveDamageDealt += tickDamageDealt
      waveDamageTaken += tickDamageTaken
      waveHits += tickHits
      waveHeadHits += tickHeadHits
    }

    // recent ring for failure diagnostics
    let nearest = null
    for (const e of g.enemies) {
      if (e.health <= 0) continue
      const dd = Math.hypot(e.x - p.x, e.z - p.z)
      if (!nearest || dd < nearest.distance) {
        nearest = {model: e.model, health: round(e.health, 1), distance: round(dd, 2), x: round(e.x, 2), z: round(e.z, 2)}
      }
    }
    recent.push({
      tick,
      time: round(g.time, 3),
      wave: d.wave,
      completed: d.completed,
      phase: inBreak ? 'break' : 'combat',
      player: {x: round(p.x, 2), z: round(p.z, 2), yaw: round(p.yaw, 3), pitch: round(p.pitch, 3), health: p.health, armor: p.armor},
      weapon: {slot: a.slot, name: a.current.name, ammo: a.ammo[a.slot], reserve: a.reserve[a.slot], reload: round(a.reload, 2), swap: round(a.swap, 2)},
      inputs: {keys: [...keys].sort().join('+'), aiming: g.aiming, firing: g.firing, fired: actions.fire, reloaded: actions.reload, selected: actions.select},
      target: target ? {model: target.model, health: round(target.health, 1), distance: round(Math.hypot(target.x - p.x, target.z - p.z), 2)} : null,
      nearest,
      enemiesAlive: g.enemies.filter(e => e.health > 0).length,
      pending: d.pending,
      cash: g.cash,
      kills: g.kills,
      shots: g.shots,
    })
    if (recent.length > 24) recent.shift()

    // wave completion: director.completed increments on the completion step
    if (d.completed > lastCompleted) {
      const recPurchases = purchasesByWave.get(d.completed) ?? []
      purchasesByWave.set(d.completed, recPurchases)
      const record = {
        wave: d.completed,
        seconds: round(g.time - waveStartTime, 2),
        breakSeconds: 0,
        kills: g.kills - waveStartKills,
        damageDealt: round(waveDamageDealt, 3),
        damageTaken: round(waveDamageTaken, 3),
        shots: g.shots - waveStartShots,
        ammoUsed: g.shots - waveStartShots,
        hits: waveHits,
        headHits: waveHeadHits,
        ammoLeft: {slot: a.slot, weapon: a.current.name, mag: a.ammo[a.slot], reserve: a.reserve[a.slot], total: a.ammo[a.slot] + a.reserve[a.slot]},
        purchases: recPurchases,
        money: g.cash,
        health: p.health,
        armor: p.armor,
        outcome: d.won ? 'victory' : 'cleared',
        completed: true,
      }
      wavesLog.push(record)
      lastCompleted = d.completed
      pendingRecord = record
      breakStart = g.time
      inBreak = true
      waveDamageDealt = 0
      waveDamageTaken = 0
      waveHits = 0
      waveHeadHits = 0
    }

    // next wave begins when director.wave increments after the real-time break
    if (d.wave !== activeWave) {
      if (pendingRecord) {
        pendingRecord.breakSeconds = round(g.time - breakStart, 2)
        pendingRecord = null
      }
      activeWave = d.wave
      inBreak = false
      waveStartTime = g.time
      waveStartKills = g.kills
      waveStartShots = g.shots
      waveDamageDealt = 0
      waveDamageTaken = 0
      waveHits = 0
      waveHeadHits = 0
      breakStart = null
    }
  }

  outcome = g.won ? 'victory' : p.health <= 0 ? 'defeat' : 'timeout'

  if (pendingRecord) {
    pendingRecord.breakSeconds = d.won ? 0 : round(g.time - breakStart, 2)
    pendingRecord = null
  } else if (!g.won) {
    // partial record for the failing active wave (diagnostics; not present on a win)
    const recPurchases = purchasesByWave.get(d.wave) ?? []
    purchasesByWave.set(d.wave, recPurchases)
    wavesLog.push({
      wave: d.wave,
      seconds: round(g.time - waveStartTime, 2),
      breakSeconds: 0,
      kills: g.kills - waveStartKills,
      damageDealt: round(waveDamageDealt, 3),
      damageTaken: round(waveDamageTaken, 3),
      shots: g.shots - waveStartShots,
      ammoUsed: g.shots - waveStartShots,
      hits: waveHits,
      headHits: waveHeadHits,
      ammoLeft: {slot: a.slot, weapon: a.current.name, mag: a.ammo[a.slot], reserve: a.reserve[a.slot], total: a.ammo[a.slot] + a.reserve[a.slot]},
      purchases: recPurchases,
      money: g.cash,
      health: p.health,
      armor: p.armor,
      outcome,
      completed: false,
    })
  }

  const activeSeconds = round(wavesLog.reduce((sum, w) => sum + w.seconds, 0), 2)
  const breakSeconds = round(wavesLog.reduce((sum, w) => sum + w.breakSeconds, 0), 2)
  const totalSpent = purchasesLog.reduce((sum, item) => sum + item.price, 0)
  const summary = {
    won: g.won,
    completed: d.completed,
    wave: d.wave,
    seconds: round(g.time, 2),
    activeSeconds,
    breakSeconds,
    kills: g.kills,
    byType: {...g.byType},
    shots: g.shots,
    hits: totalHits,
    headHits: totalHeadHits,
    damageDealt: round(totalDamageDealt, 3),
    damageTaken: round(totalDamageTaken, 3),
    health: p.health,
    armor: p.armor,
    cash: g.cash,
    purchases: purchasesLog.length,
    totalSpent,
    reserve: a.reserve[a.slot],
    ammoLeft: {slot: a.slot, weapon: a.current.name, mag: a.ammo[a.slot], reserve: a.reserve[a.slot], total: a.ammo[a.slot] + a.reserve[a.slot]},
    levels: [...a.levels],
    owned: g.owned.map(Boolean),
  }

  let diagnostics = null
  if (!g.won) {
    const lastTicks = recent.slice(-20)
    diagnostics = {
      failingWave: d.wave,
      completed: d.completed,
      outcome,
      farthestProgress: {
        wave: d.wave,
        completed: d.completed,
        wavesCompleted: wavesLog.filter(w => w.completed).length,
        kills: g.kills,
        time: round(g.time, 2),
      },
      director: {wave: d.wave, completed: d.completed, wait: round(d.wait, 2), index: d.index, pending: d.pending},
      remainingEnemies: g.enemies.filter(e => e.health > 0).map(e => ({
        model: e.model,
        health: round(e.health, 2),
        x: round(e.x, 2),
        z: round(e.z, 2),
        distance: round(Math.hypot(e.x - p.x, e.z - p.z), 2),
      })),
      pendingQueue: d.current.queue.slice(d.index),
      playerSupplies: {
        health: p.health,
        armor: p.armor,
        cash: g.cash,
        items: g.items.map(it => ({type: it.type, x: round(it.x, 2), z: round(it.z, 2), life: round(it.life, 2), amount: round(it.amount, 2)})),
        activeWeapon: {slot: a.slot, name: a.current.name, ammo: a.ammo[a.slot], reserve: a.reserve[a.slot], reload: round(a.reload, 2)},
        owned: g.owned.map((owned, slot) => owned ? slot : null).filter(v => v !== null),
        levels: [...a.levels],
      },
      lastViablePlayerAction: lastTicks.length ? lastTicks[lastTicks.length - 1] : null,
      lastTicks,
      lastPurchases: purchasesLog.slice(-10),
    }
  }

  const report = {
    meta: {
      driver: 'bot (input-driven, not human play)',
      label: 'BOT RUN (not human play)',
      starterId,
      starterName: weapons[starterId].name,
      starterKey: cfg.key,
      seed: seed >>> 0,
      seedHex: `0x${(seed >>> 0).toString(16)}`,
      seeding: 'Fixed per-starter LCG reseeds Math.random for harness determinism only; original Math.random restored after each run.',
      difficulty: DIFFICULTY_NAME,
      difficultyId: DIFFICULTY,
      gameVersion: 'deadshift (Survivor sim, base HEAD aff49c9 worktree)',
      time: new Date().toISOString(),
      node: process.version,
      runtimeMs: 0,
      dt: DT,
      maxSeconds,
      harness: 'tests/playthrough.mjs',
      sourceGuard: 'assertDriverSourcePurity() passed: only g.aiming / g.firing assigned; loadout via prepare(g)',
      controlsUsed: ['keys Set -> g.step(keys, 1/60)', 'p.look(dx, dy, sens)', 'g.aiming', 'g.firing', 'g.fire()', 'g.reload()', 'g.select(slot)', 'offers(g)[i].buy()'],
    },
    summary,
    waves: wavesLog,
    purchases: purchasesLog,
    outcome,
    diagnostics,
    notes: {
      label: 'BOT RUN (not human play): scripted input-driven bot; not evidence of human playability.',
      seconds: 'Active combat time from wave start (t=0 for wave 1, wave increment after break for later waves) to that wave director.completed increment.',
      breakSeconds: 'Real-time inter-wave break measured from completion to next wave increment (director.wait, ~14s, never skipped); 0 after the final wave.',
      purchases: 'A purchase made in the break immediately after wave N completes is attributed once to wave N (afterWave=N); purchases are the list under the preceding completed wave and also in top-level purchases.',
      damageDealt: 'Sum over ticks of positive effective HP reduction of enemies present before the step, clamped at 0 HP (overkill excluded); spawn-tick enemies ignored.',
      damageTaken: 'Sum over ticks of decreases in player health + armor caused by g.step; healing and purchases are not counted.',
      shots: 'g.shots delta (equals ammoUsed; one trigger round).',
      hits: 'New g.impacts entries with blood=true (pellets may count separately) - optional diagnostic.',
      ammoLeft: 'Active weapon magazine + reserve at wave completion, before break shopping.',
      money: 'g.cash at wave completion, including kill bounties and the wave reward, before break shopping.',
      outcome: 'Per-wave cleared/victory (or defeat/timeout on failure); top-level victory/defeat/timeout.',
      seeding: 'Harness determinism only (LCG), not part of production.',
      attribution: 'Purchases are attributed to the break after the wave completed (never to active combat).',
    },
  }
  return report
}

function runSeeded(starterId, seed, maxSeconds = MAX_SECONDS) {
  const originalRandom = Math.random
  const originalSlot = profile.slot
  Math.random = lcg(seed)
  try {
    const started = Date.now()
    const report = runBot(starterId, seed, maxSeconds)
    report.meta.runtimeMs = round(Date.now() - started, 1)
    return report
  } finally {
    Math.random = originalRandom
    profile.slot = originalSlot
  }
}

function comparable(report) {
  return {
    outcome: report.outcome,
    summary: {
      won: report.summary.won,
      completed: report.summary.completed,
      wave: report.summary.wave,
      seconds: report.summary.seconds,
      activeSeconds: report.summary.activeSeconds,
      breakSeconds: report.summary.breakSeconds,
      kills: report.summary.kills,
      byType: report.summary.byType,
      shots: report.summary.shots,
      hits: report.summary.hits,
      headHits: report.summary.headHits,
      damageDealt: report.summary.damageDealt,
      damageTaken: report.summary.damageTaken,
      health: report.summary.health,
      armor: report.summary.armor,
      cash: report.summary.cash,
      purchases: report.summary.purchases,
      totalSpent: report.summary.totalSpent,
      reserve: report.summary.reserve,
      ammoLeft: report.summary.ammoLeft,
      levels: report.summary.levels,
      owned: report.summary.owned,
    },
    waves: report.waves,
    purchases: report.purchases,
  }
}

function assertReport(report, starterId) {
  const s = report.summary
  const tag = `BOT RUN (not human play) starter=${starterId} ${report.meta.starterName}`
  assert.equal(report.meta.driver, 'bot (input-driven, not human play)', `${tag}: driver label`)
  assert.equal(report.outcome, 'victory', `${tag}: outcome must be victory; got ${report.outcome}`)
  assert.equal(s.won, true, `${tag}: expected won===true; completed=${s.completed} wave=${s.wave} health=${s.health}`)
  assert.equal(s.completed, WAVE_COUNT, `${tag}: expected completed===${WAVE_COUNT}; got ${s.completed}`)
  assert.equal(s.wave, WAVE_COUNT, `${tag}: expected final wave===${WAVE_COUNT}; got ${s.wave}`)
  assert.equal(s.kills, EXPECTED_KILLS, `${tag}: expected kills===${EXPECTED_KILLS}; got ${s.kills}`)
  assert.deepEqual(s.byType, EXPECTED_BY_TYPE, `${tag}: byType mismatch`)
  assert.ok(s.health > 0, `${tag}: player health must be >0; got ${s.health}`)
  assert.ok(s.armor >= 0, `${tag}: player armor must be >=0; got ${s.armor}`)
  assert.ok(s.cash >= 0, `${tag}: final cash must be non-negative; got ${s.cash}`)
  assert.ok(report.waves.length === WAVE_COUNT, `${tag}: expected ${WAVE_COUNT} wave records; got ${report.waves.length}`)
  assert.ok(Array.isArray(report.purchases) && report.purchases.length > 0, `${tag}: purchases must be non-empty`)

  let killSum = 0
  let purchaseCountByWave = 0
  let purchaseSpendByWave = 0
  for (let i = 0; i < WAVE_COUNT; i++) {
    const w = report.waves[i]
    assert.equal(w.wave, i + 1, `${tag}: wave record index ${i} must be wave ${i + 1}`)
    for (const field of ['seconds', 'breakSeconds', 'kills', 'damageDealt', 'damageTaken', 'shots', 'ammoUsed', 'hits', 'headHits', 'money', 'health', 'armor']) {
      assertFiniteNumber(w[field], `${tag}: wave ${w.wave} ${field}`)
    }
    assert.ok(w.seconds >= 0, `${tag}: wave ${w.wave} seconds must be >=0`)
    assert.ok(w.breakSeconds >= 0, `${tag}: wave ${w.wave} breakSeconds must be >=0`)
    if (i < WAVE_COUNT - 1) {
      assert.ok(Math.abs(w.breakSeconds - 14) <= 0.2, `${tag}: wave ${w.wave} break must run in real time (~14s); got ${w.breakSeconds}`)
    } else {
      assert.equal(w.breakSeconds, 0, `${tag}: final wave must have 0 breakSeconds`)
    }
    assert.ok(w.kills >= 0 && w.damageDealt >= 0 && w.damageTaken >= 0 && w.shots >= 0 && w.hits >= 0, `${tag}: wave ${w.wave} non-negative`)
    assert.ok(w.money >= 0, `${tag}: wave ${w.wave} money must be non-negative`)
    assert.ok(w.health >= 0 && w.armor >= 0, `${tag}: wave ${w.wave} vitals`)
    assert.ok(w.ammoLeft && typeof w.ammoLeft.weapon === 'string', `${tag}: wave ${w.wave} ammoLeft weapon`)
    for (const field of ['mag', 'reserve', 'total']) assertFiniteNumber(w.ammoLeft[field], `${tag}: wave ${w.wave} ammoLeft.${field}`)
    assert.equal(w.ammoLeft.total, w.ammoLeft.mag + w.ammoLeft.reserve, `${tag}: wave ${w.wave} ammoLeft total = mag + reserve`)
    assert.ok(Array.isArray(w.purchases), `${tag}: wave ${w.wave} purchases must be an array`)
    for (const item of w.purchases) {
      assert.ok(typeof item.item === 'string' && item.item.length > 0, `${tag}: wave ${w.wave} purchase item label`)
      assertFiniteNumber(item.price, `${tag}: wave ${w.wave} purchase price`)
      assert.ok(item.price > 0, `${tag}: wave ${w.wave} purchase price > 0`)
      purchaseCountByWave++
      purchaseSpendByWave += item.price
    }
    killSum += w.kills
    assert.ok(['cleared', 'victory'].includes(w.outcome), `${tag}: wave ${w.wave} outcome=${w.outcome}`)
    if (i === WAVE_COUNT - 1) assert.equal(w.outcome, 'victory', `${tag}: final wave outcome must be victory`)
  }
  assert.equal(killSum, EXPECTED_KILLS, `${tag}: per-wave kills must sum to ${EXPECTED_KILLS}; got ${killSum}`)
  assert.equal(killSum, s.kills, `${tag}: per-wave kills must sum to summary kills`)
  assert.equal(purchaseCountByWave, report.purchases.length, `${tag}: each purchase must be attributed to exactly one wave break`)
  assert.equal(purchaseSpendByWave, s.totalSpent, `${tag}: wave purchase spend must equal totalSpent`)
  assert.equal(report.purchases.reduce((sum, item) => sum + item.price, 0), s.totalSpent, `${tag}: top-level purchase spend must equal totalSpent`)
  for (const item of report.purchases) {
    assertFiniteNumber(item.price, `${tag}: purchase price`)
    assert.ok(item.item && typeof item.item === 'string', `${tag}: purchase item`)
    assert.ok(Number.isInteger(item.afterWave) && item.afterWave >= 1 && item.afterWave < WAVE_COUNT, `${tag}: purchase afterWave must be a completed wave before the final (got ${item.afterWave})`)
  }
  assert.ok(Math.abs(s.activeSeconds - round(report.waves.reduce((sum, w) => sum + w.seconds, 0), 2)) < 0.05, `${tag}: activeSeconds must match wave seconds sum`)
  assert.ok(Math.abs(s.activeSeconds + s.breakSeconds - s.seconds) <= 0.2, `${tag}: active+break seconds must reconcile with total time`)
  assert.ok(s.shots >= 0 && s.damageDealt >= 0 && s.damageTaken >= 0, `${tag}: summary non-negative`)
  return true
}

function parseStarterArg(args) {
  let requested = null
  for (const arg of args) {
    if (!arg.startsWith('starter=')) continue
    const value = arg.slice('starter='.length).toLowerCase()
    if (value === '0' || value === 'pistol' || value === 'k9' || value === 'k9-pistol') requested = 0
    else if (value === '2' || value === 'carbine' || value === 'rifle' || value === 'ar-6') requested = 2
    else throw new Error(`unsupported starter argument: ${arg} (use starter=0 or starter=2)`)
  }
  return requested
}

function printReport(report) {
  const m = report.meta
  const s = report.summary
  console.log(`\n=== BOT RUN (not human play) — starter=${m.starterId} ${m.starterName} — difficulty=${m.difficulty} — seed=${m.seed} (${m.seedHex}) ===`)
  console.log('wave |   sec | break | kills | dmgDealt | dmgTaken | shots | hits | ammoLeft(mag+res=total) |  cash |  hp | armor | outcome  | purchases in following break')
  for (const w of report.waves) {
    const ammo = `${w.ammoLeft.mag}+${w.ammoLeft.reserve}=${w.ammoLeft.total}`
    const purchases = w.purchases.length ? w.purchases.map(p => `${p.item} $${p.price}`).join('; ') : '-'
    console.log(
      `${String(w.wave).padStart(4)} | ${w.seconds.toFixed(2).padStart(6)} | ${w.breakSeconds.toFixed(2).padStart(5)} | ${String(w.kills).padStart(5)} | ${w.damageDealt.toFixed(2).padStart(8)} | ${w.damageTaken.toFixed(2).padStart(8)} | ${String(w.shots).padStart(5)} | ${String(w.hits).padStart(4)} | ${ammo.padStart(23)} | ${String(w.money).padStart(5)} | ${String(w.health).padStart(3)} | ${String(w.armor).padStart(5)} | ${w.outcome.padEnd(8)} | ${purchases}`
    )
  }
  console.log(
    `summary: won=${s.won} completed=${s.completed} kills=${s.kills} byType=${JSON.stringify(s.byType)} shots=${s.shots} hits=${s.hits} damageDealt=${s.damageDealt} damageTaken=${s.damageTaken} health=${s.health} armor=${s.armor} cash=${s.cash} purchases=${s.purchases} totalSpent=${s.totalSpent} reserve=${s.reserve} seconds=${s.seconds} (active ${s.activeSeconds} + break ${s.breakSeconds}) outcome=${report.outcome} runtime=${m.runtimeMs}ms`
  )
  console.log(`purchases: ${report.purchases.length ? report.purchases.map(p => `afterWave ${p.afterWave}: ${p.item} $${p.price}`).join(' | ') : '(none)'}`)
}

function printFailurePacket(report) {
  console.log(`\n=== FAILURE PACKET (BOT RUN, not human play) — starter=${report.meta.starterId} ${report.meta.starterName} — seed=${report.meta.seedHex} ===`)
  console.log(JSON.stringify(report.diagnostics, null, 2))
  console.log('=== END FAILURE PACKET ===')
}

function main() {
  assertDriverSourcePurity()
  const requested = parseStarterArg(process.argv.slice(2))
  const starterIds = requested === null ? [2, 0] : [requested]
  const runs = []

  for (const starterId of starterIds) {
    const cfg = STARTERS[starterId]
    if (!cfg) throw new Error(`unsupported starter ${starterId}; expected starter=0 (K9 Pistol) or starter=2 (AR-6 Carbine)`)
    const report = runSeeded(starterId, cfg.seed)
    report.meta.sourceGuardPassed = true
    runs.push({starterId, report})
  }

  let reproducibility = null
  const reproducibleSecond = requested === null ? runSeeded(2, STARTERS[2].seed) : null
  if (reproducibleSecond) {
    const first = runs.find(r => r.starterId === 2).report
    let identical = true
    let difference = null
    try {
      assert.deepEqual(comparable(reproducibleSecond), comparable(first))
    } catch (error) {
      identical = false
      difference = error.message
    }
    reproducibility = {
      starterId: 2,
      seed: STARTERS[2].seed,
      seedNote: 'same fixed LCG seed, fresh process state per run; harness determinism only',
      compared: ['outcome', 'summary(kills,time,outcome,wave stats,damage,ammo,cash,purchases)', 'waves', 'purchases'],
      identical,
      difference,
    }
    first.meta.reproducibility = reproducibility
  }

  fs.mkdirSync(REPORT_DIR, {recursive: true})
  for (const {starterId, report} of runs) {
    const file = path.join(REPORT_DIR, `playthrough-${STARTERS[starterId].key}.json`)
    report.meta.reportPath = path.relative(ROOT, file).replace(/\\/g, '/')
    fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n')
  }
  if (reproducibility) {
    const first = runs.find(r => r.starterId === 2).report
    const proof = {
      meta: {
        driver: 'bot (input-driven, not human play)',
        starterId: 2,
        starterName: STARTERS[2].name,
        seed: reproducibility.seed,
        seedNote: reproducibility.seedNote,
        compared: reproducibility.compared,
        identical: reproducibility.identical,
        difference: reproducibility.difference,
        time: new Date().toISOString(),
      },
      first: comparable(first),
      second: comparable(reproducibleSecond),
    }
    fs.writeFileSync(path.join(REPORT_DIR, 'reproducibility.json'), JSON.stringify(proof, null, 2) + '\n')
  }

  for (const {report} of runs) printReport(report)
  if (reproducibility) {
    console.log(`reproducibility: ${reproducibility.identical ? 'PASS' : 'FAIL'} — two seed=${reproducibility.seed} starter=2 runs compared on ${reproducibility.compared.join(', ')}`)
  }
  for (const {report} of runs) {
    if (!report.summary.won) printFailurePacket(report)
  }

  const errors = []
  for (const {starterId, report} of runs) {
    try {
      assertReport(report, starterId)
    } catch (error) {
      errors.push(error)
    }
  }
  if (reproducibility && !reproducibility.identical) {
    errors.push(new Error(`reproducibility failed: two identical starter=2 seed=${reproducibility.seed} runs differ: ${reproducibility.difference}`))
  }
  if (errors.length) {
    console.error('\nFAIL (BOT RUN, not human play):')
    for (const error of errors) console.error(`- ${error.message}`)
    throw new Error(`playthrough assertions failed (${errors.length}); reports: ${runs.map(r => r.report.meta.reportPath).join(', ')}${reproducibility ? `; ${reproducibility.identical ? '' : 'reproducibility FAIL'}` : ''}`)
  }

  console.log(`\nPASS — BOT RUN (not human play): ${runs.map(r => `starter=${r.starterId} ${r.report.meta.starterName} won=${r.report.summary.won} completed=${r.report.summary.completed} kills=${r.report.summary.kills} time=${r.report.summary.seconds}s`).join('; ')}${reproducibility ? '; reproducibility=identical' : ''}`)
}

main()
