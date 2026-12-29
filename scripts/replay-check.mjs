import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { measure } from './layout-check.mjs'
import { connectPad, pressPad } from './systems-check.mjs'

export async function replayCheck(page, output, snapshots, final) {
  const saved = () => page.evaluate(() => ({ ...localStorage }))
  const before = await saved()
  const replay = () => page.evaluate(() => window.__hardDeckDebug.replay())
  const shot = (name) => page.screenshot({ path: join(output, 'replay-' + name + '.png') })
  const reaches = (tick) =>
    page.waitForFunction(
      (tick) => {
        const view = window.__hardDeckDebug.replay()
        return view && view.flight.ticks === tick && !view.playing
      },
      tick,
      { timeout: 2200 },
    )
  const durations = []
  async function seek(tick) {
    const latency = await page.evaluate(async (tick) => {
      const slider = document.querySelector('#seek')
      const now = performance.now()
      slider.value = String(tick)
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise(requestAnimationFrame)
      return performance.now() - now
    }, tick)
    await reaches(tick)
    durations.push(latency)
  }
  await page.keyboard.press('w')
  await page.waitForFunction(() => window.__hardDeckDebug.replay()?.flight.ticks > 16)
  await page.keyboard.press('Space')
  const { moments, playing } = await replay()
  assert.equal(playing, false)
  assert.ok(moments.length >= 15)
  const gunship = moments.find((m) => m.name === 'Gunship')
  assert.ok(gunship && gunship.tick < moments.find((m) => m.name === 'Return').tick)
  const scrub = await page.evaluate(async () => {
    const slider = document.querySelector('#seek')
    const frames = [],
      costs = []
    const next = () => new Promise(requestAnimationFrame)
    let last = await next()
    if (window.frameProfile) {
      window.qualification.phase = 'scrub'
      window.qualification.current = true
    }
    for (let i = 1; i <= 240; i++) {
      slider.value = String(Math.round(Number(slider.max) * (1 - Math.abs(i / 120 - 1))))
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      const stamp = await next()
      frames.push(stamp - last)
      costs.push(performance.now() - stamp)
      last = stamp
    }
    window.qualification.current = false
    const q = (a, p) => +a.sort((a, b) => a - b)[Math.ceil(a.length * p) - 1].toFixed(2)
    return {
      frames: frames.length,
      fps: +((frames.length * 1000) / frames.reduce((a, b) => a + b, 0)).toFixed(2),
      p95: q(frames, 0.95),
      peak: q(frames, 1),
      late: frames.filter((d) => d > 20).length,
      callbackP95: q(costs, 0.95),
      callbackPeak: q(costs, 1),
    }
  })
  if (process.env.PROFILE) {
    const samples = await page.evaluate(() =>
      window.frameProfile.splice(0).filter((s) => s.phase === 'scrub'),
    )
    assert.ok(samples.length >= 235, 'missing seek render samples')
    assert.equal(
      samples.reduce((links, s) => links + s.links, 0),
      0,
      'replay must reuse preflight shaders',
    )
    await writeFile(join(output, 'scrub.json'), JSON.stringify(samples) + '\n')
    for (const k of ['cpu', 'gpu', 'delay']) {
      const values = samples
        .map((s) => s[k])
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
      if (values.length)
        scrub[k] = {
          count: values.length,
          median: values[Math.floor(values.length * 0.5)],
          p95: values[Math.floor(values.length * 0.95)],
          peak: values.at(-1),
        }
    }
    console.log('Seek costs', JSON.stringify(scrub))
  }
  await page.keyboard.press('Home')
  await reaches(0)
  await page.keyboard.press('BracketRight')
  await reaches(moments[0].tick)
  await shot('transport')
  const trace = page.locator('#height-line')
  const scale = async () => {
    const { flight } = await replay()
    assert.equal(
      await page.locator('#plot-height').innerText(),
      Math.round(flight.h).toLocaleString('en-US') + ' m',
    )
    assert.match(await page.locator('#plot-speed').innerText(), /^[−+]?\d+\.\d m\/s$/)
    assert.deepEqual((await page.evaluate(measure, '#replay .record-bar, .play-measure')).faults, [])
    const d = await trace.getAttribute('d')
    assert.ok(/^M0\.00 /.test(d) && d.includes('L1000.00 ') && !d.includes('NaN'))
    const buttons = await page.locator('#marks-track button').evaluateAll((list) =>
      list.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return (
          x >= 0 &&
          y >= 0 &&
          x + width <= innerWidth &&
          y + height <= innerHeight &&
          document.elementFromPoint(x + width / 2, y + height / 2) === el
        )
      }),
    )
    assert.ok(buttons.every(Boolean), 'Every event must have its own visible hit area')
  }
  await scale()
  assert.equal(await page.locator('#marks-track [aria-current]').getAttribute('aria-label'), moments[0].name)
  if (process.env.LAYOUT_SHOTS) {
    const original = page.viewportSize()
    for (const [width, height] of [
      [800, 450],
      [1024, 768],
      [1366, 768],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await scale()
      await shot('transport-' + width)
    }
    await page.setViewportSize(original)
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  await page.keyboard.press('Period')
  await reaches(moments[0].tick + 1)
  await page.keyboard.press('Comma')
  await reaches(moments[0].tick)
  await page.keyboard.press('s')
  await page.keyboard.press('Space')
  await page.waitForFunction(
    (tick) => window.__hardDeckDebug.replay()?.flight.ticks >= tick + 8,
    moments[0].tick,
  )
  await page.keyboard.press('Space')
  assert.equal((await replay()).speed, 0.5)
  await page.keyboard.press('v')
  assert.ok(await page.locator('#seek').isHidden())
  await page.keyboard.press('End')
  await reaches(final.ticks)
  assert.deepEqual((await replay()).flight, final)
  await shot('touchdown')
  for (const state of snapshots.slice().reverse()) {
    await seek(state.ticks)
    assert.deepEqual((await replay()).flight, state)
  }
  for (const m of moments) {
    await seek(m.tick)
    const name = m.name.toLowerCase().replaceAll(' ', '-')
    await shot(name)
  }
  const helmet = final.parts[4].coupling
  if (process.env.GRIPS) {
    const samples = []
    for (const { name, tick } of moments.filter((m) => m.name.startsWith('Rescue '))) {
      for (const dt of [-48, -24, -12, -5, 0, 4, 8, 13, 17, 21, 24, 30, 37, 44, 53, 64, 76]) {
        await seek(tick + dt)
        const { flight } = await replay()
        samples.push({ name, tick, dt, flight })
        await shot('grip-' + name.slice(7) + '-' + dt)
      }
    }
    assert.equal(samples.length, final.mission.rescued * 17)
    await writeFile(join(output, 'grips.json'), JSON.stringify(samples))
  }
  if (process.env.CLAMPS) {
    const selection = process.env.CLAMPS.split(',').map(Number)
    for (const { id, coupling: c } of final.parts) {
      if (process.env.CLAMPS !== 'all' && !selection.includes(id)) continue
      for (const percent of [-60, 0, 26, 50, 73, 87, 96, 104, 124, 155, 207]) {
        await seek(c.at + Math.round(c.duration * 1.2 * percent))
        await shot('clamp-' + id + '-' + percent)
      }
    }
  }
  const seated = helmet.at + Math.ceil(helmet.duration * 120) + 8
  await seek(seated)
  const firstPass = await shot('seal')
  await seek(gunship.tick)
  await seek(seated)
  const repeat = firstPass.equals(await shot('seal-repeat'))
  console.log('Identical seal on rewind', repeat)
  assert.ok(repeat, 'The same seated tick must produce the same frame after seeking away and back')
  const sealed = (await replay()).flight
  const shotAfter = async (action, name) => {
    const before = await page.evaluate(() => window.__hardDeckDebug.stats().presented)
    await action()
    await page.waitForFunction((before) => window.__hardDeckDebug.stats().presented > before, before)
    return shot(name)
  }
  const closeUp = await shotAfter(() => page.keyboard.press('c'), 'mounted-seal')
  assert.ok((await replay()).mounted && !firstPass.equals(closeUp))
  for (const m of moments) {
    if (m.part === undefined && !process.env.MOUNT_SHOTS) continue
    await seek(m.tick)
    await shot('mounted-' + m.name.toLowerCase().replaceAll(' ', '-'))
    if (process.env.MOUNT_SHOTS && (m.name.startsWith('Rescue ') || m.name === 'Burn')) {
      const name = m.name.toLowerCase().replaceAll(' ', '-')
      await shotAfter(async () => {
        for (let n = 0; n < 14; n++) await page.keyboard.press('Equal')
        await page.evaluate(() => new Promise(requestAnimationFrame))
      }, 'detail-' + name)
      await page.keyboard.press('c')
      await page.keyboard.press('c')
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await reaches(m.tick)
    }
    if (process.env.MOUNT_SHOTS && m.part !== undefined) {
      const c = final.parts[m.part].coupling
      for (const percent of [0, 38, 72, 86, 102, 136, 204]) {
        await seek(c.at + Math.round(c.duration * 1.2 * percent))
        await shot('bearing-' + m.part + '-' + percent)
      }
    }
  }
  await seek(final.ticks)
  await shot('mounted-recovery')
  await seek(seated)
  assert.ok(closeUp.equals(await shot('mounted-repeat')), 'Mounted lens must rewind to the same pixel')
  const { width, height } = page.viewportSize()
  const dragged = await shotAfter(async () => {
    await page.mouse.move(width * 0.42, height * 0.55)
    await page.mouse.down()
    await page.mouse.move(width * 0.56, height * 0.48, { steps: 5 })
    await page.mouse.up()
  }, 'mounted-orbit')
  assert.ok(!closeUp.equals(dragged))
  assert.ok(await page.locator('#seek').isHidden())
  const zoomed = await shotAfter(() => page.mouse.wheel(0, -175), 'mounted-zoom')
  assert.ok(!zoomed.equals(dragged))
  assert.deepEqual((await replay()).flight, sealed)
  const restored = await shotAfter(() => page.keyboard.press('c'), 'mounted-off')
  assert.equal((await replay()).mounted, false)
  assert.ok(firstPass.equals(restored), 'Closing the suit camera must restore the original flight camera')
  // The observer can use the pilot's optics without changing this flight
  // or the view saved for the next one.
  const inside = () => page.evaluate(() => window.__hardDeckDebug.stats().helmet)
  await seek(gunship.tick)
  const initialView = await inside()
  const pursuit = await shot('pursuit')
  const alternate = await shotAfter(() => page.keyboard.press('z'), 'alternate')
  assert.equal(await inside(), !initialView)
  assert.ok(!alternate.equals(pursuit))
  const helmetFrame = initialView ? pursuit : alternate
  await shotAfter(() => page.keyboard.press('c'), 'mounted-attack')
  assert.equal(await inside(), false)
  assert.ok((await replay()).mounted)
  const returned = await shotAfter(() => page.keyboard.press('z'), 'helmet-attack')
  assert.ok(!(await replay()).mounted && (await inside()))
  assert.ok(returned.equals(helmetFrame), 'The helmet should return to the same eye point')
  await seek(seated)
  assert.equal(await inside(), false)
  await seek(gunship.tick)
  assert.ok(helmetFrame.equals(await shot('helmet-repeat')), 'Helmet optics must rewind to the same pixel')
  const closing = moments.find((m) => m.name === 'Burn')
  assert.ok(closing)
  await seek(closing.tick)
  assert.ok(await inside())
  await shot('helmet-burn')
  await seek(helmet.at + Math.round(helmet.duration * 0.83 * 120))
  await page.keyboard.press('v')
  await scale()
  const download = page.waitForEvent('download')
  await page.locator('#still').click()
  const frame = await download
  assert.match(frame.suggestedFilename(), /hard-deck-frame-\d+\.png/)
  await frame.saveAs(join(output, 'replay-export.png'))
  for (const [index, moment] of moments.entries()) {
    await page.locator('#marks-track button').nth(index).click({ timeout: 1800 })
    await reaches(moment.tick)
  }
  await scale()
  await shot('ignition')
  await page.keyboard.press('Escape')
  assert.ok(await page.locator('#result').isVisible())
  assert.equal(await replay(), undefined)
  // An unavailable clipboard should select the score in place, without
  // covering Retry or routing Escape out of the debrief.
  const action = () => page.locator('#retry').boundingBox()
  const rect = await action()
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw Error('denied')
        },
      },
    }),
  )
  await page.locator('#copy').click()
  await page.locator('#summary').waitFor({ state: 'visible' })
  assert.ok(
    await page
      .locator('#summary')
      .evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length && !!el.value.length),
  )
  assert.deepEqual(await action(), rect)
  await shot('copy')
  await page.keyboard.press('Escape')
  assert.ok(await page.locator('#result').isVisible())
  assert.ok(await page.locator('#summary').isHidden())
  await page.evaluate(() => {
    delete navigator.clipboard
  })
  await page.locator('#watch').click()
  await page.locator('#end-replay').click()
  assert.ok(await page.locator('#result').isVisible())
  assert.equal(await replay(), undefined)
  await page.evaluate(connectPad)
  await pressPad(page, 4)
  assert.equal((await replay()).playing, true)
  assert.equal((await replay()).mounted, false)
  await pressPad(page, 0)
  assert.equal((await replay()).playing, false)
  await pressPad(page, 5)
  await reaches(moments[0].tick)
  await pressPad(page, 3)
  assert.equal((await replay()).speed, 0.5)
  await shot('pad')
  await pressPad(page, 11)
  assert.ok((await replay()).mounted)
  assert.equal(await inside(), false)
  const angle = await shot('pad-lens')
  await page.evaluate(async () => {
    window.testController.axes[2] = -0.94
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame)
    window.testController.axes[2] = 0
  })
  assert.ok(!angle.equals(await shot('pad-turn')))
  await reaches(moments[0].tick)
  await seek(gunship.tick)
  await pressPad(page, 10)
  assert.ok(!(await replay()).mounted && (await inside()))
  await pressPad(page, 10)
  assert.equal(await inside(), false)
  await pressPad(page, 2)
  assert.ok(await page.locator('#seek').isHidden())
  await pressPad(page, 1)
  assert.equal(await replay(), undefined)
  assert.ok(await page.locator('#result').isVisible())
  assert.deepEqual(await page.evaluate(() => window.__hardDeckDebug.flight()), final)
  assert.deepEqual(await saved(), before)
  const ordered = durations.slice().sort((a, b) => a - b)
  const result = {
    scrub,
    repeat,
    pad: true,
    mounted: true,
    snapshots: snapshots.length + 1,
    moments,
    seeks: ordered.length,
    medianMs: +ordered[Math.floor(ordered.length / 2)].toFixed(2),
    p95Ms: +ordered[Math.ceil(ordered.length * 0.95) - 1].toFixed(2),
    peakMs: +ordered.at(-1).toFixed(2),
  }
  console.log('Replay', JSON.stringify(result))
  return result
}
