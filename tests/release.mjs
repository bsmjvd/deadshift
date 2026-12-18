// node tests/release.mjs [url=http://localhost:4183] [browsers=chrome,msedge,firefox]
// Production release check: real inputs only (no debugGame/view/title), Chrome + Edge (+ Firefox if available).
// Serves an already-started `npm run preview -- --port 4183 --strictPort` build. Explicit, not part of npm test.
import {chromium, firefox} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync, writeFileSync, rmSync} from 'node:fs'
import path from 'node:path'

const opt = Object.fromEntries(process.argv.slice(2).map(a => {
  const i = a.indexOf('=')
  return i < 0 ? ['url', a] : [a.slice(0, i), a.slice(i + 1)]
}))
const url = opt.url ?? 'http://localhost:4183'
const wanted = (opt.browsers ?? 'chrome,msedge,firefox').split(',')
const OUT = path.join('test-results', 'release')
rmSync(OUT, {recursive: true, force: true})
mkdirSync(OUT, {recursive: true})

const text = async (page, sel) => page.evaluate(s => document.querySelector(s)?.textContent ?? null, sel)
const waitText = (page, sel, expected, timeout = 8000) =>
  page.waitForFunction(([s, e]) => document.querySelector(s)?.textContent === e, [sel, expected], {timeout, polling: 60})
const waitMain = (page, needle, timeout = 8000) =>
  page.waitForFunction(n => (document.querySelector('main')?.textContent ?? '').includes(n), needle, {timeout, polling: 60})

async function launch(kind) {
  if (kind === 'chrome') return chromium.launch({channel: 'chrome', headless: true})
  if (kind === 'msedge') return chromium.launch({channel: 'msedge', headless: true})
  if (kind === 'firefox') return firefox.launch({headless: true})
  throw new Error('unknown browser ' + kind)
}

async function check(kind, log) {
  let browser
  try {
    browser = await launch(kind)
  } catch (e) {
    return {browser: kind, status: 'skipped', reason: String(e.message ?? e).split('\n')[0]}
  }
  const context = await browser.newContext({viewport: {width: 1366, height: 768}, deviceScaleFactor: 1})
  // Harness instrumentation only: record AudioContext creation/state.
  await context.addInitScript(() => {
    window.__audio = {created: 0, states: []}
    const Real = window.AudioContext || window.webkitAudioContext
    if (Real) {
      const Wrapped = function (...a) {
        const ctx = new Real(...a)
        window.__audio.created++
        window.__audio.states.push(ctx.state)
        return ctx
      }
      Wrapped.prototype = Real.prototype
      window.AudioContext = Wrapped
    }
  })
  const page = await context.newPage()
  const errors = []
  const record = (s) => { log.push(`[${kind}] ${s}`); console.log(`[${kind}] ${s}`) }
  page.on('pageerror', e => { errors.push('pageerror: ' + String(e)); console.error(`[${kind}] pageerror`, e) })
  page.on('console', m => {
    if (m.type() === 'error') { errors.push('console: ' + m.text()); console.error(`[${kind}] console error`, m.text()) }
  })
  try {
    await page.goto(url)
    await page.locator('[data-id=loadout]').first().waitFor({timeout: 20000})
    record('home menu loaded')
    await page.screenshot({path: path.join(OUT, `${kind}-home.png`)})

    // Production build must not expose development hooks.
    const hooks = await page.evaluate(() => ({debugGame: typeof window.debugGame, view: typeof window.view, title: typeof window.title}))
    assert.deepEqual(hooks, {debugGame: 'undefined', view: 'undefined', title: 'undefined'}, 'production hooks exposed: ' + JSON.stringify(hooks))
    record('no debugGame/view/title globals')

    await page.click('[data-id=loadout]')
    await waitMain(page, 'Loadout')
    await page.click('[data-id=start]')
    await page.waitForFunction(() => !!document.pointerLockElement && !document.querySelector('main').innerHTML, null, {timeout: 15000, polling: 60})
    await waitText(page, '[data-ui=mag]', '14')
    record('pointer lock acquired; HUD mounted')

    assert.equal(await text(page, '[data-ui=health]'), '100')
    assert.equal(await text(page, '[data-ui=armor]'), '0')
    assert.equal(await text(page, '[data-ui=number]'), '01')
    assert.equal(await text(page, '[data-ui=remaining]'), '6')
    assert.equal(await text(page, '[data-ui=mag]'), '14')
    record('first wave HUD: wave 01, 6 left, health 100, pistol 14')
    await page.screenshot({path: path.join(OUT, `${kind}-play.png`)})

    // Audio activation on Start gesture.
    const audio = await page.evaluate(() => {
      const a = window.__audio
      return {created: a.created, states: a.states, current: a.states.at(-1)}
    })
    assert.ok(audio.created > 0, 'AudioContext was not created on start: ' + JSON.stringify(audio))
    record('audio context created: ' + JSON.stringify(audio))

    // Aim (right mouse hold -> reticle ads class).
    const center = {x: 683, y: 384}
    await page.mouse.move(center.x, center.y)
    await page.mouse.down({button: 'right'})
    await page.waitForFunction(() => document.querySelector('[data-ui=reticle]')?.classList.contains('ads'), null, {timeout: 3000, polling: 50})
    await page.mouse.up({button: 'right'})
    record('aim (ADS) toggled reticle.ads')

    // Fire one pistol round: HUD magazine decrements.
    await page.mouse.down({button: 'left'})
    await page.waitForTimeout(60)
    await page.mouse.up({button: 'left'})
    await waitText(page, '[data-ui=mag]', '13')
    record('fire decremented magazine 14 -> 13')

    // Reload: returns to full magazine after reload timer.
    await page.keyboard.press('KeyR')
    await waitText(page, '[data-ui=mag]', '14', 6000)
    record('reload refilled magazine to 14')

    // Fire again then pause/resume, then restart.
    await page.mouse.down({button: 'left'})
    await page.waitForTimeout(60)
    await page.mouse.up({button: 'left'})
    await waitText(page, '[data-ui=mag]', '13')
    await page.keyboard.press('Escape')
    await waitMain(page, 'Paused')
    assert.equal(await page.evaluate(() => !!document.pointerLockElement), false, 'pointer lock should release on pause')
    await page.screenshot({path: path.join(OUT, `${kind}-pause.png`)})
    record('pause released pointer lock; pause screen shown')
    await page.click('[data-id=resume]')
    await page.waitForFunction(() => !!document.pointerLockElement && !document.querySelector('main').innerHTML, null, {timeout: 15000, polling: 60})
    await waitText(page, '[data-ui=mag]', '13')
    record('resume restored pointer lock and run state (mag 13)')

    await page.keyboard.press('Escape')
    await waitMain(page, 'Paused')
    await page.click('[data-id=start]') // Restart on pause screen
    await page.waitForFunction(() => !!document.pointerLockElement && !document.querySelector('main').innerHTML, null, {timeout: 15000, polling: 60})
    await waitText(page, '[data-ui=mag]', '14')
    assert.equal(await text(page, '[data-ui=health]'), '100')
    record('restart reset the run (mag 14, health 100)')

    // Leave to menu, change a saved setting, reload and confirm persistence.
    await page.keyboard.press('Escape')
    await waitMain(page, 'Paused')
    await page.click('[data-id=home]')
    await page.locator('[data-id=settings]').first().waitFor({timeout: 8000})
    await page.click('[data-id=settings]')
    await page.click('[data-id="quality:0"]')
    const storedQuality = await page.evaluate(() => JSON.parse(localStorage.getItem('deadshift.profile.v1') ?? 'null')?.quality)
    assert.equal(storedQuality, 0, 'quality setting not saved')
    await page.reload()
    await page.locator('[data-id=loadout]').first().waitFor({timeout: 20000})
    await page.click('[data-id=settings]')
    await page.waitForFunction(() => document.querySelector('[data-id="quality:0"]')?.classList.contains('selected'), null, {timeout: 5000, polling: 60})
    const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('deadshift.profile.v1') ?? 'null'))
    assert.ok(profile && profile.quality === 0 && typeof profile.best === 'number' && typeof profile.record === 'number' && profile.bindings, 'saved profile malformed: ' + JSON.stringify(profile))
    record('save persisted across reload (quality 0, profile keys intact)')
    await page.screenshot({path: path.join(OUT, `${kind}-settings.png`)})

    assert.deepEqual(errors, [], 'page/console errors: ' + errors.join('; '))
    record('no console or page errors')
    return {browser: kind, status: 'pass', audio, checks: log.filter(l => l.startsWith(`[${kind}] `)), errors}
  } catch (e) {
    record('FAIL ' + (e.message ?? e))
    return {browser: kind, status: 'fail', error: String(e.message ?? e), errors}
  } finally {
    await context.close()
    await browser.close()
  }
}

const log = []
const results = []
try {
  for (const kind of wanted) results.push(await check(kind, log))
  writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({url, time: new Date().toISOString(), results}, null, 2))
  console.log('REPORT test-results/release/report.json')
  for (const r of results) console.log(r.browser, r.status + (r.reason ? ': ' + r.reason : r.error ? ': ' + r.error : ''))
  if (results.some(r => r.status === 'fail')) process.exitCode = 1
  else console.log('PASS')
} finally {
  // nothing else
}
