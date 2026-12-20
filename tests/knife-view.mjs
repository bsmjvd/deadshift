// Phase 5 knife viewmodel: V draws the Reaver Karambit and hides the current gun, V again restores the
// gun; left click slashes (0.45 s cooldown), right click stabs (1 s), F starts the 2.2 s inspect and any
// action cancels it; the scroll wheel reaches the knife; the guns still fire and reload. Captures
// 1500x816 screenshots into test-results/phase5/. Needs a dev server: BASE_URL ?? http://localhost:5183.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const out = 'test-results/phase5'
mkdirSync(out, {recursive: true})
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z)
  + Math.abs(a.rx - b.rx) + Math.abs(a.ry - b.ry) + Math.abs(a.rz - b.rz)
const browser = await chromium.launch({channel: 'chrome'})
try {
  const page = await browser.newPage({viewport: {width: 1500, height: 816}})
  const errors = []
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  page.setDefaultTimeout(20000)
  await page.goto(process.env.BASE_URL ?? 'http://localhost:5183')
  await page.click('[data-id=loadout]')
  await page.click('[data-id=start]')
  await page.waitForFunction(() => document.pointerLockElement)
  const mismatches = await page.evaluate(() => {
    const {root, rigs, karambit} = view.gun
    const surfaces = node => {
      const names = []
      node.traverse(o => { if (o.isMesh) names.push(o.material.name) })
      return names.sort().join('|')
    }
    const missing = []
    for (const id of rigs.keys()) {
      for (const part of ['arm_r', 'arm_l', 'arm_l_mag']) {
        const side = part === 'arm_r' ? 'right' : 'left'
        const source = karambit.scene.getObjectByName(side + '_hand_surface')
        const arm = root.getObjectByName(id + '_' + part)
        if (!arm || !surfaces(source) || surfaces(arm) !== surfaces(source)) missing.push(id + '_' + part)
      }
    }
    return missing
  })
  assert.deepEqual(mismatches, [], 'all gun grips and reload hands use the melee glove surfaces')
  await page.evaluate(() => {
    const g = debugGame()
    g.enemies = []
    g.director.next = 1e9
    g.player.health = 1e6
    g.owned = g.owned.map(() => true)
    Object.assign(g.player, {x: 3.36, z: -9, yaw: 0, pitch: 0})
  })
  const settle = seconds => page.evaluate(s => new Promise(done => {
    const until = debugGame().time + s
    const wait = () => debugGame().time >= until ? done() : requestAnimationFrame(wait)
    wait()
  }), seconds)
  const state = () => page.evaluate(() => {
    const g = debugGame(), a = g.guns, v = view.gun
    const knife = v.root.getObjectByName('knife'), gun = v.root.getObjectByName(a.current.id)
    const wrist=v.root.getObjectByName("right_arm_ctrl")
    return {
      knifeOn: a.knife, slot: a.slot, id: a.current.id,
      knifeVisible: !!knife?.visible, gunVisible: !!gun?.visible,
      knifeNode: !!knife, knifeFrame: !!v.root.getObjectByName('weapon_socket'),
      knifeArm: !!v.root.getObjectByName('right_hand_surface'), knifeRig: v.karambit.scene===knife,
      swing: a.swing, cooldown: +a.cooldown.toFixed(3), inspect: +a.inspect.toFixed(3),
      shots: g.shots, ammo: a.ammo[a.slot], reload: a.reload, swap: +a.swap.toFixed(3),
      // Sample the animated arm control in camera space.
      pose: {x: +wrist.position.x.toFixed(4), y: +wrist.position.y.toFixed(4), z: +wrist.position.z.toFixed(4),
        rx: +wrist.rotation.x.toFixed(4), ry: +wrist.rotation.y.toFixed(4), rz: +wrist.rotation.z.toFixed(4)},
    }
  })
  const snap = async name => { await page.screenshot({path: `${out}/${name}.png`}) }

  await settle(.6)
  await page.waitForFunction(() => view.gun.root.getObjectByName(debugGame().guns.current.id)?.visible)
  let s = await state()
  assert.equal(s.knifeOn, false)
  assert.equal(s.gunVisible, true, 'the selected gun is visible at the start')
  assert.equal(s.knifeVisible, false, 'the knife is hidden behind the menu/idle gun')
  const parts = await page.evaluate(() => [...view.gun.parts.keys()].sort())
  assert.deepEqual(parts, ['burst', 'lmg', 'pistol', 'revolver', 'rifle', 'shotgun', 'smg', 'sniper'], 'the eight gun rigs still compile')
  await snap('01-gun-idle')

  // The existing gun path still fires and reloads.
  const before = s
  await page.mouse.down(); await page.mouse.up()
  await page.waitForFunction(() => debugGame().shots > 0)
  s = await state()
  assert.ok(s.ammo < before.ammo, 'firing the gun still consumes ammo')
  await page.keyboard.press('r')
  await page.waitForFunction(() => debugGame().guns.reload > 0)
  await page.waitForFunction(() => debugGame().guns.reload <= 0)

  // V draws the knife: the knife group shows with its gloved arm, the gun group hides.
  await page.keyboard.press('v')
  await page.waitForFunction(() => debugGame().guns.knife && view.gun.root.getObjectByName('knife')?.visible)
  s = await state()
  assert.equal(s.knifeVisible, true, 'V shows the knife')
  assert.equal(s.gunVisible, false, 'V hides the gun')
  assert.ok(s.knifeNode && s.knifeFrame && s.knifeArm, 'knife rig includes the mounted frame and right arm')
  assert.ok(s.knifeRig, 'the viewmodel compiled a knife rig')
  await settle(.5)
  const reaver = await page.evaluate(() => {
    const frame = view.gun.karambit.blade
    return {finishes: frame.children.map(m => m.material.name), pivot: frame.position.length()}
  })
  assert.ok(reaver.finishes.includes('Carmine | honed edge') && reaver.finishes.includes('Sterling | ring'))
  assert.equal(reaver.finishes.length, 8, 'one batch per Reaver finish')
  assert.ok(reaver.pivot < 1e-6, 'mesh origin coincides with the socket')
  await snap('02-knife-idle')
  const rest = await state()

  // Left click slashes: sim state + a viewmodel that travels through the swing and back.
  await page.mouse.down(); await page.mouse.up()
  await page.waitForFunction(() => debugGame().guns.swing === 'slash' && debugGame().guns.cooldown > 0)
  s = await state()
  assert.equal(s.swing, 'slash')
  assert.ok(s.cooldown > .35 && s.cooldown <= .45, `slash cooldown should be ~0.45 s, got ${s.cooldown}`)
  await page.waitForTimeout(70)
  s = await state()
  assert.ok(dist(s.pose, rest.pose) > .04, `the knife moves during the slash (pose delta ${dist(s.pose, rest.pose)})`)
  await snap('03-knife-slash')
  await page.waitForFunction(() => debugGame().guns.cooldown <= 1e-9)
  await settle(.2)

  // Right click stabs: 1 s cooldown, the blade thrusts forward and returns.
  await page.mouse.down({button: 'right'}); await page.mouse.up({button: 'right'})
  await page.waitForFunction(() => debugGame().guns.swing === 'stab' && debugGame().guns.cooldown > 0)
  s = await state()
  assert.equal(s.swing, 'stab')
  assert.ok(s.cooldown > .9 && s.cooldown <= 1, `stab cooldown should be ~1 s, got ${s.cooldown}`)
  await page.waitForTimeout(90)
  s = await state()
  assert.ok(dist(s.pose, rest.pose) > .04, `the knife moves during the stab (pose delta ${dist(s.pose, rest.pose)})`)
  await snap('04-knife-stab')
  await page.waitForFunction(() => debugGame().guns.cooldown <= 1e-9)
  await settle(.25)

  // F inspects: 2.2 s on the knife; the flourish spins through several poses.
  await page.keyboard.press('f')
  await page.waitForFunction(() => debugGame().guns.inspect > 0)
  s = await state()
  assert.ok(s.inspect > 2.1 && s.inspect <= 2.2, `knife inspect should be ~2.2 s, got ${s.inspect}`)
  await page.waitForTimeout(220)
  s = await state()
  assert.ok(dist(s.pose, rest.pose) > .04, `the knife raises for the inspect (pose delta ${dist(s.pose, rest.pose)})`)
  await snap('05-knife-inspect-1')
  // Capturing a screenshot also advances the simulation.
  await page.waitForFunction(() => debugGame().guns.inspect <= 1.45)
  s = await state()
  const mid = await state()
  assert.ok(dist(mid.pose, rest.pose) > .04, 'the inspect spin keeps the knife away from rest')
  assert.ok(s.inspect > 0 && s.inspect < 2, `inspect counts down, got ${s.inspect}`)
  await snap('06-knife-inspect-2')
  await page.waitForFunction(() => debugGame().guns.inspect <= .95)
  const phases = await page.evaluate(() => ({
    p: +(1 - debugGame().guns.inspect / 2.2).toFixed(2), attached: view.gun.karambit.blade.parent.name,
  }))
  await snap('07-knife-inspect-3')
  assert.ok(phases.p > .5 && phases.p < .98, `inspect is mid-flourish (phase ${phases.p})`)

  assert.equal(phases.attached, 'weapon_socket')

  // Any action cancels the inspect: a slash zeroes it and starts the swing instead.
  await page.mouse.down(); await page.mouse.up()
  await page.waitForFunction(() => debugGame().guns.inspect <= 0)
  s = await state()
  assert.equal(s.swing, 'slash', 'a slash during the inspect cancels it')
  assert.equal(s.inspect, 0, 'the inspect is cancelled')
  await page.waitForFunction(() => debugGame().guns.cooldown <= 1e-9)
  await settle(.4)

  // V again holsters the knife and restores the gun, with the same swap drop.
  await page.keyboard.press('v')
  await page.waitForFunction(() => !debugGame().guns.knife && !view.gun.root.getObjectByName('knife').visible
    && view.gun.root.getObjectByName(debugGame().guns.current.id)?.visible)
  s = await state()
  assert.equal(s.knifeVisible, false, 'the knife hides when holstered')
  assert.equal(s.gunVisible, true, 'the gun is restored')
  await page.waitForTimeout(80)
  await snap('08-v-toggle')
  await page.waitForFunction(() => debugGame().guns.swap <= 0)
  await settle(.25)
  await snap('09-gun-restored')
  s = await state()
  assert.equal(s.gunVisible, true, 'the restored gun stays visible')

  // The scroll wheel cycles the owned guns and includes the knife after the last one, one slot per notch.
  await page.evaluate(() => debugGame().select(0))
  await page.waitForFunction(() => debugGame().guns.slot === 0 && !debugGame().guns.knife && debugGame().guns.swap <= 0)
  await page.mouse.wheel(0, 120)
  await page.waitForTimeout(240)
  assert.equal(await page.evaluate(() => debugGame().guns.slot), 1, 'one wheel notch moves one gun, not two')
  let sawKnife = false
  for (let i = 0; i < 10 && !sawKnife; i++) {
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(240)
    sawKnife = await page.evaluate(() => debugGame().guns.knife)
  }
  assert.ok(sawKnife, 'scrolling forward reaches the knife')
  await page.waitForFunction(() => view.gun.root.getObjectByName('knife')?.visible)
  s = await state()
  assert.equal(s.knifeVisible, true, 'the scrolled-to knife is displayed')
  await page.waitForFunction(() => !debugGame().guns.swap)
  await snap('10-scroll-knife')
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(240)
  s = await state()
  assert.equal(s.knifeOn, false, 'scrolling back leaves the knife for a gun')
  assert.equal(s.slot, 7, 'scrolling back from the knife lands on the last owned gun')
  assert.equal(s.gunVisible, true, 'the gun returns when scrolling off the knife')

  assert.deepEqual(errors, [])
  console.log('PASS knife viewmodel; screenshots in ' + out + '/')
} finally {
  await browser.close()
}
