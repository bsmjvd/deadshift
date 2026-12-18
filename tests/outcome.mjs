import assert from 'node:assert/strict'
import {Game} from '../src/sim/game.ts'
import {finish, profile} from '../src/sim/progression.ts'

profile.best = 0
profile.record = 0

const dt = 1 / 60
const acidAtPlayer = () => ({type: 'Acid', x: 0, y: 1.35, z: 6, dx: 0, dz: 8, life: 1, amount: 23})
const medkitAtPlayer = () => ({type: 'Medkit', x: 0, y: .44, z: 6, dx: 0, dz: 0, life: 90, amount: 0})
const finalWave = () => {
  const g = new Game(1), d = g.director
  d.wave = 10; d.completed = 9; d.index = d.current.queue.length
  g.enemies = []
  return g
}
const recordCues = g => {
  const cues = []
  g.sound = name => cues.push(name)
  return cues
}

// 1. Death wins a tie: a lethal Acid hit on the final wave must not complete the wave.
{
  const g = new Game(1)
  const d = g.director
  d.wave = 10; d.completed = 9; d.index = d.current.queue.length
  g.enemies = []
  g.player.health = 5
  g.items = [{ type: 'Acid', x: 0, y: 1.35, z: 6, dx: 0, dz: 8, life: 1, amount: 23 }]
  const cash = g.cash
  const cues = recordCues(g)
  g.step(new Set(), 1 / 60)
  assert.deepEqual([g.player.health, g.won, d.completed, g.cash], [0, false, 9, cash])
  assert.ok(!cues.includes('clear'), `a death tick must not cue clear; cues=${JSON.stringify(cues)}`)
  finish(g)
  assert.notEqual(profile.best, 10, 'finish() after a death must not record wave 10 as best')
}

// 2. Overlapping Medkit cannot revive a player killed by Acid, in either item order.
for (const order of [['Acid', 'Medkit'], ['Medkit', 'Acid']]) {
  const tag = order.join(' + ')
  const g = finalWave()
  const d = g.director
  g.player.health = 5
  const acid = acidAtPlayer()
  const medkit = medkitAtPlayer()
  g.items = order[0] === 'Acid' ? [acid, medkit] : [medkit, acid]
  const cash = g.cash
  const cues = recordCues(g)
  g.step(new Set(), dt)
  assert.equal(g.player.health, 0, `${tag}: death must win over Medkit`)
  assert.equal(g.won, false, `${tag}: a dead player must not win`)
  assert.equal(d.completed, 9, `${tag}: completed must remain 9`)
  assert.equal(g.cash, cash, `${tag}: cash must not change on a death tick`)
  assert.ok(!cues.includes('clear'), `${tag}: no clear cue on death`)
  assert.ok(g.items.includes(medkit), `${tag}: Medkit must remain unconsumed`)
}

// 3. A lethal melee hit on the final wave must not let an overlapping Medkit heal or complete the wave.
{
  const g = finalWave()
  const d = g.director
  g.player.health = 5
  const medkit = medkitAtPlayer()
  g.items = [medkit]
  const e = d.spawn(0, 5, 'Walker')
  e.attackAt = 0.01
  e.health = 10
  g.enemies = [e]
  const cash = g.cash
  const cues = recordCues(g)
  g.step(new Set(), 1 / 60)
  assert.equal(g.player.health, 0, 'lethal melee hit: Medkit must not heal a dead player')
  assert.ok(g.items.includes(medkit), 'lethal melee hit: Medkit must remain unconsumed')
  assert.equal(g.cash, cash, 'lethal melee hit: cash must not change')
  assert.ok(!cues.includes('clear'), 'lethal melee hit: no clear cue on death')
}

// 4. Living control: the same final-wave situation still wins and pays out exactly once.
{
  const g = finalWave()
  const d = g.director
  g.player.health = 100
  // Listed Medkit first so the baseline backwards collect applies the Acid before the heal;
  // after the fix Acid resolves before Medkit in either order. Both net to full health.
  g.items = [medkitAtPlayer(), acidAtPlayer()]
  const cash = g.cash
  const cues = recordCues(g)
  g.step(new Set(), dt)
  assert.equal(g.player.health, 100, 'living control: acid 23 then Medkit 38 must net to 100 HP')
  assert.equal(g.won, true, 'living control: must win')
  assert.equal(d.completed, 10, 'living control: completed advances once')
  assert.equal(g.cash, cash + 315, 'living control: cash increases by the wave 10 reward')
  assert.ok(cues.includes('clear'), 'living control: clear cue must play')
  finish(g)
  assert.equal(profile.best, 10, 'living control: finish() records best 10')
}
{
  const g = finalWave()
  const d = g.director
  g.player.health = 100
  g.items = []
  const cash = g.cash
  g.step(new Set(), dt)
  assert.equal(g.won, true, 'living control without items: must win')
  assert.equal(d.completed, 10, 'living control without items: completed advances once')
  assert.equal(g.cash, cash + 315, 'living control without items: cash increases by 315')
}

// 5. Single-step item mechanics: one step advances each item exactly once.
{
  const g = finalWave()
  const d = g.director
  g.player.health = 100
  const medkit = medkitAtPlayer()
  const acid = acidAtPlayer()
  const armor = {type: 'Armor', x: 2, z: 6, y: .44, dx: 0, dz: 0, life: 0.01, amount: 0}
  g.items = [medkit, acid, armor]
  const cash = g.cash
  const cues = recordCues(g)
  g.step(new Set(), dt)
  const close = (a, b) => Math.abs(a - b) <= 1e-9
  assert.ok(close(acid.z, 6 + dt * 8), `acid must move exactly once by dt*dz; got z=${acid.z}`)
  assert.ok(close(acid.life, 1 - dt), `acid life must decrease exactly once by dt; got life=${acid.life}`)
  assert.ok(!g.items.includes(armor), 'the 0.01-life item must be gone after one step')
  assert.ok(!g.items.includes(medkit), 'Medkit must be consumed once')
  assert.equal(g.player.health, 100, 'acid then Medkit must leave the living player at 100 HP')
  assert.equal(d.completed, 10, 'completed advances once per step')
  assert.equal(d.wave, 10, 'wave stays at 10')
  assert.equal(g.won, true, 'living player wins the final wave')
  assert.equal(g.cash, cash + 315, 'cash advances once per step')
  assert.equal(cues.filter(name => name === 'clear').length, 1, 'exactly one clear cue')
  assert.equal(cues.filter(name => name === 'wave').length, 1, 'exactly one wave cue')
  assert.equal(g.time, dt, 'game time advances exactly one step')
}

console.log('outcome tests passed')
