import { distribution, startSampling, stopSampling, seatTick } from './profile.mjs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { pressPad } from './systems-check.mjs'
import { replayCheck } from './replay-check.mjs'
import { measure } from './layout-check.mjs'
import { touchPilot } from './touch-check.mjs'

// Exercise the shipping keyboard mapping in real time. The inspection
// handle only returns structured clones. No teleports or writable state.
// Nominal target elevation in metres. Deliberately fly on the chart
// and manual controls, without consulting the game's burn forecast.
const datum = (s) => [14, 268, 48][s.run.site ?? 0]

function commands(s, omit, touch = false) {
  const keys = []
  function steer(x, z, dead, forward, reverse) {
    if (Math.abs(x) > dead) keys.push(x < 0 ? 'a' : 'd')
    if (Math.abs(z) > dead) keys.push(z < 0 ? reverse : forward)
  }
  const m = s.mission
  if (!m) {
    // A seeded daily formation need not put the left gauntlet on top.
    const p = s.parts.filter((a) => !a.locked && a.id !== omit).sort((a, b) => b.h - a.h)[0]
    if (!p) {
      if (omit === undefined) return keys
      const boots = Number(s.parts[5].locked) + Number(s.parts[6].locked)
      // With no core, dive to 115 m/s. At this load the two-second
      // interruption stretches the measured stop to 319.7 m.
      const distance = omit === 3 ? 319.7 : (s.v * s.v - 6 * 6) / (2 * 9.81 * (2 * boots - 1))
      if (s.thrust || s.h < distance + 4.5) {
        if (boots === 1) keys.push(s.parts[5].locked ? 'a' : 'd')
        keys.push('Space')
      } else if (omit === 3 || s.h > 920) keys.push('w')
      return keys
    }
    const gap = s.h - p.h,
      closure = s.v - p.v
    steer(p.x - s.x - s.vx * 0.29, p.z - s.z - s.vz * 0.29, 3.8, 'ArrowUp', 'ArrowDown')
    if (gap > 17 && closure < 18) keys.push('w')
    else if ((gap < 10 && closure > 12) || gap < -2) keys.push('s')
  } else if (m.phase === 'combat') {
    const rescue = m.pod && m.elapsed > 1.5
    keys.push(rescue ? 'g' : 'Tab', 'k')
    const range = (t) => Math.hypot(t.x - s.x, t.h - s.h, t.z - s.z)
    const forward = m.axes.forward
    if (
      !rescue &&
      !m.targets.some((t) => range(t) < 750) &&
      m.targets.some(
        (t) => (t.x - s.x) * forward.x + (t.h - s.h) * forward.h + (t.z - s.z) * forward.z > 0.95 * range(t),
      )
    )
      keys.push('Shift')
    if (m.elapsed % 5 < 1.22) keys.push('p')
    if (m.charge >= 100 && m.targets.some((t) => t.kind === 'core' || t.kind === 'strike')) keys.push('f')
    if (m.targets.some((t) => t.kind === 'seeker' && Math.hypot(t.x - s.x, t.h - s.h, t.z - s.z) < 46))
      keys.push('v')
  } else if (m.phase === 'return') {
    steer(-m.approach.x, -m.approach.z, 1.2, 'w', 's')
    if (s.h > 1000) keys.push('Shift')
  } else {
    steer(-s.x - s.vx / 6, -s.z - s.vz / 6, 1, 'w', 's')
    // A touch chord can take two additional display intervals to
    // release the drag and dispatch the press to the next physics tick.
    const lead = 4.4 + (touch ? s.v / 30 : 0)
    if (s.thrust || s.h - (datum(s) + 1.16) < (s.v * s.v) / (2 * 29.43) + lead) keys.push('Space')
  }
  return keys
}

// Drive a standard-mapped pad through navigator.getGamepads. The left
// stick always steers. The triggers switch from body pitch to weapons.
function setStick({ keys, phase }) {
  const pad = window.testController
  const held = (key) => Number(keys.includes(key))
  pad.axes[0] = held('d') - held('a')
  pad.axes[1] = phase === 'assembly' ? held('ArrowDown') - held('ArrowUp') : held('s') - held('w')
  const buttons = { Space: 0, f: 3, q: 4, e: 5, p: 6, k: 7, Shift: 10, v: 11, g: 12, Tab: 13 }
  if (phase === 'assembly') Object.assign(buttons, { w: 7, s: 6 })
  for (const b of pad.buttons) {
    b.pressed = false
    b.value = 0
  }
  for (const key of keys)
    if (key in buttons) {
      const b = pad.buttons[buttons[key]]
      b.pressed = true
      b.value = 1
    }
}

async function steerKeyboard(page, held, keys) {
  for (const k of held) if (!keys.includes(k)) await page.keyboard.up(k)
  for (const k of keys) if (!held.includes(k)) await page.keyboard.down(k)
  return keys
}

// Steer the opening approach with real controls, then uncouple and
// reverse the horizontal thrust. Never supply positions to the renderer.
export async function steeringCheck(page, output) {
  const report = { changes: [] }
  const next = () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      const app = window.__hardDeckDebug
      return { s: app.flight(), jets: app.stats().palmTrim, valves: app.audio().valves }
    })
  let held = []
  await startSampling(page, 'intercept')
  await page.keyboard.press('Enter')
  let { s } = await next()
  while (
    !s.parts
      .slice(0, 2)
      .every((p) => p.locked && p.coupling && s.ticks - p.coupling.at >= Math.ceil(p.coupling.duration * 120))
  ) {
    assert.ok(s.status === 'fall' && s.ticks < 2400, 'failed to catch both steering modules')
    held = await steerKeyboard(page, held, commands(s))
    ;({ s } = await next())
  }
  await page.evaluate(() => (window.qualification.phase = 'steering'))
  for (const [keys, boost, x, ports] of [
    [['q'], -1, -1, [1, 0]],
    [['e'], 1, 1, [0, 1]],
    [['q', 'e', 'd'], 2, 1, [1, 1]],
    [['q', 'e', 'a'], 2, -1, [1, 1]],
    [[], 0, 0, [0, 0]],
  ]) {
    const start = (await next()).s.ticks
    held = await steerKeyboard(page, held, keys)
    let press, open, photo, valves
    do {
      const observed = await next()
      s = observed.s
      if (s.boost !== boost) continue
      press ??= s.ticks
      const jets = observed.jets
      valves = observed.valves
      // Sample the same rendered frame, including the wrist travel
      // during a direct reversal and the final release.
      assert.deepEqual(
        valves.map((v) => v?.pressure ?? 0),
        jets,
      )
      for (const [i, on] of ports.entries()) if (!on) assert.equal(jets[i], 0)
      if (open === undefined && jets.every((v, i) => Math.abs(v - ports[i]) < 0.02)) {
        open = s.ticks
        if (process.env.PHOTOS && boost)
          photo = page.screenshot({ path: join(output, 'steer-' + keys.join('') + '.png') })
      }
    } while (s.ticks - start < (boost ? 57 : 6) && s.status === 'fall')
    assert.ok(press !== undefined && open !== undefined, 'no matched steering flow on ' + keys.join(' + '))
    await photo
    if (x)
      assert.ok(
        s.vx * x > 28,
        `expected side thrust on ${keys} after ${s.ticks - press} ticks, measured ${s.vx} m/s`,
      )
    if (boost) {
      for (const [i, on] of ports.entries()) {
        const v = valves[i]
        if (on) {
          assert.ok(v.pan * (i ? 1 : -1) > 0.7)
          assert.ok(v.gain > 0.5)
        } else assert.ok(!v || v.gain < 0.01)
      }
    }
    report.changes.push({ keys, start, press, open, vx: s.vx, vz: s.vz, valves })
  }
  await stopSampling(page, output, report)
  await page.keyboard.press('r')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks < 120)
  const stats = await page.evaluate(() => window.__hardDeckDebug.stats())
  assert.deepEqual(stats.palmTrim, [0, 0])
  assert.ok(await page.evaluate(() => window.__hardDeckDebug.audio().valves.every((v) => !v)))
  return { ...report, ...stats }
}

// Hold steering, a mouse brake and the opposing pad trigger through the
// last physical stroke. The same controls become weapons and a roll.
export async function handoffCheck(page, output) {
  await page.mouse.move(620, 420)
  await startSampling(page, 'assembly')
  await page.keyboard.press('Enter')
  const frame = () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      return window.__hardDeckDebug.flight()
    })
  let held = []
  let s = await frame()
  while (!s.mission) {
    assert.ok(s.ticks < 8200 && s.status === 'fall', 'missed the last probe')
    held = await steerKeyboard(page, held, commands(s))
    s = await frame()
  }
  const report = { probe: Math.round(s.assembly * 120), seat: seatTick(s), samples: 0 }
  assert.ok(report.seat > report.probe)
  held = await steerKeyboard(page, held, ['q', 'ArrowLeft'])
  await page.mouse.down({ button: 'right' })
  const pitch = (pressed) =>
    page.evaluate((pressed) => {
      window.qualification.phase = pressed ? 'transfer' : 'engage'
      Object.assign(window.testController.buttons[7], { pressed, value: +pressed })
    }, pressed)
  await pitch(true)
  let capture
  do {
    s = await frame()
    assert.equal(s.status, 'fall')
    if (s.ticks >= report.seat) break
    assert.equal(s.boost, -1)
    assert.equal(s.stick.x, -1)
    assert.equal(s.stick.pose, 0)
    assert.equal(s.mission.elapsed, 0)
    report.samples++
    if (process.env.PHOTOS) capture ??= page.screenshot({ path: join(output, 'final-stroke.png') })
  } while (true)
  assert.ok(report.samples)
  do {
    assert.equal(s.boost, 0)
    assert.equal(s.mission.dodge, 0)
    assert.equal(s.mission.trigger, false)
    assert.equal(s.mission.locks.length, 0)
    s = await frame()
  } while (s.ticks < report.seat + 21)
  await capture
  await steerKeyboard(page, held, [])
  await page.mouse.up({ button: 'right' })
  await pitch(false)
  await frame()
  await page.keyboard.down('q')
  await pitch(true)
  s = await frame()
  assert.equal(s.mission.dodgeSide, -1)
  assert.ok(s.mission.dodge > 0)
  assert.equal(s.mission.trigger, true)
  await stopSampling(page, output, report)
  await page.keyboard.up('q')
  await pitch(false)
  return { ...report, ...(await page.evaluate(() => window.__hardDeckDebug.stats())), roll: s.ticks }
}

// Let the painted prompt, not an internal target or distance test, call
// the strike. Retry with different reaction times on the same approach.
export async function ramCheck(page, output) {
  const report = { passes: [] }
  await page.evaluate(() => {
    const proto = CanvasRenderingContext2D.prototype
    const draw = proto.fillText
    proto.fillText = function (...args) {
      if (this.canvas.id === 'tactical' && args[0] === 'Ram')
        window.gateTick ??= window.__hardDeckDebug.flight().ticks
      return draw.apply(this, args)
    }
  })
  await startSampling(page, 'ram')
  for (const delay of [4, 21, 39]) {
    await page.evaluate(() => (window.gateTick = null))
    await page.keyboard.press(report.passes.length ? 'r' : 't')
    const held = await steerKeyboard(page, [], ['Tab', 'Shift'])
    await page.waitForFunction(
      (lag) => window.gateTick != null && window.__hardDeckDebug.flight().ticks >= window.gateTick + lag,
      delay,
      { timeout: 2500 },
    )
    await page.keyboard.down('c')
    await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.ramAt != null, null, {
      timeout: 900,
    })
    await steerKeyboard(page, [...held, 'c'], [])
    await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.strike, null, { timeout: 1000 })
    const { mission: m } = await page.evaluate(() => window.__hardDeckDebug.flight())
    const gate = await page.evaluate(() => window.gateTick)
    assert.ok(m.quick && m.ramAt >= gate + delay)
    assert.equal(m.strike.debris?.kind, 'drone')
    assert.match(m.notice, /Ram +\d+ m\/s/)
    assert.ok(m.score > 0 && m.strike.tick - m.ramAt <= 39)
    report.passes.push({ gate, input: m.ramAt, contact: m.strike.tick, notice: m.notice })
    await page.waitForFunction(() => !window.__hardDeckDebug.flight().mission.strike)
  }
  await stopSampling(page, output, report)
  Object.assign(report, await page.evaluate(() => window.__hardDeckDebug.stats()))
  assert.equal(report.glError, 0)
  return report
}

// Fly around a single loose module from release. Reaching the water
// with one boot demands a simultaneous bank correction and braking.
export async function escapeCheck(page, output) {
  const omit = process.env.AUX ? 3 : process.env.SINGLE ? 6 : 0
  const route = await page.evaluate(() => window.__hardDeckDebug.stats())
  const photo = (name) => page.screenshot({ path: join(output, 'live-' + name + '.png') })
  let held = []
  const frames = omit === 3 ? [168, 100, 83, 51, 23, 8] : [25, 9, 4]
  await startSampling(page, 'escape')
  await page.keyboard.press('Enter')
  let s
  do {
    s = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      return window.__hardDeckDebug.flight()
    })
    assert.ok(!s.mission && s.ticks < 9000)
    if (s.status !== 'fall') break
    held = await steerKeyboard(page, held, commands(s, omit))
    if (s.thrust && route.ignition === undefined) route.ignition = s.h
    if (s.relighting) route.cutout ??= s.ticks
    else if (route.cutout && s.thrust) route.relight ??= s.ticks
    if (process.env.PHOTOS && route.ignition && s.h < frames[0]) await photo('brake-' + frames.shift())
  } while (true)
  await steerKeyboard(page, held, [])
  await stopSampling(page, output, route)
  assert.equal(s.status, 'save')
  assert.deepEqual(
    s.parts.filter((p) => !p.locked).map((p) => p.id),
    [omit],
  )
  assert.ok(s.h > 0 && s.h < 5)
  assert.ok(Math.abs(s.spin) < 0.001)
  assert.equal(s.v, 6)
  assert.equal(await page.locator('#outcome').innerText(), 'Emergency hover')
  if (omit === 3) assert.ok(Math.abs(route.relight - route.cutout - 240) <= 10)
  const missing = omit === 3 ? 'chest core' : omit ? 'right boot' : 'left gauntlet'
  assert.ok((await page.locator('#flight-note').innerText()).includes(missing))
  const { faults } = await page.evaluate(measure, '#result')
  assert.deepEqual(faults, [])
  const result = await page.evaluate(() => JSON.parse(localStorage.getItem('hard-deck:ghost:4000')))
  assert.equal(result.hover, s.h)
  assert.equal(result.assembly, undefined)
  assert.equal(result.flare, undefined)
  assert.equal(result.score, 600)
  await photo(omit === 3 ? 'aux-cycle' : omit ? 'single-boot' : 'escape')
  return { ...route, clearance: s.h, ticks: s.ticks, omit }
}

async function fly(
  page,
  output,
  { photos = false, expected = 2, seedKey, replay = false, gamepad = false, race = false, stopRecording },
) {
  const debug = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const stats = await page.evaluate(() => window.__hardDeckDebug.stats())
  const touch = process.env.TOUCH_PILOT ? await touchPilot(page) : undefined
  const route = { ...stats, photos, gamepad, touch: !!touch, checkpoints: [], wind: [], errors: [] }
  const seen = new Set()
  const snapshots = []
  let held = []
  const path = (name) => join(output, 'live-' + name + '.png')
  await startSampling(page, 'assembly')
  const begin = performance.now()
  if (gamepad) await pressPad(page, 0)
  else if (touch) await page.locator(race ? '#touch-retry' : '#launch').tap()
  else await page.keyboard.press(race ? 'r' : 'Enter')
  let s = await debug()
  if (gamepad) {
    assert.ok(s.ticks > 0)
    assert.ok(await page.locator('body.pad.play').count())
  }
  while (s.status === 'fall' && performance.now() - begin < 120000) {
    const m = s.mission,
      phase = m?.phase ?? 'assembly'
    // Contact stages the wave before the last clamp seats. Release both pitch
    // triggers through handoff so the first attack is a fresh weapon press.
    const keys = gamepad && phase === 'combat' && m.elapsed === 0 ? [] : commands(s, undefined, !!touch)
    if (phase === 'deck' && keys.includes('Space')) route.burnRequest ??= s.ticks
    if (gamepad && m?.pulseAt !== undefined) route.firstPulse ??= m.pulseAt
    if (gamepad) await page.evaluate(setStick, { keys, phase })
    else if (touch) await touch.steer(phase === 'combat' && !m.elapsed ? undefined : phase, keys)
    else held = await steerKeyboard(page, held, keys)
    const locks = s.parts.filter((a) => a.locked).length
    const item =
      phase === 'assembly'
        ? 'lock-' + locks
        : phase === 'combat'
          ? m.chute && m.chute.age < 0.23
            ? 'grip-' + m.rescued
            : 'wave-' + m.wave
          : phase === 'deck' && s.thrust
            ? s.h < datum(s) + 7
              ? 'touchdown'
              : 'burn'
            : phase
    if (!seen.has(item)) {
      seen.add(item)
      if (replay) snapshots.push(s)
      route.checkpoints.push({ item, tick: s.ticks, h: +s.h.toFixed(1), score: m?.score, armor: m?.armor })
      console.log(item, s.ticks, s.h.toFixed(1), m?.score ?? '')
      if (item.startsWith('grip-')) {
        const announcement = await page.evaluate(() => {
          const region = document.getElementById('aria')
          const mission = window.__hardDeckDebug.flight().mission
          return {
            text: region.textContent,
            mode: region.getAttribute('aria-live'),
            score: mission.notice,
            opacity: getComputedStyle(region).opacity,
          }
        })
        assert.equal(announcement.mode, 'polite')
        assert.equal(announcement.text, 'Pilot secured')
        if (announcement.score.startsWith('Pilot secured ')) assert.equal(announcement.opacity, '0')
      }
      if (photos) await page.screenshot({ path: path(item) })
    }
    // Photograph a mid-stroke clamp and the seated joint on the
    // individual playthrough, without stretching game time.
    if (photos && !seedKey && s.run.theatre === 0) {
      let detail
      for (const p of s.parts) {
        const c = p.coupling
        if (!c) continue
        const age = (s.ticks - c.at) / 120
        if (age < c.duration * 0.88) detail = 'reel-' + p.id
        if (age >= c.duration + 0.041 && age < c.duration + 0.21) detail = 'seat-' + p.id
      }
      if (m?.phase === 'combat' && m.elapsed > 1.09 && m.elapsed < 1.49) detail = 'attack-' + m.wave
      if (detail && !seen.has(detail)) {
        seen.add(detail)
        await page.screenshot({ path: path(detail) })
      }
    }
    const sample = await page.evaluate(
      async ([ticks, phase]) => {
        const debug = window.__hardDeckDebug
        window.qualification.phase = phase
        let s
        const start = performance.now()
        do {
          if (performance.now() - start > 2400) throw Error('Flight clock stalled')
          await new Promise(requestAnimationFrame)
          s = debug.flight()
        } while (s.status === 'fall' && s.ticks < ticks + (phase === 'deck' ? 1 : phase === 'combat' ? 4 : 7))
        return { s, audio: phase === 'assembly' ? debug.audio() : undefined }
      },
      [s.ticks, phase],
    )
    s = sample.s
    // The helmet can seat before the reactor, including on daily drops.
    // Sample the whole descent so the first seal always has an open-air baseline.
    if (sample.audio && !s.mission) route.wind.push({ ...sample.audio, tick: s.ticks })
  }
  await stopSampling(page, output, route)
  if (touch) {
    route.burnContact = await touch.close()
    assert.ok(route.burnContact >= route.burnRequest, 'Burn must come from the touch panel')
  }
  if (gamepad) await page.evaluate(setStick, { keys: [] })
  for (const k of held) await page.keyboard.up(k)
  route.duration = (performance.now() - begin) / 1000
  if (stopRecording) {
    // Keep the touchdown call intact and stop before screenshots, sharing
    // or the retry can get into the uncut gameplay recording.
    await page.waitForTimeout(1900)
    await stopRecording()
  }
  const seated = seatTick(s)
  route.final = {
    status: s.status,
    site: s.run.site ?? 0,
    reason: s.mission?.reason,
    rescued: s.mission?.rescued,
    probeContact: s.assembly,
    assembly: seated === undefined || seated > s.ticks ? undefined : seated * (1 / 120),
    flare: s.mission?.flare,
    ignitionTicks: s.mission?.ignitionTicks,
    ignitionGap: s.mission?.ignitionGap,
    touchdown: s.mission?.touchdown,
    score: s.mission?.score,
  }
  const seat = route.wind.find((a) => a.sealed)
  if (seat) {
    const rms = (start, end) =>
      route.wind
        .filter((a) => a.tick - seat.tick > start && a.tick - seat.tick < end && a.rms > 0)
        .map((a) => a.rms)
    const mean = (a) => a.reduce((v, n) => v + n, 0) / a.length
    const before = rms(-98, -8)
    const after = rms(17, 104)
    assert.ok(before.length && after.length, 'wind meter needs samples on both sides of the helmet seal')
    route.seal = { tick: seat.tick, before: before.length, after: after.length }
    route.windDropDb = +(20 * Math.log10(mean(after) / mean(before))).toFixed(1)
    route.decoded = seat.decoded
  }
  delete route.wind
  if (photos) {
    await page.screenshot({ path: path('contact') })
    await page.waitForTimeout(780)
    const download = page.waitForEvent('download')
    await page.locator('#download').click()
    await (await download).saveAs(path('card'))
  }
  assert.deepEqual((await page.evaluate(measure, '#result')).faults, [])
  await page.screenshot({ path: path('debrief') })
  await writeFile(join(output, 'flight.json'), JSON.stringify(route, null, 2) + '\n')
  console.log(JSON.stringify({ timing: route.timing, final: route.final, windDropDb: route.windDropDb }))
  if (route.profile) {
    assert.equal(route.profile.links, 0, 'flight must reuse preflight shaders')
    assert.equal(route.profile.framebuffers, 0, 'flight must reuse preflight render targets')
  }
  assert.equal(s.status, 'save', s.mission?.reason)
  assert.equal(s.mission.rescued, expected)
  if (gamepad) {
    const firstRescue = route.checkpoints.find((p) => p.item === 'grip-1')
    assert.ok(
      route.firstPulse > seated && route.firstPulse < firstRescue?.tick,
      'controller must fire after the last clamp seats and before the first rescue',
    )
  }
  assert.ok(s.assembly > 0)
  assert.ok(route.windDropDb < -20, 'wind must fall by at least 20 dB')
  assert.equal(route.decoded, 2) // Hardware and turbine. Dialogue is captioned.
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(
    (resource) => /\/voice[^/]*\.mp3/.test(resource.name),
  )), false)
  return { s, route, debug, snapshots, path }
}

// Play the published challenge, not just the short training mission.
// Trace ink throughout combat, including the two live rescue awards.
export async function raceCheck(page, output) {
  const local = () => page.evaluate(() => ({ ...localStorage }))
  const before = await local()
  const target = await page.locator('#target-score').innerText()
  const time = await page.locator('#target-time').innerText()
  await page.screenshot({ path: join(output, 'race-start.png') })
  const { s, route } = await fly(page, output, { race: true, photos: !!process.env.PHOTOS })
  assert.equal(s.run.site, Number(process.env.SITE ?? 0))
  const verdict = await page.locator('#winner').innerText()
  const lines = await page.locator('#retry').evaluate((button) => {
    const label = document.createRange()
    label.selectNodeContents(button.firstChild)
    return label.getClientRects().length
  })
  assert.equal(lines, 1, 'race button label must fit on one line')

  async function finishReplay(key) {
    await page.keyboard.press(key)
    await page.locator('#replay').waitFor()
    await page.keyboard.press('End')
    await page.waitForFunction(() => window.__hardDeckDebug.replay()?.flight.status === 'save')
    const flight = await page.evaluate(() => window.__hardDeckDebug.replay().flight)
    await page.keyboard.press('Escape')
    await page.locator('#result').waitFor()
    return flight
  }

  const reference = await finishReplay('u')
  assert.equal(target, reference.mission.score.toLocaleString('en-US') + ' pts')
  const result = s.mission.score - reference.mission.score || reference.ticks - s.ticks
  assert.equal(verdict, result > 0 ? 'You win' : result < 0 ? 'Ghost wins' : 'Draw')
  assert.deepEqual(await finishReplay('w'), s)
  await page.keyboard.press('r')
  await page.locator('#race-target').waitFor()
  assert.equal(await page.locator('#target-score').innerText(), target)
  assert.equal(await page.locator('#target-time').innerText(), time)
  assert.deepEqual(await local(), before)
  return { ...route, target, time, verdict }
}

export async function flightCheck(page, output, options = {}) {
  const { photos = false, seedKey, replay = false, gamepad = false } = options
  const { s, route, debug, snapshots, path } = await fly(page, output, options)
  const saved = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem('hard-deck:ghost:' + key)),
    seedKey ?? (s.run.site ? s.drop + '-site-' + s.run.site : s.drop),
  )
  if (seedKey) {
    assert.match(await page.locator('#summary').inputValue(), /Local #1 of 1/)
    assert.equal(s.run.suit.mark, 1)
  }
  assert.equal(saved.assembly, route.final.assembly)
  assert.ok(saved.assembly > s.assembly && saved.assembly <= s.assembly + 0.3)
  assert.equal(saved.flare, s.mission.flare)
  assert.equal(saved.score, s.mission.score)
  assert.ok(saved.samples.length > 80)
  assert.ok((await page.locator('#summary').inputValue()).includes(saved.assembly.toFixed(2) + ' s'))
  let link
  if (process.env.SHARE && !seedKey && !gamepad) {
    const origin = new URL(page.url()).origin
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    const start = performance.now()
    await page.locator('#share-ghost').click()
    await page.locator('#share-ghost:has-text("Link copied")').waitFor({ timeout: 4000 })
    link = new URL(await page.evaluate(() => navigator.clipboard.readText()))
    assert.equal(link.origin, origin)
    assert.equal(link.search, '')
    assert.match(link.hash, /^#ghost=[\w-]{1,8192}$/)
    route.shared = { characters: link.href.length, copyMs: +(performance.now() - start).toFixed(1) }
    await writeFile(join(output, 'campaign.hdghost'), Buffer.from(link.hash.slice(7), 'base64url'))
  }
  if (replay) route.replay = await replayCheck(page, output, snapshots, s)
  const retryAt = await page.evaluate(() => {
    const log = (window.retryFrames = [])
    let previous
    const sample = (now) => {
      if (previous) log.push(now - previous)
      previous = now
      if (log.length < 90) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    return performance.now()
  })
  if (gamepad) await pressPad(page, 0)
  else await page.keyboard.press('r')
  await page.waitForFunction(
    () => window.__hardDeckDebug.flight().ticks > 0 && document.querySelector('#result').hidden,
    null,
    { timeout: 1500 },
  )
  route.retryMs = +((await page.evaluate(() => performance.now())) - retryAt).toFixed(1)
  assert.equal((await debug()).mission, undefined)
  await page.waitForFunction(() => window.retryFrames.length === 90, null, { timeout: 5000 })
  route.retryTiming = distribution(await page.evaluate(() => window.retryFrames))
  if (photos) {
    await page.screenshot({ path: path('rematch') })
    if (gamepad) await page.evaluate(setStick, { keys: ['a'] })
    else await page.keyboard.down('a')
    await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks >= 333)
    if (gamepad) await page.evaluate(setStick, { keys: [] })
    else await page.keyboard.up('a')
    await page.screenshot({ path: path('rematch-turn') })
  }
  route.glError = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
  assert.equal(route.glError, 0)
  if (link) {
    // Load the actual shared input stream in a fresh page. The debug
    // switch lets us compare the whole simulated flight at the last tick.
    await page.keyboard.press('Escape')
    const local = () => page.evaluate(() => ({ ...localStorage }))
    const before = await local()
    const start = performance.now()
    link.search = '?debug'
    if (process.env.OPTICS) {
      route.flightOptics = await page.evaluate(() => window.optics)
      assert.equal(route.flightOptics.faults, 0, JSON.stringify(route.flightOptics.examples))
    }
    await page.goto(link.href)
    await page.locator('#race-target').waitFor({ timeout: 9000 })
    assert.equal(
      await page.locator('#target-score').innerText(),
      s.mission.score.toLocaleString('en-US') + ' pts',
    )
    assert.equal((await debug()).status, 'fall')
    await page.locator('#watch-ghost').click()
    await page.locator('#race').waitFor({ timeout: 9000 })
    await page.waitForFunction(() => Number(document.getElementById('seek').value) > 0)
    route.shared.openMs = +(performance.now() - start).toFixed(1)
    await page.keyboard.press('End')
    await page.waitForFunction((t) => window.__hardDeckDebug.replay()?.flight.ticks === t, s.ticks, {
      timeout: 3000,
    })
    const restored = await page.evaluate(() => window.__hardDeckDebug.replay().flight)
    assert.deepEqual(restored, s)
    assert.deepEqual(await local(), before)
    await page.screenshot({ path: path('shared') })
  }
  await writeFile(join(output, 'flight.json'), JSON.stringify(route, null, 2) + '\n')
  return route
}

// Fly two complete three-wave patrols. Then release the controls and
// verify that a loss at sea banks the score and leaves the retry playable.
export async function survivalCheck(page, output) {
  await page.locator('[data-mode=endless]').click()
  const read = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const path = (name) => join(output, 'survival-' + name + '.png')
  await startSampling(page, 'wave-1')
  await page.keyboard.press('Enter')
  let s = await read()
  assert.equal(s.run.mode, 'endless')
  assert.equal(s.run.suit.mark, 1)
  const report = { waves: [] }
  let held = []
  while (s.status === 'fall' && s.ticks < 120 * 180) {
    const m = s.mission
    held = await steerKeyboard(page, held, m.wave <= 6 ? commands(s) : [])
    if (m.wave > report.waves.length) {
      await page.evaluate((wave) => (window.qualification.phase = 'wave-' + wave), m.wave)
      const { wave, completed, hull, armor, rescued, score, notice } = m
      console.log('Patrol', wave, completed, hull, armor, rescued, score, notice)
      const gunship = m.targets.some((t) => t.kind === 'core')
      report.waves.push({ wave, completed, gunship, hull, armor, rescued, score, notice })
      await page.screenshot({ path: path('wave-' + wave) })
    }
    s = await page.evaluate(async (ticks) => {
      const debug = window.__hardDeckDebug
      let s
      do {
        await new Promise(requestAnimationFrame)
        s = debug.flight()
      } while (s.status === 'fall' && s.ticks < ticks + 4)
      return s
    }, s.ticks)
  }
  await steerKeyboard(page, held, [])
  const { completed, score, rescued, reason } = s.mission
  report.final = { completed, score, rescued, reason, status: s.status }
  await stopSampling(page, output, report)
  console.log(report.final, report.timing)
  await writeFile(join(output, 'survival.json'), JSON.stringify(report, null, 2) + '\n')
  assert.equal(s.status, 'impact')
  assert.match(reason, /Armor breached|Carrier lost/)
  const download = page.waitForEvent('download')
  await page.locator('#download').click()
  await (await download).saveAs(path('card'))
  assert.deepEqual((await page.evaluate(measure, '#result')).faults, [])
  await page.screenshot({ path: path('debrief') })
  if (report.profile) assert.equal(report.profile.links, 0, 'all waves must reuse preflight shaders')
  assert.equal(completed, 6, 'two three-wave patrols')
  assert.equal(rescued, 6)
  for (const w of report.waves) {
    assert.equal(w.gunship, w.wave % 3 === 0)
    if (w.wave === 4 || w.wave === 7) assert.match(w.notice, /Repair drop/)
  }
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hard-deck:ghost:endless')))
  assert.equal(saved.score, score)
  assert.ok(saved.samples.length > 100)
  assert.match(await page.locator('#summary').inputValue(), /Wave 7/)
  await page.keyboard.press('r')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission?.wave === 1)
  const next = await read()
  assert.equal(next.run.mode, 'endless')
  assert.equal(next.mission.armor, 100)
  assert.equal(next.mission.hull, 100)
  assert.equal(next.mission.score, 0)
  return report
}

// One browser profile, earned unlocks, no direct state writes. Fit the next
// five upgrades from each first-flight payout before changing theatre.
// Take all checkpoint photos in the visual run. For timing, issue
// screenshot requests only after frame and GPU sampling has stopped.
export async function campaignCheck(page, output, { dailyOnly = false, photos = true } = {}) {
  const runs = []
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const route = async (name, crew, key) => {
    const dir = join(output, name)
    await mkdir(dir, { recursive: true })
    const initial = await flight()
    console.log(name, 'mark', initial.run.suit.mark, initial.drop, 'm')
    const result = await flightCheck(page, dir, { photos, expected: crew, seedKey: key })
    runs.push({
      name,
      mark: initial.run.suit.mark,
      final: result.final,
      timing: result.timing,
      windDropDb: result.windDropDb,
    })
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#menu').isVisible())
    await page.screenshot({ path: join(dir, 'best.png') })
  }
  const crews = [2, 2, 4, 3]
  if (!dailyOnly) {
    for (let theatre = 0; theatre < 4; theatre++) {
      if (theatre) {
        await page.locator('#choose').click()
        await page.locator('#missions button').nth(theatre).click()
      }
      const s = await flight()
      assert.equal(s.run.theatre, theatre)
      assert.equal(s.run.suit.mark, theatre + 1)
      await route('campaign-' + (theatre + 1), crews[theatre])
      await page.locator('[data-mode=lab]').click()
      for (let system = 0; system < 5; system++) await page.locator('#systems button').nth(system).click()
      assert.equal((await flight()).run.suit.mark, theatre + 2)
      await page.locator('[data-mode=campaign]').click()
    }
  }
  await page.locator('[data-mode=daily]').click()
  const day = await flight()
  assert.equal(day.run.mode, 'daily')
  const badge = 'HARD-DECK-' + (await page.locator('#caption').textContent()).slice(-10)
  if (dailyOnly && process.env.DAILY_DATE) assert.equal(badge, 'HARD-DECK-' + process.env.DAILY_DATE)
  await route('daily-seed', crews[day.run.theatre], badge)
  return runs
}
