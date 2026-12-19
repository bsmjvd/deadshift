// node tests/rewards.mjs
// 7G regression gate: beating the Boss must matter, not pay an unspendable $1,500 bounty.
// Checks (all collected and reported before failing once, like tests/cover.mjs):
//   1  Boss kill bounty is $0 while kill count and per-type Boss count are preserved.
//   2  Boss enrage still summons exactly three Runners and the final wave still pays $315 once.
//   3  Home record shows one "Brute Down" mark for a saved best of 10, none for best 0, and
//      reloading the best-10 save twice keeps exactly one mark.
//   4  Victory results show the mark once, save best 10, home shows it once, a repeated win
//      still shows it once without adding a profile counter/field, and reload keeps one mark.
//   5  A Boss kill followed by death to a summoned Runner does not qualify: no mark on the
//      death screen, saved best is 9, and reloaded home has no mark.
//   6  The mark is a non-button display: no button/link says "Brute Down" on results or home.
// Requires the dev server at http://localhost:5183. Browser errors set a non-zero exit code.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const URL = 'http://localhost:5183'
const STORAGE_KEY = 'deadshift.profile.v1'
const PROFILE_KEYS = ['best', 'record', 'difficulty', 'slot', 'quality', 'volume', 'sensitivity', 'assist', 'healthBars', 'minimap', 'bindings']

const checks = []
async function check(name, fn) {
  try {
    await fn()
    checks.push({name, ok: true})
    console.log(`ok - ${name}`)
  } catch (err) {
    checks.push({name, ok: false, err})
    console.log(`not ok - ${name}`)
    console.log(String(err?.stack ?? err).split('\n').map(line => '  ' + line).join('\n'))
  }
}

function markReport() {
  const main = document.querySelector('main')
  const text = main?.textContent ?? ''
  const re = /Brute\s+Down/g
  const count = (text.match(re) || []).length
  const controls = main ? [...main.querySelectorAll('button, a, [role="button"]')] : []
  const controlsWithMark = controls
    .map(el => ({
      tag: el.tagName.toLowerCase(),
      id: el.getAttribute('data-id') || '',
      text: ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim(),
    }))
    .filter(entry => /Brute\s+Down/.test(entry.text))
  const insideControls = []
  if (main) {
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      if (/Brute\s+Down/.test(node.textContent || '')) {
        const control = node.parentElement?.closest('button, a, [role="button"]')
        if (control) {
          insideControls.push({
            tag: control.tagName.toLowerCase(),
            id: control.getAttribute('data-id') || '',
            text: (control.textContent || '').replace(/\s+/g, ' ').trim(),
          })
        }
      }
    }
  }
  return {
    count,
    controlsWithMark,
    insideControls,
    text: text.replace(/\s+/g, ' ').trim(),
    textPreview: text.replace(/\s+/g, ' ').trim().slice(0, 240),
  }
}

function applyWinningState() {
  const g = window.debugGame()
  g.enemies = []
  g.items = []
  g.director.wave = 10
  g.director.completed = 9
  g.director.index = g.director.current.queue.length
  g.director.next = 1e9
  g.director.wait = 0
  g.kills = 150
  g.byType = {Walker: 90, Runner: 40, Tank: 12, Spitter: 7, Boss: 1}
  g.used = new Set(['K9 Pistol'])
  g.time = 300
  g.player.health = 100
}

const browser = await chromium.launch({channel: 'chrome', headless: true})
const openContexts = new Set()

function watchPage(page) {
  page.on('pageerror', e => {
    console.error('[pageerror]', e?.stack ?? e)
    process.exitCode = 1
  })
  page.on('console', m => {
    if (m.type() === 'error') {
      console.error('[console error]', m.text())
      process.exitCode = 1
    }
  })
  page.on('dialog', d => d.accept())
}

async function openPage({profile} = {}) {
  const context = await browser.newContext({viewport: {width: 960, height: 540}})
  openContexts.add(context)
  if (profile !== undefined) {
    // Seed only when the slot is empty: before a run starts profile best 0/10 is present,
    // and after a saved run (with its full profile) reloads must keep the real stored data.
    await context.addInitScript(({key, value}) => {
      try {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(value))
      } catch { /* about:blank etc. */ }
    }, {key: STORAGE_KEY, value: profile})
  }
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  watchPage(page)
  return {context, page}
}

async function waitReady(page) {
  await page.waitForFunction(() =>
    Boolean(window.debugGame && window.view && document.querySelector('main [data-id=loadout]')))
}

async function gotoReady(page) {
  try {
    await page.goto(URL)
  } catch (e) {
    throw new Error(`dev server is not reachable at ${URL} (do not start a server): ${e.message}`)
  }
  await waitReady(page)
}

async function startRun(page) {
  await page.click('[data-id=loadout]')
  await page.click('[data-id=start]')
  await page.waitForFunction(() =>
    Boolean(document.pointerLockElement) && document.querySelector('main').innerHTML === '')
}

const readProfile = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), STORAGE_KEY)

async function closeContext(context) {
  if (!context) return
  openContexts.delete(context)
  try { await context.close() } catch { /* already closed */ }
}

try {
  // ---- 1 & 2: in-page simulation checks (fresh Game instances) ----
  let sim = null
  await check('setup: dev page ready for in-page simulation checks', async () => {
    sim = await openPage()
    await gotoReady(sim.page)
  })

  await check('1: Boss kill pays $0 bounty, preserves kill count and Boss counter, leaves used/shots untouched', async () => {
    if (!sim) throw new Error('simulation page unavailable')
    const r = await sim.page.evaluate(async () => {
      const {Game} = await import('/src/sim/game.ts')
      const g = new Game(1)
      g.enemies = []
      g.items = []
      g.director.wave = 10
      g.director.completed = 9
      g.director.index = g.director.current.queue.length
      g.director.next = 1e9
      g.player.x = 0
      g.player.z = 6
      g.player.y = 0
      const boss = g.director.spawn(0, -4, 'Boss')
      boss.health = 1
      g.enemies = [boss]
      const dx = boss.x - g.player.x, dz = boss.z - g.player.z
      const dist = Math.hypot(dx, dz)
      const yaw = Math.atan2(-dx, -dz)
      const headY = (boss.spec.hit?.y ?? 1.6) * boss.scale
      const pitch = Math.atan2(headY - g.player.eye, dist)
      const before = {
        cash: g.cash,
        kills: g.kills,
        byType: {...g.byType},
        used: [...g.used],
        shots: g.shots,
        time: g.time,
        completed: g.director.completed,
        won: g.won,
      }
      g.trace(yaw, pitch)
      const impact = g.impacts.at(-1) ?? null
      return {
        before,
        after: {
          cash: g.cash,
          kills: g.kills,
          byType: {...g.byType},
          used: [...g.used],
          shots: g.shots,
          time: g.time,
          completed: g.director.completed,
          won: g.won,
          cashDelta: g.cash - before.cash,
          bossHealth: boss.health,
          bossDead: boss.health <= 0,
          impact,
        },
      }
    })
    assert.ok(r.after.bossDead, `Boss health must reach 0; health=${r.after.bossHealth} impact=${JSON.stringify(r.after.impact)}`)
    assert.equal(r.after.impact?.blood, true, `trace must hit the Boss; impact=${JSON.stringify(r.after.impact)}`)
    assert.equal(r.after.cashDelta, 0, `Boss kill must pay $0 bounty, not +$${r.after.cashDelta} (cash ${r.before.cash} -> ${r.after.cash})`)
    assert.equal(r.after.cash, 0, `fresh Game cash after a Boss kill must be 0, got ${r.after.cash}`)
    assert.equal(r.after.kills, 1, `Boss kill must increment g.kills once, got ${r.after.kills}`)
    assert.equal(r.after.byType.Boss, 1, `g.byType.Boss must be 1 after a Boss kill, got ${r.after.byType.Boss}`)
    for (const kind of ['Walker', 'Runner', 'Tank', 'Spitter']) {
      assert.equal(r.after.byType[kind], r.before.byType[kind], `${kind} count must be untouched by a Boss kill`)
    }
    assert.deepEqual(r.after.used, r.before.used, `g.used must be untouched; before=${JSON.stringify(r.before.used)} after=${JSON.stringify(r.after.used)}`)
    assert.equal(r.after.shots, r.before.shots, `g.shots must be untouched, got ${r.after.shots}`)
    assert.equal(r.after.time, r.before.time, `g.time must be untouched, got ${r.after.time}`)
    assert.equal(r.after.completed, 9, `a Boss kill alone must not advance director.completed, got ${r.after.completed}`)
    assert.equal(r.after.won, false, `a Boss kill alone must not win the run, got won=${r.after.won}`)
  })

  await check('2a: enraged Boss still summons exactly three Runners', async () => {
    if (!sim) throw new Error('simulation page unavailable')
    const r = await sim.page.evaluate(async () => {
      const {Game} = await import('/src/sim/game.ts')
      const keys = new Set()
      const g = new Game(1)
      g.items = []
      const boss = g.director.spawn(0, -4, 'Boss')
      g.enemies = [boss]
      boss.special = 0
      boss.health = boss.max * .4
      const samples = []
      for (let i = 0; i < 3; i++) {
        g.step(keys, 1 / 60)
        samples.push({
          enraged: boss.enraged,
          runners: g.enemies.filter(e => e.model === 'Runner').length,
          total: g.enemies.length,
        })
      }
      return {
        enraged: boss.enraged,
        runners: g.enemies.filter(e => e.model === 'Runner').length,
        aliveRunners: g.enemies.filter(e => e.model === 'Runner' && e.health > 0).length,
        total: g.enemies.length,
        bossAlive: boss.health > 0,
        samples,
      }
    })
    assert.equal(r.enraged, true, `Boss below 50% health must enrage; samples=${JSON.stringify(r.samples)}`)
    assert.equal(r.runners, 3, `enraged Boss must add exactly 3 Runners; got ${r.runners}; samples=${JSON.stringify(r.samples)}`)
    assert.equal(r.aliveRunners, 3, `all 3 summoned Runners must be alive; got ${r.aliveRunners}`)
    assert.equal(r.total, 4, `enemies must be the Boss plus 3 Runners; got ${r.total}`)
    assert.equal(r.bossAlive, true, 'Boss must remain alive during the summon test')
  })

  await check('2b: final wave clear still pays the $315 wave reward exactly once', async () => {
    if (!sim) throw new Error('simulation page unavailable')
    const r = await sim.page.evaluate(async () => {
      const {Game} = await import('/src/sim/game.ts')
      const keys = new Set()
      const g = new Game(1)
      g.enemies = []
      g.items = []
      g.player.health = 100
      g.director.wave = 10
      g.director.completed = 9
      g.director.index = g.director.current.queue.length
      g.director.next = 1e9
      g.director.wait = 0
      const cash0 = g.cash
      g.step(keys, 1 / 60)
      const first = {cash: g.cash, delta: g.cash - cash0, won: g.won, completed: g.director.completed}
      g.step(keys, 1 / 60)
      const second = {cash: g.cash, delta: g.cash - cash0, won: g.won, completed: g.director.completed}
      return {cash0, first, second}
    })
    assert.equal(r.first.won, true, `final wave clear must set g.won=true; got ${r.first.won}`)
    assert.equal(r.first.completed, 10, `director.completed must become 10, got ${r.first.completed}`)
    assert.equal(r.first.delta, 315, `wave 10 clear must pay $315; got ${r.first.delta}`)
    assert.equal(r.first.cash, r.cash0 + 315, `cash must increase by 315; got ${r.first.cash}`)
    assert.equal(r.second.delta, 315, `wave reward must be paid exactly once, got +$${r.second.delta} after a second step`)
    assert.equal(r.second.completed, 10, `completed must stay 10, got ${r.second.completed}`)
    assert.equal(r.second.won, true, 'won must stay true')
  })
  await closeContext(sim?.context)

  // ---- 3: home record display and reload persistence ----
  const s3 = {page: null, context: null}
  await check('3a: home record with saved best 10 shows "Brute Down" exactly once', async () => {
    const entry = await openPage({profile: {best: 10}})
    s3.page = entry.page
    s3.context = entry.context
    await gotoReady(s3.page)
    const r = await s3.page.evaluate(markReport)
    assert.equal(r.count, 1, `home with best 10 must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    assert.deepEqual(r.controlsWithMark, [], `home mark must not be inside a button/link; got ${JSON.stringify(r.controlsWithMark)}`)
    assert.deepEqual(r.insideControls, [], `home mark text node must not be inside a button/link; got ${JSON.stringify(r.insideControls)}`)
  })

  await check('3b: fresh profile best 0 home does not show "Brute Down"', async () => {
    const entry = await openPage({profile: {best: 0}})
    try {
      await gotoReady(entry.page)
      const r = await entry.page.evaluate(markReport)
      assert.equal(r.count, 0, `fresh best-0 home must not show "Brute Down"; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    } finally {
      await closeContext(entry.context)
    }
  })

  for (const n of [1, 2]) {
    await check(`3${n === 1 ? 'c' : 'd'}: reload ${n} of the best-10 save still shows exactly one "Brute Down"`, async () => {
      if (!s3.page) throw new Error('best-10 home page unavailable')
      await s3.page.reload()
      await waitReady(s3.page)
      const r = await s3.page.evaluate(markReport)
      assert.equal(r.count, 1, `reload ${n} with best 10 must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    })
  }
  await closeContext(s3.context)

  // ---- 4 & 6: victory results, home record and repeated win ----
  const s4 = {page: null, context: null, firstSaved: null, secondSaved: null}
  const require4 = () => {
    if (!s4.page) throw new Error('victory scenario page unavailable (setup failed)')
    return s4.page
  }

  await check('4 setup: start a run and apply the winning final-wave state', async () => {
    const entry = await openPage({profile: {best: 0}})
    s4.page = entry.page
    s4.context = entry.context
    await gotoReady(s4.page)
    await startRun(s4.page)
    await s4.page.evaluate(applyWinningState)
    await s4.page.waitForFunction(() => document.querySelector('main')?.textContent.includes('City cleared'))
  })

  await check('4a: victory results display shows "Brute Down" exactly once', async () => {
    const page = require4()
    const r = await page.evaluate(markReport)
    assert.equal(r.count, 1, `victory results must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
  })

  await check('4b: winning run saves best wave 10 in deadshift.profile.v1', async () => {
    const page = require4()
    const saved = await readProfile(page)
    s4.firstSaved = saved
    assert.ok(saved && typeof saved === 'object', `deadshift.profile.v1 must exist after victory; got ${JSON.stringify(saved)}`)
    assert.equal(saved.best, 10, `saved profile best must be 10 after a win; got ${JSON.stringify(saved)}`)
  })

  await check('6a: victory results mark is a non-button display with no "Brute Down" button/link', async () => {
    const page = require4()
    const r = await page.evaluate(markReport)
    assert.equal(r.count, 1, `mark must be present once before checking it is non-interactive; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    assert.deepEqual(r.controlsWithMark, [], `no button/link may carry "Brute Down"; got ${JSON.stringify(r.controlsWithMark)}`)
    assert.deepEqual(r.insideControls, [], `"Brute Down" must not be inside a button/link; got ${JSON.stringify(r.insideControls)}`)
  })

  await check('4c: home after a victory shows "Brute Down" exactly once', async () => {
    const page = require4()
    await page.click('[data-id=home]')
    await page.waitForFunction(() => document.querySelector('main')?.textContent.includes('Most kills'))
    const r = await page.evaluate(markReport)
    assert.equal(r.count, 1, `home after victory must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
  })

  await check('6b: home mark is present exactly once and is not inside a button', async () => {
    const page = require4()
    const r = await page.evaluate(markReport)
    assert.equal(r.count, 1, `home must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    assert.deepEqual(r.controlsWithMark, [], `home mark must not be inside a button/link; got ${JSON.stringify(r.controlsWithMark)}`)
    assert.deepEqual(r.insideControls, [], `home mark text node must not be inside a button/link; got ${JSON.stringify(r.insideControls)}`)
  })

  await check('4d: repeated victory still shows "Brute Down" exactly once and keeps saved best 10', async () => {
    const page = require4()
    await startRun(page)
    await page.evaluate(applyWinningState)
    await page.waitForFunction(() => document.querySelector('main')?.textContent.includes('City cleared'))
    const r = await page.evaluate(markReport)
    s4.secondSaved = await readProfile(page)
    assert.equal(r.count, 1, `repeated victory must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    assert.equal(s4.secondSaved?.best, 10, `repeated victory must keep saved best 10; got ${JSON.stringify(s4.secondSaved)}`)
  })

  await check('4e: repeated win stores no duplicate/counter mark field and leaves the profile unchanged', async () => {
    if (!s4.firstSaved || !s4.secondSaved) throw new Error('saved profiles were not captured')
    assert.equal(s4.secondSaved.best, 10, `saved best must remain 10; got ${s4.secondSaved.best}`)
    assert.deepEqual(
      Object.keys(s4.secondSaved).sort(),
      [...PROFILE_KEYS].sort(),
      `saved profile must keep the standard fields only (no duplicate/counter field); got keys ${JSON.stringify(Object.keys(s4.secondSaved))}`,
    )
    assert.deepEqual(
      s4.secondSaved,
      s4.firstSaved,
      `repeated win must not change the saved profile (no counter); first=${JSON.stringify(s4.firstSaved)} second=${JSON.stringify(s4.secondSaved)}`,
    )
  })

  await check('4f: reload after a repeated win keeps exactly one "Brute Down" on home', async () => {
    const page = require4()
    await page.reload()
    await waitReady(page)
    const r = await page.evaluate(markReport)
    assert.equal(r.count, 1, `reloaded home after repeated win must show "Brute Down" exactly once; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
    assert.deepEqual(r.controlsWithMark, [], `reloaded home mark must not be inside a button/link; got ${JSON.stringify(r.controlsWithMark)}`)
  })
  await closeContext(s4.context)

  // ---- 5: Boss killed, then dying to a summoned Runner must not qualify ----
  const s5 = {page: null, context: null}
  const require5 = () => {
    if (!s5.page) throw new Error('death scenario page unavailable (setup failed)')
    return s5.page
  }

  await check('5 setup: die to a summoned Runner on wave 10 after a Boss kill', async () => {
    const entry = await openPage({profile: {best: 0}})
    s5.page = entry.page
    s5.context = entry.context
    await gotoReady(s5.page)
    await startRun(s5.page)
    await s5.page.evaluate(() => {
      const g = window.debugGame()
      const d = g.director
      g.enemies = []
      g.items = []
      d.wave = 10
      d.completed = 9
      d.index = d.current.queue.length
      d.next = 1e9
      d.wait = 0
      g.byType = {Walker: 0, Runner: 0, Tank: 0, Spitter: 0, Boss: 1}
      g.kills = 99
      g.used = new Set(['K9 Pistol'])
      g.time = 300
      g.player.x = 0
      g.player.y = 0
      g.player.z = 6
      g.player.health = 5
      g.player.armor = 0
      const r = d.spawn(g.player.x, g.player.z - 1.2, 'Runner')
      r.health = 100
      r.attackAt = g.time + 1e-9
      g.enemies = [r]
    })
    await s5.page.waitForFunction(() => document.querySelector('main')?.textContent.includes('You died'))
  })

  await check('5a: death results after a Boss kill show no "Brute Down" mark', async () => {
    const page = require5()
    const r = await page.evaluate(markReport)
    const text = await page.evaluate(() => document.querySelector('main')?.textContent ?? '')
    assert.ok(text.includes('You died'), `expected the death results display; main=${JSON.stringify(text.replace(/\s+/g, ' ').trim().slice(0, 240))}`)
    assert.ok(!text.includes('City cleared'), 'death after a Boss kill must not display the victory title')
    assert.equal(r.count, 0, `death results must not show "Brute Down"; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
  })

  await check('5b: death after a Boss kill saves best wave 9, not 10', async () => {
    const page = require5()
    const saved = await readProfile(page)
    assert.ok(saved && typeof saved === 'object', `deadshift.profile.v1 must exist after death; got ${JSON.stringify(saved)}`)
    assert.equal(saved.best, 9, `saved best must be 9 after dying on wave 10; got ${JSON.stringify(saved)}`)
    assert.notEqual(saved.best, 10, `saved best must not be 10 after death; got ${JSON.stringify(saved)}`)
  })

  await check('5c: reloading after that death shows no "Brute Down" on home', async () => {
    const page = require5()
    await page.reload()
    await waitReady(page)
    const r = await page.evaluate(markReport)
    assert.equal(r.count, 0, `home after reloading a best-9 save must not show "Brute Down"; got ${r.count}; text=${JSON.stringify(r.textPreview)}`)
  })
  await closeContext(s5.context)
} finally {
  for (const context of [...openContexts]) await closeContext(context)
  await browser.close()
}

const failed = checks.filter(c => !c.ok)
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
if (failed.length) {
  assert.fail(
    `${failed.length} reward check(s) failed:\n` +
      failed.map(({name, err}) => `  - ${name}: ${err?.message ?? err}`).join('\n'),
  )
}
