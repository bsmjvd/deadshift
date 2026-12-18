// node tests/capture.mjs out=baseline [sizes=1366x768,1920x1080] [quality=2] [url=http://localhost:5183]
// Deterministic browser capture harness for before/after visual comparison.
// For every viewport it captures 18 fixed scenes: home, loadout, street, gun-shade, gun-sunlit,
// weapon-* (8), face, crowd, boss, shop, results. Output:
//   test-results/capture-<out>/<W>x<H>/<scene>.png
//   test-results/capture-<out>/manifest.json
import {chromium} from 'playwright'
import {mkdirSync, rmSync, writeFileSync, statSync} from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const opt = Object.fromEntries(process.argv.slice(2).map(a => {
  const i = a.indexOf('=')
  return i < 0 ? ['url', a] : [a.slice(0, i), a.slice(i + 1)]
}))
const out = opt.out ?? 'baseline'
const url = opt.url ?? 'http://localhost:5183'
const quality = +(opt.quality ?? 2)
const qualityName = ['Low', 'Medium', 'High'][quality] ?? String(quality)
const sizes = (opt.sizes ?? '1366x768,1920x1080').split(',').map(s => {
  const [width, height] = s.split('x').map(Number)
  return {width, height, key: width + 'x' + height}
})
const WEAPON_IDS = ['pistol', 'shotgun', 'rifle', 'smg', 'sniper', 'revolver', 'burst', 'lmg']
const CROWD = [
  [-4.2, 1.6, 'Runner'], [-2.2, 0.2, 'Walker'], [0, -0.6, 'Tank'], [2.4, -0.2, 'Walker'], [4.6, 1.2, 'Spitter'],
  [-5, -2.4, 'Walker'], [-2.8, -3.1, 'Runner'], [-0.8, -4.0, 'Walker'], [1.2, -3.0, 'Runner'], [3.4, -4.2, 'Walker'],
  [-5.8, -6.4, 'Walker'], [-1.2, -7.5, 'Tank'], [1.6, -7.0, 'Walker'], [4.0, -6.0, 'Spitter'],
]
const root = path.join('test-results', 'capture-' + out)
rmSync(root, {recursive: true, force: true})
mkdirSync(root, {recursive: true})

const loads = {}
const scenes = []
let host = null
const browser = await chromium.launch({channel: 'chrome', headless: true})
const nodeEnv = {
  platform: process.platform,
  arch: process.arch,
  version: process.version,
  release: os.release(),
  cpu: (os.cpus()[0]?.model ?? 'unknown').trim(),
  cores: os.cpus().length,
  ram: (os.totalmem() / 2 ** 30).toFixed(1) + ' GiB',
}

async function openPage(size, label) {
  const context = await browser.newContext({viewport: {width: size.width, height: size.height}})
  await context.addInitScript(([q]) => {
    localStorage.setItem('deadshift.profile.v1', JSON.stringify({quality: q}))
    // Mirror bench.mjs: the first view.draw stamps window.loaded (ms from navigation start).
    Object.defineProperty(window, 'view', {
      configurable: true,
      set(v) {
        Object.defineProperty(window, 'view', {value: v, writable: true, configurable: true})
        const draw = v.draw
        v.draw = function (...a) { draw.apply(this, a); window.loaded ??= performance.now() }
      },
    })
  }, [quality])
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => { errors.push(String(e)); console.error(`[${label}] pageerror`, e) })
  page.on('console', m => {
    if (m.type() === 'error') { errors.push('console: ' + m.text()); console.error(`[${label}] console error`, m.text()) }
  })
  await page.goto(url)
  await page.waitForFunction(() => window.loaded, null, {timeout: 60000})
  const loaded = await page.evaluate(() => window.loaded)
  return {context, page, loaded, errors}
}

async function freeze(page) {
  await page.evaluate(() => {
    window.__raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = () => 0
  })
  await page.waitForTimeout(120)
}

const DUST_MS = 1234000 // pinned performance.now() for dust motes (fx.ts sets dust.time = performance.now()/1000)
// Draw inside a real rAF callback using the saved native rAF, then wait one more rAF so the
// frame is presented to the compositor before the screenshot (preserveDrawingBuffer=false).
function frameDraw(page, source, dt, menu = false) {
  return page.evaluate(([source, dt, menu, dustMs]) => new Promise((resolve, reject) => {
    window.__raf(() => {
      const realNow = performance.now
      performance.now = () => dustMs
      try {
        if (source === 'title') view.draw(title, dt, menu)
        else view.draw(debugGame(), dt, menu)
        window.__raf(() => resolve())
      } catch (e) { reject(e) } finally { performance.now = realNow }
    })
  }), [source, dt, menu, DUST_MS])
}

async function screenshot(page, size, name) {
  mkdirSync(path.join(root, size.key), {recursive: true})
  const rel = `${size.key}/${name}.png`
  const full = path.join(root, size.key, name + '.png')
  await page.screenshot({path: full})
  return {rel, bytes: statSync(full).size}
}

async function setScene(page, scene, param = {}) {
  return page.evaluate(async ([scene, param]) => {
    const g = debugGame()
    const p = g.player, a = g.guns
    const {weapons} = await import('/src/sim/weapons.ts')
    const {drop} = await import('/src/sim/items.ts')
    const {hud} = await import('/src/ui/hud.ts')
    const defaultItems = () => [drop('Armor', -2, 1), drop('Ammo', 3, -8), drop('Medkit', 10, 1)]
    const reset = (x, z, yaw, pitch) => {
      p.x = x; p.y = 0; p.z = z; p.yaw = yaw; p.pitch = pitch
      p.moving = false; p.sprinting = false; p.health = 100; p.armor = 0
      a.slot = 0; a.swap = 0; a.cooldown = 0; a.reload = 0; a.kick = 0; a.aim = 0; a.queued = 0
      g.owned = weapons.map((_, i) => !i)
      g.time = 1
      g.damage = 0; g.hit = 0; g.impacts = []
      g.director.next = 1e9
      g.enemies = []
      g.items = defaultItems()
    }
    switch (scene) {
      case 'street':
        reset(0, -2, 0, 0)
        g.items = defaultItems()
        hud(g)
        break
      case 'gun-shade':
        reset(0, 6, 0, 0)
        g.items = defaultItems()
        hud(g)
        break
      case 'gun-sunlit':
        reset(4, 6, 0, 0)
        hud(g)
        break
      case 'weapon':
        reset(4, 6, 0, 0)
        g.owned.fill(true)
        a.slot = param.slot
        a.swap = 0; a.cooldown = 0; a.reload = 0; a.kick = 0; a.aim = 0; a.queued = 0
        hud(g)
        break
      case 'face': {
        reset(0, 6, 0, -0.02)
        g.time = 0.2
        g.items = []
        g.director.serial = 1
        const e = g.director.spawn(0, 4.25, 'Runner')
        e.yaw = 0; e.clip = 'run'; e.alert = true; e.health = e.max; e.state = 'chase'
        g.enemies = [e]
        hud(g)
        break
      }
      case 'crowd': {
        reset(0, 6, 0, 0)
        g.time = 0.2
        g.items = []
        g.director.serial = 1
        g.enemies = param.crowd.map(([x, z, kind]) => {
          const e = g.director.spawn(x, z, kind)
          e.yaw = Math.atan2(0 - e.x, 6 - e.z)
          e.alert = true
          e.clip = kind === 'Runner' ? 'run' : 'walk'
          e.health = e.max
          return e
        })
        hud(g)
        break
      }
      case 'boss': {
        reset(0, 6, 0, 0.04)
        g.time = 0.2
        g.items = []
        g.director.serial = 1
        const b = g.director.spawn(0, 1.2, 'Boss')
        b.yaw = 0; b.clip = 'idle'; b.alert = true; b.health = b.max
        g.enemies = [b]
        hud(g)
        break
      }
      case 'shop':
        reset(0, 6, 0, 0)
        g.time = 3
        g.items = []
        g.director.wave = 2
        g.director.completed = 1
        g.director.wait = 12
        g.cash = 600
        g.owned = weapons.map((_, i) => !i)
        g.owned[3] = true
        // No hud call: stop('shop') already cleared #hud.
        break
      default:
        throw new Error('unknown scene ' + scene)
    }
    return view.renderer.domElement.width + 'x' + view.renderer.domElement.height
  }, [scene, param])
}

async function setTimeAndHud(page, time) {
  await page.evaluate(async t => {
    const g = debugGame()
    g.time = t
    const {hud} = await import('/src/ui/hud.ts')
    hud(g)
  }, time)
}

function record(size, name, buffer, shot, meta) {
  scenes.push({
    name,
    size: size.key,
    file: shot.rel,
    viewport: {width: size.width, height: size.height},
    buffer,
    kind: meta.kind,
    staged: meta.staged,
    fixed: meta.fixed,
    notes: meta.notes,
    bytes: shot.bytes,
  })
}

const gunsFixed = {swap: 0, cooldown: 0, reload: 0, kick: 0, aim: 0, queued: 0}
function metaFor(name, i) {
  if (name === 'home') return {
    kind: 'title', staged: false,
    fixed: {camera: 'title', time: 4, titleEnemies0x: 0.67, dustMs: DUST_MS},
    notes: 'Title scene; rAF frozen; title.time=4; title.enemies[0].x restored to 0.67; prior live-loop actors detached and recreated fresh; dust time pinned; view.draw(title,0,true) one-shot.',
  }
  if (name === 'loadout') return {
    kind: 'menu', staged: false,
    fixed: {camera: 'title', time: 4, titleEnemies0x: 0.67, dustMs: DUST_MS, screen: 'loadout'},
    notes: 'Loadout menu over the same frozen title canvas (DOM click [data-id=loadout]); no redraw. h2 verified "Loadout".',
  }
  if (name === 'street' || name === 'gun-shade' || name === 'gun-sunlit') {
    const x = name === 'gun-sunlit' ? 4 : 0
    const z = name === 'street' ? -2 : 6
    return {
      kind: 'normal-play', staged: false,
      fixed: {
        player: {x, y: 0, z, yaw: 0, pitch: 0}, time: 1,
        guns: {slot: 0, ...gunsFixed}, enemies: 0, items: 'default',
        damage: 0, hit: 0, impacts: 0, directorNext: 1e9,
      },
      notes: name === 'street'
        ? 'Normal play mid-street at (0,-2) looking toward the sun; slot 0 pistol. HUD via hud(g); draw dt=0.'
        : name === 'gun-shade'
          ? 'Normal play in building shadow at (0,6); slot 0 pistol. HUD via hud(g); draw dt=0.'
          : 'Normal play sunlit at (4,6); slot 0 pistol, otherwise same as gun-shade. HUD via hud(g); draw dt=0.',
    }
  }
  if (name.startsWith('weapon-')) return {
    kind: 'normal-play', staged: false,
    fixed: {
      player: {x: 4, y: 0, z: 6, yaw: 0, pitch: 0}, time: 1,
      guns: {slot: i, ...gunsFixed}, weapon: name.slice('weapon-'.length), owned: 'all',
      enemies: 0, items: 'default', damage: 0, hit: 0, impacts: 0, directorNext: 1e9,
    },
    notes: `Normal play sunlit at (4,6); slot ${i} (${name.slice('weapon-'.length)}); g.owned filled true. HUD via hud(g); draw dt=0.`,
  }
  if (name === 'face') return {
    kind: 'staged', staged: true,
    fixed: {
      player: {x: 0, y: 0, z: 6, yaw: 0, pitch: -0.02}, time: 0.55, initTime: 0.2, drawDt: [0, 0.35],
      enemy: {kind: 'Runner', id: 2, x: 0, z: 4.25, yaw: 0, clip: 'run', alert: true, state: 'chase', health: 'max'},
      enemies: 1, items: 0, directorSerial: 1, directorNext: 1e9,
    },
    notes: 'Staged Runner facing the camera. Draw dt=0 at time 0.2 initializes the action at id*.317%duration, then draw dt=0.35 at time 0.55. HUD via hud(g).',
  }
  if (name === 'crowd') return {
    kind: 'staged', staged: true,
    fixed: {
      player: {x: 0, y: 0, z: 6, yaw: 0, pitch: 0}, time: 0.85, initTime: 0.2, drawDt: [0, 0.65],
      enemies: CROWD.map(([x, z, kind], k) => ({
        kind, id: k + 2, x, z, yaw: Math.atan2(0 - x, 6 - z),
        clip: kind === 'Runner' ? 'run' : 'walk', alert: true, health: 'max',
      })),
      enemiesCount: CROWD.length, items: 0, directorSerial: 1, directorNext: 1e9,
    },
    notes: 'Staged 14 enemies at fixed positions facing the player. Draw dt=0 at time 0.2, then draw dt=0.65 at time 0.85. HUD via hud(g).',
  }
  if (name === 'boss') return {
    kind: 'staged', staged: true,
    fixed: {
      player: {x: 0, y: 0, z: 6, yaw: 0, pitch: 0.04}, time: 0.6, initTime: 0.2, drawDt: [0, 0.4],
      enemy: {kind: 'Boss', id: 2, x: 0, z: 1.2, yaw: 0, clip: 'idle', alert: true, health: 'max'},
      enemies: 1, items: 0, directorSerial: 1, directorNext: 1e9,
    },
    notes: 'Staged Boss facing the camera, pitch 0.04 centres the whole model (NDC y -0.59..0.38 at 768p). Draw dt=0 at time 0.2, then draw dt=0.4 at time 0.6. HUD via hud(g).',
  }
  if (name === 'shop') return {
    kind: 'ui', staged: false,
    fixed: {
      player: {x: 0, y: 0, z: 6, yaw: 0, pitch: 0}, time: 3,
      director: {wave: 2, completed: 1, wait: 12, next: 1e9},
      cash: 600, owned: [true, false, false, true, false, false, false, false],
      enemies: 0, items: 0, hud: false, guns: {slot: 0, ...gunsFixed},
    },
    notes: 'UI shop overlay. State injected, then keyboard.press("KeyE") -> stop("shop") -> menus.show("shop"); main .panel h2 verified "Supply drop"; #hud cleared (hud not called); view.draw(g,0) one-shot.',
  }
  if (name === 'results') return {
    kind: 'ui', staged: false,
    fixed: {
      player: {x: 0, y: 0, z: 6, yaw: 0, pitch: 0}, time: 214.5,
      director: {
        wave: 8, completed: 7, index: 'queue.length', next: 1e9,
        wait: '1e9 guard: with index=queue.length and no enemies Director.update otherwise advances completed 7->8 on the death frame, which would render "Waves survived 8/10"',
      },
      kills: 47, byType: {Walker: 31, Runner: 9, Tank: 4, Spitter: 3, Boss: 0},
      used: ['K9 Pistol', 'AR-6 Carbine'], guns: {slot: 0, ...gunsFixed},
      enemies: 0, items: 0, death: {playerHealth: 0, screen: 'You died', waves: '7/10', kills: '47 kills', survived: '3:34 survived'},
    },
    notes: 'UI end screen reached by player.health=0 under the running loop -> stop("end") -> menus.show("end"). DOM verified: "You died", "Waves survived 7/10", "47 kills", "3:34 survived". Then rAF frozen, pose/guns/time fixed, view.draw(g,0) one-shot; no HUD.',
  }
  throw new Error('no metadata for ' + name)
}

try {
  for (const size of sizes) {
    loads[size.key] = {}
    mkdirSync(path.join(root, size.key), {recursive: true})

    // ---- Page A: menus (home, loadout) ----
    {
      const {context, page, loaded, errors} = await openPage(size, `${size.key} menu`)
      loads[size.key].menu = Math.round(loaded)
      if (!host) {
        host = await page.evaluate(() => {
          const gl = view.renderer.getContext()
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          return {
            gpu: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'),
            hardwareConcurrency: navigator.hardwareConcurrency,
          }
        })
      }
      await freeze(page)

      await page.evaluate(() => {
        title.time = 4
        title.enemies[0].x = 0.67
        // Drop actors drawn by the live menu loop before freeze: their animation phase and accumulated
        // head rotation depend on wall-clock rAF timing. Detach their roots, then recreate fresh actors
        // for the single title draw (clearing the map alone would leave the old meshes in the scene).
        view.actors.forEach(actor => actor.root.removeFromParent())
        view.actors.clear()
        for (const actor of view.spare) actor.root.removeFromParent()
        view.spare.length = 0
      })
      await frameDraw(page, 'title', 0, true)
      let buffer = await page.evaluate(() => view.renderer.domElement.width + 'x' + view.renderer.domElement.height)
      record(size, 'home', buffer, await screenshot(page, size, 'home'), metaFor('home'))

      await page.evaluate(() => document.querySelector('[data-id=loadout]').click())
      await page.waitForFunction(() => document.querySelector('main .panel h2')?.textContent === 'Loadout', null, {polling: 100})
      buffer = await page.evaluate(() => view.renderer.domElement.width + 'x' + view.renderer.domElement.height)
      record(size, 'loadout', buffer, await screenshot(page, size, 'loadout'), metaFor('loadout'))
      if (errors.length) throw new Error(`${size.key} menu page errors: ${errors.join('; ')}`)
      await context.close()
    }

    // ---- Page B: gameplay (street, guns, weapons, face, crowd, boss, shop) ----
    {
      const {context, page, loaded, errors} = await openPage(size, `${size.key} gameplay`)
      loads[size.key].gameplay = Math.round(loaded)
      await freeze(page)
      await page.evaluate(() => document.querySelector('[data-id=loadout]').click())
      const point = await page.evaluate(() => {
        const r = document.querySelector('[data-id=start]').getBoundingClientRect()
        return {x: r.left + r.width / 2, y: r.top + r.height / 2}
      })
      await page.mouse.click(point.x, point.y)
      await page.waitForFunction(() => document.pointerLockElement && !document.querySelector('main').innerHTML, null, {polling: 100, timeout: 60000})

      const weaponIds = await page.evaluate(async () => {
        const {weapons} = await import('/src/sim/weapons.ts')
        return weapons.map(w => w.id)
      })
      if (JSON.stringify(weaponIds) !== JSON.stringify(WEAPON_IDS)) {
        throw new Error(`weapon order mismatch: ${weaponIds.join(',')}`)
      }

      for (const name of ['street', 'gun-shade', 'gun-sunlit']) {
        const buffer = await setScene(page, name)
        await frameDraw(page, 'game', 0)
        record(size, name, buffer, await screenshot(page, size, name), metaFor(name))
      }

      for (let i = 0; i < WEAPON_IDS.length; i++) {
        const id = WEAPON_IDS[i]
        const name = 'weapon-' + id
        const buffer = await setScene(page, 'weapon', {slot: i})
        await frameDraw(page, 'game', 0)
        record(size, name, buffer, await screenshot(page, size, name), metaFor(name, i))
      }

      // face: init at time 0.2 (dt=0), animate to time 0.55 (dt=0.35)
      let buffer = await setScene(page, 'face')
      await frameDraw(page, 'game', 0)
      await setTimeAndHud(page, 0.55)
      await frameDraw(page, 'game', 0.35)
      record(size, 'face', buffer, await screenshot(page, size, 'face'), metaFor('face'))

      // crowd: init at time 0.2 (dt=0), animate to time 0.85 (dt=0.65)
      buffer = await setScene(page, 'crowd', {crowd: CROWD})
      await frameDraw(page, 'game', 0)
      await setTimeAndHud(page, 0.85)
      await frameDraw(page, 'game', 0.65)
      record(size, 'crowd', buffer, await screenshot(page, size, 'crowd'), metaFor('crowd'))

      // boss: init at time 0.2 (dt=0), animate to time 0.6 (dt=0.4)
      buffer = await setScene(page, 'boss')
      await frameDraw(page, 'game', 0)
      await setTimeAndHud(page, 0.6)
      await frameDraw(page, 'game', 0.4)
      record(size, 'boss', buffer, await screenshot(page, size, 'boss'), metaFor('boss'))

      // shop: KeyE -> stop('shop') -> menus.show('shop'); draw street behind it
      buffer = await setScene(page, 'shop')
      await page.keyboard.press('KeyE')
      await page.waitForFunction(() => document.querySelector('main .panel h2')?.textContent === 'Supply drop', null, {polling: 100, timeout: 10000})
      await frameDraw(page, 'game', 0)
      record(size, 'shop', buffer, await screenshot(page, size, 'shop'), metaFor('shop'))

      if (errors.length) throw new Error(`${size.key} gameplay page errors: ${errors.join('; ')}`)
      await context.close()
    }

    // ---- Page C: results ----
    {
      const {context, page, loaded, errors} = await openPage(size, `${size.key} results`)
      loads[size.key].results = Math.round(loaded)
      await page.click('[data-id=loadout]')
      await page.click('[data-id=start]')
      await page.waitForFunction(() => document.pointerLockElement && !document.querySelector('main').innerHTML, null, {polling: 100, timeout: 60000})
      await page.evaluate(() => {
        const g = debugGame()
        g.enemies = []
        g.items = []
        g.director.next = 1e9
        g.director.wave = 8
        g.director.completed = 7
        g.director.index = g.director.current.queue.length
        g.kills = 47
        g.byType = {Walker: 31, Runner: 9, Tank: 4, Spitter: 3, Boss: 0}
        g.used = new Set(['K9 Pistol', 'AR-6 Carbine'])
        g.time = 214.5
        g.guns.slot = 0
        g.player.health = 0
        // With index=queue.length and no enemies, the death frame's step() runs Director.update,
        // which would complete wave 8 (completed 7->8) before stop('end'). Hold the inter-wave wait
        // so the end screen keeps the required "Waves survived 7/10".
        g.director.wait = 1e9
      })
      await page.waitForFunction(() => document.querySelector('main')?.textContent.includes('You died'), null, {polling: 100, timeout: 15000})
      const endText = await page.evaluate(() => document.querySelector('main').textContent.replace(/\s+/g, ' ').trim())
      for (const needle of ['You died', 'Waves survived 7/10', '47 kills', '3:34 survived']) {
        if (!endText.includes(needle)) throw new Error(`${size.key} results end screen missing "${needle}": ${endText}`)
      }
      await freeze(page)
      await page.evaluate(() => {
        const g = debugGame(), p = g.player
        Object.assign(p, {x: 0, y: 0, z: 6, yaw: 0, pitch: 0, moving: false, sprinting: false})
        Object.assign(g.guns, {swap: 0, cooldown: 0, reload: 0, kick: 0, aim: 0, queued: 0})
        g.time = 214.5
        g.damage = 0; g.hit = 0; g.impacts = []
      })
      await frameDraw(page, 'game', 0)
      const buffer = await page.evaluate(() => view.renderer.domElement.width + 'x' + view.renderer.domElement.height)
      record(size, 'results', buffer, await screenshot(page, size, 'results'), metaFor('results'))
      if (errors.length) throw new Error(`${size.key} results page errors: ${errors.join('; ')}`)
      await context.close()
      console.log(`[${size.key}] loads ms menu=${loads[size.key].menu} gameplay=${loads[size.key].gameplay} results=${loads[size.key].results}`)
    }
  }

  if (!host?.gpu) throw new Error('GPU renderer string was not captured')
  const expectedScenes = 18 * sizes.length
  if (scenes.length !== expectedScenes) throw new Error(`expected ${expectedScenes} scenes, got ${scenes.length}`)

  const manifest = {
    timestamp: new Date().toISOString(),
    url,
    quality,
    qualityName,
    dustMs: DUST_MS,
    env: {
      gpu: host.gpu,
      hardwareConcurrency: host.hardwareConcurrency,
      browser: browser.version(),
      node: nodeEnv,
    },
    loads,
    sizes: sizes.map(s => ({viewport: s.key, width: s.width, height: s.height, deviceScaleFactor: 1})),
    scenes,
  }
  const manifestPath = path.join(root, 'manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log('MANIFEST ' + manifestPath)
  console.log('SCENES ' + scenes.length + ' (' + sizes.length + ' sizes x 18)')
  console.log('ENV ' + JSON.stringify({gpu: manifest.env.gpu, hardwareConcurrency: manifest.env.hardwareConcurrency, browser: manifest.env.browser, ...manifest.env.node}))
  console.log('LOADS ' + JSON.stringify(loads))
} finally {
  await browser.close()
}
