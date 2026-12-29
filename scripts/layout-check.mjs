import assert from 'node:assert/strict'
import { join } from 'node:path'

// Exercise long personal records and a partially upgraded profile on the
// same GPU canvas through each resize. Never read an actual player's save.
export function layoutProfile() {
  localStorage.setItem(
    'hard-deck:profile',
    JSON.stringify({
      version: 2,
      levels: [4, 3, 2, 2, 1],
      credits: 123456,
      medals: [{ score: 101300, rank: 4, stars: 2, flare: 6.3 }],
    }),
  )
  localStorage.setItem(
    'hard-deck:ghost:4000',
    JSON.stringify({
      score: 101300,
      assembly: 21.29,
      flare: 6.3,
      samples: [[0, 4000, 0, 0, 0, 0, 0, 0, 0]],
    }),
  )
}

// Text rectangles catch overlaps that a container-only overflow test
// misses, including an absolutely positioned record under the launch button.
export function measure(root) {
  const faults = []
  const lines = []
  const box = (label, r) => {
    if (r.width < 1 || r.height < 1) return
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
      faults.push(label + ' clipped')
    for (const prev of lines) {
      const dy = Math.min(prev.bottom, r.bottom) - Math.max(prev.top, r.top)
      const dx = Math.min(prev.right, r.right) - Math.max(prev.left, r.left)
      if (dx > 1 && dy > 1) faults.push(label + ' overlaps ' + prev.label)
    }
    lines.push({ label, left: r.left, right: r.right, top: r.top, bottom: r.bottom })
  }
  const range = document.createRange()
  for (const section of document.querySelectorAll(root)) {
    const walk = document.createTreeWalker(section, NodeFilter.SHOW_TEXT)
    for (let node; (node = walk.nextNode()); ) {
      const text = node.textContent.trim()
      if (!text || node.parentElement.closest('option,script,style,svg')) continue
      if (/\b\d+\s*\/\s*\d+\b/.test(text)) faults.push(text + ' uses a counter tag')
      if (/[\u00b7\u2022\u2219\u22c5]/u.test(text)) faults.push(text + ' uses a center dot')
      range.selectNodeContents(node)
      const rects = range.getClientRects()
      if (node.parentElement.matches('.shortcuts kbd') && rects.length > 1)
        faults.push(text + ' wraps inside a key')
      const control = node.parentElement.closest('.inspection button')
      if (control && rects.length) {
        const button = control.getBoundingClientRect()
        for (const r of rects) {
          if (Math.abs(r.top - rects[0].top) > rects[0].height / 2)
            faults.push(text + ' wraps in the service row')
          if (r.left < button.left - 0.5 || r.right > button.right + 0.5)
            faults.push(text + ' outside its button')
        }
      }
      for (const r of rects) box(text, r)
    }
    for (const el of section.querySelectorAll('input,select,svg'))
      if (Number(getComputedStyle(el).opacity)) box(el.id || 'glyph', el.getBoundingClientRect())
    if (innerHeight <= 435 && innerWidth >= 1.5 * innerHeight) {
      for (const control of section.querySelectorAll('button:enabled, input:enabled, select:enabled')) {
        const r = control.getBoundingClientRect()
        if (!r.width || !r.height || !Number(getComputedStyle(control).opacity)) continue
        const label = control.id || control.innerText
        if (r.width < 28 || r.height < 30) faults.push(label + ' too small to tap')
        const center = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (!control.contains(center)) faults.push(label + ' covered by ' + center?.id)
      }
    }
  }
  const launch = document.querySelector('#launch').getBoundingClientRect()
  const title = document.querySelector('h1').getBoundingClientRect()
  return { faults, lines: lines.length, top: title.top, launch: launch.top }
}

export async function layoutCheck(page, output) {
  const checks = [],
    faults = []
  page.setDefaultTimeout(3600)
  const click = async (selector) => page.locator(selector).click()
  const state = () => page.evaluate(() => ({ ...localStorage }))
  const before = await state()
  const check = async (name, root = 'header,#menu') => {
    const { width, height } = page.viewportSize()
    const size = width + 'x' + height
    await page.mouse.move(1, 1)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a instanceof CSSTransition)
          .map((a) => a.finished.catch(() => {})),
      )
      await new Promise(requestAnimationFrame)
    })
    const r = await page.evaluate(measure, root)
    if (r.faults.length) faults.push({ size, name, issues: r.faults })
    assert.ok(r.lines > 5, name)
    checks.push([size, name, r.lines])
    if (r.faults.length || width === 1280 || process.env.LAYOUT_SHOTS)
      await page.screenshot({ path: join(output, size + '-' + name + '.png') })
    return r
  }
  const sizes =
    process.env.SIZES ||
    '1280x720,1024x768,960x540,1440x900,1920x1080,390x844,320x568,768x1024,844x390,740x360,667x375,932x430,568x320'
  const phones = []
  for (const size of sizes.split(',')) {
    const [width, height] = size.split('x').map(Number)
    if (height <= 435 && width >= 1.5 * height) phones.push({ width, height })
    await page.setViewportSize({ width, height })
    const initial = await check('records')
    const recordRows = await page.locator('#best').evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size
    })
    assert.equal(recordRows, 1, 'Keep the personal best, assembly time and flare on one line at ' + size)
    for (const mode of ['daily', 'endless', 'campaign']) {
      await click('[data-mode=' + mode + ']')
      const { top, launch } = await check(mode)
      if (mode === 'daily') {
        // The UTC draw rotates through the whole manifest. Measure the
        // other possible titles synchronously, restoring the draw before paint.
        const wrapped = await page.evaluate(() => {
          const title = document.querySelector('#mode-info')
          const current = title.textContent
          const range = document.createRange()
          try {
            return Array.from(
              document.querySelectorAll('#missions button div:first-of-type'),
              (el) => el.firstChild.textContent,
            ).filter((name) => {
              title.textContent = name
              range.selectNodeContents(title)
              return range.getClientRects().length !== 1
            })
          } finally {
            title.textContent = current
          }
        })
        if (wrapped.length) faults.push({ size, name: mode, issues: wrapped })
      }
      if (Math.abs(initial.top - top) > 0.5 || Math.abs(initial.launch - launch) > 0.5)
        faults.push({ size, name: mode, issues: ['Mode moved the launch controls', initial.launch, launch] })
    }
    for (const [label, site] of [
      ['Rooftop', 1],
      ['Ocean rig', 2],
      ['Carrier', 0],
    ]) {
      await click('#site')
      const preview = await check('site-' + site)
      assert.equal(await page.locator('#site-name').innerText(), label)
      assert.equal(await page.evaluate(() => window.__hardDeckDebug.flight().run.site), site)
      assert.ok(
        Math.abs(preview.launch - initial.launch) < 0.5,
        'Moving launch control on ' + label + ' at ' + size,
      )
    }
    await click('#choose')
    await check('routes')
    await click('#return')
    await click('[data-mode=lab]')
    await check('hangar')
    const { clearance, offset } = await page.locator('#credits').evaluate((credits) => {
      const range = document.createRange()
      range.selectNodeContents(credits.previousElementSibling)
      const heading = range.getBoundingClientRect()
      range.selectNodeContents(credits)
      const effect = document.querySelector('#systems .module b').getBoundingClientRect()
      return { clearance: range.getBoundingClientRect().left - heading.right, offset: heading.left - effect.left }
    })
    assert.ok(clearance >= 8, 'Separate the credit balance from the heading at ' + size)
    assert.ok(Math.abs(offset) < 0.5, 'Align the effect heading with the values at ' + size)
    const service = () =>
      page
        .locator('.inspection button')
        .evaluateAll((nodes) => nodes.map((button) => [button.offsetLeft, button.offsetTop]))
    const datums = await service()
    const marks = page.locator('#marks')
    const origin = (await marks.boundingBox()).x
    for (const i of [1, 2, 4, 5, 3]) {
      await click('#marks button:nth-child(' + i + ')')
      const label = page.locator('#finish')
      assert.ok(
        await label.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        'Finish runs into the Mark selector at ' + size,
      )
      assert.ok(Math.abs((await marks.boundingBox()).x - origin) < 0.5, 'Mark selector moved at ' + size)
    }
    const finish = await page.locator('#finish').innerText()
    assert.equal(finish, 'MK III\u2003PREVIEW\nCARMINE & BRASS')
    assert.doesNotMatch(finish, /[\u00b7\u2022\u2219\u22c5]/u)
    await click('#inspect')
    await check('preview')
    assert.deepEqual(await service(), datums)
    await click('#unseal')
    await check('unsealed')
    assert.deepEqual(await service(), datums)
    await click('#unseal')
    await click('#deploy')
    await check('extended')
    assert.deepEqual(await service(), datums)
    await click('#deploy')
    await click('#inspect')
    await click('#erase')
    await check('erase')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#confirm-erase').isVisible(), false)
    await click('#erase')
    await click('#cancel-erase')
    assert.deepEqual(await state(), before)
    await click('#back')
    await click('#help')
    for (const phase of ['fall', 'flight', 'deck', 'pad']) {
      await click('[data-guide=' + phase + ']')
      await check('guide-' + phase, '#pause')
    }
    await click('#resume')
  }
  await click('[data-mode=lab]')
  await click('#erase')
  await click('#erase-all')
  assert.equal(await page.locator('#credits').innerText(), '0 CREDITS')
  assert.equal((await state())['hard-deck:ghost:4000'], undefined)
  assert.equal((await state())['hard-deck:profile'], undefined)
  await click('#back')
  assert.equal(await page.locator('#best').innerText(), '')
  if (phones.length) {
    // Generate a real landing attempt and follow its link. Resize the same
    // race so all five screens use identical player and ghost recordings.
    const inspect = async (name, root) => {
      for (const viewport of phones) {
        await page.setViewportSize(viewport)
        await check(name, root)
      }
    }
    await page.context().grantPermissions(['clipboard-write', 'clipboard-read'], {
      origin: new URL(page.url()).origin,
    })
    const { centerDrill } = await import('./drill-check.mjs')
    const finished = () => page.locator('#result').waitFor({ state: 'visible', timeout: 9000 })
    await click('#practice')
    await centerDrill(page, 0)
    await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks >= 235)
    await page.keyboard.down('Space')
    await finished()
    await page.keyboard.up('Space')
    assert.equal(await page.evaluate(() => window.__hardDeckDebug.flight().status), 'save')
    await inspect('debrief', '#result')
    const records = await state()
    await click('#share-ghost')
    await page.locator('#share-ghost:has-text("Link copied")').waitFor()
    const hash = await page.evaluate(async () => new URL(await navigator.clipboard.readText()).hash)
    assert.match(hash, /^#ghost=/)
    await click('#exit')
    await page.evaluate((fragment) => {
      location.hash = fragment
    }, hash)
    await page.locator('#race-target').waitFor()
    await page.keyboard.press('h')
    await inspect('race-pause', '#pause')
    await click('#watch-paused')
    await inspect('race-replay', '#replay .record-bar, #replay .play-measure')
    await click('#end-replay')
    await inspect('race', '#race-target')
    await finished()
    assert.equal(await page.locator('#winner').innerText(), 'Ghost wins')
    await inspect('race-verdict', '#result')
    await click('#exit')
    assert.deepEqual(await state(), records)
  }
  const glError = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
  assert.equal(glError, 0)
  assert.deepEqual(faults, [])
  return { screens: checks.length, sizes, glError }
}
