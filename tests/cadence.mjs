import assert from 'node:assert/strict'
import { Game } from '../src/sim/game.ts'
import { weapons } from '../src/sim/weapons.ts'

// Target fire-rate rules:
//  - held-trigger automatic fire delivers the advertised rpm over a full magazine
//    (the fractional remainder of a shot interval is carried while firing continuously);
//  - releasing the trigger, emptying the magazine, swapping weapons and reloading clear
//    any overdue/fractional carry, so no banked burst is released later;
//  - bursts (TR-3) fire their rounds at the advertised intra-burst cadence with a separate
//    recovery delay after the final round, and a partial final burst fires only the rounds
//    left in the magazine.
// All tests drive the public control paths: g.firing, g.fire(), g.step(), g.select(), g.reload().

const DT = 1 / 60
const EPS = 1e-9
const TICK_TOL = DT + EPS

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

function aimHeadless(g, slot, mag) {
  g.owned.fill(true)
  g.guns.slot = slot
  g.guns.swap = 0
  g.guns.reload = 0
  g.guns.cooldown = 0
  g.guns.kick = 0
  g.guns.aim = 0
  g.guns.queued = 0
  if (mag !== undefined) g.guns.ammo[slot] = mag
  g.enemies = []
  g.director.next = 1e9
  g.items = []
  g.player.health = 100
  g.cues = []
  g.sound = name => g.cues.push(name)
  return g
}

function release(g) {
  g.firing = false
}

function makeRecorder(g) {
  const times = []
  let seen = g.shots
  return {
    times,
    sync() {
      const delta = g.shots - seen
      assert.ok(delta >= 0, `g.shots must not decrease (was ${seen}, now ${g.shots})`)
      for (let i = 0; i < delta; i++) times.push(g.time)
      seen = g.shots
      return delta
    },
  }
}

function stepOnce(g, dt = DT) {
  g.step(new Set(), dt)
}

function stepAndRecord(g, rec, dt = DT) {
  g.step(new Set(), dt)
  for (const n of g.guns.ammo) {
    assert.ok(n >= 0, `ammo must never go negative: ${JSON.stringify(g.guns.ammo)}`)
  }
  const delta = rec.sync()
  assert.ok(delta <= 1, `at most one shot may fire per simulation tick, got ${delta} at t=${g.time}`)
  return delta
}

function spanReport(label, shotTimes, intervals, targetRpm) {
  const span = shotTimes[shotTimes.length - 1] - shotTimes[0]
  const expected = (intervals * 60) / targetRpm
  const diffTicks = (span - expected) / DT
  const effective = (intervals / span) * 60
  const line =
    `${label}: span=${span.toFixed(6)}s expected=${expected.toFixed(6)}s ` +
    `diff=${diffTicks >= 0 ? '+' : ''}${diffTicks.toFixed(2)} ticks effective=${effective.toFixed(1)} rpm (target ${targetRpm})`
  console.log('  ' + line)
  return { span, expected, diffTicks, effective, line }
}

function assertWithinTick(label, span, expected, detail = '') {
  const diff = span - expected
  assert.ok(
    Math.abs(diff) <= TICK_TOL,
    `${label}: span ${span.toFixed(6)}s must be within one simulation tick of ${expected.toFixed(6)}s ` +
      `(diff=${(diff / DT).toFixed(2)} ticks)${detail ? '; ' + detail : ''}`,
  )
}

function fireHeldMagazine(slot, setup) {
  const g = new Game(1)
  aimHeadless(g, slot)
  if (setup) setup(g)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  const immediateShots = g.shots
  let steps = 0
  while (g.guns.ammo[slot] > 0) {
    stepAndRecord(g, rec)
    if (++steps > 3000) assert.fail(`magazine for slot ${slot} did not empty within 3000 ticks`)
  }
  return { g, rec, times: rec.times, immediateShots, steps }
}

// ---------------------------------------------------------------------------
// case 1: auto cadence with held trigger and full legal magazine
// ---------------------------------------------------------------------------
const case1Times = new Map()

for (const slot of [2, 3, 7]) {
  const w = weapons[slot]
  check(`case 1 ${w.id} (${w.name}, ${w.mag} rounds, ${w.rpm} rpm): held trigger magazine cadence`, () => {
    const { g, times, immediateShots } = fireHeldMagazine(slot)
    assert.equal(immediateShots, 1, 'mousedown must fire the first shot immediately')
    assert.equal(times[0], 0, `first shot timestamp should be t=0, got ${times[0]}`)
    assert.equal(g.shots, w.mag, `expected ${w.mag} shots, got ${g.shots}`)
    assert.equal(times.length, w.mag, `expected ${w.mag} shot timestamps, got ${times.length}`)
    assert.equal(g.guns.ammo[slot], 0, 'magazine must be empty after the last shot')
    case1Times.set(slot, times.slice())
    const report = spanReport(`case 1 ${w.id}`, times, w.mag - 1, w.rpm)
    assertWithinTick(`case 1 ${w.id}`, report.span, report.expected, report.line)
  })
}

// ---------------------------------------------------------------------------
// case 2: render schedules 30/60/120 Hz replaying the held-trigger carbine mag
// ---------------------------------------------------------------------------
function runCarbineSchedule(hz) {
  const g = new Game(1)
  aimHeadless(g, 2)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  const frameDt = 1 / hz
  let acc = 0
  let frames = 0
  while (g.guns.ammo[2] > 0) {
    acc += frameDt
    while (acc >= DT) {
      stepAndRecord(g, rec)
      acc -= DT
      if (g.guns.ammo[2] === 0) break
    }
    if (++frames > 10000) assert.fail(`${hz}Hz schedule did not empty the carbine magazine`)
  }
  return { g, times: rec.times, frames }
}

const carbineRates = {}
for (const hz of [30, 60, 120]) {
  check(`case 2 ${hz}Hz render schedule: carbine magazine cadence`, () => {
    const { g, times, frames } = runCarbineSchedule(hz)
    carbineRates[hz] = times.slice()
    const w = weapons[2]
    assert.equal(g.shots, w.mag, `${hz}Hz: expected ${w.mag} shots, got ${g.shots}`)
    assert.equal(times.length, w.mag, `${hz}Hz: expected ${w.mag} timestamps, got ${times.length}`)
    console.log(`  case 2 ${hz}Hz: frames=${frames} shots=${g.shots}`)
    const report = spanReport(`case 2 ${hz}Hz`, times, w.mag - 1, w.rpm)
    assertWithinTick(`case 2 ${hz}Hz`, report.span, report.expected, report.line)
  })
}

check('case 2 cross-rate: 30/60/120Hz recorded carbine shot-time arrays are identical', () => {
  assert.ok(carbineRates[30] && carbineRates[60] && carbineRates[120], 'all three schedules must have run')
  assert.deepEqual(carbineRates[30], carbineRates[60], '30Hz and 60Hz shot times must match')
  assert.deepEqual(carbineRates[60], carbineRates[120], '60Hz and 120Hz shot times must match')
  const first = carbineRates[30][0]
  const last = carbineRates[30][carbineRates[30].length - 1]
  console.log(`  case 2 cross-rate: identical ${carbineRates[30].length}-shot arrays, span=${(last - first).toFixed(6)}s`)
})

// ---------------------------------------------------------------------------
// case 3: long idle then one click (semi and auto)
// ---------------------------------------------------------------------------
check('case 3a: 10s idle then pistol click fires immediately once, no extra shots', () => {
  const g = new Game(1)
  aimHeadless(g, 0)
  const rec = makeRecorder(g)
  for (let i = 0; i < 600; i++) stepOnce(g)
  assert.equal(g.shots, 0, 'idling 10s with firing=false must not fire')
  const clickTime = g.time
  g.firing = true
  g.fire()
  rec.sync()
  release(g)
  assert.equal(g.shots, 1, 'pistol mousedown must fire immediately')
  assert.equal(rec.times[0], clickTime, 'immediate shot must be timestamped at the click time')
  for (let i = 0; i < 30; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 1, 'pistol must not fire again after release')
  assert.equal(g.guns.ammo[0], weapons[0].mag - 1)
  console.log(`  case 3a: idle=${clickTime.toFixed(6)}s clickShot=${rec.times[0].toFixed(6)}s shots=${g.shots}`)
})

check('case 3b: 10s idle then SMG hold fires immediately and 8 rounds match 870 rpm without banked burst', () => {
  const g = new Game(1)
  aimHeadless(g, 3)
  const rec = makeRecorder(g)
  for (let i = 0; i < 600; i++) stepOnce(g)
  assert.equal(g.shots, 0, 'idling 10s with firing=false must not fire')
  const clickTime = g.time
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 1, 'SMG first shot must fire immediately at click')
  assert.equal(rec.times[0], clickTime, 'immediate shot must be timestamped at the click time')
  let guard = 0
  while (g.shots < 8) {
    stepAndRecord(g, rec)
    if (++guard > 200) assert.fail('SMG did not fire 8 rounds')
  }
  const interval = 60 / weapons[3].rpm
  const second = rec.times[1] - rec.times[0]
  assert.ok(second > 0, 'second shot must not fire in the same instant as the first')
  assert.ok(
    second >= interval - DT - EPS,
    `second shot must not arrive earlier than one tick before the ${interval.toFixed(6)}s interval (banked burst): got ${second.toFixed(6)}s`,
  )
  console.log(
    `  case 3b: clickTick=0s secondGap=${(second / DT).toFixed(2)} ticks (interval ${(interval / DT).toFixed(2)} ticks)`,
  )
  const report = spanReport('case 3b SMG 8 rounds after idle', rec.times.slice(0, 8), 7, weapons[3].rpm)
  assertWithinTick('case 3b', report.span, report.expected, report.line)
})

// ---------------------------------------------------------------------------
// case 4: semi-auto hold
// ---------------------------------------------------------------------------
check('case 4a: pistol held trigger fires once over 180 ticks (semi-auto)', () => {
  const g = new Game(1)
  aimHeadless(g, 0)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 1)
  for (let i = 0; i < 180; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 1, 'holding the trigger on a semi-auto pistol must fire only once')
  assert.equal(g.guns.ammo[0], weapons[0].mag - 1, 'ammo must drop by exactly one')
  console.log(`  case 4a: shots=${g.shots} ammo=${g.guns.ammo[0]}`)
})

check('case 4b: TR-3 held trigger fires one 3-round burst; release + second click fires another 3', () => {
  const g = new Game(1)
  aimHeadless(g, 6)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  for (let i = 0; i < 180; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 3, 'holding the trigger on TR-3 must fire exactly one 3-round burst')
  assert.equal(g.guns.ammo[6], weapons[6].mag - 3, 'holding the trigger must not fire more than 3 rounds')
  release(g)
  for (let i = 0; i < 30; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 3, 'releasing after one burst must not fire more while recovering')
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 4, 'second click must fire the first round of the next burst immediately')
  let guard = 0
  while (g.shots < 6) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('second burst did not complete')
  }
  assert.equal(g.shots, 6, 'second click must complete another 3-round burst')
  assert.equal(g.guns.ammo[6], weapons[6].mag - 6, 'two bursts must consume 6 rounds')
  console.log(`  case 4b: shots=${g.shots} ammo=${g.guns.ammo[6]} timestamps=${rec.times.length}`)
})

// ---------------------------------------------------------------------------
// case 5: release clears overdue
// ---------------------------------------------------------------------------
check('case 5a: SMG release clears overdue; re-press fires immediately and 10 rounds match 870 rpm', () => {
  const g = new Game(1)
  aimHeadless(g, 3)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.shots < 5) {
    stepAndRecord(g, rec)
    if (++guard > 100) assert.fail('SMG did not reach 5 shots')
  }
  release(g)
  const impactsAtRelease = g.impacts.length
  for (let i = 0; i < 60; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 5, 'released trigger must not fire during 60 idle ticks')
  assert.equal(g.impacts.length, impactsAtRelease, 'no impacts may be produced while idle after release')
  assert.ok(
    g.guns.cooldown >= 0 && g.guns.cooldown <= EPS,
    `cooldown must decay to 0 (not stay negative/overdue) while idle, got ${g.guns.cooldown}`,
  )
  const clickTime = g.time
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 6, 're-press must fire immediately at click time')
  assert.equal(rec.times[5], clickTime, 'new first shot must be timestamped at the click time')
  guard = 0
  while (g.shots < 15) {
    stepAndRecord(g, rec)
    if (++guard > 300) assert.fail('SMG did not fire 10 more rounds')
  }
  const pressTimes = rec.times.slice(5, 15)
  assert.equal(pressTimes.length, 10)
  const report = spanReport('case 5a SMG 10 rounds after re-press', pressTimes, 9, weapons[3].rpm)
  assertWithinTick('case 5a', report.span, report.expected, report.line)
})

check('case 5b: release right after a shot then early re-press waits for remaining cooldown', () => {
  const g = new Game(1)
  aimHeadless(g, 3)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  const t0 = rec.times[0]
  release(g)
  stepAndRecord(g, rec) // one idle tick; cooldown still > 0
  assert.equal(g.shots, 1)
  const pressTime = g.time
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 1, 'pressing while the previous cooldown is still running must not fire immediately')
  let guard = 0
  while (g.shots < 2) {
    stepAndRecord(g, rec)
    if (++guard > 20) assert.fail('SMG did not fire after cooldown allowed')
  }
  const next = rec.times[1]
  const interval = 60 / weapons[3].rpm
  console.log(
    `  case 5b: shot t=${t0.toFixed(6)}s earlyPress=+${((pressTime - t0) / DT).toFixed(2)} ticks ` +
      `nextShot=+${((next - t0) / DT).toFixed(2)} ticks (interval ${(interval / DT).toFixed(2)} ticks)`,
  )
  assert.ok(next > pressTime, 'next shot must occur on a later tick, not during the early press')
  assert.ok(
    next - t0 >= interval - EPS,
    `next shot must not fire before the full ${interval.toFixed(6)}s cooldown has elapsed, got ${(next - t0).toFixed(6)}s`,
  )
  assertWithinTick('case 5b next-shot interval', next - t0, interval)
})

// ---------------------------------------------------------------------------
// case 6: empty mag clears overdue
// ---------------------------------------------------------------------------
check('case 6a: 2-round rifle mag with reserve=0 stops at 2 shots during ~2.5s held trigger', () => {
  const g = new Game(1)
  aimHeadless(g, 2)
  g.guns.ammo[2] = 2
  g.guns.reserve[2] = 0
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.guns.ammo[2] > 0) {
    stepAndRecord(g, rec)
    if (++guard > 100) assert.fail('2-round rifle magazine did not empty')
  }
  assert.equal(g.shots, 2, 'exactly 2 rounds must fire from a 2-round magazine')
  assert.equal(rec.times.length, 2)
  const spacingReport = spanReport('case 6a rifle 2-round spacing', rec.times, 1, weapons[2].rpm)
  assertWithinTick('case 6a spacing', spacingReport.span, spacingReport.expected, spacingReport.line)
  for (let i = 0; i < 120; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 2, 'no shots may fire after a reserve-0 empty magazine while the trigger stays held')
  assert.equal(rec.times.length, 2)
  assert.equal(g.guns.ammo[2], 0)
  assert.ok(g.cues.includes('empty'), 'empty trigger must cue empty')
  console.log(`  case 6a: after 120 held ticks shots=${g.shots} ammo=${g.guns.ammo[2]} emptyCues=${g.cues.filter(c => c === 'empty').length}`)
})

check('case 6b: empty trigger with reserve sets 0.28s cooldown, starts reload, no burst after reload', () => {
  const g = new Game(1)
  aimHeadless(g, 2)
  g.guns.ammo[2] = 2
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.guns.reload === 0) {
    stepAndRecord(g, rec)
    if (++guard > 120) assert.fail('reload did not start after empty trigger')
  }
  assert.equal(g.shots, 2, 'empty trigger must not fire a shot')
  assert.ok(g.guns.reload > 0, 'empty trigger must start reload when reserve is available')
  assert.ok(
    Math.abs(g.guns.cooldown - 0.28) <= EPS,
    `empty-trigger cooldown must be 0.28s, got ${g.guns.cooldown}`,
  )
  assert.ok(g.cues.includes('empty'), 'empty trigger must cue empty')
  assert.ok(g.cues.includes('reload'), 'empty trigger must cue reload with reserve available')
  const reloadStart = g.time
  let reloadEndTime = null
  guard = 0
  while (g.guns.reload > 0) {
    stepAndRecord(g, rec)
    if (g.guns.reload > 0) assert.equal(g.shots, 2, 'no shots may fire during reload')
    else reloadEndTime = g.time
    if (++guard > 400) assert.fail('reload did not complete')
  }
  assert.ok(reloadEndTime !== null, 'reload must complete')
  assert.ok(g.shots <= 3, `reload completion must not produce an instant burst of shots, got ${g.shots}`)
  guard = 0
  while (g.shots < 3) {
    stepAndRecord(g, rec)
    if (++guard > 3) assert.fail('first shot after reload did not arrive within one tick of reload end')
  }
  const firstAfterReload = rec.times[2]
  assert.ok(
    firstAfterReload - reloadEndTime >= -EPS,
    `first post-reload shot must not precede reload end (${firstAfterReload.toFixed(6)}s vs ${reloadEndTime.toFixed(6)}s)`,
  )
  assert.ok(
    firstAfterReload - reloadEndTime <= DT + EPS,
    `first post-reload shot must be within one tick of reload end, got ${((firstAfterReload - reloadEndTime) / DT).toFixed(2)} ticks`,
  )
  console.log(
    `  case 6b: empty trigger at t=${reloadStart.toFixed(6)}s reloadEnd=${reloadEndTime.toFixed(6)}s ` +
      `firstShotAfterReload=+${((firstAfterReload - reloadEndTime) / DT).toFixed(2)} ticks shots=${g.shots} ammo=${g.guns.ammo[2]} reserve=${g.guns.reserve[2]}`,
  )
})

// ---------------------------------------------------------------------------
// case 7: swap clears overdue
// ---------------------------------------------------------------------------
check('case 7: swapping mid-cycle clears rifle overdue; SMG starts at swap end and 10 rounds match 870 rpm', () => {
  const g = new Game(1)
  aimHeadless(g, 2)
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.shots < 4) {
    stepAndRecord(g, rec)
    if (++guard > 100) assert.fail('rifle did not fire 4 shots')
  }
  assert.equal(g.shots, 4)
  const swapStart = g.time
  g.select(3)
  assert.equal(g.guns.slot, 3, 'select(3) must switch to the SMG')
  assert.ok(g.guns.swap > 0, 'select must start a swap delay')
  let swapEndTime = null
  let firstSmgTime = null
  let steps = 0
  while (g.shots < 14) {
    stepAndRecord(g, rec)
    if (g.guns.swap > 0) assert.equal(g.shots, 4, 'no shots may fire before the swap completes')
    else if (swapEndTime === null) swapEndTime = g.time
    if (firstSmgTime === null && g.shots > 4) firstSmgTime = rec.times[4]
    if (++steps > 500) assert.fail('SMG did not fire 10 shots after swap')
  }
  assert.ok(swapEndTime !== null, 'swap must complete')
  assert.ok(firstSmgTime !== null, 'SMG must fire after swap')
  assert.ok(
    firstSmgTime >= swapEndTime - EPS,
    `first SMG shot must not precede swap end (${firstSmgTime.toFixed(6)}s vs ${swapEndTime.toFixed(6)}s)`,
  )
  assert.ok(
    firstSmgTime - swapEndTime <= DT + EPS,
    `first SMG shot must occur within one tick of swap end, got ${((firstSmgTime - swapEndTime) / DT).toFixed(2)} ticks`,
  )
  console.log(
    `  case 7: swapStart=${swapStart.toFixed(6)}s swapEnd=${swapEndTime.toFixed(6)}s ` +
      `firstSmgShot=+${((firstSmgTime - swapEndTime) / DT).toFixed(2)} ticks`,
  )
  const smgTimes = rec.times.slice(4, 14)
  assert.equal(smgTimes.length, 10)
  const report = spanReport('case 7 SMG 10 rounds after swap', smgTimes, 9, weapons[3].rpm)
  assertWithinTick('case 7', report.span, report.expected, report.line)
  assert.equal(g.guns.ammo[3], weapons[3].mag - 10, 'SMG magazines fired must be exactly 10')
})

// ---------------------------------------------------------------------------
// case 8: reload clears overdue
// ---------------------------------------------------------------------------
check('case 8: reload clears overdue; first shot at reload end, 10-round rifle cadence matches 620 rpm, mag refilled', () => {
  const g = new Game(1)
  aimHeadless(g, 2)
  const rec = makeRecorder(g)
  const w = weapons[2]
  const reserveBefore = g.guns.reserve[2]
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.shots < 4) {
    stepAndRecord(g, rec)
    if (++guard > 100) assert.fail('rifle did not fire 4 shots')
  }
  const ammoAfter4 = g.guns.ammo[2]
  assert.equal(ammoAfter4, w.mag - 4)
  g.reload()
  assert.ok(g.guns.reload > 0, 'g.reload() must start a reload')
  assert.ok(
    Math.abs(g.guns.reload - w.reload) <= EPS,
    `reload duration should be ${w.reload}s, got ${g.guns.reload}`,
  )
  assert.ok(g.cues.includes('reload'), 'reload cue must play')
  let reloadEndTime = null
  guard = 0
  while (g.guns.reload > 0) {
    stepAndRecord(g, rec)
    if (g.guns.reload > 0) assert.equal(g.shots, 4, 'no shots may fire during reload')
    else reloadEndTime = g.time
    if (++guard > 400) assert.fail('reload did not complete')
  }
  assert.ok(reloadEndTime !== null, 'reload must complete')
  assert.ok(g.shots >= 4 && g.shots <= 5, `at reload completion at most one shot may fire, got g.shots=${g.shots}`)
  guard = 0
  while (g.shots < 5) {
    stepAndRecord(g, rec)
    if (++guard > 3) assert.fail('first shot after reload did not arrive within one tick of reload end')
  }
  const firstPost = rec.times[4]
  console.log(
    `  case 8: reloadEnd=${reloadEndTime.toFixed(6)}s firstShotAfterReload=+${((firstPost - reloadEndTime) / DT).toFixed(2)} ticks`,
  )
  assert.ok(
    firstPost - reloadEndTime >= -EPS && firstPost - reloadEndTime <= DT + EPS,
    `first shot after reload must be within one tick of reload end, got ${((firstPost - reloadEndTime) / DT).toFixed(2)} ticks`,
  )
  guard = 0
  while (g.shots < 14) {
    stepAndRecord(g, rec)
    if (++guard > 300) assert.fail('rifle did not fire 10 post-reload rounds')
  }
  const postTimes = rec.times.slice(4, 14)
  assert.equal(postTimes.length, 10)
  const report = spanReport('case 8 rifle 10 rounds after reload', postTimes, 9, w.rpm)
  assertWithinTick('case 8', report.span, report.expected, report.line)
  assert.equal(
    g.guns.ammo[2],
    w.mag - 10,
    `ammo after refill and 10 post-reload shots must be ${w.mag - 10}, got ${g.guns.ammo[2]}`,
  )
  assert.equal(
    g.guns.reserve[2],
    reserveBefore - (w.mag - ammoAfter4),
    `reserve must drop by the ${w.mag - ammoAfter4} refilled rounds (${reserveBefore} -> ${g.guns.reserve[2]})`,
  )
})

// ---------------------------------------------------------------------------
// case 9: TR-3 three-round burst cadence, separate recovery, partial final burst
// ---------------------------------------------------------------------------
check('case 9a: TR-3 full-mag click fires 3 rounds at 900 rpm intra-burst cadence', () => {
  const g = new Game(1)
  aimHeadless(g, 6)
  const rec = makeRecorder(g)
  const w = weapons[6]
  const interval = 60 / w.rpm
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 1, 'first TR-3 round must fire immediately on click')
  let guard = 0
  while (g.shots < 3) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('TR-3 burst did not reach 3 rounds')
  }
  assert.equal(g.shots, 3, 'one click must fire exactly one 3-round burst')
  assert.equal(g.guns.ammo[6], w.mag - 3)
  for (let i = 0; i < 3; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 3, 'a 4th round must not fire immediately after the burst')
  const [t1, t2, t3] = rec.times
  const d12 = t2 - t1
  const d23 = t3 - t2
  const span = t3 - t1
  const ticksOf = t => +((t - t1) / DT).toFixed(3)
  console.log(
    `  case 9a TR-3 rounds at ticks ${rec.times.map(ticksOf).join(', ')} (expected ~0,4,8); ` +
      `gaps=${(d12 / DT).toFixed(2)},${(d23 / DT).toFixed(2)} ticks (expected ${(interval / DT).toFixed(2)} each); ` +
      `span=${(span / DT).toFixed(2)} ticks; effective=${((2 / span) * 60).toFixed(1)} rpm`,
  )
  assert.ok(
    Math.abs(d12 - interval) <= TICK_TOL,
    `round 2 gap ${d12.toFixed(6)}s must be within one tick of ${interval.toFixed(6)}s`,
  )
  assert.ok(
    Math.abs(d23 - interval) <= TICK_TOL,
    `round 3 gap ${d23.toFixed(6)}s must be within one tick of ${interval.toFixed(6)}s`,
  )
  assert.ok(
    Math.abs(span - 2 * interval) <= TICK_TOL,
    `intra-burst span ${span.toFixed(6)}s must be within one tick of ${(2 * interval).toFixed(6)}s`,
  )
})

check('case 9b: TR-3 separate recovery rejects early click and accepts post-recovery click', () => {
  const g = new Game(1)
  aimHeadless(g, 6)
  const rec = makeRecorder(g)
  const recovery = (3 * 60) / weapons[6].rpm
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.shots < 3) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('TR-3 burst did not reach 3 rounds')
  }
  release(g)
  const t3 = rec.times[2]
  for (let i = 0; i < 6; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 3)
  const earlyClickTime = g.time
  g.firing = true
  g.fire()
  rec.sync()
  release(g)
  assert.equal(
    g.shots,
    3,
    `early click ~0.1s after the burst must be rejected (shots=${g.shots}, cooldown=${g.guns.cooldown})`,
  )
  guard = 0
  while (g.guns.cooldown > 0 && guard < 40) {
    stepAndRecord(g, rec)
    guard++
  }
  const recoveryEndTime = g.time
  const recoveryDelay = recoveryEndTime - t3
  assert.ok(
    recoveryDelay >= recovery - EPS,
    `burst recovery must not be shorter than ${recovery.toFixed(6)}s, got ${recoveryDelay.toFixed(6)}s`,
  )
  assert.ok(
    recoveryDelay <= recovery + DT + EPS,
    `burst recovery must be within one tick of ${recovery.toFixed(6)}s, got ${recoveryDelay.toFixed(6)}s`,
  )
  const clickTime = g.time
  g.firing = true
  g.fire()
  rec.sync()
  release(g)
  assert.equal(g.shots, 4, 'click at/after recovery must fire the next burst immediately')
  assert.equal(rec.times[3], clickTime, 'post-recovery shot must be timestamped at the click time')
  guard = 0
  while (g.shots < 6) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('second burst did not complete')
  }
  assert.equal(g.shots, 6)
  assert.equal(g.guns.ammo[6], weapons[6].mag - 6)
  console.log(
    `  case 9b: 3rdShot=+${((t3 - rec.times[0]) / DT).toFixed(2)} ticks earlyClick=+${((earlyClickTime - t3) / DT).toFixed(2)} ticks blocked; ` +
      `recoveryEnd=+${(recoveryDelay / DT).toFixed(2)} ticks (expected ${(recovery / DT).toFixed(2)}); postRecoveryClick fires shot4 immediately`,
  )
})

check('case 9c: TR-3 partial final burst with ammo=5 fires 3 + 2 and clears queued', () => {
  const g = new Game(1)
  aimHeadless(g, 6)
  g.guns.ammo[6] = 5
  g.guns.reserve[6] = 0
  const rec = makeRecorder(g)
  const w = weapons[6]
  g.firing = true
  g.fire()
  rec.sync()
  let guard = 0
  while (g.shots < 3) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('first burst did not complete')
  }
  assert.equal(g.guns.queued, 0, 'queued must clear after the first 3-round burst')
  release(g)
  guard = 0
  while (g.guns.cooldown > 0 && guard < 40) {
    stepAndRecord(g, rec)
    guard++
  }
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 4, 'second click must fire immediately after burst recovery')
  guard = 0
  while (g.shots < 5) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('partial second burst did not reach its 2nd round')
  }
  guard = 0
  while (g.guns.queued > 0) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('queued did not clear when the magazine ran out mid-burst')
  }
  assert.equal(g.shots, 5, 'partial final burst must fire exactly 2 rounds (total 5)')
  assert.equal(g.guns.ammo[6], 0)
  assert.equal(g.guns.queued, 0, 'queued must be 0 after the partial burst')
  const partialGap = rec.times[4] - rec.times[3]
  console.log(
    `  case 9c: shots=${g.shots} ammo=${g.guns.ammo[6]} queued=${g.guns.queued} partialGap=${(partialGap / DT).toFixed(2)} ticks (target ${(60 / w.rpm / DT).toFixed(2)})`,
  )
  assert.ok(
    Math.abs(partialGap - 60 / w.rpm) <= TICK_TOL,
    `partial burst round gap ${partialGap.toFixed(6)}s must be within one tick of ${(60 / w.rpm).toFixed(6)}s`,
  )
  for (let i = 0; i < 120; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 5, 'no 3rd round in the partial burst, and no shots on further held ticks')
  assert.equal(g.guns.ammo[6], 0)
})

check('case 9d: TR-3 ammo=2 click fires exactly 2 rounds and clears queued', () => {
  const g = new Game(1)
  aimHeadless(g, 6)
  g.guns.ammo[6] = 2
  g.guns.reserve[6] = 0
  const rec = makeRecorder(g)
  g.firing = true
  g.fire()
  rec.sync()
  assert.equal(g.shots, 1)
  let guard = 0
  while (g.shots < 2) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('second round of 2-round magazine did not fire')
  }
  guard = 0
  while (g.guns.queued > 0) {
    stepAndRecord(g, rec)
    if (++guard > 60) assert.fail('queued did not clear for 2-round magazine')
  }
  assert.equal(g.shots, 2)
  assert.equal(g.guns.ammo[6], 0)
  assert.equal(g.guns.queued, 0)
  for (let i = 0; i < 120; i++) stepAndRecord(g, rec)
  assert.equal(g.shots, 2, 'no third round may fire from a 2-round magazine')
  assert.equal(rec.times.length, 2)
  console.log(`  case 9d: shots=${g.shots} ammo=${g.guns.ammo[6]} queued=${g.guns.queued} after 120 held ticks`)
})

// ---------------------------------------------------------------------------
// case 10: determinism / sanity
// ---------------------------------------------------------------------------
check('case 10a: repeating case 1 for the carbine yields identical shot-time arrays', () => {
  const first = fireHeldMagazine(2)
  const second = fireHeldMagazine(2)
  assert.equal(first.times.length, weapons[2].mag)
  assert.equal(second.times.length, weapons[2].mag)
  assert.deepEqual(first.times, second.times, 'carbine magazine shot times must be deterministic')
  if (case1Times.has(2)) assert.deepEqual(first.times, case1Times.get(2), 'repeat must match case 1 recorded array')
  console.log(
    `  case 10a: deterministic ${first.times.length}-shot array, span=${(first.times.at(-1) - first.times[0]).toFixed(6)}s`,
  )
})

check('case 10b: ammo never negative and g.shots equals total rounds fired', () => {
  const { g, rec, times } = fireHeldMagazine(2)
  assert.ok(
    g.guns.ammo.every(n => n >= 0),
    `ammo array must never go negative: ${JSON.stringify(g.guns.ammo)}`,
  )
  const consumed = weapons[2].mag - g.guns.ammo[2]
  assert.equal(g.shots, consumed, `g.shots (${g.shots}) must equal rounds consumed (${consumed})`)
  assert.equal(times.length, g.shots, `recorded timestamps (${times.length}) must equal g.shots (${g.shots})`)
  assert.equal(rec.times.length, g.shots)
  console.log(`  case 10b: shots=${g.shots} consumed=${consumed} timestamps=${times.length} minAmmo=${Math.min(...g.guns.ammo)}`)
})

const failed = checks.filter(c => !c.ok)
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
if (failed.length) {
  assert.fail(
    `${failed.length} cadence check(s) failed:\n` +
      failed.map(({ name, err }) => `  - ${name}: ${err?.message ?? err}`).join('\n'),
  )
}
