// Tube-fed shotgun reload: one shell per insert, pump only when empty, fire interrupts, switching keeps shells.
// Run with: node --import tsx tests/tube.mjs
import assert from 'node:assert/strict'
import {Game} from '../src/sim/game.ts'
import {weapons} from '../src/sim/weapons.ts'

const slot = weapons.findIndex(w => w.id === 'shotgun'), w = weapons[slot], tube = w.tube
let passed = 0
const check = (name, fn) => { fn(); passed++; console.log('ok', name) }
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`)
function shotgun(ammo) {
  const g = new Game()
  g.enemies = []; g.director.next = Infinity; g.horde.step = () => {}
  g.owned[slot] = true; g.select(slot)
  for (let i = 0; i < 30; i++) g.step(new Set(), 1 / 60)   // finish the swap
  g.guns.ammo[slot] = ammo
  return g
}
const run = (g, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 1 / 120) g.step(new Set(), 1 / 120) }

check('one missing shell: raise + one insert (0.67 s), no pump', () => {
  const g = shotgun(w.mag - 1), a = g.guns
  assert.ok(a.refill())
  near(a.total, tube.raise + tube.insert, 'total'); assert.equal(a.pump, false); assert.equal(a.shells, 1)
  run(g, .5); assert.equal(a.ammo[slot], w.mag - 1)
  run(g, .2); assert.equal(a.ammo[slot], w.mag); assert.equal(a.reload, 0)
})
check('empty tube: raise + 7 inserts + pump, counting up shell by shell', () => {
  const g = shotgun(0), a = g.guns, reserve = a.reserve[slot]
  g.reload()
  near(a.total, tube.raise + w.mag * tube.insert + tube.pump, 'total'); assert.equal(a.pump, true)
  const seen = []
  for (let t = 0; t < a.total + .1; t += 1 / 120) { g.step(new Set(), 1 / 120); if (seen.at(-1) !== a.ammo[slot]) seen.push(a.ammo[slot]) }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 5, 6, 7]); assert.equal(a.reserve[slot], reserve - w.mag)
})
check('reserve caps the shells loaded', () => {
  const g = shotgun(2), a = g.guns
  a.reserve[slot] = 3; g.reload()
  assert.equal(a.shells, 3); run(g, a.total + .05); assert.equal(a.ammo[slot], 5); assert.equal(a.reserve[slot], 0)
})
check('fire mid-reload keeps loaded shells, finishes the one in hand, then shoots', () => {
  const g = shotgun(3), a = g.guns, shots = g.shots
  g.reload(); run(g, tube.raise + tube.insert + .1)   // one shell in, the second in hand
  assert.equal(a.ammo[slot], 4)
  g.fire(); assert.equal(g.shots, shots, 'no shot while the shell is still going in')
  run(g, tube.insert + tube.ready)
  assert.equal(a.reload, 0); assert.equal(g.shots, shots + 1, 'fires once the gun is up')
  assert.equal(a.ammo[slot], 4, 'two shells loaded, one fired')
})
check('switching weapons cancels the reload and keeps the shells already in', () => {
  const g = shotgun(3), a = g.guns
  g.reload(); run(g, tube.raise + 2 * tube.insert + .05)
  assert.equal(a.ammo[slot], 5); g.select(0); assert.equal(a.reload, 0); assert.equal(a.ammo[slot], 5)
})
check('aiming does not cancel it; other guns keep one full reload', () => {
  const g = shotgun(5), a = g.guns
  g.reload(); g.aiming = true; run(g, .3); assert.ok(a.reload > 0); g.aiming = false
  const r = weapons.findIndex(x => x.id === 'rifle'); g.owned[r] = true; g.select(r); run(g, .5)
  a.ammo[r] = 0; g.reload(); near(a.total, weapons[r].reload, 'rifle total')
  run(g, weapons[r].reload - .1); assert.equal(a.ammo[r], 0); run(g, .2); assert.equal(a.ammo[r], weapons[r].mag)
})
console.log(`\n${passed} passed, 0 failed`)
