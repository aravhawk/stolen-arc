// Qualify an unmodified production build, in real time, with a second
// process choosing key, mouse and touch input. No jump cuts, simulation
// writes, clock substitution or in-game player assistance.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from 'vite'
import { qualify } from './qualification.mjs'
import { controlsFor } from './flight-input.mjs'
import { record, inspect } from './trailer.mjs'

export function sample() {
  const s = window.__hardDeckDebug.flight()
  const touch = document.querySelector('#touch-flight')
  const buttons = {}
  for (const b of touch.querySelectorAll('[data-command]')) {
    const rect = b.getBoundingClientRect()
    buttons[b.dataset.command] = [rect.x + rect.width / 2, rect.y + rect.height / 2]
  }
  return {
    s,
    now: performance.now(),
    mode: touch.dataset.phase,
    buttons,
    paused: !!document.querySelector('dialog[open]'),
    film: !document.querySelector('#skip-opening').hidden,
    text: document.querySelector('#lesson-action').textContent,
  }
}
export function measure() {
  const frames = []
  window.chapterStalls = []
  new PerformanceObserver((list) => {
    for (const e of list.getEntries())
      if (e.duration > 60) {
        window.chapterStalls.push({
          at: Math.round(e.startTime),
          ms: Math.round(e.duration),
          heap: performance.memory?.usedJSHeapSize,
        })
      }
  }).observe({ type: 'longtask' })
  const frame = (t) => {
    if (!window.chapterMeasure || window.chapterMeasured) return
    frames.push(t)
    requestAnimationFrame(frame)
  }
  window.chapterMeasure = frames
  window.chapterMeasured = false
  requestAnimationFrame(frame)
}
export function finishMeasurement() {
  window.chapterMeasured = true
}
export function pacing(frames) {
  const delta = frames.slice(1).map((t, i) => t - frames[i])
  const avg = ((frames.length - 1) * 1000) / (frames.at(-1) - frames[0])
  delta.sort((a, b) => a - b)
  const p = (q) => +delta[Math.floor(q * (delta.length - 1))].toFixed(2)
  return {
    frames: frames.length,
    fps: +avg.toFixed(2),
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    worst: p(1),
    over25: delta.filter((t) => t > 25).length,
    over50: delta.filter((t) => t > 50).length,
  }
}

const waits = {
  testBoot: 3.5,
  removePin: 3,
  fitPin: 4,
  testPair: 3,
  inspect: 8,
  takeJoint: 5,
  fitJoint: 3.5,
  clamp: 3.5,
  testDrive: 4,
}
const rests = { burn: 4.2, lead: 7.7, land: 2.1, testDrive: 3.4 }
const route = process.env.ROUTE
const quick = !!process.env.QUICK
const recording = !!process.env.RECORD
const photos = !!process.env.PHOTOS
const stopAt = process.env.STOP_AT
export async function fly(ctx, modules) {
  const { report, page, mobile, viewport, start, output, snap } = ctx
  const choice = route || (mobile ? 'radar' : 'recording')
  const { student, neutral, count, STEP, onBench, stageOf } = modules
  const pilot = await controlsFor(page, mobile, viewport)
  const log = [],
    events = [],
    tries = {}
  Object.assign(report, { choice, events, tries, tester: 'scripted browser input' })
  const shots = new Set()
  const photo = async (name) => {
    if (photos && !shots.has(name)) {
      shots.add(name)
      await snap(name)
    }
  }
  let previous = '',
    lastChange = 0,
    lastAction = 0,
    gesture = '',
    lastLog = -1,
    lastTouch = -1,
    burnPrompt = 0
  let simTime = 0,
    last = 0,
    mistakes = 0
  const act = async () => {
    await page.evaluate(measure)
    const startTime = performance.now()
    await photo('00-title')
    await page.waitForTimeout(quick ? 150 : 2300)
    await pilot.press('#start-training')
    const begin = performance.now()
    if (quick) await pilot.press('#skip-opening')
    let fresh = true
    while (performance.now() - startTime < 740_000) {
      const at = performance.now()
      const view = await page.evaluate(sample)
      const { s } = view,
        l = s.lesson
      const skill = l.skill,
        c = s.chapter,
        m = s.mission
      const stage = stageOf(s),
        state = (l.pause ? 'stop-' : '') + skill
      const sec = s.ticks * STEP
      assert.equal(m?.cues.length ?? 0, 0, 'Live sound queue was not drained')
      if (view.paused) throw Error('Unexpected pause')
      if (view.film) {
        const elapsed = (at - begin) / 1000
        if (elapsed > 2.83) await photo('01-meter')
        if (elapsed > 5.4) await photo('02-missile')
        await page.waitForTimeout(36)
        continue
      }
      if (fresh) {
        fresh = false
        await pilot.resetMouse()
      }
      if (state !== previous) {
        // Reverse and the landing stick are separate bindings. Release
        // the old control before making a new correction after handoff.
        if (skill === 'land' || skill === 'boost' || skill === 'thrust') await pilot.release()
        const moment = {
          time: +((at - startTime) / 1000).toFixed(2),
          sim: +sec.toFixed(2),
          state,
          stage,
          pos: [s.x, s.h, s.z].map(Math.round),
          count: count(s),
          health: c.attack?.health,
        }
        events.push(moment)
        console.log(JSON.stringify(moment))
        if (skill === 'hook') tries.rescue = (tries.rescue || 0) + 1
        lastChange = at
        burnPrompt = 0
        previous = state
        lastAction = 0
      }
      const age = (at - lastChange) / 1000
      if (sec !== simTime) {
        last = at
        simTime = sec
      }
      if (at - last > 12000 && !l.pause && last) throw Error('Frame clock stopped in ' + state)
      if (at - lastLog > 220) {
        lastLog = at
        log.push([
          +sec.toFixed(2),
          state,
          +s.x.toFixed(2),
          +s.h.toFixed(2),
          +s.z.toFixed(2),
          +s.vx.toFixed(2),
          +s.v.toFixed(2),
          +s.vz.toFixed(2),
          m?.axes.forward,
          view.mode,
          view.text,
          gesture,
        ])
      }
      if (s.status !== 'fall') {
        await pilot.release()
        await page.waitForTimeout(1180)
        await photo(s.status + '-' + mistakes)
        if (s.status === 'save') {
          report.landed = true
          report.mark = s.run.suit.mark
          report.rescued = m?.rescued
          report.decision = c.choice
          report.touchdown = m?.touchdown
          await page.waitForTimeout(quick ? 150 : 2850)
          break
        }
        console.error('Attempt failed', state, m?.reason, s.h, s.v, m?.touchdown, m?.ignitionTicks)
        if (++mistakes > 3) throw Error('Too many retries')
        tries[skill] = (tries[skill] || 1) + 1
        await pilot.press('#retry')
        previous = ''
        continue
      }
      if (state === stopAt && age > 0.75) {
        await photo('end-' + state)
        report.at = state
        break
      }
      if (l.pause || onBench(skill)) {
        await pilot.release()
        if (age > 0.35) await photo(state)
        const wait = quick ? 0.92 : l.pause ? rests[l.pause] : waits[skill]
        if (age >= wait && at - lastAction > 800) {
          lastAction = at
          await pilot.press(l.pause ? '#continue-exercise' : '#focus-part')
          if (!mobile && (l.pause === 'lead' || l.pause === 'testDrive' || skill === 'inspect'))
            await pilot.resetMouse()
        }
        await page.waitForTimeout(50)
        continue
      }
      const i = { ...student(s, choice) }
      if (skill === 'burn' || skill === 'land') {
        // Press on the visible amber command, allowing time to read it.
        // Waiting for the last few metres leaves less than one CDP sample.
        if (/^Hold (Burn|Space)/.test(view.text)) burnPrompt ||= at
        else if (!s.thrust) burnPrompt = 0
        i.burn = !!burnPrompt && at - burnPrompt >= 205
      }
      if (!quick) {
        const read =
          skill === 'thrust'
            ? 3.65
            : skill === 'steer'
              ? 1.9
              : skill === 'boost'
                ? 2.3
                : skill === 'hook'
                  ? 5.8
                  : skill === 'aim'
                    ? 4
                    : skill === 'fire'
                      ? 1.47
                      : skill === 'lead'
                        ? 2.47
                        : skill === 'cross'
                          ? 2.1
                          : skill === 'approachPost'
                            ? 1.17
                            : 0
        if (age < read)
          Object.assign(i, { ...neutral, throttle: 0, yaw: 0, pitch: 0, fire: false, boost: false, lift: 0 })
      }
      if (l.confirmed) await pilot.release()
      else await pilot.apply(s, i, view)
      gesture = Object.entries(i)
        .filter(([, v]) => !!v)
        .map(([k, v]) => k + '=' + Number(v).toFixed(2))
        .join(',')
      if (photos) {
        let label = state
        if (skill === 'catch') label += '-' + count(s)
        if (skill === 'bridge')
          label += !c.choiceAt
            ? '-approach'
            : c.deadline
              ? '-fire'
              : m.targets.length
                ? '-markers'
                : '-caption'
        if (skill === 'shoot' || skill === 'evade') label += '-' + c.attack?.mode
        if (skill === 'open') label += '-' + Math.floor(age / 4)
        if (skill === 'return') label += '-' + Math.floor(age / 12)
        if (age > 0.31 && !shots.has(label) && at - lastTouch > 750 && !l.confirmed) {
          lastTouch = at
          await photo(label)
        }
      }
      if (age > 90) throw Error('No progress during ' + state)
      await page.waitForTimeout(Math.max(4, 38 - (performance.now() - at)))
    }
  }
  try {
    await start()
    if (recording) {
      const video = join(output, 'first-run.webm')
      await record(page, video, viewport, () => act().finally(() => page.evaluate(finishMeasurement)))
      report.video = await inspect(video, viewport)
    } else await act()
    if (!stopAt) {
      assert.equal(report.landed, true)
      assert.equal(report.decision, choice)
      assert.equal(report.rescued, 1)
      assert.equal(report.mark, 2)
    }
  } finally {
    if (mobile) report.peakContacts = pilot.peakContacts
    const frames = await page.evaluate(() => window.chapterMeasure).catch(() => [])
    if (frames?.length > 2) report.pacing = pacing(frames)
    console.log('Pacing', JSON.stringify(report.pacing))
    const stalls = await page.evaluate(() => window.chapterStalls).catch(() => [])
    await writeFile(join(output, 'telemetry.json'), JSON.stringify({ frames, stalls, log }))
    if (!report.landed && !report.at) await snap('last').catch(() => {})
    await pilot.close()
  }
}
export async function simulate(operator) {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
  })
  try {
    const load = (m) => server.ssrLoadModule('/src/' + m + '.ts')
    const modules = Object.assign(
      {},
      ...(await Promise.all(
        [
          'sim/flight',
          'sim/jump',
          'sim/__tests__/pilot',
          'content/training',
          'sim/training',
          'sim/guidance',
        ].map(load),
      )),
    )
    return await operator(modules)
  } finally {
    await server.close()
  }
}
if (import.meta.main) {
  const [, , dir, ...screens] = process.argv
  await simulate((modules) =>
    qualify(dir, screens.length ? screens : ['laptop', 'phone'], (ctx) => fly(ctx, modules)),
  )
}
