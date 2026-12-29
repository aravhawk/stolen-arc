import { centerDrill } from './drill-check.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { layoutProfile, measure } from './layout-check.mjs'
import { connectPad, pressPad } from './systems-check.mjs'
import { startSampling, stopSampling } from './profile.mjs'

// Build the recording from live controls. Follow the challenge link with
// a different profile and a prior best on disk, then open the file locally.
export async function ghostCheck(page, output) {
  const origin = new URL(page.url()).origin
  const key = (k) => page.keyboard.press(k)
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const at = (tick) => page.waitForFunction((t) => window.__hardDeckDebug.flight().ticks >= t, tick)
  const saved = () => page.evaluate(() => ({ ...localStorage }))
  const shot = (name) => page.screenshot({ path: join(output, 'ghost-' + name + '.png') })
  const check = async (selector) => {
    const { faults } = await page.evaluate(measure, selector)
    assert.deepEqual(faults, [], selector + ' at ' + page.viewportSize().width)
  }
  const shown = (selector) => page.locator(selector).waitFor({ state: 'visible', timeout: 9000 })
  const report = await page.evaluate(() => window.__hardDeckDebug.stats())
  const site = Number(process.env.SITE || 0)
  assert.ok([0, 1, 2].includes(site))
  report.site = site
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  for (let i = 0; i < site; i++) await page.locator('#site').click()
  async function land(tick) {
    await centerDrill(page, site)
    await at(tick)
    await page.keyboard.down('Space')
    await shown('#result')
    await page.keyboard.up('Space')
    const finish = await flight()
    assert.equal(finish.run.site, site)
    assert.equal(
      finish.status,
      'save',
      JSON.stringify({ x: finish.x, z: finish.z, reason: finish.mission.reason }),
    )
    return finish
  }
  await key('b')
  const finish = await land(235)
  report.flare = finish.mission.flare
  report.ticks = finish.ticks
  const start = performance.now()
  await key('g')
  await shown('#share-ghost:has-text("Link copied")')
  report.copyMs = +(performance.now() - start).toFixed(1)
  const link = new URL(await clipboard())
  report.characters = link.href.length
  assert.equal(link.origin, origin)
  assert.equal(link.search, '', 'no debug or capture parameters in a shared link')
  assert.match(link.hash, /^#ghost=[\w-]{1,180}$/)
  await check('#result')
  await shot('link')
  await key('w')
  await shown('#replay')
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.evaluate(connectPad)
  await pressPad(page, 13)
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('#ghost='))
  assert.equal(await clipboard(), link.href)
  await check('#replay .record-bar')

  await page.evaluate(layoutProfile)
  await page.evaluate(
    (site) => localStorage.removeItem('hard-deck:ghost:drill-0' + (site ? '-site-' + site : '')),
    site,
  )
  await page.evaluate(() => localStorage.setItem('hard-deck.settings', JSON.stringify({ hideGhost: true })))
  const before = await saved()
  const opened = performance.now()
  await page.goto(link.href)
  await shown('#race-target')
  await page.locator('#opening').waitFor({ state: 'detached' })
  report.openMs = +(performance.now() - opened).toFixed(1)
  assert.ok(await page.locator('#replay').isHidden())
  assert.ok(await page.locator('#menu').isHidden())
  const target = await page.locator('#target-score').innerText()
  assert.equal(target, finish.mission.score.toLocaleString('en-US') + ' pts')
  const clock = new Date(Math.round((finish.ticks * 100) / 120) * 10).toISOString().slice(14, 22)
  assert.equal(await page.locator('#target-time').innerText(), clock)
  const primary = page.viewportSize()
  const compact = [{ width: 844, height: 390 }, { width: 390, height: 844 }]
  const inspectCompact = async (name, selector) => {
    for (const size of compact) {
      await page.setViewportSize(size)
      await shot(name + '-' + size.width)
      await check(selector)
    }
    await page.setViewportSize(primary)
  }
  for (const size of [primary, ...compact]) {
    await page.setViewportSize(size)
    await key('r')
    await shown('#race-target')
    await check('#race-target')
    await shot('target-' + size.width)
  }
  await page.setViewportSize(primary)
  await page.locator('#watch-ghost').click()
  await shown('#replay')
  await page.waitForFunction(() => Number(document.getElementById('seek').value) > 0)
  assert.match(await page.locator('#end-replay').innerText(), /Resume/)
  await key('Space')
  assert.equal(await page.locator('#seek').getAttribute('max'), String(finish.ticks))
  await key('End')
  await page.waitForFunction(() => {
    const slider = document.querySelector('#seek')
    return slider.value === slider.max
  })
  await check('#replay .record-bar')
  await shot('watch')
  await inspectCompact('watch', '#replay .record-bar')
  const sizes = [
    primary,
    { width: 1024, height: 768 },
    { width: 960, height: 540 },
    { width: 800, height: 450 },
  ]
  for (const size of sizes) {
    await page.setViewportSize(size)
    await check('#replay .record-bar')
  }
  await key('Escape')
  await shown('#race-target')
  assert.ok(await page.locator('#result').isHidden())
  assert.deepEqual(await saved(), before)
  await key('Escape')
  assert.equal(new URL(page.url()).hash, '')
  await page.setViewportSize(primary)

  // The real link contains no debug switch. Observe the same file with
  // diagnostics enabled to compare every terminal field and test racing.
  await page.goto(origin + '/?debug&menu')
  await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0)
  await key('h')
  await check('#pause')
  await shot('controls')
  const choosing = page.waitForEvent('filechooser')
  await page.locator('#open-ghost').click()
  await (
    await choosing
  ).setFiles({
    name: 'flight.hdghost',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(link.hash.slice(7), 'base64url'),
  })
  await shown('#race')
  const restored = await flight()
  assert.deepEqual(restored, finish)
  await key('Escape')
  for (const size of sizes.toReversed()) {
    await page.setViewportSize(size)
    await check('#result')
  }
  await shot('challenge')
  assert.match(await page.locator('#stats').innerText(), /records unchanged/i)
  assert.deepEqual(await saved(), before)
  await key('w')
  await shown('#replay')
  await page.evaluate(connectPad)
  await pressPad(page, 8)
  await shown('#hud')
  assert.equal((await flight()).run.suit.mark, finish.run.suit.mark)
  assert.equal(await page.locator('#ghost').getAttribute('aria-pressed'), 'true')
  await at(20)
  await shot('race')
  await startSampling(page, 'rematch')
  await at(270)
  await stopSampling(page, output, report)
  await shot('margin')
  await key('u')
  await shown('#replay')
  const suspended = await flight()
  await key('End')
  await page.waitForFunction((n) => window.__hardDeckDebug.replay()?.flight.ticks === n, finish.ticks)
  assert.deepEqual(await flight(), suspended)
  await key('Escape')
  await shown('#race-target')
  await pressPad(page, 9)
  await shown('#watch-paused')
  const paused = await flight()
  await pressPad(page, 10)
  await shown('#replay')
  assert.deepEqual(await flight(), paused)
  await pressPad(page, 1)
  await shown('#race-target')
  await key('o')
  assert.equal(await page.locator('#ghost').getAttribute('aria-pressed'), 'false')
  await key('r')
  await at(2)
  assert.ok((await flight()).ticks < 60)
  await shown('#result')
  await check('#result')
  await shot('debrief')
  await inspectCompact('debrief', '#result')
  assert.match(await page.locator('#stats').innerText(), /Ghost landed/)
  assert.equal(await page.locator('#winner').innerText(), 'Ghost wins')
  const attempt = await flight()
  await pressPad(page, 5)
  assert.equal(await page.locator('#seek').getAttribute('max'), String(finish.ticks))
  await key('Escape')
  await key('w')
  assert.equal(await page.locator('#seek').getAttribute('max'), String(attempt.ticks))
  await key('Escape')
  assert.deepEqual(await saved(), before)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await key('g')
  await shown('#summary')
  assert.match(await page.locator('#summary').inputValue(), /^https?:\/\/[^?]+\/#ghost=/)
  await key('Escape')
  await key('r')
  const rematch = await land(239)
  report.rematchFlare = rematch.mission.flare
  assert.ok(report.rematchFlare < report.flare)
  assert.match(await page.locator('#stats').innerText(), /lower than ghost/)
  assert.equal(
    await page.locator('#winner').innerText(),
    rematch.mission.score >= finish.mission.score ? 'You win' : 'Ghost wins',
  )
  assert.match(await page.locator('#time-gap').innerText(), /faster/)
  assert.match(await page.locator('#points-gap').innerText(), /pts/)
  await shot('record')
  await inspectCompact('record', '#result')
  assert.deepEqual(await saved(), before, 'a lower flare in an exhibition is not a personal best')
  await key('Escape')
  await shown('#menu')
  await page.evaluate(() => {
    location.hash = '#ghost=not-a-recording'
  })
  await shown('#ghost-note:has-text("Could not open ghost")')
  await shot('invalid')
  assert.equal(new URL(page.url()).hash, '')
  await key('Enter')
  await at(1)
  assert.notEqual((await flight()).run.suit.mark, finish.run.suit.mark)
  assert.equal(await page.locator('#ghost').getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await saved(), before)
  await key('Escape')
  await key('b')
  // A continuously moving pad yields more analog samples than a link
  // can carry. Round-trip the actual browser download via drag and drop.
  await page.evaluate(() => {
    let n = 0
    const pad = window.testController
    function steer() {
      const s = window.__hardDeckDebug.flight()
      if (s.status !== 'fall') return
      n++
      for (let i = 0; i < pad.axes.length; i++) pad.axes[i] = Math.sin(n * (i + 2)) * 0.91
      pad.buttons[7].value = (Math.sin(n / 7) + 1) / 2
      pad.buttons[0].pressed = s.ticks < 250
      requestAnimationFrame(steer)
    }
    steer()
  })
  await shown('#result')
  const analog = await flight()
  const download = page.waitForEvent('download', { timeout: 4000 })
  await page.locator('#share-ghost').click()
  const file = await download
  assert.match(file.suggestedFilename(), /\.hdghost$/)
  const bytes = await readFile(await file.path())
  report.fileBytes = bytes.length
  assert.ok(report.fileBytes > 6144)
  await key('Escape')
  await page.evaluate((body) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], 'flight.hdghost'))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, cancelable: true }))
  }, bytes.toString('base64'))
  await shown('#race')
  assert.deepEqual(await flight(), analog)
  return report
}
