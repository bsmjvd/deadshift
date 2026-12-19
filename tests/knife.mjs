// Knife sim: slash and stab damage, reach, arc, cooldown, headshot multiplier, speed and switching.
// Run with: node --import tsx tests/knife.mjs
import assert from 'node:assert/strict'
import {Game} from '../src/sim/game.ts'
import {Enemy} from '../src/sim/enemy.ts'
import {knife} from '../src/sim/weapons.ts'

let passed = 0
const check = (name, fn) => { fn(); passed++; console.log('ok', name) }

function setup(distance, {side = 0, hp = 1000} = {}) {
  const g = new Game()
  g.enemies = []
  Object.assign(g.player, {x: 0, z: 0, yaw: 0})
  g.knife()
  g.step(new Set(), .35)   // finish the draw (swap .29 s) before the target appears
  g.enemies = [new Enemy(side, -distance, 1, 'Walker', 1)]
  const e = g.enemies[0]
  e.health = e.max = hp
  const chest = Math.atan2(e.spec.hit.y * e.scale * .55 - g.player.eye, distance)
  g.player.pitch = chest
  g.horde.step = () => {}  // hold the target still between swings
  return {g, e}
}
const lose = (g, e, fn) => { const before = e.health; fn(); return before - e.health }

check('slash deals 35 to the body within 1.9 m', () => {
  const {g, e} = setup(1.5)
  assert.equal(lose(g, e, () => g.fire()), knife.slash.damage)
})
check('slash misses beyond its reach', () => {
  const {g, e} = setup(2.6)
  assert.equal(lose(g, e, () => g.fire()), 0)
})
check('slash arc catches an enemy 20 degrees off-centre', () => {
  const {g, e} = setup(1.3, {side: -Math.tan(20 * Math.PI / 180) * 1.3})
  assert.equal(lose(g, e, () => g.fire()), knife.slash.damage)
})
check('slash cooldown is 0.45 s', () => {
  const {g, e} = setup(1.5)
  g.fire()
  assert.equal(lose(g, e, () => g.fire()), 0, 'second click inside the cooldown does nothing')
  g.step(new Set(), .2); assert.equal(lose(g, e, () => g.fire()), 0)
  g.step(new Set(), .26); assert.equal(lose(g, e, () => g.fire()), knife.slash.damage)
})
check('stab deals 85 within 1.6 m, misses at 1.9 m, 1 s cooldown', () => {
  let {g, e} = setup(1.3)
  assert.equal(lose(g, e, () => g.melee('stab')), knife.stab.damage)
  g.step(new Set(), .9); assert.equal(lose(g, e, () => g.melee('stab')), 0)
  g.step(new Set(), .15); assert.equal(lose(g, e, () => g.melee('stab')), knife.stab.damage);
  ({g, e} = setup(2.05))
  assert.equal(lose(g, e, () => g.melee('stab')), 0)
})
check('headshot multiplies by 1.5', () => {
  const {g, e} = setup(1.2)
  g.player.pitch = Math.atan2(e.spec.hit.y * e.scale - g.player.eye, 1.2)
  assert.equal(lose(g, e, () => g.fire()), knife.slash.damage * knife.slash.head)
  assert.equal(g.head, true)
})
check('knife moves 8% faster, never reloads or aims, and number keys return to guns', () => {
  const {g} = setup(1.5)
  const keys = new Set(['KeyW'])
  const z0 = g.player.z; g.player.step(keys, .1); const knifeStep = z0 - g.player.z
  g.select(0); g.step(new Set(), .35)
  const z1 = g.player.z; g.step(keys, .1); const gunStep = z1 - g.player.z
  assert.ok(Math.abs(knifeStep / gunStep - knife.speed) < .01, `ratio ${knifeStep / gunStep}`)
  assert.equal(g.guns.knife, false)
  g.knife(); g.aiming = true; g.step(new Set(), .5)
  assert.equal(g.guns.aim, 0); g.guns.ammo[0] = 0; g.reload(); assert.equal(g.guns.reload, 0)
  g.knife(); assert.equal(g.guns.knife, false, 'pressing the knife key again returns to the gun')
})
check('inspect runs 2.2 s on the knife, 1.8 s on guns, and any action cancels it', () => {
  const {g} = setup(1.5)
  g.inspect(); assert.equal(g.guns.inspect, knife.inspect)
  g.fire(); assert.equal(g.guns.inspect, 0)
  g.select(0); g.step(new Set(), .5); g.inspect(); assert.equal(g.guns.inspect, 1.8)
  g.aiming = true; g.step(new Set(), .02); assert.equal(g.guns.inspect, 0)
})
console.log(`\n${passed} passed, 0 failed`)
