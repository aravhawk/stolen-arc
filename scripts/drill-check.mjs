import assert from 'node:assert/strict'
import { join } from 'node:path'
import { measure } from './layout-check.mjs'
import { startSampling, stopSampling } from './profile.mjs'

export async function centerDrill(page, site) {
  const x = site === 1 ? 'd' : 'a',
    z = site === 1 ? 's' : 'w'
  await page.keyboard.down(x)
  await page.keyboard.down(z)
  // The roof's crosswind carries an untrimmed Mark I several metres
  // west during the burn. Release upwind of the pad.
  await page.waitForFunction((roof) => {
    const s = window.__hardDeckDebug.flight()
    const stop = s.z + s.vz / 6
    return roof ? stop < -2 : stop > -1
  }, site === 1)
  await page.keyboard.up(z)
  await page.waitForFunction((roof) => {
    const s = window.__hardDeckDebug.flight()
    const stop = s.x + s.vx / 6
    return roof ? stop > 6 : stop < 1
  }, site === 1)
  await page.keyboard.up(x)
}

// Use normal keyboard transitions on the repeatable approach. Tick reads
// provide the release clock only. No simulation state is injected.
export async function drillCheck(page, output) {
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const snap = (name) => page.screenshot({ path: join(output, 'drill-' + name + '.png') })
  const stored = () => page.evaluate(() => ({ ...localStorage }))
  const before = await stored()
  const report = await page.evaluate(() => window.__hardDeckDebug.stats())
  const site = (await flight()).run.site ?? 0
  const record = 'hard-deck:ghost:drill-0' + (site ? '-site-' + site : '')
  report.site = site
  report.attempts = []
  report.retryMs = []
  const at = (tick) => page.waitForFunction((t) => window.__hardDeckDebug.flight().ticks >= t, tick)
  await startSampling(page, 'drill')
  async function start(key) {
    const t = await page.evaluate(() => performance.now())
    await page.keyboard.press(key)
    await page.waitForFunction(
      () => {
        const s = window.__hardDeckDebug.flight()
        return s.mission?.drill && s.status === 'fall' && s.ticks > 0 && s.ticks < 32
      },
      null,
      { timeout: 1600 },
    )
    const lag = +(await page.evaluate((t) => (performance.now() - t).toFixed(1), t))
    if (key === 'r') report.retryMs.push(lag)
    else report.launchMs = lag
    const s = await flight()
    assert.equal(s.mission.reserve, 150)
    assert.equal(s.run.site, site)
    if (!site) {
      assert.equal(s.x, 14)
      assert.equal(s.z, -7)
    } else {
      const [x, z] = site === 1 ? [-13, 9] : [10, -10]
      assert.ok(Math.hypot(s.x - x, s.z - z) < 0.6)
    }
  }
  async function approach(tick, name, pass) {
    await start('r')
    await centerDrill(page, site)
    await at(141)
    await snap(name + '-line')
    await at(tick)
    await page.keyboard.down('Space')
    await at(420)
    await snap(name + '-burn')
    await page.locator('#result').waitFor({ state: 'visible', timeout: 9500 })
    await page.keyboard.up('Space')
    const s = await flight()
    const { ignitionGap, ignitionTicks, flare, touchdown, reserve } = s.mission
    assert.equal(s.status, pass ? 'save' : 'impact', JSON.stringify({ ignitionGap, flare, touchdown }))
    assert.equal(
      await page.locator('#context').innerText(),
      ['Landing drill', 'Rooftop drill', 'Ocean rig drill'][site],
    )
    assert.equal(await page.locator('#next').isVisible(), false)
    const { faults } = await page.evaluate(measure, '#result')
    assert.deepEqual(faults, [])
    const stats = await page.locator('#stats').innerText()
    assert.doesNotMatch(stats, /credit/i)
    assert.ok(pass ? ignitionTicks > 0 : ignitionTicks < 0, stats)
    const ms = Math.round((Math.abs(ignitionTicks) * 1000) / 120)
    assert.ok(stats.includes('Ignition ' + ms + (pass ? ' ms early' : ' ms late')), stats)
    await snap(name)
    report.attempts.push({ name, ignitionGap, ignitionTicks, flare, touchdown, reserve })
    if (pass) assert.ok(Math.abs(flare - ignitionGap) < 1e-5)
    else assert.ok(ignitionGap < 0)
    return flare
  }
  await start('b')
  await at(25)
  await snap('entry')
  await page.keyboard.down('Space')
  await at(79)
  await snap('early')
  await page.keyboard.up('Space')
  assert.ok((await flight()).mission.reserve < 150)
  await approach(248, 'late', false)
  assert.deepEqual(await stored(), before)
  const high = await approach(229, 'first', true)
  const low = await approach(239, 'best', true)
  assert.ok(high > low && low < 5)
  const save = await stored()
  assert.equal(JSON.parse(save[record]).flare, low)
  delete save[record]
  assert.deepEqual(save, before, 'no campaign or upgrade changes')
  report.exportMs = []
  if (process.env.FALLBACK_CARD)
    await page.evaluate(() => Object.defineProperty(window, 'OffscreenCanvas', { value: undefined }))
  for (let i = 0; i < Number(process.env.CARD_RUNS ?? 1); i++) {
    const start = performance.now()
    const download = page.waitForEvent('download')
    await page.locator('#download').click()
    const file = await download
    report.exportMs.push(+(performance.now() - start).toFixed(1))
    if (!i) await file.saveAs(join(output, 'drill-card.png'))
  }
  await page.keyboard.press('w')
  await page.locator('#replay').waitFor({ state: 'visible' })
  await snap('replay')
  await page.keyboard.press('Escape')
  await start('r')
  await at(70)
  await snap('retry')
  await page.keyboard.press('Escape')
  await page.locator('#practice').click()
  await at(10)
  assert.ok((await flight()).mission?.drill)
  if (site) {
    // Deliberately fly clear of the pad. Distinguish an obstruction
    // from an off-center touchdown and from falling into open water.
    const key = site === 1 ? 'a' : 'w'
    await page.keyboard.down(key)
    await at(310)
    await snap('off-course')
    await page.locator('#result').waitFor({ state: 'visible', timeout: 8500 })
    await page.keyboard.up(key)
    const miss = await flight()
    assert.equal(miss.status, 'impact')
    assert.equal(miss.mission.touchdown, undefined)
    assert.equal(miss.obstacle.reason, site === 1 ? 'Building strike' : 'Rig strike')
    assert.equal(await page.locator('#outcome').innerText(), miss.obstacle.reason)
    assert.deepEqual((await page.evaluate(measure, '#result')).faults, [])
    await snap('obstruction')
    await start('r')
    await at(25)
    assert.equal((await flight()).obstacle, undefined)
  }
  await stopSampling(page, output, report)
  if (report.profile) assert.equal(report.profile.links, 0, 'drill must reuse preflight shaders')
  return report
}
