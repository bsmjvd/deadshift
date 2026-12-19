// node tests/quaternius-zombies.mjs (dev server on :5183)
// Every Quaternius archetype: own rig and clips, eye rays score headshots, Chest-bone rays body hits and
// rays 0.7 m beside the head miss while it walks; then in-game screenshots of each one walking and attacking.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {chromium} from 'playwright'

const KINDS = ['Walker', 'Runner', 'Tank', 'Spitter', 'Boss']
const OUT = 'test-results/quaternius-zombies'
mkdirSync(OUT, {recursive: true})
const browser = await chromium.launch({channel: 'chrome'})
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(30000)
  await page.goto('http://localhost:5183')
  await page.waitForFunction(() => window.view && window.debugGame)

  const hits = await page.evaluate(async kinds => {
    const {Game} = await import('/src/sim/game.ts')
    const out = {}
    for (const kind of kinds) {
      view.actors.forEach(a => a.root.removeFromParent()); view.actors.clear()
      for (const a of view.spare) a.root.removeFromParent()
      view.spare.length = 0
      const g = new Game(1)
      // Walkers with id % 3 === 2 render as the Baku roadworker; skip those ids.
      let e
      do e = g.director.spawn(0, kind === 'Boss' ? -7 : -4, kind); while (e.id % 3 === 2)
      g.enemies = [e]; e.alert = true; g.director.next = 1e9; g.items = []
      const p = g.player, keys = new Set(), v = view.camera.position.clone()
      const count = {eye: {head: 0, body: 0, miss: 0}, chest: {head: 0, body: 0, miss: 0}, side: {head: 0, body: 0, miss: 0}}
      const shoot = (target, bucket) => {
        const dx = target.x - p.x, dz = target.z - p.z
        const keep = {health: e.health, stunned: e.stunned, struck: e.struck, blow: e.blow, flinch: e.flinch, hit: e.hit,
          kills: g.kills, cash: g.cash, ghit: g.hit, head: g.head}
        g.trace(Math.atan2(-dx, -dz), Math.atan2(target.y - p.eye, Math.hypot(dx, dz)))
        const imp = g.impacts.pop()
        count[bucket][imp.blood ? imp.head ? 'head' : 'body' : 'miss']++
        Object.assign(e, {health: keep.health, stunned: keep.stunned, struck: keep.struck, blow: keep.blow, flinch: keep.flinch, hit: keep.hit})
        Object.assign(g, {kills: keep.kills, cash: keep.cash, hit: keep.ghit, head: keep.head})
        g.impacts.length = 0; g.items.length = 0
      }
      let info
      for (let tick = 0; tick < 60; tick++) {
        g.step(keys, 1 / 60)
        view.draw(g, 1 / 60)
        const actor = view.actors.get(e)
        let glow
        actor.root.traverse(o => { if (o.isSkinnedMesh && /Glow/.test(o.material.name)) glow = o })
        glow.skeleton.update()
        const pos = glow.geometry.attributes.position, eye = {x: 0, y: 0, z: 0}
        for (let i = 0; i < pos.count; i++) {
          glow.getVertexPosition(i, v); v.applyMatrix4(glow.matrixWorld)
          eye.x += v.x / pos.count; eye.y += v.y / pos.count; eye.z += v.z / pos.count
        }
        const chest = actor.root.getObjectByName('Chest').getWorldPosition(v.clone())
        info ??= {rig: actor.carrier.name, clip: actor.action.getClip().name, bones: glow.skeleton.bones.length,
          clips: view.infected.animations.filter(c => c.name.startsWith(kind + '/')).map(c => c.name.split('/')[1]).sort()}
        shoot(eye, 'eye')
        shoot(chest, 'chest')
        const d = Math.hypot(eye.x - p.x, eye.z - p.z), px = -(eye.z - p.z) / d, pz = (eye.x - p.x) / d
        for (const s of [-1, 1]) shoot({x: eye.x + s * .7 * px, y: eye.y, z: eye.z + s * .7 * pz}, 'side')
      }
      out[kind] = {...info, ...count}
    }
    return out
  }, KINDS)
  for (const kind of KINDS) {
    const h = hits[kind]
    console.log(`${kind}: rig ${h.rig}, ${h.bones} bones, clip ${h.clip}, clips [${h.clips}] · eye ${JSON.stringify(h.eye)} chest ${JSON.stringify(h.chest)} beside ${JSON.stringify(h.side)}`)
    assert.equal(h.rig, kind + 'Rig')
    assert.deepEqual(h.clips, ['attack1', 'attack2', 'death1', 'death2', 'hit_front', 'idle', 'run', 'stagger', 'walk'])
    assert.equal(h.eye.head, 60, kind + ' eye rays must all be headshots')
    assert.equal(h.chest.body, 60, kind + ' Chest-bone rays must all be body hits')
    assert.equal(h.side.miss, 120, kind + ' rays beside the head must miss')
  }

  await page.click('[data-id=loadout]')
  await page.click('[data-id=start]')
  await page.waitForFunction(() => document.pointerLockElement)
  for (const kind of KINDS) {
    const id = await page.evaluate(kind => {
      const g = debugGame()
      g.director.next = Infinity
      let e
      // The Spitter attacks from 15 m, so it starts beyond that to be seen walking.
      const far = {Boss: 8, Spitter: 17}[kind] ?? 5.5
      do e = g.director.spawn(g.player.x + .3, g.player.z - far, kind); while (e.id % 3 === 2)
      e.alert = true
      g.enemies = [e]
      return e.id
    }, kind)
    const shot = async (clip, file) => {
      const name = await page.waitForFunction(({id, clip}) => {
        const g = debugGame(), e = g.enemies.find(e => e.id === id)
        g.player.health = 100
        const a = view.actors.get(e)?.action
        return a && clip.test(a.getClip().name) && a.time > .18 && a.getClip().name
      }, {id, clip}, {polling: 16})
      await page.screenshot({path: `${OUT}/${file}`})
      return name.jsonValue()
    }
    const walk = await shot(kind === 'Runner' ? /\/run$/ : /\/walk$/, `${kind}-walk.png`)
    const attack = await shot(/\/attack[12]$/, `${kind}-attack.png`)
    console.log(`${kind}: captured ${walk} and ${attack}`)
  }
  assert.deepEqual(errors, [])
  console.log('PASS Quaternius archetypes: rigs, clips, hit volumes and screenshots in ' + OUT)
} finally {
  await browser.close()
}
