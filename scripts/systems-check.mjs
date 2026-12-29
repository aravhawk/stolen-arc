import assert from 'node:assert/strict'
import { join } from 'node:path'

// A standard mapping fixture in the same disposable browser profile as
// the rest of the qualification. Only the public Gamepad API is stubbed.
export function connectPad() {
  const pad = {
    mapping: 'standard',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })),
  }
  window.testController = pad
  Object.defineProperty(navigator, 'getGamepads', { value: () => [null, pad] })
}
export const pressPad = (page, id) =>
  page.evaluate(async (id) => {
    const button = window.testController.buttons[id]
    button.pressed = true
    button.value = 1
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    button.pressed = false
    button.value = 0
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
  }, id)

export async function preparePad(page) {
  await page.clock.setFixedTime(new Date('2026-12-27T14:00Z'))
  await page.addInitScript(connectPad)
  await page.addInitScript(() => {
    if (!localStorage.getItem('hard-deck:profile')) {
      localStorage.setItem(
        'hard-deck:profile',
        JSON.stringify({
          version: 2,
          levels: [1, 1, 1, 1, 1],
          credits: 170000,
          medals: [{ score: 42400, rank: 4, stars: 2, flare: 6.3 }],
        }),
      )
    }
  })
}
export async function systemsCheck(page, output) {
  page.setDefaultTimeout(4800)
  const stats = () => page.evaluate(() => window.__hardDeckDebug.stats())
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const frames = (count = 3) =>
    page.evaluate(async (n) => {
      while (n-- > 0) await new Promise(requestAnimationFrame)
    }, count)
  const snap = async (name) => {
    await frames()
    await page.screenshot({ path: join(output, 'system-' + name + '.png') })
  }
  const push = (id) => pressPad(page, id)
  const text = (id) => page.locator('#' + id).innerText()
  const shown = (id) => page.locator('#' + id).isVisible()
  const report = await stats()
  const duplicates = await page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]'), (el) => el.id)
    return ids.filter((id, i) => i !== ids.indexOf(id))
  })
  assert.deepEqual(duplicates, [], 'Each control must have a unique id')
  await snap('pad')
  const title = await page.locator('.brief').evaluate((node) => ({
    background: getComputedStyle(node).backgroundImage,
    anchor: node.querySelector('#best').offsetParent === node,
  }))
  assert.equal(title.background, 'none', 'the title must float over the full-viewport sky')
  assert.ok(title.anchor, 'a saved flight belongs immediately below the launch controls')
  assert.equal(await page.locator('#launch kbd').textContent(), 'A')
  assert.equal(await text('formation-name'), 'Gauntlets first')
  await push(13)
  assert.equal(await text('formation-name'), 'Back plate first')
  await push(12)
  assert.equal(await text('formation-name'), 'Gauntlets first')
  await page.keyboard.press('Shift+f')
  assert.equal(await text('formation-name'), 'Boots first')
  await snap('order')
  await page.locator('#formation').click()
  assert.equal(await text('formation-name'), 'Gauntlets first')
  await push(1)
  assert.ok((await flight()).mission.drill)
  await snap('practice')
  const inside = async () => (await stats()).helmet
  const initialView = await inside()
  const viewSwitch = page.locator('#helmet-view')
  await page.keyboard.press('z')
  await frames()
  assert.equal(await inside(), !initialView)
  await push(9)
  const hold = (await flight()).ticks
  await push(11)
  assert.equal(await inside(), initialView)
  assert.equal(await viewSwitch.getAttribute('aria-pressed'), String(initialView))
  assert.equal((await flight()).ticks, hold)
  await push(9)
  const approachTicks = (await flight()).ticks
  await push(8)
  const drill = await flight()
  assert.ok(drill.mission.drill && drill.ticks < approachTicks)
  await push(9)
  await push(8)
  assert.ok(await shown('menu'))
  await push(3)
  assert.ok(await shown('route'))
  await push(13)
  await push(0)
  assert.equal(await text('mission-name'), 'Orbital Re-Entry Suit-Up')
  await push(3)
  await push(12)
  await push(0)
  await push(15)
  await push(0)
  assert.equal((await flight()).drop, 3000)
  await push(9)
  assert.ok(await shown('pause'))
  const frozen = (await flight()).ticks
  await push(5)
  assert.equal(await page.locator('[data-guide="fall"]').getAttribute('aria-pressed'), 'true')
  await push(4)
  await push(3)
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'true')
  await push(14)
  assert.equal(await page.locator('#volume').inputValue(), '55')
  await push(2)
  assert.equal(await page.locator('#ghost').getAttribute('aria-pressed'), 'false')
  await page.keyboard.press('o')
  assert.equal(await page.locator('#ghost').getAttribute('aria-pressed'), 'true')
  const auto = page.locator('#quality option').first()
  const match = /^Auto \((Ultra|High|Balanced)\)$/.exec(await auto.innerText())
  assert.ok(match, 'Auto must show the detected graphics tier')
  const detected = match[1]
  for (const name of ['Ultra', 'High', 'Balanced', 'Auto']) {
    const label = await auto.innerText()
    assert.equal(label, 'Auto (' + detected + ')')
    assert.doesNotMatch(label, /[\u00b7\u2022\u2219\u22c5]/u)
    await page.locator('#quality').selectOption({ label: name === 'Auto' ? label : name })
    await frames()
    const current = await stats()
    assert.equal(current.tier, name === 'Auto' ? detected : name)
    if (current.tier === 'Balanced') {
      assert.equal(current.samples, 0)
      assert.equal(current.edgeFilter, true)
    } else if (current.samples > 0) assert.equal(current.edgeFilter, false)
  }
  await snap('settings')
  assert.equal((await flight()).ticks, frozen)
  async function lose(paused) {
    const start = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const c = document.querySelector('#world')
          const ext = c.getContext('webgl2').getExtension('WEBGL_lose_context')
          if (!ext) throw Error('Missing loss extension')
          window.restoreWorld = () => ext.restoreContext()
          c.addEventListener('webglcontextlost', () => resolve(performance.now()), { once: true })
          ext.loseContext()
        }),
    )
    assert.ok(await shown('recovery'))
    const held = await text('held')
    assert.match(held, /Flight held at \d+:\d{2}\.\d{2}.*m/)
    assert.doesNotMatch(held, /[\u00b7\u2022\u2219\u22c5]/u)
    if (process.env.RECOVERY_SHOTS) await snap(paused ? 'recovery-paused' : 'recovery-active')
    const tick = (await flight()).ticks
    await frames(8)
    assert.equal((await flight()).ticks, tick)
    await page.evaluate(() => window.restoreWorld())
    await page.waitForFunction(() => !document.querySelector('#recovery').open)
    const elapsed = (await page.evaluate(() => performance.now())) - start
    await frames(6)
    const end = (await flight()).ticks
    assert.equal(await shown('pause'), paused)
    assert.ok(paused ? end === tick : end > tick)
    const error = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
    assert.equal(error, 0)
    return { suspendedAt: tick, resumedAt: end, roundTripMs: +elapsed.toFixed(1), glError: error }
  }
  report.pausedRestore = await lose(true)
  await push(0)
  report.activeRestore = await lose(false)
  await snap('restored')
  await push(9)
  await push(8)
  assert.ok(await shown('menu'))
  await push(4)
  assert.ok(await shown('lab'))
  await snap('lab')
  for (let mark = 2; mark <= 5; mark++) {
    for (let i = 0; i < 5; i++) {
      await push(0)
      await push(13)
    }
    assert.equal((await flight()).run.suit.mark, mark)
    await snap('mark-' + mark)
  }
  await push(2)
  await frames(36)
  await snap('detail')
  const view = () => page.evaluate(() => window.__hardDeckDebug.inspection())
  assert.equal((await view()).zoom, 1)
  const travel = () => page.evaluate(() => window.__hardDeckDebug.stats().railTravel)
  await push(3)
  assert.ok((await view()).deploy)
  await frames(28)
  assert.ok((await travel()) > 0.99)
  await snap('extended')
  await page.keyboard.press('b')
  assert.equal((await view()).deploy, false)
  await frames(28)
  assert.ok((await travel()) < 0.01)
  const release = () => page.evaluate(() => window.__hardDeckDebug.stats().release)
  await push(11)
  assert.equal((await view()).unsealed, true)
  await frames(26)
  assert.equal(await release(), 1)
  await snap('visor')
  await page.keyboard.press('v')
  assert.equal((await view()).unsealed, false)
  await frames(22)
  assert.equal(await release(), 0)
  await page.evaluate(() => (window.testController.axes[1] = 1))
  await page.waitForFunction(() => window.__hardDeckDebug.inspection().scan === 1)
  await page.evaluate(() => (window.testController.axes[1] = 0))
  await frames(26)
  await snap('boots')
  await page.keyboard.press('ArrowUp')
  assert.equal((await view()).scan, 0.8)
  const canvas = await page.locator('#rotate').boundingBox()
  const x = canvas.x + 0.5 * canvas.width,
    y = canvas.y + 0.5 * canvas.height
  const angle = (await view()).angle
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 96, y + 104, { steps: 6 })
  await page.mouse.up()
  assert.ok((await view()).angle > angle + 0.8)
  assert.ok((await view()).scan < 0.7)
  await page.locator('#inspect').click()
  assert.equal((await view()).scan, 0)
  assert.equal((await view()).zoom, 0)
  await page.locator('#back').click()
  assert.ok((await shown('launch')) && !(await shown('lab')))
  await page.locator('[data-mode=lab]').click()
  await push(14)
  assert.ok((await text('finish')).includes('PREVIEW'))
  await push(4)
  await push(0)
  const day = await flight()
  assert.equal(day.run.mode, 'daily')
  assert.equal(day.run.suit.mark, 1)
  assert.ok(day.run.seed)
  await push(8)
  assert.deepEqual((await flight()).run, day.run)
  await push(9)
  await push(8)
  await push(4)
  await push(0)
  assert.equal((await flight()).run.mode, 'endless')
  assert.equal((await flight()).run.suit.mark, 5)
  await push(9)
  await push(8)
  await push(4)
  await push(2)
  const quick = await flight()
  assert.ok(quick.mission.quick)
  assert.equal(quick.mission.ram, 0)
  await push(11)
  assert.equal(await inside(), initialView, 'Parry must leave the camera alone')
  await page.keyboard.press('z')
  await frames()
  assert.equal(await inside(), !initialView)
  await push(8)
  assert.ok((await flight()).mission.quick)
  assert.equal(await inside(), !initialView, 'Retry preserves the flight view')
  await page.evaluate(() => {
    window.testController.connected = false
  })
  await frames()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#launch kbd').textContent(), 'Enter')
  await page.keyboard.press('1')
  await page.keyboard.press('Enter')
  assert.equal(await inside(), false, 'Freefall shows the suit before the tactical handoff')
  await frames(1)
  assert.equal(await inside(), false, 'Freefall must still be outside the helmet after presentation')
  await page.mouse.move(400, 320)
  await page.mouse.down()
  await page.mouse.move(470, 261, { steps: 4 })
  await frames(14)
  assert.ok((await flight()).vx > 3 && (await flight()).vz > 3)
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await page.reload()
  await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0)
  assert.equal((await flight()).run.suit.mark, 5)
  assert.equal(await viewSwitch.getAttribute('aria-pressed'), String(!initialView))
  assert.equal(await inside(), false)
  assert.equal(await page.locator('#volume').inputValue(), '55')
  // Moving from a pointer-selected mode to Enter must launch that
  // mode. Date rollover updates an idle menu but never a flight in progress.
  await page.locator('[data-mode=daily]').click()
  assert.match(await text('caption'), /2026-12-27/)
  const firstSeed = (await flight()).run.seed
  await page.clock.setFixedTime(new Date('2026-12-28T00:00Z'))
  await frames()
  assert.match(await text('caption'), /2026-12-28/)
  const nextSeed = (await flight()).run.seed
  assert.notEqual(firstSeed, nextSeed)
  await page.keyboard.press('Enter')
  await frames(6)
  assert.ok(!(await shown('menu')) && (await flight()).ticks > 0)
  await page.clock.setFixedTime(new Date('2026-12-29T00:00Z'))
  await frames()
  assert.equal((await flight()).run.seed, nextSeed)
  await page.keyboard.press('Escape')
  assert.match(await text('caption'), /2026-12-29/)
  await page.locator('[data-mode=endless]').click()
  await page.keyboard.press('Enter')
  await frames(5)
  assert.ok((await flight()).mission && !(await shown('menu')))
  assert.equal(await inside(), !initialView, 'Reload preserves the flight view')
  await page.keyboard.press('z')
  await frames()
  assert.equal(await inside(), initialView)
  report.mark = 5
  report.dailySeed = day.run.seed
  report.glError = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
  assert.equal(report.glError, 0)
  // An interrupted decode of the supplemental sky image must not
  // block the procedural sky, the title or a subsequent launch.
  let seen = 0
  await page.route('**/citrus-orchard-road-*.webp', async (route) => {
    seen++
    await route.fulfill({ contentType: 'image/webp', body: Buffer.from([82, 73, 70, 70]) })
  })
  await page.reload()
  await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0)
  assert.equal(seen, 1, 'preload and renderer must share one image fetch')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks > 4)
  await snap('fallback')
  report.fallbackTicks = (await flight()).ticks
  assert.equal(await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError()), 0)
  return report
}

// Simulate a restricted set of extensions on the same physical device.
// The renderer, framebuffer resolves and context restoration remain real.
export function limitFormats() {
  const profile = sessionStorage.getItem('film-profile') || 'half'
  const api = WebGL2RenderingContext.prototype
  const query = api.getInternalformatParameter
  api.getInternalformatParameter = function (target, format, parameter) {
    if (format === this.R11F_G11F_B10F && parameter === this.SAMPLES) return new Int32Array([2])
    return query.call(this, target, format, parameter)
  }
  if (profile === 'ldr') {
    const extension = api.getExtension
    api.getExtension = function (name) {
      if (/^EXT_color_buffer_(half_)?float$/.test(name)) return null
      return extension.call(this, name)
    }
  }
}
export async function formatsCheck(page, output) {
  const reports = []
  for (const format of ['RGBA16F', 'RGBA8']) {
    if (reports.length) {
      await page.evaluate(() => sessionStorage.setItem('film-profile', 'ldr'))
      await page.reload()
      await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0)
    }
    await page.keyboard.press('t')
    await page.keyboard.down('k')
    await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks > 75)
    await page.keyboard.up('k')
    await page.screenshot({ path: join(output, 'fallback-' + format + '.png') })
    const stats = await page.evaluate(() => ({
      ...window.__hardDeckDebug.stats(),
      glError: document.querySelector('#world').getContext('webgl2').getError(),
    }))
    assert.equal(stats.format, format)
    assert.equal(stats.glError, 0)
    assert.ok(stats.presented > 20)
    reports.push(stats)
  }
  return reports
}
