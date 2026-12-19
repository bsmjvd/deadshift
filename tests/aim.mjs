// node tests/aim.mjs
// 7D · Match animated heads — regression gate built from the 7C measurement.
//
// Deterministic instrument against the dev server: one fresh Game(1) with one alert Runner (id 2)
// spawned at (0,-4) and the player at (0,6). For 95 ticks it runs g.step(empty, 1/60) then
// view.draw(g, 1/60). After each draw the eye reference is the skinned-vertex centroid of the
// visible RunnerGlow SkinnedMesh in world space (mesh.getVertexPosition + matrixWorld), never the
// hit solver, and the chest reference is the animated Chest bone world position of the active
// actor (root.getObjectByName('Chest') + updateWorldMatrix + getWorldPosition). Each state is
// probed with direct g.trace(yaw, pitch) calls (spread bypassed) and every field g.trace can
// mutate is snapshotted before the call and restored after it, so shots never change the run
// cycle:
//   - eye rays     (95): aimed at the glow eye centroid        -> regression expects 95/95 head
//   - chest rays   (95): aimed at the Chest bone world position -> expects 95/95 body
//   - lateral rays (190): eye centroid shifted +-0.7 m horizontally perpendicular to the line of
//     sight (truly beside the Runner)                          -> expects 190/190 miss
// Focused sections (fresh Games, snapshot/restore around every trace):
//   headless fallback, unseen/stale fallback, two LODs (Low preset LOD1 at ~10 m), actor reuse,
//   lined-up enemies (nearest positive entry wins), behind cover (sedan stops the chest ray).
// All regression checks are collected and reported first, then fail together at the end (like
// tests/cover.mjs). Instrument sanity assertions still hard-fail immediately: Medium preset
// (quality 1, lod 18, pixelRatio 0.85), enemy id 2, player at (0,6), active LOD0 RunnerGlow
// SkinnedMesh with 153 verts, 95 sample records, moving eyes, three overlays, no page/console
// errors.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {execSync} from 'node:child_process'
import {mkdirSync, rmSync, writeFileSync} from 'node:fs'
import path from 'node:path'

const URL = 'http://localhost:5183'
const VIEWPORT = {width: 1366, height: 768}
const TICKS = 95
const OVERLAY_TICKS = [1, 48, 95]
const LATERAL_SAMPLES = TICKS * 2
const EXPECTED = {head: TICKS, body: 0, miss: 0, chestBody: TICKS, lateralMiss: LATERAL_SAMPLES}
const MEDIUM_PRESET = {lod: 18, near: 22, rate: 0.07, pixelRatio: 0.85}
const OUT = path.join('test-results', 'aim')

rmSync(OUT, {recursive: true, force: true})
mkdirSync(OUT, {recursive: true})

function pngInfo(buf, label) {
  assert.ok(buf.length > 8, `${label}: empty buffer`)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${label}: not a PNG`)
  return {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length}
}

let head = 'unknown'
try {
  head = execSync('git rev-parse --short HEAD', {encoding: 'utf8'}).trim()
} catch { /* outside a git checkout: keep unknown */ }

// Collect every regression check, report it, and fail once at the end (tests/cover.mjs style).
const checks = []
function check(name, fn) {
  try {
    fn()
    checks.push({name, ok: true})
    console.log(`ok - ${name}`)
  } catch (err) {
    checks.push({name, ok: false, err})
    console.log(`not ok - ${name}`)
    console.log(String(err?.stack ?? err).split('\n').map(line => '  ' + line).join('\n'))
  }
}

const browser = await chromium.launch({channel: 'chrome', headless: true})
const errors = []
try {
  // Fresh context: viewport 1366x768, deviceScaleFactor 1, Medium preset via the saved profile.
  const context = await browser.newContext({viewport: VIEWPORT, deviceScaleFactor: 1})
  await context.addInitScript(() => {
    localStorage.setItem('deadshift.profile.v1', JSON.stringify({quality: 1}))
  })
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', e => { errors.push('pageerror: ' + String(e)); console.error('[pageerror]', e) })
  page.on('console', m => {
    if (m.type() === 'error') { errors.push('console: ' + m.text()); console.error('[console error]', m.text()) }
  })

  try {
    await page.goto(URL)
  } catch (e) {
    throw new Error(`dev server is not reachable at ${URL} (do not start a server): ${e.message}`)
  }
  await page.waitForFunction(() => window.view && window.debugGame, null, {timeout: 60000})

  // Medium preset (profile quality 1): LOD distance 18, shadow 1024, pixelRatio 0.85.
  const preset = await page.evaluate(() => ({
    globals: [typeof window.view, typeof window.debugGame],
    stored: JSON.parse(localStorage.getItem('deadshift.profile.v1') ?? 'null'),
    lod: view.detail.lod,
    near: view.detail.near,
    rate: view.detail.rate,
    pixelRatio: view.renderer.getPixelRatio(),
    buffer: [view.renderer.domElement.width, view.renderer.domElement.height],
    css: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
  }))
  assert.deepEqual(preset.globals, ['object', 'function'], 'DEV globals view/debugGame must exist')
  assert.equal(preset.stored?.quality, 1, 'seeded profile quality 1')
  assert.equal(preset.lod, 18, 'Medium LOD distance')
  assert.equal(preset.near, 22, 'Medium near radius')
  assert.equal(preset.rate, 0.07, 'Medium distant animation interval')
  assert.equal(preset.pixelRatio, 0.85, 'Medium pixelRatio')
  assert.deepEqual(preset.css, [VIEWPORT.width, VIEWPORT.height], 'viewport 1366x768')
  assert.equal(preset.dpr, 1, 'deviceScaleFactor 1')
  assert.deepEqual(
    preset.buffer,
    [Math.floor(VIEWPORT.width * 0.85), Math.floor(VIEWPORT.height * 0.85)],
    'Medium buffer size (0.85 x viewport)'
  )

  // The whole 95-tick loop is one synchronous evaluation: the only awaits are the module imports
  // before the loop, so the live rAF menu loop cannot interleave with the 95 ticks.
  const measure = await page.evaluate(async ({ticks, overlayTicks}) => {
    const {Game} = await import('/src/sim/game.ts')
    const {wallDistance} = await import('/src/sim/world.ts')
    const fail = msg => { throw new Error('[aim] ' + msg) }
    const r4 = n => Number(n.toFixed(4))
    const r6 = n => Number(n.toFixed(6))

    // The live menu loop leaves actors for the title game. Detach every actor so the Runner gets a
    // fresh Actor (model '', last -1, no action), the state a new run starts from.
    view.actors.forEach(a => a.root.removeFromParent())
    view.actors.clear()
    for (const a of view.spare) a.root.removeFromParent()
    view.spare.length = 0

    const g = new Game(1)
    g.enemies = [g.director.spawn(0, -4, 'Runner')]
    const e = g.enemies[0]
    const p = g.player
    if (e.id !== 2) fail('enemy id expected 2, got ' + e.id)
    if (p.x !== 0 || p.z !== 6) fail('player start expected (0,6), got (' + p.x + ',' + p.z + ')')
    if (p.health !== 100) fail('player health expected 100, got ' + p.health)
    if (p.eye !== 1.6) fail('player eye expected 1.6, got ' + p.eye)
    if (g.director.wave !== 1) fail('director.wave expected default 1, got ' + g.director.wave)
    e.alert = true
    g.director.next = 1e9
    g.items = []
    if (g.enemies.length !== 1) fail('expected one enemy')
    if (g.director.pending <= 0) fail('director must stay pending so wave state is untouched')
    if (typeof g.trace !== 'function') fail('g.trace is not callable at runtime')
    const enemyMax = e.max
    const scale = e.scale
    const kinds = ['Walker', 'Runner', 'Tank', 'Spitter', 'Boss']

    const ancestorVisible = o => {
      for (let n = o; n; n = n.parent) if (n.visible !== true) return false
      return true
    }
    const glowMeshes = actor => {
      const list = []
      actor.root.traverse(o => {
        if (!o.isSkinnedMesh) return
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) if (/Glow/.test(m?.name ?? '')) list.push({mesh: o, material: m})
      })
      return list
    }
    const lodName = o => {
      for (let n = o; n; n = n.parent) if (/LOD/i.test(n.name)) return n.name
      return null
    }
    // Animated Chest bone world position of the active Runner actor (rig reference, never the solver).
    const chestVec = view.camera.position.clone()
    const chestBone = actor => {
      const bone = actor.root.getObjectByName('Chest')
      if (!bone) fail('Runner actor has no Chest bone')
      bone.updateWorldMatrix(true, false)
      bone.getWorldPosition(chestVec)
      return {x: chestVec.x, y: chestVec.y, z: chestVec.z}
    }

    // Extra shots (chest / lateral) snapshot and restore every field g.trace can mutate, exactly
    // like the eye-ray shot below, so the run cycle is untouched between probes.
    const extraShot = (yaw, pitch, label) => {
      if (g.impacts.length !== 0) fail(label + ': impacts not empty before trace')
      const snap = {
        health: e.health, stunned: e.stunned, struck: e.struck, blow: e.blow, flinch: e.flinch, enemyHit: e.hit,
        kills: g.kills, cash: g.cash, hit: g.hit, head: g.head, byType: {...g.byType}, items: g.items.slice(),
      }
      g.trace(yaw, pitch)
      if (g.impacts.length !== 1) fail(label + ': trace must append exactly one impact, got ' + g.impacts.length)
      const imp = g.impacts[0]
      const shot = {
        yaw: r6(yaw), pitch: r6(pitch),
        result: imp.blood ? (imp.head ? 'head' : 'body') : 'miss',
        impact: {x: r4(imp.x), y: r4(imp.y), z: r4(imp.z), blood: imp.blood === true, head: imp.head === true},
      }
      e.health = snap.health
      e.stunned = snap.stunned
      e.struck = snap.struck
      e.blow = snap.blow
      e.flinch = snap.flinch
      e.hit = snap.enemyHit
      g.kills = snap.kills
      g.cash = snap.cash
      g.hit = snap.hit
      g.head = snap.head
      for (const k of kinds) g.byType[k] = snap.byType[k]
      g.items.length = 0
      for (const item of snap.items) g.items.push(item)
      g.impacts.length = 0
      if (e.health !== snap.health || e.health !== enemyMax) fail(label + ': enemy health not restored')
      if (e.stunned !== snap.stunned || e.struck !== snap.struck || e.blow !== snap.blow ||
          e.flinch !== snap.flinch || e.hit !== snap.enemyHit) fail(label + ': enemy stun state not restored')
      if (g.kills !== snap.kills || g.cash !== snap.cash || g.hit !== snap.hit || g.head !== snap.head) {
        fail(label + ': game hit/kill state not restored')
      }
      if (Object.keys(g.byType).some(k => g.byType[k] !== snap.byType[k])) fail(label + ': byType not restored')
      if (g.items.length !== snap.items.length) fail(label + ': items not restored')
      if (g.impacts.length !== 0) fail(label + ': impacts not cleared')
      return shot
    }

    const tmp = view.camera.position.clone()
    const ndc = view.camera.position.clone()
    const keys = new Set()
    const samples = []
    const overlays = []
    let tick1 = null

    for (let tick = 1; tick <= ticks; tick++) {
      if (tick > 1) {
        if (e.health !== enemyMax) fail('enemy health not restored before tick ' + tick + ': ' + e.health)
        if (g.impacts.length !== 0) fail('impacts not empty before tick ' + tick)
        if (g.kills !== 0 || g.cash !== 0) fail('kill state leaked before tick ' + tick)
      }
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      // Grab the rendered frame immediately after the draw for the three overlay ticks.
      const frame = overlayTicks.includes(tick) ? view.renderer.domElement.toDataURL('image/png') : null

      // Active skinned glow mesh: the Runner's LOD0 RunnerGlow mesh under the active model.
      const actor = view.actors.get(e)
      if (!actor) fail('no actor for the Runner at tick ' + tick)
      if (actor.root.parent !== view.scene) fail('actor root not in scene at tick ' + tick)
      if (actor.model !== 'Runner') fail('active model expected Runner at tick ' + tick + ', got ' + actor.model)
      const active = actor.meshes.get(actor.model)
      if (!active || active.parent !== actor.carrier) fail('active model not attached to carrier at tick ' + tick)

      const glow = glowMeshes(actor)
      if (glow.length !== 1) fail('expected one RunnerGlow SkinnedMesh at tick ' + tick + ', got ' + glow.length)
      const {mesh, material} = glow[0]
      if (!/Glow/.test(material.name)) fail('material name must match /Glow/: ' + material.name)
      if (material.name !== 'RunnerGlow') fail('glow material expected RunnerGlow, got ' + material.name)
      if (/LOD/i.test(material.name)) fail('glow material is a LOD material: ' + material.name)
      const lodAncestor = lodName(mesh)
      if (lodAncestor) fail('glow mesh is under a LOD object: ' + lodAncestor)
      if (mesh.isSkinnedMesh !== true) fail('glow mesh is not a SkinnedMesh')
      if (!ancestorVisible(mesh)) fail('glow mesh or an ancestor is hidden at tick ' + tick)
      let insideActive = false
      active.traverse(o => { if (o === mesh) insideActive = true })
      if (!insideActive) fail('glow mesh is not inside the active Runner model')
      const pos = mesh.geometry.attributes.position
      if (pos.count !== 153) fail('RunnerGlow LOD0 vertex count expected 153, got ' + pos.count)
      const dEnemy = Math.hypot(p.x - e.x, p.z - e.z)
      if (dEnemy > view.detail.lod) fail('enemy distance ' + dEnemy + ' exceeds Medium LOD ' + view.detail.lod + ' at tick ' + tick)

      if (tick === 1) {
        const parentChain = []
        for (let n = mesh; n && n !== actor.root; n = n.parent) parentChain.push(n.name + ':' + n.type)
        tick1 = {
          model: actor.model, name: mesh.name, material: material.name,
          skinned: mesh.isSkinnedMesh === true, vertices: pos.count,
          visible: ancestorVisible(mesh), lodAncestor, parentChain,
        }
      }

      // Eye reference: skinned vertex centroid of the glow mesh in world space.
      mesh.updateMatrixWorld()
      mesh.skeleton.update()
      let sx = 0, sy = 0, sz = 0
      for (let i = 0; i < pos.count; i++) {
        mesh.getVertexPosition(i, tmp)
        tmp.applyMatrix4(mesh.matrixWorld)
        sx += tmp.x; sy += tmp.y; sz += tmp.z
      }
      const eye = {x: sx / pos.count, y: sy / pos.count, z: sz / pos.count}

      // Aim exactly at the eye centroid; keep the player's own yaw/pitch untouched at (0,0).
      const dx = eye.x - p.x, dz = eye.z - p.z
      const dist = Math.hypot(dx, dz)
      const yaw = Math.atan2(-dx, -dz)
      const pitch = Math.atan2(eye.y - p.eye, dist)
      if (p.yaw !== 0 || p.pitch !== 0) fail('player yaw/pitch must stay (0,0)')

      // Snapshot every mutable field g.trace can touch before calling it directly.
      const snap = {
        health: e.health, stunned: e.stunned, struck: e.struck, blow: e.blow, flinch: e.flinch, enemyHit: e.hit,
        kills: g.kills, cash: g.cash, hit: g.hit, head: g.head, byType: {...g.byType}, items: g.items.slice(),
      }
      if (g.impacts.length !== 0) fail('impacts not empty before trace at tick ' + tick)
      g.trace(yaw, pitch)
      if (g.impacts.length !== 1) fail('trace must append exactly one impact, got ' + g.impacts.length)
      const imp = g.impacts[0]
      const result = imp.blood ? (imp.head ? 'head' : 'body') : 'miss'

      // Restore the run cycle exactly so no shot changes the next tick.
      e.health = snap.health
      e.stunned = snap.stunned
      e.struck = snap.struck
      e.blow = snap.blow
      e.flinch = snap.flinch
      e.hit = snap.enemyHit
      g.kills = snap.kills
      g.cash = snap.cash
      g.hit = snap.hit
      g.head = snap.head
      for (const k of kinds) g.byType[k] = snap.byType[k]
      g.items.length = 0
      for (const item of snap.items) g.items.push(item)
      g.impacts.length = 0
      if (e.health !== snap.health || e.health !== enemyMax) fail('enemy health not restored after tick ' + tick)
      if (e.stunned !== snap.stunned || e.struck !== snap.struck || e.blow !== snap.blow ||
          e.flinch !== snap.flinch || e.hit !== snap.enemyHit) fail('enemy stun state not restored after tick ' + tick)
      if (g.kills !== snap.kills || g.cash !== snap.cash || g.hit !== snap.hit || g.head !== snap.head) {
        fail('game hit/kill state not restored after tick ' + tick)
      }
      if (Object.keys(g.byType).some(k => g.byType[k] !== snap.byType[k])) fail('byType not restored after tick ' + tick)
      if (g.items.length !== snap.items.length) fail('items not restored after tick ' + tick)
      if (g.impacts.length !== 0) fail('impacts not cleared after tick ' + tick)

      // CHEST ray: aim at the animated Chest bone world position of the active actor.
      const chest = chestBone(actor)
      const cdx = chest.x - p.x, cdz = chest.z - p.z
      const cdist = Math.hypot(cdx, cdz)
      if (!(cdist > 0)) fail('chest target has zero horizontal distance at tick ' + tick)
      const chestYaw = Math.atan2(-cdx, -cdz)
      const chestPitch = Math.atan2(chest.y - p.eye, cdist)
      const chestShot = extraShot(chestYaw, chestPitch, 'tick ' + tick + ' chest')

      // LATERAL rays: eye centroid shifted 0.7 m horizontally to each side along the horizontal
      // perpendicular of the player->eye line of sight (truly beside the Runner, same height).
      const perpX = -dz / dist, perpZ = dx / dist
      if (!(dist > 0)) fail('lateral eye has zero horizontal distance at tick ' + tick)
      const lateralShots = [-1, 1].map(side => {
        const target = {x: eye.x + side * 0.7 * perpX, y: eye.y, z: eye.z + side * 0.7 * perpZ}
        const tx = target.x - p.x, tz = target.z - p.z
        const shot = extraShot(
          Math.atan2(-tx, -tz),
          Math.atan2(target.y - p.eye, Math.hypot(tx, tz)),
          'tick ' + tick + ' lateral ' + side
        )
        return {side, target: [r4(target.x), r4(target.y), r4(target.z)], ...shot}
      })

      // Diagnostics only — classification came from the impacts above, never from these.
      const dir = {x: -Math.sin(yaw), z: -Math.cos(yaw)}
      const slope = Math.tan(pitch)
      const dxE = e.x - p.x, dzE = e.z - p.z
      const along = dir.x * dxE + dir.z * dzE
      const heightAtTarget = (p.eye + along * slope) / scale
      const lateral = Math.abs(dir.z * dxE - dir.x * dzE)
      const lateralLimit = (heightAtTarget > 1.45 ? 0.185 : 0.345) * scale
      const wall = wallDistance(p, dir, p.eye, slope)
      const w = g.guns.current
      const rangeLimit = w.range * Math.cos(pitch)
      const groundLimit = slope < 0 ? -p.eye / slope : Infinity
      const traceLimit = Math.min(wall, rangeLimit, groundLimit)

      samples.push({
        tick,
        time: r6(g.time),
        range: r4(dist),
        enemyRange: r4(dEnemy),
        enemy: {x: r4(e.x), z: r4(e.z), yaw: r6(e.yaw), clip: e.clip, state: e.state, scale},
        eye: [r4(eye.x), r4(eye.y), r4(eye.z)],
        eyeHeight: r4(eye.y),
        eyeHeightNormalized: r4(eye.y / scale),
        heightAtTarget: r4(heightAtTarget),
        along: r4(along),
        yaw: r6(yaw),
        pitch: r6(pitch),
        result,
        impact: {x: r4(imp.x), y: r4(imp.y), z: r4(imp.z), blood: imp.blood === true, head: imp.head === true},
        chest: {
          target: [r4(chest.x), r4(chest.y), r4(chest.z)],
          ...chestShot,
        },
        lateral: lateralShots,
        lateralOffset: r4(lateral),
        lateralLimit: r4(lateralLimit),
        coverBlocked: wall < along,
        wallDistance: Number.isFinite(wall) ? r4(wall) : null,
        traceLimit: Number.isFinite(traceLimit) ? r4(traceLimit) : null,
        mesh: {name: mesh.name, material: material.name, vertices: pos.count},
      })

      if (frame) {
        ndc.set(eye.x, eye.y, eye.z).project(view.camera)
        if (!(ndc.z > -1 && ndc.z < 1)) fail('eye reference outside camera depth at tick ' + tick + ': ndc.z=' + ndc.z)
        const cssX = (ndc.x + 1) / 2 * innerWidth
        const cssY = (1 - ndc.y) / 2 * innerHeight
        if (!(cssX >= 0 && cssX <= innerWidth && cssY >= 0 && cssY <= innerHeight)) {
          fail('projected eye pixel outside viewport at tick ' + tick + ': ' + cssX + ',' + cssY)
        }
        overlays.push({
          tick, result,
          ndc: [r6(ndc.x), r6(ndc.y), r6(ndc.z)],
          css: {x: cssX, y: cssY},
          eye: [eye.x, eye.y, eye.z],
          viewport: [innerWidth, innerHeight],
          canvas: [view.renderer.domElement.width, view.renderer.domElement.height],
          dataUrl: frame,
        })
      }
    }

    // The run cycle must be exactly as it was before the first sample shot.
    if (g.player.x !== 0 || g.player.z !== 6) fail('player xz changed: ' + g.player.x + ',' + g.player.z)
    if (g.player.yaw !== 0 || g.player.pitch !== 0) fail('player yaw/pitch changed')
    if (g.player.health !== 100) fail('player health changed: ' + g.player.health)
    if (e.health !== enemyMax) fail('enemy health not restored at end: ' + e.health)
    if (e.id !== 2) fail('enemy id changed')
    if (g.kills !== 0 || g.cash !== 0 || g.hit !== 0 || g.head !== false) fail('game counters mutated at end')
    if (kinds.some(k => g.byType[k] !== 0)) fail('byType mutated at end: ' + JSON.stringify(g.byType))
    if (g.items.length !== 0) fail('items mutated at end: ' + g.items.length)
    if (g.impacts.length !== 0) fail('impacts not empty at end')
    if (g.enemies.length !== 1 || g.enemies[0] !== e) fail('enemies list changed')
    if (g.director.wave !== 1) fail('director.wave changed')
    if (samples.length !== ticks) fail('expected ' + ticks + ' samples, got ' + samples.length)

    const first = samples[0].eye, last = samples[samples.length - 1].eye
    const eyeDistance = Math.hypot(last[0] - first[0], last[1] - first[1], last[2] - first[2])
    const eyeYs = samples.map(s => s.eyeHeight)
    const eyeYRange = Math.max(...eyeYs) - Math.min(...eyeYs)
    if (!(eyeDistance > 1)) fail('eye reference barely moved over the run: ' + eyeDistance)
    if (!(eyeYRange > 0.02)) fail('eye height barely varied over the run: ' + eyeYRange)

    return {
      samples,
      overlays,
      info: {
        enemyId: e.id, enemyMaxHealth: enemyMax, enemyScale: scale,
        playerStart: {x: 0, z: 6, eye: p.eye},
        tick1,
        preset: {
          lod: view.detail.lod, near: view.detail.near, rate: view.detail.rate,
          pixelRatio: view.renderer.getPixelRatio(),
          buffer: [view.renderer.domElement.width, view.renderer.domElement.height],
          css: [innerWidth, innerHeight],
        },
        eyeMovement: {from: first, to: last, distance: eyeDistance, yRange: eyeYRange},
        enemyEnd: {x: e.x, z: e.z, yaw: e.yaw, clip: e.clip, state: e.state, health: e.health},
        gameEnd: {
          time: g.time, kills: g.kills, cash: g.cash, hit: g.hit, head: g.head,
          items: g.items.length, impacts: g.impacts.length,
          wave: g.director.wave, pending: g.director.pending, index: g.director.index,
        },
      },
    }
  }, {ticks: TICKS, overlayTicks: OVERLAY_TICKS})

  const samples = measure.samples
  const overlays = measure.overlays
  const counts = {head: 0, body: 0, miss: 0}
  for (const s of samples) counts[s.result]++
  const chestCounts = {head: 0, body: 0, miss: 0}
  for (const s of samples) chestCounts[s.chest.result]++
  const lateralCounts = {head: 0, body: 0, miss: 0}
  let lateralTotal = 0
  for (const s of samples) for (const l of s.lateral) { lateralCounts[l.result]++; lateralTotal++ }

  // Focused regression sections: separate synchronous evaluation, fresh Games / fresh actor pool
  // per section. Each section catches its own instrument errors so every section reports.
  const sectionRun = await page.evaluate(async () => {
    const {Game} = await import('/src/sim/game.ts')
    const fail = msg => { throw new Error('[aim-section] ' + msg) }
    const r4 = n => Number(n.toFixed(4))
    const r6 = n => Number(n.toFixed(6))
    const kinds = ['Walker', 'Runner', 'Tank', 'Spitter', 'Boss']

    const resetActors = () => {
      view.actors.forEach(a => a.root.removeFromParent())
      view.actors.clear()
      for (const a of view.spare) a.root.removeFromParent()
      view.spare.length = 0
    }
    const glowMeshes = actor => {
      const list = []
      actor.root.traverse(o => {
        if (!o.isSkinnedMesh) return
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) if (/Glow/.test(m?.name ?? '')) list.push({mesh: o, material: m})
      })
      return list
    }
    const glowInfo = actor => {
      const list = glowMeshes(actor)
      if (list.length !== 1) fail('expected one glow SkinnedMesh, got ' + list.length)
      const {mesh, material} = list[0]
      const pos = mesh.geometry.attributes.position
      const tmp = view.camera.position.clone()
      mesh.updateMatrixWorld()
      mesh.skeleton.update()
      let sx = 0, sy = 0, sz = 0
      for (let i = 0; i < pos.count; i++) {
        mesh.getVertexPosition(i, tmp)
        tmp.applyMatrix4(mesh.matrixWorld)
        sx += tmp.x; sy += tmp.y; sz += tmp.z
      }
      return {
        eye: {x: sx / pos.count, y: sy / pos.count, z: sz / pos.count},
        mesh: mesh.name, material: material.name, skinned: mesh.isSkinnedMesh === true, vertices: pos.count,
      }
    }
    const boneWorld = (actor, name) => {
      const bone = actor.root.getObjectByName(name)
      if (!bone) fail('actor has no ' + name + ' bone')
      bone.updateWorldMatrix(true, false)
      const v = view.camera.position.clone()
      bone.getWorldPosition(v)
      return {x: v.x, y: v.y, z: v.z}
    }
    const aim = (g, target) => {
      const p = g.player
      const dx = target.x - p.x, dz = target.z - p.z
      const dist = Math.hypot(dx, dz)
      if (!(dist > 0)) fail('aim target has zero horizontal distance')
      return {yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(target.y - p.eye, dist), dist}
    }
    const snapshot = g => ({
      enemies: g.enemies.map(e => ({
        e, health: e.health, stunned: e.stunned, struck: e.struck, blow: e.blow, flinch: e.flinch, hit: e.hit,
      })),
      kills: g.kills, cash: g.cash, hit: g.hit, head: g.head, byType: {...g.byType}, items: g.items.slice(),
    })
    const shot = (g, yaw, pitch) => {
      if (g.impacts.length !== 0) fail('impacts not empty before trace')
      const snap = snapshot(g)
      g.trace(yaw, pitch)
      if (g.impacts.length !== 1) fail('trace must append exactly one impact, got ' + g.impacts.length)
      const imp = g.impacts[0]
      const impact = {x: r4(imp.x), y: r4(imp.y), z: r4(imp.z), blood: imp.blood === true, head: imp.head === true}
      const health = snap.enemies.map(s => ({id: s.e.id, before: s.health, after: s.e.health}))
      g.impacts.length = 0
      for (const s of snap.enemies) {
        s.e.health = s.health
        s.e.stunned = s.stunned
        s.e.struck = s.struck
        s.e.blow = s.blow
        s.e.flinch = s.flinch
        s.e.hit = s.hit
      }
      g.kills = snap.kills
      g.cash = snap.cash
      g.hit = snap.hit
      g.head = snap.head
      for (const k of kinds) g.byType[k] = snap.byType[k]
      g.items.length = 0
      for (const item of snap.items) g.items.push(item)
      if (g.impacts.length !== 0) fail('impacts not cleared')
      for (const s of snap.enemies) if (s.e.health !== s.health) fail('enemy health not restored')
      if (g.kills !== snap.kills || g.cash !== snap.cash || g.hit !== snap.hit || g.head !== snap.head) {
        fail('game hit/kill state not restored')
      }
      if (Object.keys(g.byType).some(k => g.byType[k] !== snap.byType[k])) fail('byType not restored')
      if (g.items.length !== snap.items.length) fail('items not restored')
      return {impact, result: impact.blood ? (impact.head ? 'head' : 'body') : 'miss', health}
    }

    const presetBefore = {
      lod: view.detail.lod, near: view.detail.near, rate: view.detail.rate,
      pixelRatio: view.renderer.getPixelRatio(),
    }
    const out = {}
    const run = (name, fn) => {
      try {
        out[name] = {ok: true, ...fn()}
      } catch (err) {
        out[name] = {ok: false, error: String(err?.stack ?? err)}
      }
    }

    // 1. Headless fallback: no view.draw at all, missing pose falls back to (e.x, spec.hit.y*scale, e.z).
    run('headless', () => {
      const once = () => {
        resetActors()
        const g = new Game(1)
        g.enemies = [g.director.spawn(0, -4, 'Runner')]
        const e = g.enemies[0]
        if (e.id !== 2) fail('headless: enemy id expected 2, got ' + e.id)
        const p = g.player
        if (p.x !== 0 || p.z !== 6 || p.eye !== 1.6) fail('headless: player start expected (0,6,eye 1.6)')
        e.alert = true
        g.director.next = 1e9
        g.items = []
        const keys = new Set()
        for (let i = 0; i < 5; i++) g.step(keys, 1 / 60)
        if (view.actors.size !== 0) fail('headless: no view.draw ran but actors exist: ' + view.actors.size)
        const headAim = aim(g, {x: e.x, y: e.spec.hit.y * e.scale, z: e.z})
        const bodyAim = aim(g, {x: e.x, y: 1.1 * e.scale, z: e.z})
        const head = shot(g, headAim.yaw, headAim.pitch)
        const body = shot(g, bodyAim.yaw, bodyAim.pitch)
        return {
          id: e.id, scale: e.scale, enemy: {x: r4(e.x), z: r4(e.z)}, health: e.health,
          headAim: {yaw: r6(headAim.yaw), pitch: r6(headAim.pitch)},
          bodyAim: {yaw: r6(bodyAim.yaw), pitch: r6(bodyAim.pitch)},
          head, body,
        }
      }
      return {game1: once(), game2: once()}
    })

    // 2a. Unseen/culled: camera turned away, actor detached, pose invalidated -> deterministic fallback.
    run('unseen', () => {
      resetActors()
      const g = new Game(1)
      g.enemies = [g.director.spawn(0, -4, 'Runner')]
      const e = g.enemies[0], p = g.player
      e.alert = true
      g.director.next = 1e9
      g.items = []
      const keys = new Set()
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      const actor = view.actors.get(e)
      if (!actor) fail('unseen: no actor after first draw')
      if (actor.root.parent !== view.scene) fail('unseen: actor root not in scene after first draw')
      const fresh = glowInfo(actor)
      p.yaw = Math.PI
      view.draw(g, 1 / 60)
      const attachedAfter = actor.root.parent !== null
      const stillInScene = actor.root.parent === view.scene
      const mappedAfter = view.actors.has(e)
      const aimHead = aim(g, {x: e.x, y: e.spec.hit.y * e.scale, z: e.z})
      const head = shot(g, aimHead.yaw, aimHead.pitch)
      p.yaw = 0
      return {
        enemy: {id: e.id, x: r4(e.x), z: r4(e.z), scale: e.scale},
        freshEye: [r4(fresh.eye.x), r4(fresh.eye.y), r4(fresh.eye.z)],
        attachedAfter, stillInScene, mappedAfter,
        aim: {yaw: r6(aimHead.yaw), pitch: r6(aimHead.pitch)},
        shot: head,
      }
    })

    // 2b. Stale pose: 10 steps without a draw; the rendered pose is old -> fallback at current root.
    run('stale', () => {
      resetActors()
      const g = new Game(1)
      g.enemies = [g.director.spawn(0, -4, 'Runner')]
      const e = g.enemies[0]
      e.alert = true
      g.director.next = 1e9
      g.items = []
      const keys = new Set()
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      const actor = view.actors.get(e)
      if (!actor) fail('stale: no actor after first draw')
      const fresh = glowInfo(actor)
      const freshRoot = {x: e.x, z: e.z}
      for (let i = 0; i < 10; i++) g.step(keys, 1 / 60) // deliberately no view.draw
      const moved = Math.hypot(e.x - freshRoot.x, e.z - freshRoot.z)
      const aimCur = aim(g, {x: e.x, y: e.spec.hit.y * e.scale, z: e.z})
      const head = shot(g, aimCur.yaw, aimCur.pitch)
      return {
        enemy: {id: e.id, scale: e.scale},
        freshRoot: {x: r4(freshRoot.x), z: r4(freshRoot.z)},
        freshEye: [r4(fresh.eye.x), r4(fresh.eye.y), r4(fresh.eye.z)],
        current: {x: r4(e.x), z: r4(e.z)},
        moved: r4(moved),
        aim: {yaw: r6(aimCur.yaw), pitch: r6(aimCur.pitch)},
        shot: head,
      }
    })

    // 3. Two LODs: Low preset (LOD1 beyond 9 m) at the ~10 m starting range. Spawned at
    // (0,-4.5) (10.5 m) so the Runner stays beyond the 9 m Low LOD boundary for all 20 ticks
    // (at exactly (0,-4) it would cross 9 m around tick 16 and switch back to Runner_LOD0).
    run('lod1', () => {
      resetActors()
      let first = null
      let shots = []
      try {
        view.preset(0)
        const g = new Game(1)
        g.enemies = [g.director.spawn(0, -4.5, 'Runner')]
        const e = g.enemies[0], p = g.player
        e.alert = true
        g.director.next = 1e9
        g.items = []
        const keys = new Set()
        for (let i = 1; i <= 20; i++) {
          g.step(keys, 1 / 60)
          view.draw(g, 1 / 60)
          const actor = view.actors.get(e)
          if (!actor) fail('lod1: no actor at tick ' + i)
          const info = glowInfo(actor)
          const d = Math.hypot(p.x - e.x, p.z - e.z)
          if (i === 1) {
            first = {
              model: actor.model, mesh: info.mesh, material: info.material,
              skinned: info.skinned, vertices: info.vertices, distance: r4(d),
              eye: [r4(info.eye.x), r4(info.eye.y), r4(info.eye.z)],
              detail: {lod: view.detail.lod, near: view.detail.near, rate: view.detail.rate},
            }
          }
          const aimEye = aim(g, info.eye)
          const s = shot(g, aimEye.yaw, aimEye.pitch)
          shots.push({
            tick: i, model: actor.model, material: info.material, vertices: info.vertices,
            distance: r4(d), eye: [r4(info.eye.x), r4(info.eye.y), r4(info.eye.z)],
            result: s.result, impact: s.impact,
          })
        }
        return {first, shots}
      } finally {
        view.preset(1)
      }
    })

    // 4. Actor reuse: pooled Actor reassigned to a new Enemy, stale pose must not leak.
    run('reuse', () => {
      resetActors()
      const g = new Game(1)
      g.director.next = 1e9
      g.items = []
      const keys = new Set()
      const A = g.director.spawn(0, -4, 'Runner')
      if (A.id !== 2) fail('reuse: Runner A id expected 2, got ' + A.id)
      A.alert = true
      g.enemies = [A]
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      const actorA = view.actors.get(A)
      if (!actorA) fail('reuse: Runner A has no live actor after first draw')
      const glowA = glowInfo(actorA)
      const oldEye = {x: glowA.eye.x, y: glowA.eye.y, z: glowA.eye.z}
      const oldRoot = {x: A.x, z: A.z}
      const AId = A.id
      // Remove A from g.enemies and tick+draw: its Actor is released to view.spare.
      g.enemies = []
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      const spareAfter = view.spare.length
      const inSpare = view.spare.includes(actorA)
      const stillMappedA = view.actors.has(A)
      // Spawn Runner B and assert the same pooled Actor object is reused.
      g.director.serial = 10
      const B = g.director.spawn(3, -8, 'Runner')
      if (B.id !== 11) fail('reuse: Runner B id expected 11, got ' + B.id)
      B.alert = true
      g.enemies = [B]
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      const actorB = view.actors.get(B)
      if (!actorB) fail('reuse: Runner B has no actor after draw')
      const glowB = glowInfo(actorB)
      const reused = actorB === actorA
      const aimOld = aim(g, oldEye)
      const oldShot = shot(g, aimOld.yaw, aimOld.pitch)
      const aimB = aim(g, glowB.eye)
      const bShot = shot(g, aimB.yaw, aimB.pitch)
      return {
        A: {id: AId, root: {x: r4(oldRoot.x), z: r4(oldRoot.z)}, eye: [r4(oldEye.x), r4(oldEye.y), r4(oldEye.z)]},
        spareAfter, inSpare, stillMappedA, reused,
        B: {id: B.id, root: {x: r4(B.x), z: r4(B.z)}, eye: [r4(glowB.eye.x), r4(glowB.eye.y), r4(glowB.eye.z)], health: B.health, model: actorB.model},
        aimOld: {yaw: r6(aimOld.yaw), pitch: r6(aimOld.pitch)}, oldShot,
        aimB: {yaw: r6(aimB.yaw), pitch: r6(aimB.pitch)}, bShot,
      }
    })

    // 5. Lined-up enemies: aim at the FAR Runner's glow eye; the NEAR Runner must take the hit.
    // Near root at (0,0.5), far at (0,-1.5): the ray from the player eye to the far eye crosses the
    // near Runner's head/torso volumes ~1.8 m before the far Runner's.
    run('linedup', () => {
      resetActors()
      const g = new Game(1)
      g.director.next = 1e9
      g.items = []
      const near = g.director.spawn(0, 0.5, 'Runner')
      const far = g.director.spawn(0, -1.5, 'Runner')
      if (near.id !== 2 || far.id !== 3) fail('linedup: expected ids 2 and 3, got ' + near.id + ',' + far.id)
      g.enemies = [near, far]
      for (const e of g.enemies) { e.alert = true; e.clip = 'run'; e.yaw = 0 }
      view.draw(g, 0)
      view.draw(g, 0.05)
      const actorNear = view.actors.get(near), actorFar = view.actors.get(far)
      if (!actorNear || !actorFar) fail('linedup: actors missing after draws')
      const eyeNear = glowInfo(actorNear).eye
      const eyeFar = glowInfo(actorFar).eye
      const aimFar = aim(g, eyeFar)
      const s = shot(g, aimFar.yaw, aimFar.pitch)
      return {
        near: {id: near.id, x: r4(near.x), z: r4(near.z), yaw: r6(near.yaw), clip: near.clip, eye: [r4(eyeNear.x), r4(eyeNear.y), r4(eyeNear.z)]},
        far: {id: far.id, x: r4(far.x), z: r4(far.z), yaw: r6(far.yaw), clip: far.clip, eye: [r4(eyeFar.x), r4(eyeFar.y), r4(eyeFar.z)]},
        aimFar: {yaw: r6(aimFar.yaw), pitch: r6(aimFar.pitch)},
        shot: s,
      }
    })

    // 6. Behind cover: the chest ray (below the 1.4 m sedan roof) must stop on the sedan.
    run('cover', () => {
      resetActors()
      const g = new Game(1)
      g.director.next = 1e9
      g.items = []
      const e = g.director.spawn(3.36, -17, 'Runner')
      g.enemies = [e]
      e.alert = true
      e.clip = 'run'
      e.yaw = 0
      g.player.x = 3.36
      g.player.z = -9
      const keys = new Set()
      g.step(keys, 1 / 60)
      view.draw(g, 1 / 60)
      const actor = view.actors.get(e)
      if (!actor) fail('cover: no actor after draw')
      const chest = boneWorld(actor, 'Chest')
      const aimChest = aim(g, chest)
      const s = shot(g, aimChest.yaw, aimChest.pitch)
      return {
        enemy: {id: e.id, x: r4(e.x), z: r4(e.z), yaw: r6(e.yaw), clip: e.clip, scale: e.scale},
        chest: [r4(chest.x), r4(chest.y), r4(chest.z)],
        aim: {yaw: r6(aimChest.yaw), pitch: r6(aimChest.pitch)},
        shot: s,
      }
    })

    const presetAfter = {
      lod: view.detail.lod, near: view.detail.near, rate: view.detail.rate,
      pixelRatio: view.renderer.getPixelRatio(),
    }
    return {sections: out, presetBefore, presetAfter}
  })

  const sections = sectionRun.sections

  // Instrument sanity (never the head/body/miss totals).
  assert.equal(samples.length, TICKS, 'exactly 95 sample records')
  assert.deepEqual(samples.map(s => s.tick), Array.from({length: TICKS}, (_, i) => i + 1), 'ticks 1..95 in order')
  assert.equal(measure.info.enemyId, 2, 'Runner id 2')
  assert.equal(measure.info.enemyMaxHealth, 102, 'Runner max health at difficulty 1 wave 1')
  assert.equal(measure.info.enemyScale, 0.96, 'Runner scale')
  assert.deepEqual(measure.info.playerStart, {x: 0, z: 6, eye: 1.6}, 'player start (0,6), eye 1.6')
  const t1 = measure.info.tick1
  assert.ok(t1, 'tick 1 actor/mesh record')
  assert.equal(t1.model, 'Runner', 'tick 1 active model Runner (LOD0, 10 m < 18 m)')
  assert.equal(t1.material, 'RunnerGlow', 'tick 1 active glow material RunnerGlow')
  assert.equal(t1.skinned, true, 'tick 1 glow mesh is a SkinnedMesh')
  assert.equal(t1.vertices, 153, 'tick 1 RunnerGlow LOD0 vertex count 153')
  assert.equal(t1.visible, true, 'tick 1 glow mesh and ancestors visible')
  assert.equal(t1.lodAncestor, null, 'tick 1 glow mesh is not a LOD mesh')
  assert.deepEqual(measure.info.preset, {
    lod: 18, near: 22, rate: 0.07, pixelRatio: 0.85,
    buffer: [Math.floor(VIEWPORT.width * 0.85), Math.floor(VIEWPORT.height * 0.85)],
    css: [VIEWPORT.width, VIEWPORT.height],
  }, 'Medium preset inside the main evaluation')
  assert.ok(measure.info.eyeMovement.distance > 1, 'eyes move over the run')
  assert.ok(measure.info.eyeMovement.yRange > 0.02, 'eye height varies over the run')
  assert.equal(overlays.length, OVERLAY_TICKS.length, 'three overlay frames')
  assert.deepEqual(overlays.map(o => o.tick), OVERLAY_TICKS, 'overlays at ticks 1, 48, 95')
  for (const o of overlays) {
    assert.ok(o.dataUrl.startsWith('data:image/png;base64,'), `overlay tick ${o.tick} frame is a PNG data URL`)
    assert.ok(o.ndc[2] > -1 && o.ndc[2] < 1, `overlay tick ${o.tick} eye in front of camera`)
    assert.ok(o.css.x >= 0 && o.css.x <= VIEWPORT.width && o.css.y >= 0 && o.css.y <= VIEWPORT.height,
      `overlay tick ${o.tick} pixel inside viewport`)
  }
  assert.equal(counts.head + counts.body + counts.miss, TICKS, 'every sample classified')
  assert.equal(lateralTotal, LATERAL_SAMPLES, 'two lateral samples per tick')

  // Per-tick log.
  const missReason = s => {
    const r = []
    if (s.coverBlocked) r.push('cover')
    if (s.lateralOffset > s.lateralLimit) r.push(`lateral ${s.lateralOffset.toFixed(4)}>${s.lateralLimit.toFixed(4)}`)
    if (!(s.heightAtTarget >= 0 && s.heightAtTarget <= 1.89)) r.push(`height ${s.heightAtTarget.toFixed(4)} outside [0,1.89]`)
    if (s.traceLimit !== null && s.along > s.traceLimit) r.push(`along ${s.along.toFixed(4)}>traceT ${s.traceLimit.toFixed(4)}`)
    return r.length ? r.join(' + ') : 'solver-rejected'
  }
  console.log(`AIM 7D regression · ${URL} · base ${head} · viewport ${VIEWPORT.width}x${VIEWPORT.height} dsf 1 · Quality Medium (profile quality 1)`)
  console.log(`preset: lod=${preset.lod} near=${preset.near} rate=${preset.rate} pixelRatio=${preset.pixelRatio} buffer=${preset.buffer.join('x')}`)
  console.log(`tick 1 mesh: actor.model=${t1.model} mesh=${t1.name} material=${t1.material} skinned=${t1.skinned} verts=${t1.vertices} visible=${t1.visible} chain=${t1.parentChain.join(' <- ')}`)
  console.log('')
  for (const s of samples) {
    const e = s.enemy
    console.log(
      `#${String(s.tick).padStart(3, '0')} range=${s.range.toFixed(3)} enemy=(${e.x.toFixed(3)}, ${e.z.toFixed(3)}, yaw=${e.yaw.toFixed(3)}, ${e.clip}, ${e.state}) ` +
      `eye=(${s.eye[0].toFixed(3)}, ${s.eye[1].toFixed(3)}, ${s.eye[2].toFixed(3)}) eyeH=${s.eyeHeight.toFixed(3)} h=${s.heightAtTarget.toFixed(3)} ` +
      `yaw=${s.yaw.toFixed(4)} pitch=${s.pitch.toFixed(4)} -> ${s.result} ` +
      `chest=${s.chest.result} chestTarget=(${s.chest.target.map(v => v.toFixed(3)).join(', ')}) ` +
      `lateral=${s.lateral.map(l => l.result).join('/')} ` +
      `impact=(${s.impact.x.toFixed(3)}, ${s.impact.y.toFixed(3)}, ${s.impact.z.toFixed(3)}, blood=${s.impact.blood}, head=${s.impact.head}) ` +
      `cover=${s.coverBlocked ? 'BLOCKED' : 'clear'}` +
      (s.result === 'miss' ? ` [${missReason(s)}]` : '')
    )
  }

  const minmax = arr => (arr.length ? {min: Math.min(...arr), max: Math.max(...arr)} : null)
  const span = m => (m ? `${m.min.toFixed(4)}..${m.max.toFixed(4)}` : 'none')
  const eyeH = minmax(samples.map(s => s.eyeHeight))
  const eyeHN = minmax(samples.map(s => s.eyeHeightNormalized))
  const traceH = minmax(samples.map(s => s.heightAtTarget))
  const dEye = minmax(samples.map(s => s.range))
  const dEnemy = minmax(samples.map(s => s.enemyRange))
  const headSamples = samples.filter(s => s.result === 'head')
  const bodySamples = samples.filter(s => s.result === 'body')
  const missSamples = samples.filter(s => s.result === 'miss')
  const headH = minmax(headSamples.map(s => s.heightAtTarget))
  const bodyH = minmax(bodySamples.map(s => s.heightAtTarget))
  const chestBodyH = minmax(samples.filter(s => s.chest.result === 'body').map(s => s.chest.target[1]))

  console.log('')
  console.log(`SUMMARY eye total=${samples.length} head=${counts.head} body=${counts.body} miss=${counts.miss}`)
  console.log(`SUMMARY chest total=${samples.length} head=${chestCounts.head} body=${chestCounts.body} miss=${chestCounts.miss}`)
  console.log(`SUMMARY lateral total=${lateralTotal} head=${lateralCounts.head} body=${lateralCounts.body} miss=${lateralCounts.miss}`)
  console.log(`eye height (world y): min=${eyeH.min.toFixed(4)} max=${eyeH.max.toFixed(4)}`)
  console.log(`eye height / scale: min=${eyeHN.min.toFixed(4)} max=${eyeHN.max.toFixed(4)}`)
  console.log(`trace height at target (7C diagnostic plane 1.45): all ${span(traceH)} · head ${span(headH)} · body ${span(bodyH)}`)
  console.log(`chest bone world y (body hits): ${span(chestBodyH)}`)
  console.log(`distance player->eye (xz): min=${dEye.min.toFixed(4)} max=${dEye.max.toFixed(4)}`)
  console.log(`distance player->enemy origin (xz): min=${dEnemy.min.toFixed(4)} max=${dEnemy.max.toFixed(4)}`)
  console.log(`eye move tick 1 -> ${TICKS}: ${measure.info.eyeMovement.distance.toFixed(3)} m; eye height variation: ${measure.info.eyeMovement.yRange.toFixed(3)} m`)
  console.log(`miss ticks: ${missSamples.map(s => s.tick).join(', ') || 'none'}` +
    (missSamples.length ? ` (${missSamples.map(s => `#${s.tick} ${missReason(s)}`).join('; ')})` : ''))
  console.log(`counts decoded: head = impact.blood && impact.head; body = impact.blood && !impact.head; miss = !impact.blood`)
  console.log(`expected (7D regression): eye head=${EXPECTED.head} body=${EXPECTED.body} miss=${EXPECTED.miss} · chest body=${EXPECTED.chestBody} · lateral miss=${EXPECTED.lateralMiss}`)
  console.log(`observed: eye head=${counts.head} body=${counts.body} miss=${counts.miss} · chest head=${chestCounts.head} body=${chestCounts.body} miss=${chestCounts.miss} · lateral head=${lateralCounts.head} body=${lateralCounts.body} miss=${lateralCounts.miss}`)
  console.log(`delta: eye head=${counts.head - EXPECTED.head} body=${counts.body - EXPECTED.body} miss=${counts.miss - EXPECTED.miss} · chest body=${chestCounts.body - EXPECTED.chestBody} · lateral miss=${lateralCounts.miss - EXPECTED.lateralMiss}`)

  // 7D regression checks (collected; reported below, fail together at the end).
  check(`eye rays: 95/95 head (observed head=${counts.head} body=${counts.body} miss=${counts.miss})`, () => {
    assert.equal(counts.head, EXPECTED.head, `eye-ray head hits expected ${EXPECTED.head}, got ${counts.head}`)
    assert.equal(counts.body, EXPECTED.body, `eye-ray body hits expected ${EXPECTED.body}, got ${counts.body}`)
    assert.equal(counts.miss, EXPECTED.miss, `eye-ray misses expected ${EXPECTED.miss}, got ${counts.miss}`)
    for (const s of samples) {
      assert.equal(s.result, 'head', `tick ${s.tick} eye ray aimed at the glow centroid must classify head, got ${s.result} (impact=${JSON.stringify(s.impact)})`)
      assert.equal(s.impact.blood, true, `tick ${s.tick} eye ray must be a blood hit`)
      assert.equal(s.impact.head, true, `tick ${s.tick} eye ray must be a head hit`)
    }
  })

  check(`chest rays: 95/95 body (observed head=${chestCounts.head} body=${chestCounts.body} miss=${chestCounts.miss})`, () => {
    assert.equal(chestCounts.body, EXPECTED.chestBody, `chest-ray body hits expected ${EXPECTED.chestBody}, got ${chestCounts.body}`)
    assert.equal(chestCounts.head, 0, `chest-ray head hits expected 0, got ${chestCounts.head}`)
    assert.equal(chestCounts.miss, 0, `chest-ray misses expected 0, got ${chestCounts.miss}`)
    for (const s of samples) {
      assert.equal(s.chest.result, 'body', `tick ${s.tick} chest ray aimed at the Chest bone must classify body, got ${s.chest.result} (impact=${JSON.stringify(s.chest.impact)})`)
      assert.equal(s.chest.impact.blood, true, `tick ${s.tick} chest ray must be a blood hit`)
      assert.equal(s.chest.impact.head, false, `tick ${s.tick} chest ray must not be a head hit`)
    }
  })

  check(`lateral rays: 190/190 miss (observed head=${lateralCounts.head} body=${lateralCounts.body} miss=${lateralCounts.miss})`, () => {
    assert.equal(lateralTotal, LATERAL_SAMPLES, `lateral samples expected ${LATERAL_SAMPLES}, got ${lateralTotal}`)
    assert.equal(lateralCounts.miss, EXPECTED.lateralMiss, `lateral misses expected ${EXPECTED.lateralMiss}, got ${lateralCounts.miss}`)
    assert.equal(lateralCounts.head, 0, `lateral head hits expected 0, got ${lateralCounts.head}`)
    assert.equal(lateralCounts.body, 0, `lateral body hits expected 0, got ${lateralCounts.body}`)
    for (const s of samples) for (const l of s.lateral) {
      assert.ok(l.side === -1 || l.side === 1, 'lateral side must be -1 or 1, got ' + l.side)
      assert.equal(l.impact.blood, false, `tick ${s.tick} lateral side ${l.side} at +-0.7 m must miss (impact=${JSON.stringify(l.impact)})`)
      assert.equal(l.result, 'miss', `tick ${s.tick} lateral side ${l.side} must classify miss, got ${l.result}`)
    }
  })

  check('section headless fallback: aim at spec.hit.y*scale -> head, 1.1*scale -> body, deterministic', () => {
    const s = sections.headless
    assert.ok(s?.ok, 'headless section threw: ' + s?.error)
    const {game1, game2} = s
    assert.equal(game1.id, 2, 'headless Runner id 2')
    assert.equal(game1.scale, 0.96, 'headless Runner scale')
    assert.equal(game1.health, 102, 'headless enemy health restored after shots')
    assert.equal(game1.head.result, 'head', `spec.hit.y*scale aim must classify head, got ${game1.head.result} (${JSON.stringify(game1.head.impact)})`)
    assert.equal(game1.head.impact.blood, true, 'spec.hit.y*scale aim must be a blood hit')
    assert.equal(game1.head.impact.head, true, 'spec.hit.y*scale aim must be a head hit')
    assert.equal(game1.body.result, 'body', `1.1*scale aim must classify body, got ${game1.body.result} (${JSON.stringify(game1.body.impact)})`)
    assert.equal(game1.body.impact.blood, true, '1.1*scale aim must be a blood hit')
    assert.equal(game1.body.impact.head, false, '1.1*scale aim must not be a head hit')
    assert.equal(game2.head.result, game1.head.result, 'second fresh Game head classification must match')
    assert.equal(game2.body.result, game1.body.result, 'second fresh Game body classification must match')
    assert.equal(game2.head.result, 'head', 'second fresh Game spec.hit.y*scale aim must be head')
    assert.equal(game2.body.result, 'body', 'second fresh Game 1.1*scale aim must be body')
  })

  check('section unseen fallback: culled actor (camera yaw pi) -> head at current root spec.hit.y*scale', () => {
    const s = sections.unseen
    assert.ok(s?.ok, 'unseen section threw: ' + s?.error)
    assert.equal(s.attachedAfter, false, 'enemy behind camera must be detached from the scene (culled)')
    assert.equal(s.stillInScene, false, 'culled actor root must not be in the scene')
    assert.equal(s.mappedAfter, true, 'culled enemy still maps to its actor in view.actors')
    assert.equal(s.shot.result, 'head', `culled enemy fallback aim must classify head, got ${s.shot.result} (${JSON.stringify(s.shot.impact)})`)
    assert.equal(s.shot.impact.blood, true, 'culled enemy fallback aim must be a blood hit')
    assert.equal(s.shot.impact.head, true, 'culled enemy fallback aim must be a head hit')
  })

  check('section stale fallback: 10 steps without draw (pose moved >0.3 m) -> head at current root', () => {
    const s = sections.stale
    assert.ok(s?.ok, 'stale section threw: ' + s?.error)
    assert.ok(s.moved > 0.3, `enemy must move away from the rendered pose (>0.3 m), moved ${s.moved}`)
    assert.equal(s.shot.result, 'head', `stale-pose fallback aim must classify head, got ${s.shot.result} (${JSON.stringify(s.shot.impact)})`)
    assert.equal(s.shot.impact.blood, true, 'stale-pose fallback aim must be a blood hit')
    assert.equal(s.shot.impact.head, true, 'stale-pose fallback aim must be a head hit')
  })

  check('section two LODs: Low preset selects Runner_LOD1 (153-vert SkinnedMesh /Glow/) and 20/20 head', () => {
    const s = sections.lod1
    assert.ok(s?.ok, 'lod1 section threw: ' + s?.error)
    assert.equal(s.first.model, 'Runner_LOD1', 'first Low-preset draw at ~10 m must be Runner_LOD1')
    assert.equal(s.first.skinned, true, 'LOD1 glow mesh must be a SkinnedMesh')
    assert.match(s.first.material, /Glow/, 'LOD1 glow material must match /Glow/')
    assert.equal(s.first.material, 'RunnerGlow', 'LOD1 glow material name')
    assert.equal(s.first.vertices, 153, 'RunnerGlow LOD1 vertex count expected 153')
    assert.ok(s.first.detail.lod === 9 && s.first.detail.near === 12 && s.first.detail.rate === 0.1,
      'Low preset detail expected {lod:9, near:12, rate:0.1}, got ' + JSON.stringify(s.first.detail))
    assert.equal(s.shots.length, 20, 'twenty LOD1 shots')
    for (const shot of s.shots) {
      assert.equal(shot.model, 'Runner_LOD1', `LOD tick ${shot.tick} must render Runner_LOD1 at ~10 m under Low, got ${shot.model} (distance ${shot.distance})`)
      assert.equal(shot.vertices, 153, `LOD tick ${shot.tick} glow mesh must be the 153-vertex LOD1 mesh, got ${shot.vertices}`)
      assert.equal(shot.result, 'head', `LOD tick ${shot.tick} (${shot.model}) aimed at its skinned glow centroid must be head, got ${shot.result} (${JSON.stringify(shot.impact)})`)
      assert.equal(shot.impact.blood, true, `LOD tick ${shot.tick} must be a blood hit`)
      assert.equal(shot.impact.head, true, `LOD tick ${shot.tick} must be a head hit`)
    }
    assert.ok(s.shots.every(shot => shot.model === 'Runner_LOD1'), 'all shots taken while Runner_LOD1 is active')
    assert.equal(counts.head, EXPECTED.head, `LOD0 eye rays in the main run must already be 95/95 head, got ${counts.head}`)
  })

  check('section actor reuse: pooled Actor reassigned to Runner B, fresh pose only, B head hit', () => {
    const s = sections.reuse
    assert.ok(s?.ok, 'reuse section threw: ' + s?.error)
    assert.ok(s.spareAfter > 0, 'released actor must be in view.spare, length=' + s.spareAfter)
    assert.equal(s.inSpare, true, 'Runner A actor must be pushed to view.spare')
    assert.equal(s.stillMappedA, false, 'Runner A must no longer be in view.actors')
    assert.equal(s.reused, true, 'Runner B must reuse the same pooled Actor object as Runner A')
    assert.equal(s.B.id, 11, 'Runner B id 11')
    assert.equal(s.B.health, 102, 'Runner B health restored after the shot')
    assert.equal(s.bShot.result, 'head', `aim at B's glow eye centroid must classify head, got ${s.bShot.result} (${JSON.stringify(s.bShot.impact)})`)
    assert.equal(s.bShot.impact.blood, true, "B's eye-centroid shot must be a blood hit")
    assert.equal(s.bShot.impact.head, true, "B's eye-centroid shot must be a head hit")
    const hB = s.bShot.health.find(h => h.id === s.B.id)
    assert.ok(hB && hB.after < hB.before, `Runner B health must drop on the head hit (${JSON.stringify(hB)})`)
    assert.equal(s.oldShot.impact.blood, false, `aim at A's old eye position must not hit B (impact=${JSON.stringify(s.oldShot.impact)})`)
    assert.equal(s.oldShot.result, 'miss', `aim at A's old eye position must classify miss, got ${s.oldShot.result}`)
  })

  check('section lined-up enemies: aim at FAR Runner eye, NEAR Runner takes the hit, FAR unchanged', () => {
    const s = sections.linedup
    assert.ok(s?.ok, 'linedup section threw: ' + s?.error)
    assert.equal(s.near.id, 2, 'near Runner id 2')
    assert.equal(s.far.id, 3, 'far Runner id 3')
    assert.equal(s.shot.impact.blood, true, 'lined-up shot must be a blood hit')
    const hNear = s.shot.health.find(h => h.id === s.near.id)
    const hFar = s.shot.health.find(h => h.id === s.far.id)
    assert.ok(hNear && hNear.after < hNear.before, `NEAR Runner must take the hit (${JSON.stringify(hNear)})`)
    assert.ok(hFar && hFar.after === hFar.before, `FAR Runner health must be unchanged (${JSON.stringify(hFar)})`)
  })

  check('section behind cover: chest ray stopped by sedan, blood=false, z in [-15.4,-10.5], enemy unharmed', () => {
    const s = sections.cover
    assert.ok(s?.ok, 'cover section threw: ' + s?.error)
    assert.equal(s.shot.impact.blood, false, `sedan cover impact must report blood=false (impact=${JSON.stringify(s.shot.impact)})`)
    assert.ok(s.shot.impact.z <= -10.5 && s.shot.impact.z >= -15.4,
      `sedan cover impact z must be within the sedan collider span [-15.4,-10.5], got ${s.shot.impact.z}`)
    const h = s.shot.health.find(x => x.id === s.enemy.id)
    assert.ok(h && h.after === h.before, `Runner behind the sedan must not lose health (${JSON.stringify(h)})`)
  })

  check('view preset restored to Medium after LOD1 section', () => {
    assert.deepEqual(sectionRun.presetBefore, MEDIUM_PRESET, 'Medium preset before sections')
    assert.deepEqual(sectionRun.presetAfter, MEDIUM_PRESET, 'Medium preset restored after LOD1 section')
  })

  assert.deepEqual(errors, [], 'no page or console errors during the aim run: ' + errors.join('; '))

  // Full 95-sample JSON + summary.
  const summary = {
    total: samples.length, ...counts,
    eye: {total: samples.length, ...counts},
    chest: {total: samples.length, ...chestCounts},
    lateral: {total: lateralTotal, ...lateralCounts},
    eyeHeightWorld: eyeH, eyeHeightNormalized: eyeHN, traceHeightAtTarget: traceH,
    traceHeightHead: headH, traceHeightBody: bodyH, chestHeightWorld: chestBodyH,
    distancePlayerToEyeXZ: dEye, distancePlayerToEnemyOriginXZ: dEnemy,
    eyeMovement: measure.info.eyeMovement,
    missTicks: missSamples.map(s => ({tick: s.tick, reason: missReason(s)})),
    expected: {...EXPECTED},
    delta: {
      eyeHead: counts.head - EXPECTED.head,
      eyeBody: counts.body - EXPECTED.body,
      eyeMiss: counts.miss - EXPECTED.miss,
      chestBody: chestCounts.body - EXPECTED.chestBody,
      lateralMiss: lateralCounts.miss - EXPECTED.lateralMiss,
    },
  }
  const checkSummary = checks.map(c => ({name: c.name, ok: c.ok, error: c.ok ? undefined : String(c.err?.message ?? c.err)}))
  const meta = {
    task: '7D · Match animated heads (regression mode, 7C measurement turned into a regression gate)',
    url: URL, baseCommit: head, node: process.version, browser: browser.version(),
    viewport: VIEWPORT, quality: {name: 'Medium', profileQuality: 1},
    preset, info: measure.info,
  }
  const measurePath = path.join(OUT, 'measure.json')
  writeFileSync(measurePath, JSON.stringify({
    meta, summary, checks: checkSummary, sections, samples,
    overlays: overlays.map(o => ({
      tick: o.tick, result: o.result, ndc: o.ndc, css: o.css, eye: o.eye,
      viewport: o.viewport, canvas: o.canvas,
      png: `test-results/aim/overlay-tick-${o.tick}.png`,
    })),
  }, null, 1))
  console.log(`wrote ${measurePath.replace(/\\/g, '/')} (${samples.length} samples, ${checks.length} checks, ${checks.filter(c => !c.ok).length} failed)`)

  // Overlays: render the three captured frames at 1366x768 with the projected eye pixel marked,
  // using a second Playwright page.
  const overlayContext = await browser.newContext({viewport: VIEWPORT, deviceScaleFactor: 1})
  const overlayPage = await overlayContext.newPage()
  const overlayErrors = []
  overlayPage.on('pageerror', e => overlayErrors.push(String(e)))
  await overlayPage.setContent(
    '<!doctype html><html><body style="margin:0;background:#111">' +
    '<canvas id="frame" width="1366" height="768"></canvas></body></html>'
  )
  for (const o of overlays) {
    const frameBuf = Buffer.from(o.dataUrl.split(',')[1], 'base64')
    const framePng = pngInfo(frameBuf, `captured frame tick ${o.tick}`)
    assert.deepEqual([framePng.width, framePng.height], measure.info.preset.buffer,
      `tick ${o.tick} captured canvas frame is Medium buffer ${measure.info.preset.buffer.join('x')}`)

    const pngUrl = await overlayPage.evaluate(async ({frame, px, py, tick, result, eye}) => {
      const img = new Image()
      img.src = frame
      await img.decode()
      const c = document.getElementById('frame')
      const ctx = c.getContext('2d')
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, c.width, c.height)
      const line = (x1, y1, x2, y2, color, width) => {
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2)
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'butt'; ctx.stroke()
      }
      const arm = 12
      // 12 px cross with dark outline: red horizontal, cyan vertical, cyan ring.
      line(px - arm, py, px + arm, py, 'rgba(0,0,0,0.92)', 6)
      line(px, py - arm, px, py + arm, 'rgba(0,0,0,0.92)', 6)
      line(px - arm, py, px + arm, py, '#ff1e1e', 2.5)
      line(px, py - arm, px, py + arm, '#19e6ff', 2.5)
      ctx.beginPath(); ctx.arc(px, py, 10.5, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(0,0,0,0.92)'; ctx.lineWidth = 5; ctx.stroke()
      ctx.beginPath(); ctx.arc(px, py, 10.5, 0, Math.PI * 2)
      ctx.strokeStyle = '#19e6ff'; ctx.lineWidth = 2; ctx.stroke()
      ctx.beginPath(); ctx.arc(px, py, 1.6, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'; ctx.fill()
      // Label with tick, result and the eye centroid / projected pixel.
      const label = `tick ${tick} · ${result}`
      const sub = `eye (${eye[0].toFixed(2)}, ${eye[1].toFixed(2)}, ${eye[2].toFixed(2)}) · px ${px.toFixed(1)}, ${py.toFixed(1)}`
      ctx.font = 'bold 20px monospace'
      const w1 = ctx.measureText(label).width
      ctx.font = '14px monospace'
      const w2 = ctx.measureText(sub).width
      const bw = Math.max(w1, w2) + 16, bh = 56
      let bx = px + 18, by = py - bh - 14
      if (bx + bw > c.width - 4) bx = px - bw - 18
      if (by < 4) by = py + 18
      ctx.fillStyle = 'rgba(0,0,0,0.82)'
      ctx.fillRect(bx, by, bw, bh)
      ctx.strokeStyle = '#19e6ff'; ctx.lineWidth = 1.5; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1)
      ctx.textBaseline = 'top'
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px monospace'; ctx.fillText(label, bx + 8, by + 5)
      ctx.fillStyle = '#b8f4ff'; ctx.font = '14px monospace'; ctx.fillText(sub, bx + 8, by + 32)
      return c.toDataURL('image/png')
    }, {frame: o.dataUrl, px: o.css.x, py: o.css.y, tick: o.tick, result: o.result, eye: o.eye})

    const buf = Buffer.from(pngUrl.split(',')[1], 'base64')
    const file = path.join(OUT, `overlay-tick-${o.tick}.png`)
    writeFileSync(file, buf)
    const info = pngInfo(buf, `overlay tick ${o.tick}`)
    assert.deepEqual([info.width, info.height], [VIEWPORT.width, VIEWPORT.height],
      `overlay tick ${o.tick} is 1366x768, got ${info.width}x${info.height}`)
    assert.ok(info.bytes > 50000, `overlay tick ${o.tick} is a real image (${info.bytes} bytes)`)
    console.log(
      `overlay tick ${o.tick}: result=${o.result} CSS px (${o.css.x.toFixed(2)}, ${o.css.y.toFixed(2)}) ` +
      `NDC (${o.ndc.map(n => n.toFixed(4)).join(', ')}) frame=${framePng.width}x${framePng.height} -> ` +
      `${file.replace(/\\/g, '/')} ${info.width}x${info.height} ${info.bytes} bytes`
    )
  }
  assert.equal(overlays.length, 3)
  assert.deepEqual(overlayErrors, [], 'overlay page errors: ' + overlayErrors.join('; '))
  assert.deepEqual(errors, [], 'no page or console errors during the whole run: ' + errors.join('; '))

  const failed = checks.filter(c => !c.ok)
  console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
  if (failed.length) {
    assert.fail(
      `${failed.length} aim check(s) failed:\n` +
      failed.map(({name, err}) => `  - ${name}: ${err?.message ?? err}`).join('\n')
    )
  }
  console.log('PASS')
} finally {
  await browser.close()
}
