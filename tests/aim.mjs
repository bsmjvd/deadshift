// node tests/aim.mjs
// 7C · Measure the headshot error (measurement mode).
//
// Deterministic instrument against the dev server: one fresh Game(1) with one alert Runner (id 2)
// spawned at (0,-4) and the player at (0,6). For 95 ticks it runs g.step(empty, 1/60) then
// view.draw(g, 1/60). After each draw the eye reference is the skinned-vertex centroid of the
// visible RunnerGlow SkinnedMesh in world space (mesh.getVertexPosition + matrixWorld), never the
// hit solver. The shot is g.trace(yaw, pitch) aimed at that centroid (spread bypassed); the new
// impact classifies the sample (head/body/miss). Every field g.trace can mutate is snapshotted
// before the call and restored after it, so shots never change the run cycle.
//
// Measurement mode: head/body/miss counts are observed and reported, never asserted. Sanity
// assertions cover the instrument only: Medium preset (quality 1, lod 18, pixelRatio 0.85),
// enemy id 2, player at (0,6), active LOD0 RunnerGlow SkinnedMesh with 212 verts, 95 sample
// records, moving eyes, three overlays, no page/console errors.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {execSync} from 'node:child_process'
import {mkdirSync, rmSync, writeFileSync} from 'node:fs'
import path from 'node:path'

const URL = 'http://localhost:5183'
const VIEWPORT = {width: 1366, height: 768}
const TICKS = 95
const OVERLAY_TICKS = [1, 48, 95]
const REFERENCE = {body: 34, miss: 3}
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

  // The whole measurement loop is one synchronous evaluation: the only awaits are the module
  // imports before the loop, so the live rAF menu loop cannot interleave with the 95 ticks.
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

    const tmp = view.camera.position.clone()
    const ndc = view.camera.position.clone()
    const keys = new Set()
    const samples = []
    const overlays = []
    const kinds = ['Walker', 'Runner', 'Tank', 'Spitter', 'Boss']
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
      if (pos.count !== 212) fail('RunnerGlow LOD0 vertex count expected 212, got ' + pos.count)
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

      // Diagnostics only — classification came from the impact above, never from these.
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
        lateral: r4(lateral),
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
  assert.equal(t1.vertices, 212, 'tick 1 RunnerGlow LOD0 vertex count 212')
  assert.equal(t1.visible, true, 'tick 1 glow mesh and ancestors visible')
  assert.equal(t1.lodAncestor, null, 'tick 1 glow mesh is not a LOD mesh')
  assert.deepEqual(measure.info.preset, {
    lod: 18, near: 22, rate: 0.07, pixelRatio: 0.85,
    buffer: [Math.floor(VIEWPORT.width * 0.85), Math.floor(VIEWPORT.height * 0.85)],
    css: [VIEWPORT.width, VIEWPORT.height],
  }, 'Medium preset inside the measurement evaluation')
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
  assert.deepEqual(errors, [], 'no page or console errors during measurement: ' + errors.join('; '))
  assert.equal(counts.head + counts.body + counts.miss, TICKS, 'every sample classified')

  // Per-tick log.
  const missReason = s => {
    const r = []
    if (s.coverBlocked) r.push('cover')
    if (s.lateral > s.lateralLimit) r.push(`lateral ${s.lateral.toFixed(4)}>${s.lateralLimit.toFixed(4)}`)
    if (!(s.heightAtTarget >= 0 && s.heightAtTarget <= 1.89)) r.push(`height ${s.heightAtTarget.toFixed(4)} outside [0,1.89]`)
    if (s.traceLimit !== null && s.along > s.traceLimit) r.push(`along ${s.along.toFixed(4)}>traceT ${s.traceLimit.toFixed(4)}`)
    return r.length ? r.join(' + ') : 'solver-rejected'
  }
  console.log(`AIM 7C measurement · ${URL} · base ${head} · viewport ${VIEWPORT.width}x${VIEWPORT.height} dsf 1 · Quality Medium (profile quality 1)`)
  console.log(`preset: lod=${preset.lod} near=${preset.near} rate=${preset.rate} pixelRatio=${preset.pixelRatio} buffer=${preset.buffer.join('x')}`)
  console.log(`tick 1 mesh: actor.model=${t1.model} mesh=${t1.name} material=${t1.material} skinned=${t1.skinned} verts=${t1.vertices} visible=${t1.visible} chain=${t1.parentChain.join(' <- ')}`)
  console.log('')
  for (const s of samples) {
    const e = s.enemy
    console.log(
      `#${String(s.tick).padStart(3, '0')} range=${s.range.toFixed(3)} enemy=(${e.x.toFixed(3)}, ${e.z.toFixed(3)}, yaw=${e.yaw.toFixed(3)}, ${e.clip}, ${e.state}) ` +
      `eye=(${s.eye[0].toFixed(3)}, ${s.eye[1].toFixed(3)}, ${s.eye[2].toFixed(3)}) eyeH=${s.eyeHeight.toFixed(3)} h=${s.heightAtTarget.toFixed(3)} ` +
      `yaw=${s.yaw.toFixed(4)} pitch=${s.pitch.toFixed(4)} -> ${s.result} ` +
      `impact=(${s.impact.x.toFixed(3)}, ${s.impact.y.toFixed(3)}, ${s.impact.z.toFixed(3)}, blood=${s.impact.blood}, head=${s.impact.head}) ` +
      `cover=${s.coverBlocked ? 'BLOCKED' : 'clear'}` +
      (s.result === 'miss' ? ` [${missReason(s)}]` : '')
    )
  }

  const minmax = arr => ({min: Math.min(...arr), max: Math.max(...arr)})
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
  const refHead = TICKS - REFERENCE.body - REFERENCE.miss

  console.log('')
  console.log(`SUMMARY total=${samples.length} head=${counts.head} body=${counts.body} miss=${counts.miss}`)
  console.log(`eye height (world y): min=${eyeH.min.toFixed(4)} max=${eyeH.max.toFixed(4)}`)
  console.log(`eye height / scale: min=${eyeHN.min.toFixed(4)} max=${eyeHN.max.toFixed(4)}`)
  console.log(`trace height at target (head threshold 1.45): all ${traceH.min.toFixed(4)}..${traceH.max.toFixed(4)} · head ${headH.min.toFixed(4)}..${headH.max.toFixed(4)} · body ${bodyH.min.toFixed(4)}..${bodyH.max.toFixed(4)}`)
  console.log(`distance player->eye (xz): min=${dEye.min.toFixed(4)} max=${dEye.max.toFixed(4)}`)
  console.log(`distance player->enemy origin (xz): min=${dEnemy.min.toFixed(4)} max=${dEnemy.max.toFixed(4)}`)
  console.log(`eye move tick 1 -> ${TICKS}: ${measure.info.eyeMovement.distance.toFixed(3)} m; eye height variation: ${measure.info.eyeMovement.yRange.toFixed(3)} m`)
  console.log(`miss ticks: ${missSamples.map(s => s.tick).join(', ') || 'none'}` +
    (missSamples.length ? ` (${missSamples.map(s => `#${s.tick} ${missReason(s)}`).join('; ')})` : ''))
  console.log(`counts decoded: head = impact.blood && impact.head; body = impact.blood && !impact.head (centre-plane height <= 1.45*scale); miss = !impact.blood`)
  console.log(`reference (plan): body=${REFERENCE.body} miss=${REFERENCE.miss} head=${refHead} | observed: head=${counts.head} body=${counts.body} miss=${counts.miss} | delta head=${counts.head - refHead} body=${counts.body - REFERENCE.body} miss=${counts.miss - REFERENCE.miss}`)

  // Full 95-sample JSON + summary.
  const summary = {
    total: samples.length, ...counts,
    eyeHeightWorld: eyeH, eyeHeightNormalized: eyeHN, traceHeightAtTarget: traceH,
    traceHeightHead: headH, traceHeightBody: bodyH,
    distancePlayerToEyeXZ: dEye, distancePlayerToEnemyOriginXZ: dEnemy,
    eyeMovement: measure.info.eyeMovement,
    missTicks: missSamples.map(s => ({tick: s.tick, reason: missReason(s)})),
    reference: {...REFERENCE, head: refHead},
    delta: {head: counts.head - refHead, body: counts.body - REFERENCE.body, miss: counts.miss - REFERENCE.miss},
  }
  const meta = {
    task: '7C · Measure the headshot error (measurement mode)',
    url: URL, baseCommit: head, node: process.version, browser: browser.version(),
    viewport: VIEWPORT, quality: {name: 'Medium', profileQuality: 1},
    preset, info: measure.info,
  }
  const measurePath = path.join(OUT, 'measure.json')
  writeFileSync(measurePath, JSON.stringify({
    meta, summary, samples,
    overlays: overlays.map(o => ({
      tick: o.tick, result: o.result, ndc: o.ndc, css: o.css, eye: o.eye,
      viewport: o.viewport, canvas: o.canvas,
      png: `test-results/aim/overlay-tick-${o.tick}.png`,
    })),
  }, null, 1))
  console.log(`wrote ${measurePath.replace(/\\/g, '/')} (${samples.length} samples)`)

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

  console.log('PASS')
} finally {
  await browser.close()
}
