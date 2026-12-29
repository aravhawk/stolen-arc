// An input-only test operator flies seven genuine close passes. The small
// read-only overlay reports actual trusted key events, not intended actions.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { finishMeasurement, measure, pacing, sample, simulate } from './chapter-qualification.mjs'
import { controlsFor } from './flight-input.mjs'
import { qualify } from './qualification.mjs'
import { inspect, record } from './trailer.mjs'

function steering(s, piece, neutral) {
  const input = { ...neutral }
  const gap = s.h - piece.h
  if (gap <= 3.88) input.x = Math.sign(s.x - piece.x) || 1
  else {
    const distance = piece.x - Math.sign(piece.x) * 0.69 - s.x - s.vx * 0.31
    if (Math.abs(distance) > 0.58) input.x = Math.sign(distance)
    if (gap > 56 || s.lesson?.skill === 'dive') input.pose = 1
    if (s.lesson?.skill === 'slow') input.pose = -1
  }
  return input
}

function observer() {
  const evidence = document.createElement('pre')
  evidence.style.cssText =
    'position:fixed;bottom:5%;right:4.5%;background:#05141cec;color:#fff;' +
    'font:600 16px/1.6 "IBM Plex Mono",monospace;border-left:3px solid #ffbb6d;' +
    'border-radius:6px;margin:0;padding:16px 22px;z-index:100;pointer-events:none;white-space:pre'
  document.body.append(evidence)
  const held = new Set()
  const observe = (e) => {
    if (!e.isTrusted) return
    if (e.type === 'keydown') held.add(e.code)
    else held.delete(e.code)
  }
  window.addEventListener('keydown', observe, true)
  window.addEventListener('keyup', observe, true)
  window.passes = []
  const frame = () => {
    const s = window.__hardDeckDebug.flight()
    const x = Number(held.has('KeyD')) - Number(held.has('KeyA'))
    const locked = s.parts.filter((p) => p.locked).length
    const loose = s.parts
      .slice()
      .filter((p) => s.h - p.h >= -11)
      .sort((a, b) => b.h - a.h)
    const p = loose[0]
    const title = 'INPUT TEST     ' + (p ? 8 - loose.length + ' of 7' : '7 of 7')
    let lines = [title]
    if (p) {
      const distance = Math.hypot(s.x - p.x, s.z - p.z, s.h - p.h)
      const away = x * (s.x - p.x) > 0
      // Store a separate observed frame only near each physical crossing.
      if (distance < 12)
        window.passes.push([s.ticks, x, s.x, s.h, s.z, s.vx, s.v, s.vz, s.bank, s.spin, { ...p }])
      lines.push(
        'Range       ' + distance.toFixed(2) + ' m',
        'Key         ' + (x > 0 ? 'D  →' : x < 0 ? 'A  ←' : 'Released'),
        'Steering    ' + (away ? 'Away' : x ? 'Toward' : 'Neutral'),
      )
    }
    lines.push('Caught      ' + locked + ' of 7')
    evidence.textContent = lines.join('\n')
    requestAnimationFrame(frame)
  }
  frame()
}

async function prove(ctx, modules) {
  const { page, viewport, start, report, output } = ctx
  const { relative, names, neutral, count, catchable, firstFlight } = modules
  const pilot = await controlsFor(page, false, viewport)
  const video = join(output, 'steer-away.webm')
  const fly = async () => {
    await page.evaluate(measure)
    await page.waitForTimeout(1650)
    await pilot.press('#start-training')
    await pilot.press('#skip-opening')
    await page.evaluate(observer)
    const launch = performance.now()
    while (performance.now() - launch < 150000) {
      const now = performance.now()
      const { s } = await page.evaluate(sample)
      assert.equal(count(s), 0, 'A part latched during a steer-away pass')
      const piece = s.parts.filter((p) => s.h - p.h >= -11).sort((a, b) => b.h - a.h)[0]
      if (!piece) {
        await pilot.release()
        await page.waitForTimeout(2500)
        break
      }
      await pilot.apply(s, steering(s, piece, neutral))
      await page.waitForTimeout(Math.max(4, 27 - (performance.now() - now)))
    }
  }
  try {
    await start()
    if (process.env.RECORD) {
      await record(page, video, viewport, () => fly().finally(() => page.evaluate(finishMeasurement)))
      report.video = await inspect(video, viewport)
    } else await fly()
    const data = await page.evaluate(() => ({ frames: window.chapterMeasure, passes: window.passes }))
    await writeFile(join(output, 'passes.json'), JSON.stringify(data))
    report.pacing = pacing(data.frames)
    report.operator = 'scripted keyboard'
    report.passes = []
    for (const id of [3, 5, 6, 0, 1, 2, 4]) {
      const state = firstFlight()
      let closest = Infinity,
        eligible = 0,
        from,
        to
      for (const [ticks, key, x, h, z, vx, v, vz, bank, spin, p] of data.passes) {
        if (p.id !== id) continue
        Object.assign(state, { ticks, x, h, z, vx, v, vz, bank, spin })
        const r = relative(state, p)
        if (key * r.x >= 0) continue
        closest = Math.min(closest, r.distance)
        if (!catchable(state, p, neutral)) continue
        from ??= ticks
        to = ticks
        assert.equal(catchable(state, p, { ...neutral, x: key }), false)
        eligible++
      }
      report.passes.push({ part: names[id], closest, eligible, from, to })
      console.log(names[id], closest, 'm', eligible, 'sampled opportunities vetoed')
    }
    assert(report.passes.every((p) => p.closest < 5 && p.eligible >= 1))
    assert(report.passes.some((p) => p.closest < 3))
    assert.equal(count((await page.evaluate(sample)).s), 0)
  } finally {
    await pilot.close()
  }
}

await simulate((modules) => qualify(process.argv[2], ['laptop'], (ctx) => prove(ctx, modules)))
