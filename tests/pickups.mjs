import assert from 'node:assert/strict'
import { Game } from '../src/sim/game.ts'
import { drop } from '../src/sim/items.ts'
import { weapons } from '../src/sim/weapons.ts'

const DT = 1 / 60

function approx(actual, expected, eps = 1e-9, label = '') {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= eps,
    `${label ? label + ': ' : ''}expected ${actual} to be within ${eps} of ${expected}`,
  )
}

const checks = []
function check(name, fn) {
  try {
    fn()
    checks.push({ name, ok: true })
    console.log(`ok - ${name}`)
  } catch (err) {
    checks.push({ name, ok: false, err })
    console.log(`not ok - ${name}`)
    console.log(String(err?.stack ?? err).split('\n').map(line => '  ' + line).join('\n'))
  }
}

// Fresh Game with the horde/director neutralised so one step only exercises
// player, weapons and item collection. The player is placed at (3,-8) by default.
function fresh({ x = 3, z = -8, health = 100, armor = 0, owned } = {}) {
  const g = new Game(1)
  g.enemies = []
  g.director.next = 1e9
  g.player.x = x
  g.player.z = z
  g.player.y = 0
  g.player.health = health
  g.player.armor = armor
  if (owned) g.owned = [...owned]
  g.items = []
  return g
}

function recordCues(g) {
  const cues = []
  g.sound = name => cues.push(name)
  return cues
}

const switches = cues => cues.filter(name => name === 'switch')
// The first step of a fresh director also emits the non-pickup 'wave' cue.
const nonWave = cues => cues.filter(name => name !== 'wave')

function ownedSlots(...slots) {
  return weapons.map((_, i) => slots.includes(i))
}

function ammoScenario({
  x = 3,
  z = -8,
  health = 100,
  armor = 0,
  owned,
  life = 90,
  deficits = [],
} = {}) {
  const g = fresh({ x, z, health, armor, owned })
  const crate = drop('Ammo', x, z)
  crate.life = life
  g.items = [crate]
  for (const [slot, value] of deficits) g.guns.reserve[slot] = value
  const before = {
    message: g.message,
    messageUntil: g.messageUntil,
    reserves: [...g.guns.reserve],
  }
  const cues = recordCues(g)
  return { g, crate, cues, before }
}

function oneStepAmmo(options) {
  const s = ammoScenario(options)
  s.g.step(new Set(), DT)
  return s
}

// Case 2 is shared with the determinism check.
function case2Run() {
  const g = fresh()
  const crate = drop('Ammo', 3, -8)
  g.items = [crate]
  g.guns.reserve[0] = weapons[0].reserve - 1
  const cues = recordCues(g)
  g.step(new Set(), DT)
  const first = {
    reserves: [...g.guns.reserve],
    items: g.items.length,
    hasCrate: g.items.includes(crate),
    cues: [...cues],
    switchCount: switches(cues).length,
    message: g.message,
    messageUntil: g.messageUntil,
    time: g.time,
  }
  g.step(new Set(), DT)
  const second = {
    reserves: [...g.guns.reserve],
    items: g.items.length,
    hasCrate: g.items.includes(crate),
    cues: [...cues],
    switchCount: switches(cues).length,
    message: g.message,
    messageUntil: g.messageUntil,
    time: g.time,
  }
  return { first, second }
}

// 1. Full owned reserves at (3,-8): the crate is useless and must not be consumed.
check('case 1a: full owned reserves keep the Ammo crate in g.items', () => {
  const { g, crate } = oneStepAmmo()
  assert.equal(g.items.length, 1, `Ammo crate must stay; items=${JSON.stringify(g.items.map(i => i.type))}`)
  assert.ok(g.items.includes(crate), 'the same Ammo crate object must remain')
})

check('case 1b: full owned reserves emit no pickup sound cue', () => {
  const { cues } = oneStepAmmo()
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected pickup/sound cue; cues=${JSON.stringify(cues)}`)
})

check('case 1c: full owned reserves leave g.message unchanged', () => {
  const { g, before } = oneStepAmmo()
  assert.equal(g.message, before.message, `message changed from ${JSON.stringify(before.message)} to ${JSON.stringify(g.message)}`)
})

check('case 1d: full owned reserves leave g.messageUntil unchanged', () => {
  const { g, before } = oneStepAmmo()
  assert.equal(g.messageUntil, before.messageUntil, `messageUntil changed from ${before.messageUntil} to ${g.messageUntil}`)
})

check('case 1e: full owned reserves leave reserves unchanged', () => {
  const { g, before } = oneStepAmmo()
  assert.deepEqual(g.guns.reserve, before.reserves)
})

// 2. One round missing from the owned pistol: the crate is useful and consumed once.
check('case 2a: one round missing consumes the Ammo crate exactly once', () => {
  const { first, second } = case2Run()
  assert.equal(first.items, 0, `crate must be removed; items=${first.items}`)
  assert.equal(first.hasCrate, false)
  assert.equal(second.items, 0)
})

check('case 2b: one round missing refills the owned pistol to its reserve cap, not above', () => {
  const { first } = case2Run()
  assert.equal(first.reserves[0], weapons[0].reserve)
  assert.ok(first.reserves[0] <= weapons[0].reserve, `reserve must not exceed cap: ${first.reserves[0]} > ${weapons[0].reserve}`)
  assert.deepEqual(first.reserves, weapons.map(w => w.reserve))
})

check('case 2c: one round missing emits exactly one switch cue and the expected message', () => {
  const { first } = case2Run()
  assert.equal(first.switchCount, 1, `expected exactly one switch cue; cues=${JSON.stringify(first.cues)}`)
  assert.equal(first.message, 'Ammo collected')
})

check('case 2d: messageUntil is set to g.time + 1.3 after the step', () => {
  const { first } = case2Run()
  approx(first.messageUntil, first.time + 1.3, 1e-9, 'messageUntil')
})

check('case 2e: stepping again produces no extra cues, message or items', () => {
  const { first, second } = case2Run()
  assert.equal(second.items, 0)
  assert.equal(second.switchCount, 1, `expected switch cue count to stay 1; got ${second.switchCount}`)
  assert.deepEqual(second.cues, first.cues)
  assert.equal(second.message, first.message)
  assert.equal(second.messageUntil, first.messageUntil)
  assert.deepEqual(second.reserves, first.reserves)
})

check('case 2f: a second owned weapon with deficit is capped to its own w.reserve', () => {
  const g = fresh({ owned: ownedSlots(0, 1) })
  g.items = [drop('Ammo', 3, -8)]
  g.guns.reserve[0] = weapons[0].reserve - 1
  g.guns.reserve[1] = weapons[1].reserve - 1
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 0, 'crate must be consumed when an owned weapon has a deficit')
  assert.equal(g.guns.reserve[0], weapons[0].reserve)
  assert.equal(g.guns.reserve[1], weapons[1].reserve)
  assert.ok(g.guns.reserve[1] <= weapons[1].reserve, `slot 1 must not exceed its cap: ${g.guns.reserve[1]}`)
  assert.deepEqual(g.guns.reserve, weapons.map(w => w.reserve))
  assert.equal(switches(cues).length, 1)
})

// 3. Owned vs unowned weapons.
function ownedVsUnownedScenario() {
  const g = fresh({ owned: ownedSlots(0, 2) })
  const crate = drop('Ammo', 3, -8)
  g.items = [crate]
  g.guns.reserve[0] = weapons[0].reserve - 5
  g.guns.reserve[2] = weapons[2].reserve - 100
  g.guns.reserve[3] = weapons[3].reserve - 50
  const beforeReserves = [...g.guns.reserve]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  return { g, crate, cues, beforeReserves }
}

check('case 3a: owned slot 0 becomes min(w.reserve, old + 2*w.mag)', () => {
  const { g, beforeReserves } = ownedVsUnownedScenario()
  const expected = Math.min(weapons[0].reserve, beforeReserves[0] + 2 * weapons[0].mag)
  assert.equal(g.guns.reserve[0], expected)
  assert.equal(expected, weapons[0].reserve)
})

check('case 3b: owned slot 2 becomes min(w.reserve, old + 2*w.mag)', () => {
  const { g, beforeReserves } = ownedVsUnownedScenario()
  const expected = Math.min(weapons[2].reserve, beforeReserves[2] + 2 * weapons[2].mag)
  assert.equal(g.guns.reserve[2], expected)
  assert.equal(expected, 170)
})

check('case 3c: unowned slot 3 reserve is unchanged', () => {
  const { g, beforeReserves } = ownedVsUnownedScenario()
  assert.equal(g.guns.reserve[3], beforeReserves[3])
  assert.equal(g.guns.reserve[3], weapons[3].reserve - 50)
})

check('case 3d: final reserves equal only the owned-slot refills', () => {
  const { g, beforeReserves } = ownedVsUnownedScenario()
  const expected = [...beforeReserves]
  expected[0] = Math.min(weapons[0].reserve, beforeReserves[0] + 2 * weapons[0].mag)
  expected[2] = Math.min(weapons[2].reserve, beforeReserves[2] + 2 * weapons[2].mag)
  assert.deepEqual(g.guns.reserve, expected)
})

check('case 3e: the useful Ammo crate is consumed once with one cue and message', () => {
  const { g, crate, cues } = ownedVsUnownedScenario()
  assert.equal(g.items.length, 0)
  assert.equal(g.items.includes(crate), false)
  assert.equal(switches(cues).length, 1, `expected one switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, 'Ammo collected')
  approx(g.messageUntil, g.time + 1.3, 1e-9, 'messageUntil')
})

function unownedOnlyDeficitScenario() {
  const g = fresh({ owned: ownedSlots(0, 2) })
  const crate = drop('Ammo', 3, -8)
  g.items = [crate]
  g.guns.reserve[3] = weapons[3].reserve - 50
  const beforeReserves = [...g.guns.reserve]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  return { g, crate, cues, beforeReserves }
}

check('case 3b-i: unowned deficit with all owned full leaves crate and reserve unchanged', () => {
  const { g, crate, beforeReserves } = unownedOnlyDeficitScenario()
  assert.equal(g.items.length, 1, 'unowned deficit is useless; crate must stay')
  assert.ok(g.items.includes(crate), 'the same Ammo crate object must remain')
  assert.equal(g.guns.reserve[3], beforeReserves[3], 'unowned slot 3 must stay at its deficit')
  assert.deepEqual(g.guns.reserve, beforeReserves)
})

check('case 3b-ii: unowned-only deficit emits no pickup sound or message', () => {
  const { g, cues } = unownedOnlyDeficitScenario()
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected pickup sound; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, '')
  assert.equal(g.messageUntil, 0)
})

// 4. Expiration.
check('case 4a: a far Ammo crate with life 0.01 expires after one step with no pickup sound/message', () => {
  const g = fresh({ x: 0, z: 6 })
  const crate = drop('Ammo', 10, 10)
  crate.life = 0.01
  g.items = [crate]
  const beforeReserves = [...g.guns.reserve]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 0, 'expired crate must be removed')
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected sound; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, '')
  assert.equal(g.messageUntil, 0)
  assert.deepEqual(g.guns.reserve, beforeReserves)
})

check('case 4b: an at-player Ammo crate with life 0.01 and full owned reserves expires without collection', () => {
  const g = fresh()
  const crate = drop('Ammo', 3, -8)
  crate.life = 0.01
  g.items = [crate]
  const beforeReserves = [...g.guns.reserve]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 0, 'expired crate must be removed')
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected sound; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, '')
  assert.equal(g.messageUntil, 0)
  assert.deepEqual(g.guns.reserve, beforeReserves)
})

check('case 4c: an item with life 1 loses exactly dt per step, not twice', () => {
  const g = fresh({ x: 0, z: 6 })
  const medkit = drop('Medkit', 10, 10)
  medkit.life = 1
  g.items = [medkit]
  recordCues(g)
  g.step(new Set(), DT)
  assert.ok(g.items.includes(medkit), 'far item must still exist after one step')
  approx(medkit.life, 1 - DT, 1e-12, 'life after one step')
  g.step(new Set(), DT)
  assert.ok(g.items.includes(medkit), 'far item must still exist after two steps')
  approx(medkit.life, 1 - 2 * DT, 1e-12, 'life after two steps')
})

check('case 4d: an at-player Ammo crate with life 0.02 and an owned deficit is still collected once', () => {
  assert.ok(0.02 - DT > 0, 'fixture sanity: life 0.02 must survive one step')
  const g = fresh()
  const crate = drop('Ammo', 3, -8)
  crate.life = 0.02
  g.items = [crate]
  g.guns.reserve[0] = weapons[0].reserve - 5
  const oldReserve = g.guns.reserve[0]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 0, 'crate must be collected when life remains positive')
  assert.equal(g.guns.reserve[0], Math.min(weapons[0].reserve, oldReserve + 2 * weapons[0].mag))
  assert.equal(switches(cues).length, 1, `expected one switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, 'Ammo collected')
})

check('case 4e: an at-player Ammo crate with life 0.01 and an owned deficit expires without collection', () => {
  assert.ok(0.01 - DT < 0, 'fixture sanity: life 0.01 must expire in one step')
  const g = fresh()
  const crate = drop('Ammo', 3, -8)
  crate.life = 0.01
  g.items = [crate]
  g.guns.reserve[0] = weapons[0].reserve - 5
  const beforeReserves = [...g.guns.reserve]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 0, 'expired crate must be removed')
  assert.deepEqual(g.guns.reserve, beforeReserves, 'expiry must not refill the owned slot')
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected sound; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, '')
  assert.equal(g.messageUntil, 0)
})

// 5. Health and armor caps / dead-player rule.
check('case 5a: Medkit and Armor cap health and armor at 100 and consume both items', () => {
  const g = fresh({ health: 80, armor: 80 })
  const medkit = drop('Medkit', 3, -8)
  const armor = drop('Armor', 3, -8)
  g.items = [medkit, armor]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.player.health, 100, `80+38 must cap at 100, got ${g.player.health}`)
  assert.equal(g.player.armor, 100, `80+40 must cap at 100, got ${g.player.armor}`)
  assert.equal(g.items.length, 0)
  assert.equal(g.items.includes(medkit), false)
  assert.equal(g.items.includes(armor), false)
  assert.equal(switches(cues).length, 2, `expected one switch cue per pickup; cues=${JSON.stringify(cues)}`)
})

check('case 5b: Medkit and Armor at full health/armor stay and emit no pickup sound or message', () => {
  const g = fresh({ health: 100, armor: 100 })
  const medkit = drop('Medkit', 3, -8)
  const armor = drop('Armor', 3, -8)
  g.items = [medkit, armor]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 2)
  assert.ok(g.items.includes(medkit), 'Medkit must stay at full health')
  assert.ok(g.items.includes(armor), 'Armor must stay at full armor')
  assert.equal(g.player.health, 100)
  assert.equal(g.player.armor, 100)
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected sound; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, '')
  assert.equal(g.messageUntil, 0)
})

check('case 5c: a dead player consumes no beneficial pickups', () => {
  const g = fresh({ health: 0 })
  const medkit = drop('Medkit', 3, -8)
  const ammo = drop('Ammo', 3, -8)
  g.items = [medkit, ammo]
  g.guns.reserve[0] = weapons[0].reserve - 5
  const beforeReserves = [...g.guns.reserve]
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.player.health, 0)
  assert.equal(g.items.length, 2)
  assert.ok(g.items.includes(medkit), 'Medkit must stay when the player is dead')
  assert.ok(g.items.includes(ammo), 'Ammo must stay when the player is dead')
  assert.deepEqual(g.guns.reserve, beforeReserves)
  assert.equal(switches(cues).length, 0, `unexpected switch cue; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 0, `unexpected sound; cues=${JSON.stringify(cues)}`)
  assert.equal(g.message, '')
  assert.equal(g.messageUntil, 0)
})

// 6. Multiple useful pickups in one step: one cue each, no duplicates.
check('case 6: Ammo + Medkit + Armor emit one switch cue each without duplicates', () => {
  const g = fresh({ health: 80, armor: 80 })
  g.items = [drop('Ammo', 3, -8), drop('Medkit', 3, -8), drop('Armor', 3, -8)]
  g.guns.reserve[0] = weapons[0].reserve - 1
  const cues = recordCues(g)
  g.step(new Set(), DT)
  assert.equal(g.items.length, 0)
  assert.equal(g.guns.reserve[0], weapons[0].reserve)
  assert.equal(g.player.health, 100)
  assert.equal(g.player.armor, 100)
  assert.equal(switches(cues).length, 3, `expected three switch cues; cues=${JSON.stringify(cues)}`)
  assert.equal(nonWave(cues).length, 3, `expected three pickup cues; cues=${JSON.stringify(cues)}`)
  assert.deepEqual(nonWave(cues), ['switch', 'switch', 'switch'])
  assert.equal(g.message, 'Ammo collected')
  approx(g.messageUntil, g.time + 1.3, 1e-9, 'messageUntil')
})

// 7. Determinism: case 2 run twice gives identical reserves and cue counts.
check('case 7: repeating case 2 yields identical reserves and cue counts', () => {
  const a = case2Run()
  const b = case2Run()
  assert.deepEqual(a.second.reserves, b.second.reserves)
  assert.deepEqual(a.first, b.first)
  assert.deepEqual(a.second, b.second)
})

const failed = checks.filter(c => !c.ok)
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
if (failed.length) {
  assert.fail(
    `${failed.length} pickup check(s) failed:\n` +
      failed.map(({ name, err }) => `  - ${name}: ${err?.message ?? err}`).join('\n'),
  )
}
