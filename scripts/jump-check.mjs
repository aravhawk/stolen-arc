import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { measure } from './layout-check.mjs'
import { seatTick, startSampling, stopSampling } from './profile.mjs'

// Observe the real route without sending a launch key. The carrier call
// is the first signal used to initiate a burn. No edits to the live state.
export async function jumpCheck(page, output) {
  const snap = async (name) => {
    if (process.env.PHOTOS) await page.screenshot({ path: join(output, 'jump-' + name + '.png') })
  }
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const touch = process.env.TOUCH === '1'
  const cdp = touch ? await page.context().newCDPSession(page) : undefined
  const start = await page.evaluate(() => performance.now())
  const initial = await flight()
  assert.ok(initial.ticks > 0 && initial.ticks < 120)
  assert.ok(initial.run.firstJump)
  assert.equal(initial.drop, 4000)
  assert.ok(await page.locator('#menu').isHidden())
  assert.ok(await page.locator('#hud').isVisible())
  const report = await page.evaluate(() => window.__hardDeckDebug.stats())
  report.toFlightMs = +start.toFixed(1)
  const before = await page.evaluate(() => localStorage.getItem('hard-deck:profile'))
  await startSampling(page, 'jump')
  const at = async (tick) =>
    page.waitForFunction((t) => window.__hardDeckDebug.flight().ticks >= t, tick, { timeout: 45000 })
  if (cdp) {
    assert.ok(await page.locator('#touch-flight [data-command=Dive]').isVisible())
    await page.touchscreen.tap(23, 130)
  } else await page.mouse.click(23, 130)
  if (process.env.PHOTOS) {
    for (const [tick, label] of [
      [5, 'release'],
      [84, 'rolling'],
      [203, 'close'],
      [283, 'probe'],
      [306, 'core'],
      [354, 'clamp'],
      [772, 'right'],
      [1361, 'left'],
      [2080, 'boot'],
      [2675, 'helmet'],
      [2718, 'seal'],
      [3380, 'back'],
      [3991, 'transfer'],
      [4029, 'mask'],
      [4130, 'pursuit'],
      [4350, 'return'],
      [4690, 'final'],
    ]) {
      await at(tick)
      await snap(label)
    }
  }
  let point
  if (cdp) {
    const burn = page.locator('#touch-flight [data-command=Burn]')
    await burn.waitFor({ timeout: 55000 })
    point = await burn.evaluate((b) => {
      const r = b.getBoundingClientRect()
      return { id: 1, x: r.x + r.width * 0.5, y: r.y + r.height * 0.5 }
    })
  }
  await page.waitForFunction(() => window.__hardDeckDebug.flight().calls === 4, null, { timeout: 55000 })
  const call = (await flight()).ticks
  await at(call + 33)
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  else await page.keyboard.down('Space')
  if (process.env.PHOTOS) {
    await snap('ignition')
    await at(call + 176)
    await snap('firing')
    await page.waitForFunction(() => window.__hardDeckDebug.flight().h < 22)
    await snap('flare')
  }
  await page.locator('#result').waitFor({ state: 'visible', timeout: 16000 })
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.keyboard.up('Space')
  const end = await flight()
  await stopSampling(page, output, report)
  if (report.profile) assert.equal(report.profile.framebuffers, 0, 'preflight must allocate the deck reflection')
  const assembled = seatTick(end)
  report.assembly = assembled / 120
  report.seconds = end.ticks / 120
  report.call = call
  report.touchdown = end.mission.touchdown
  report.flare = end.mission.flare
  report.score = end.mission.score
  assert.ok(assembled && assembled < call)
  assert.ok(report.seconds >= 30 && report.seconds <= 60)
  assert.equal(end.status, 'save')
  assert.ok(end.mission.phase === 'deck' && end.mission.touchdown <= 6)
  assert.equal(await page.locator('#context').textContent(), 'First jump')
  assert.equal(before, await page.evaluate(() => localStorage.getItem('hard-deck:profile')))
  assert.ok(await page.evaluate(() => !!localStorage.getItem('hard-deck:ghost:first-jump')))
  assert.deepEqual((await page.evaluate(measure, '#result')).faults, [])
  await snap('debrief')
  if (process.env.OPTICS) {
    report.flightOptics = await page.evaluate(() => window.optics)
    assert.equal(report.flightOptics.faults, 0, JSON.stringify(report.flightOptics.examples))
  }
  // A clean challenge must work both as a new navigation and when
  // pasted over the bare URL in a tab already flying the first jump.
  const site = new URL(page.url()).origin
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site })
  if (touch) await page.locator('#share-ghost').tap()
  else await page.keyboard.press('g')
  await page.locator('#share-ghost:has-text("Link copied")').waitFor({ timeout: 3000 })
  const url = new URL(await page.evaluate(() => navigator.clipboard.readText()))
  assert.equal(url.origin, site)
  assert.equal(url.search, '')
  assert.match(url.hash, /^#ghost=[\w-]+$/)
  assert.ok(url.href.length <= 8192)
  report.linkLength = url.href.length
  await writeFile(join(output, 'jump.hdghost'), Buffer.from(url.hash.slice(7), 'base64url'))
  await page.evaluate(() => navigator.clipboard.writeText(''))

  if (touch) await page.locator('#retry').tap()
  else await page.keyboard.press('r')
  await page.waitForFunction(() => {
    const s = window.__hardDeckDebug.flight()
    return s.ticks > 0 && s.ticks < 120 && s.status === 'fall' && s.run.firstJump
  })
  await snap('retry')
  if (touch) {
    await page.locator('#touch-pause').tap()
    assert.match(await page.locator('#guide').innerText(), /Hold Dive/)
    await snap('pause')
    await page.locator('#leave').tap()
  } else await page.keyboard.press('Escape')
  await page.locator('#menu').waitFor({ state: 'visible' })
  if (touch) await page.locator('#launch').tap()
  else await page.locator('#launch').click()
  await page.waitForFunction(() => {
    const s = window.__hardDeckDebug.flight()
    return s.ticks > 0 && !s.run.firstJump && s.status === 'fall'
  })
  async function ready() {
    await page.locator('#opening').waitFor({ state: 'detached', timeout: 6000 })
    await page.locator('#hud').waitFor({ state: 'visible', timeout: 3000 })
    assert.ok(await page.locator('#menu').isHidden())
    const metrics = await page.evaluate(() => ({
      clean: !window.__hardDeckDebug,
      glError: document.getElementById('world').getContext('webgl2').getError(),
      images: performance
        .getEntriesByType('resource')
        .filter(({ name }) => name.includes('/opening') && name.endsWith('.webp')).length,
      now: Math.round(performance.now()),
    }))
    assert.equal(metrics.clean, true)
    assert.equal(metrics.glError, 0)
    assert.equal(metrics.images, 1)
    assert.ok(metrics.now < 3000, JSON.stringify(metrics))
    return metrics.now
  }
  async function checkTarget(name) {
    await page.locator('#race-target').waitFor({ state: 'visible', timeout: 3500 })
    assert.ok(await page.locator('#replay').isHidden())
    assert.equal(
      await page.locator('#target-score').innerText(),
      report.score.toLocaleString('en-US') + ' pts',
    )
    const clock = new Date(Math.round((end.ticks * 100) / 120) * 10).toISOString().slice(14, 22)
    assert.equal(await page.locator('#target-time').innerText(), clock)
    assert.deepEqual((await page.evaluate(measure, '#race-target')).faults, [])
    await snap(name)
  }
  await page.goto(site + '/')
  report.rootMs = await ready()
  assert.ok(await page.locator('#race-target').isHidden())
  await snap('entry')
  const sameDocument = await page.evaluate(() => performance.timeOrigin)
  await page.goto(url.href)
  await checkTarget('pasted')
  assert.equal(await page.evaluate(() => performance.timeOrigin), sameDocument)
  await page.goBack()
  await page.locator('#race-target').waitFor({ state: 'hidden', timeout: 3000 })
  assert.ok(await page.locator('#hud').isVisible())
  await page.goForward()
  await checkTarget('forward')
  await page.reload()
  report.raceMs = await ready()
  await checkTarget('race')
  if (touch) await page.locator('#touch-pause').tap()
  else await page.keyboard.press('h')
  await page.locator('#pause[open]').waitFor()
  await snap('race-guide')
  assert.deepEqual((await page.evaluate(measure, '#pause')).faults, [])
  if (touch) await page.locator('#watch-paused').tap()
  else await page.keyboard.press('u')
  await page.locator('#replay').waitFor({ state: 'visible', timeout: 3500 })
  await page.waitForFunction(() => Number(document.getElementById('seek').value) > 0)
  assert.equal(await page.locator('#seek').getAttribute('max'), String(end.ticks))
  await snap('race-replay')
  if (touch) await page.locator('#end-replay').tap()
  else await page.keyboard.press('Escape')
  await checkTarget('resumed')
  assert.equal(before, await page.evaluate(() => localStorage.getItem('hard-deck:profile')))
  return report
}
