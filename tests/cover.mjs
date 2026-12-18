import assert from 'node:assert/strict'
import { Game } from '../src/sim/game.ts'
import { Enemy } from '../src/sim/enemy.ts'
import { blocks, wallDistance } from '../src/sim/world.ts'
import { weapons } from '../src/sim/weapons.ts'

const PISTOL = weapons[0]
const PISTOL_HEAD_DAMAGE = PISTOL.damage * PISTOL.head

// trace() is TS-private, but still an ordinary method at runtime. Calling it
// directly keeps spread's Math.random() out of the geometry checks.
function shoot(px, pz, ex, ez, slope) {
  const g = new Game(1)
  g.enemies = [new Enemy(ex, ez, 1, 'Walker')]
  g.player.x = px
  g.player.z = pz
  g.player.y = 0
  g.player.yaw = 0
  const pitch = Math.atan(slope)
  g.player.pitch = pitch
  const enemy = g.enemies[0]
  const before = enemy.health
  g.trace(0, pitch)
  assert.equal(g.impacts.length, 1, `trace must append exactly one impact, got ${g.impacts.length}`)
  return { g, enemy, before, impact: g.impacts.at(-1) }
}

function approx(actual, expected, eps = 1e-6, label = '') {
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

check('setup: weapon slot 0 is K9 Pistol (damage 42, head 2.5) and eye height is 1.6', () => {
  const g = new Game(1)
  assert.equal(g.guns.slot, 0)
  assert.equal(PISTOL.name, 'K9 Pistol')
  assert.equal(PISTOL.damage, 42)
  assert.equal(PISTOL.head, 2.5)
  assert.equal(g.player.eye, 1.6)
})

check('case 1: exact plan ray is stopped by the sedan roof and leaves the Walker behind cover unharmed', () => {
  const { enemy, before, impact } = shoot(3.36, -9, 3.36, -17, -0.09)
  const along = -9 - impact.z
  const detail = `impact=${JSON.stringify(impact)} alongZ=${along} enemyHealth=${enemy.health} before=${before}`
  assert.equal(enemy.health, before, `Walker behind the sedan must not lose health (${detail})`)
  assert.equal(impact.blood, false, `sedan cover impact must report blood=false (${detail})`)
  approx(impact.x, 3.36, 1e-9, `impact x (${detail})`)
  assert.ok(
    impact.z <= -10.5 && impact.z >= -15.4,
    `impact z must be within the sedan collider span [-15.4, -10.5] (${detail})`,
  )
  assert.ok(
    along > 1.5 && along < 4.5,
    `impact distance along -Z must be in (1.5, 4.5), got ${along} (${detail})`,
  )
})

check('case 2: eye-level head shot passes over the sedan roof and kills the Walker', () => {
  const { enemy, before, impact } = shoot(3.36, -9, 3.36, -17, 0)
  const detail = `impact=${JSON.stringify(impact)} enemyHealth=${enemy.health} before=${before}`
  assert.equal(impact.blood, true, `Walker should be hit (${detail})`)
  assert.equal(impact.head, true, `eye-level shot at 1.6 m should be a head hit (${detail})`)
  assert.ok(enemy.health <= 0, `Walker should be dead (${detail})`)
  assert.equal(
    enemy.health,
    before - PISTOL_HEAD_DAMAGE,
    `Walker health should drop by ${PISTOL_HEAD_DAMAGE} (${detail})`,
  )
  assert.ok(Math.abs(impact.z - (-17)) < 0.3, `impact z should be at the Walker's head surface near -17 (${detail})`)
  approx(impact.x, 3.36, 1e-9, `impact x (${detail})`)

  const wall = wallDistance({ x: 3.36, z: -9 }, { x: 0, z: -1 }, 1.6, 0)
  assert.ok(wall > 8, `wallDistance toward -Z must clear the 8 m shot (got ${wall})`)
  approx(wall, 36, 1e-9, 'eye-level -Z wallDistance to the boundary block')
})

check('case 3: Walker in front of cover takes the head shot at 1 m', () => {
  const { enemy, before, impact } = shoot(3.36, -9, 3.36, -10, -0.09)
  const detail = `impact=${JSON.stringify(impact)} enemyHealth=${enemy.health} before=${before}`
  assert.equal(impact.blood, true, `Walker before cover should be hit (${detail})`)
  assert.equal(impact.head, true, `1.51 m hit should be a head hit (${detail})`)
  assert.ok(enemy.health < before, `Walker health should be reduced (${detail})`)
  assert.ok(Math.abs(impact.z - (-10)) < 0.3, `impact z should be at the Walker's head surface near -10 (${detail})`)
  approx(impact.x, 3.36, 1e-9, `impact x (${detail})`)
})

check('case 4: no blood impact at the Walker behind cover (z near -17)', () => {
  const { impact } = shoot(3.36, -9, 3.36, -17, -0.09)
  const detail = `impact=${JSON.stringify(impact)}`
  const hitsWalker = impact.blood === true && Math.abs(impact.z - (-17)) < 0.5
  assert.equal(hitsWalker, false, `impact must not be a blood hit at z≈-17 (${detail})`)
  assert.ok(Math.abs(impact.z - (-17)) > 0.5, `impact must not land at the Walker's z (${detail})`)
})

check('5a: horizontal ray from (-14,-4) toward -Z hits building face at 3', () => {
  const d = wallDistance({ x: -14, z: -4 }, { x: 0, z: -1 }, 1.5, 0)
  approx(d, 3, 1e-9, '5a wallDistance')
})

check('5b: upward ray (eye 1, slope 6) passes over the 17 m roof and misses', () => {
  const d = wallDistance({ x: -14, z: -4 }, { x: 0, z: -1 }, 1, 6)
  assert.ok(!Number.isFinite(d) || d > 1e6, `expected no hit over the roof, got ${d}`)
})

check('5c: upward ray (eye 1, slope 2) hits the building side at 3', () => {
  const d = wallDistance({ x: -14, z: -4 }, { x: 0, z: -1 }, 1, 2)
  approx(d, 3, 1e-9, '5c wallDistance')
})

check('5d: descending ray (eye 19, slope -0.5) enters the roof at 4', () => {
  const d = wallDistance({ x: -14, z: -4 }, { x: 0, z: -1 }, 19, -0.5)
  approx(d, 4, 1e-6, '5d descending roof entry')
})

check('5e: non-unit AI-style direction {x:0,z:-2} keeps the ray parameter at 1.5', () => {
  const d = wallDistance({ x: -14, z: -4 }, { x: 0, z: -2 }, 1.5, 0)
  assert.ok(Number.isFinite(d), `expected finite parameter, got ${d}`)
  approx(d, 1.5, 1e-9, '5e ray parameter')
})

check('5f: acid velocity direction {x:0,z:-10} gives time-of-impact 0.3', () => {
  const d = wallDistance({ x: -14, z: -4 }, { x: 0, z: -10 })
  approx(d, 0.3, 1e-9, '5f acid time-of-impact')
})

check('case 6: sedan collider block centered at (3.36, -13) has roof height 1.4 and expected footprint', () => {
  const sedan = blocks.find(b => Math.abs(b.x - 3.36) < 1e-9 && Math.abs(b.z + 13) < 1e-9)
  assert.ok(sedan, 'expected a collider block centered at (3.36, -13)')
  assert.equal(sedan.h, 1.4, `sedan roof h should be 1.4, got ${sedan.h}`)
  approx(sedan.w, 2.516, 1e-3, 'sedan collider width')
  approx(sedan.d, 4.723, 1e-3, 'sedan collider depth')
  approx(sedan.z + sedan.d / 2, -10.64, 0.01, 'sedan near z face')
  approx(sedan.z - sedan.d / 2, -15.36, 0.01, 'sedan far z face')
})

const failed = checks.filter(c => !c.ok)
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
if (failed.length) {
  assert.fail(
    `${failed.length} cover check(s) failed:\n` +
      failed.map(({ name, err }) => `  - ${name}: ${err?.message ?? err}`).join('\n'),
  )
}
