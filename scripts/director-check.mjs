import assert from 'node:assert/strict'
import { join } from 'node:path'
import { startSampling, stopSampling, seatTick } from './profile.mjs'

// Fly by the painted key legends alone. The observer can read simulation
// state to stop the test and score the result, never to choose a key.
export async function directorCheck(page, output) {
  const report = await page.evaluate(() => {
    const ctx = document.querySelector('#tactical').getContext('2d')
    const { clearRect, fillText } = ctx
    ctx.clearRect = function (...args) {
      window.keyLegend = ''
      return clearRect.apply(this, args)
    }
    ctx.fillText = function (text, x, y, ...args) {
      const { d, f } = this.getTransform()
      if (y * d + f > this.canvas.height * 0.75) {
        if (/^[ADWS↑↓]$/.test(text)) window.keyLegend = text
        if (text === 'Release to coast') window.keyLegend = 'release'
      }
      return fillText.call(this, text, x, y, ...args)
    }
    return window.__hardDeckDebug.stats()
  })
  const formation = Number(process.env.FORMATION ?? 0)
  assert.ok(Number.isInteger(formation) && formation >= 0 && formation < 5)
  for (let i = 0; i < formation; i++) await page.keyboard.press('f')
  report.plan = await page.locator('#formation-name').innerText()
  await startSampling(page, 'director')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.keyLegend)
  const keys = { A: 'a', D: 'd', '↑': 'ArrowUp', '↓': 'ArrowDown', W: 'w', S: 's' }
  const seen = new Set()
  let held, flight
  report.actions = 0
  const start = performance.now()
  for (let sample = 0; sample < 200; sample++) {
    const when = start + sample * 300
    await page.waitForTimeout(Math.max(0, when - performance.now()))
    const legend = await page.evaluate(() => window.keyLegend)
    flight = await page.evaluate(() => window.__hardDeckDebug.flight())
    if (flight.mission || flight.status !== 'fall') break
    const key = keys[legend]
    if (legend && !seen.has(legend)) {
      seen.add(legend)
      await page.screenshot({ path: join(output, 'cue-' + (key ?? legend) + '.png') })
    }
    await page.waitForTimeout(Math.max(0, when + 150 - performance.now()))
    if (key === held) continue
    if (held) await page.keyboard.up(held)
    if (key) await page.keyboard.down(key)
    held = key
    report.actions++
  }
  if (held) await page.keyboard.up(held)
  const seated = seatTick(flight)
  if (seated !== undefined && flight.ticks < seated) {
    await page.waitForFunction((target) => window.__hardDeckDebug.flight().ticks >= target, seated, {
      timeout: 1000,
    })
    flight = await page.evaluate(() => window.__hardDeckDebug.flight())
  }
  await stopSampling(page, output, report)
  report.seen = [...seen]
  report.probeContact = flight.assembly
  assert.ok(seated !== undefined && seated <= flight.ticks)
  report.assembly = seated * (1 / 120)
  assert.ok(report.probeContact < report.assembly && report.probeContact < 40)
  report.locks = flight.parts.filter((p) => p.locked).length
  assert.equal(report.locks, 7)
  report.order = flight.parts.sort((a, b) => a.coupling.at - b.coupling.at).map((p) => p.id)
  assert.equal(report.order[0], [0, 2, 3, 4, 5][formation])
  assert.equal(flight.mission?.phase, 'combat')
  assert.ok(report.assembly < 40, 'follow the visible prompts through the entire drop')
  for (const key of ['A', 'D', 'W', 'release']) assert.ok(seen.has(key), 'missing cue ' + key)
  return report
}
