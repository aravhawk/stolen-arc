import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { distribution } from './profile.mjs'

// The offscreen weather and colour passes live outside the scene graph.
// Count links inside the first visible draw, then remove the probes before
// sampling controls. Also covers a launch during the initial HDR fetch.
export function traceStartup() {
  const api = WebGL2RenderingContext.prototype
  const link = api.linkProgram
  let programs = 0
  api.linkProgram = function (...args) {
    programs++
    return link.apply(this, args)
  }
  const frame = requestAnimationFrame
  window.requestAnimationFrame = (fn) =>
    frame.call(window, (stamp) => {
      if (window.openingFrame) return fn(stamp)
      const before = programs
      const start = performance.now()
      fn(stamp)
      if (window.__hardDeckDebug?.stats().presented) {
        window.openingFrame = {
          before,
          added: programs - before,
          drawMs: +(performance.now() - start).toFixed(2),
        }
        window.requestAnimationFrame = frame
        api.linkProgram = link
      }
    })
}

function checkPrograms(opening) {
  assert.ok(opening?.before > 0, 'shader probe must observe the warm pass')
  assert.equal(opening.added, 0, 'precompile all visible passes before the first frame')
}

// Include the first interval with a moving pilot and the platform's audio
// unlock. Exercise all three direct launches, including the reflected deck.
export async function startup(page, first) {
  const runs = []
  const launches = ['Enter', 't', 'Enter', 't', 'Enter', 'b', 'b']
  for (const [n, key] of launches.entries()) {
    if (n) {
      await page.reload()
      await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0)
      await page.evaluate(() => document.fonts.ready)
      first = await page.evaluate(() => performance.now())
    }
    const idle = await page.evaluate(() => {
      const s = window.__hardDeckDebug.flight()
      return s.ticks === 0 && !s.mission && s.parts.every((part) => !part.locked)
    })
    assert.ok(idle, 'instrument preparation must leave the live flight untouched')
    await page.evaluate(() => {
      const data = (window.inputs = { request: 0, eventMs: 0, first: 0, firstTick: 0, frames: [], early: [] })
      const round = (v) => +v.toFixed(2)
      window.addEventListener(
        'keydown',
        () => {
          data.request = performance.now()
        },
        { capture: true, once: true },
      )
      window.addEventListener('keydown', () => (data.eventMs = round(performance.now() - data.request)), {
        once: true,
      })
      let previous
      function sample(now) {
        const actual = performance.now()
        if (data.request) {
          const ticks = window.__hardDeckDebug.flight().ticks
          if (!data.first) data.first = round(actual)
          if (ticks && !data.firstTick) data.firstTick = round(actual)
          if (previous) data.frames.push(now - previous)
          if (data.early.length < 8) data.early.push([round(now), round(actual), ticks])
        }
        previous = now
        if (data.frames.length < 90) requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.keyboard.press(key)
    await page.waitForFunction(() => window.inputs.frames.length >= 90, null, { timeout: 4000 })
    const {
      request,
      eventMs,
      first: draw,
      firstTick,
      frames,
      early,
      opening,
    } = await page.evaluate(() => ({ ...window.inputs, opening: window.openingFrame }))
    checkPrograms(opening)
    if (n)
      assert.equal(
        opening.before,
        runs[0].opening.before,
        'warm and cold arrivals must use the same materials',
      )
    const glError = await page.evaluate(() =>
      document.querySelector('#world').getContext('webgl2').getError(),
    )
    assert.equal(glError, 0)
    assert.ok(firstTick > 0 && firstTick < 3000, 'drop took more than three seconds')
    assert.equal(firstTick, draw, 'the first frame after launch must show motion')
    const phase = await page.evaluate(() => window.__hardDeckDebug.flight().mission?.phase ?? 'drop')
    assert.equal(phase, key === 'b' ? 'deck' : key === 't' ? 'combat' : 'drop')
    if (key === 'b')
      assert.equal(await page.evaluate(() => window.__hardDeckDebug.flight().mission?.drill), true)
    const run = {
      key,
      readyMs: +first.toFixed(2),
      eventMs,
      firstDrawMs: +(draw - request).toFixed(1),
      firstTick,
      deltaMs: +(firstTick - request).toFixed(1),
      opening,
      timing: distribution(frames),
      early,
      glError,
    }
    runs.push(run)
    console.log(JSON.stringify(run))
  }
  return runs
}

// Exercise a real keypress while the light probe is still in transit.
// The first visible frame must honor the command and never advance the
// clock behind the loading screen.
export async function earlyStart(page) {
  const links = await page.evaluate(() => window.openingFrame.before)
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window)
    const probe = Promise.withResolvers()
    window.releaseProbe = probe.resolve
    window.fetch = async (input, options) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.endsWith('.hdprobe')) {
        window.waitingForProbe = true
        await probe.promise
      }
      return fetch(input, options)
    }
  })
  try {
    await page.reload({ waitUntil: 'commit' })
    await page.waitForFunction(() => window.__hardDeckDebug, null, { timeout: 4000 })
    await page.keyboard.press('b')
    const { flight, presented } = await page.evaluate(() => ({
      flight: window.__hardDeckDebug.flight(),
      presented: window.__hardDeckDebug.stats().presented,
    }))
    assert.equal(await page.evaluate(() => window.waitingForProbe), true)
    assert.equal(presented, 0)
    assert.equal(flight.mission?.drill, true)
    assert.equal(flight.ticks, 0)
  } finally {
    await page.evaluate(() => window.releaseProbe())
  }
  await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks > 0)
  assert.ok(await page.locator('#hud').isVisible())
  assert.ok(await page.locator('#menu').isHidden())
  const result = await page.evaluate(() => ({
    ...window.__hardDeckDebug.stats(),
    drill: window.__hardDeckDebug.flight().mission?.drill,
    opening: window.openingFrame,
    glError: document.querySelector('#world').getContext('webgl2').getError(),
  }))
  checkPrograms(result.opening)
  assert.equal(result.opening.before, links, 'a delayed light probe must not add shader variants')
  if (result.format !== 'RGBA8') assert.ok(result.skyProbe, 'missing reflections after delayed load')
  assert.equal(result.drill, true)
  assert.equal(result.glError, 0)
  return result
}

// Keep the same angular framing on either side of the first present.
// Read back the actual game camera once per aspect ratio, without DOM chrome.
export async function titleFrames(page, output) {
  const frames = []
  for (const [name, width, height] of [
    ['opening', 1280, 720],
    ['opening-portrait', 780, 1688],
    ['opening-tablet', 960, 1120],
    ['opening-narrow', 1024, 768],
    ['opening-laptop', 1280, 800],
    ['opening-wide', 1792, 756],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(
      ({ width, height }) => {
        const canvas = document.getElementById('world')
        return canvas.width === width && canvas.height === height
      },
      { width, height },
    )
    const { url, glError } = await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const canvas = document.getElementById('world')
              done({
                url: canvas.toDataURL('image/webp', 0.82),
                glError: canvas.getContext('webgl2').getError(),
              })
            }),
          ),
        ),
    )
    assert.equal(glError, 0)
    assert.match(url, /^data:image\/webp;base64,/)
    const data = Buffer.from(url.split(',')[1], 'base64')
    assert.ok(data.length > 20000, 'blank opening frame')
    await writeFile(join(output, name + '.webp'), data)
    frames.push({ name, width, height, bytes: data.length, glError })
  }
  return frames
}

// Block only game code so the browser has to present the opening just as it
// would on a high latency connection. Keep the release in finally so a failed
// screenshot or control is never left waiting on an intercepted request.
export async function openingCheck(page, output) {
  const report = []
  const ready = () =>
    page.waitForFunction(
      () => !document.getElementById('opening') && window.__hardDeckDebug?.stats().presented > 0,
    )
  const positions = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('header button, .brief button, h1, #briefing, #mission-name')]
        .filter((node) => node.offsetWidth)
        .map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return [node.id, node.textContent.trim(), x, y, width, height]
        }),
    )
  const destinations = { drill: 'deck', preset: 'drop', button: 'combat' }
  for (const path of ['title', 'drop', 'preset', 'combat', 'drill', 'button']) {
    const gate = Promise.withResolvers()
    const modules = '**/*.js'
    const delay = async (route) => {
      await gate.promise
      await route.continue()
    }
    await page.route(modules, delay)
    let before
    try {
      await page.reload({ waitUntil: 'commit' })
      await page.waitForFunction(() => document.querySelector('#opening img')?.naturalWidth > 0)
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.evaluate(() => !!window.__hardDeckDebug), false)
      if (path === 'title') {
        before = await positions()
        assert.ok(before.length > 10)
        await page.screenshot({ path: join(output, 'opening.png') })
      } else if (path === 'drop') {
        await page.keyboard.press('3')
        await page.keyboard.press('f')
        await page.keyboard.press('Enter')
      } else if (path === 'preset') {
        await page.locator('#drops button').nth(1).click()
        await page.locator('#formation').click()
        await page.keyboard.press('Enter')
      } else if (path === 'button') {
        await page.locator('#quick').focus()
        await page.keyboard.press('Enter')
      } else if (path === 'combat') await page.keyboard.press('t')
      else await page.locator('#practice').click()
    } finally {
      gate.resolve()
      await page.waitForLoadState('domcontentloaded')
      await page.unroute(modules, delay)
    }
    await ready()
    const details = await page.evaluate(() => {
      const s = window.__hardDeckDebug.flight()
      return {
        phase: document.getElementById('menu').hidden ? (s.mission?.phase ?? 'drop') : 'title',
        drop: s.drop,
        order: s.run.formation,
        ticks: s.ticks,
        glError: document.querySelector('#world').getContext('webgl2').getError(),
        images: performance
          .getEntriesByType('resource')
          .filter(({ name }) => name.includes('/opening') && name.endsWith('.webp')).length,
      }
    })
    assert.equal(details.glError, 0)
    assert.equal(details.images, 1)
    assert.equal(details.phase, destinations[path] ?? path)
    if (path === 'title') {
      assert.deepEqual(await positions(), before, 'the opening must not move a title control')
      await page.screenshot({ path: join(output, 'live-title.png') })
    } else {
      assert.ok(details.ticks > 0)
      if (path === 'drop') {
        assert.equal(details.order, 1)
        assert.equal(details.drop, 2500)
      } else if (path === 'preset') {
        assert.equal(details.order, 1)
        assert.equal(details.drop, 3000)
      }
    }
    report.push(details)
  }
  return report
}
// Keep the browser on the production path. Delay application scripts,
// inspect the first paint, then measure the transition to the flying HUD.
export async function entryCheck(page, output) {
  const origin = new URL(page.url()).origin
  const cases = []
  for (const [width, height] of [
    [1280, 720],
    [1280, 800],
    [1024, 768],
    [1792, 756],
    [768, 1024],
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
  ]) {
    const name = width + 'x' + height
    await page.setViewportSize({ width, height })
    const gate = Promise.withResolvers()
    const source = '**/*.js'
    const hold = async (route) => {
      await gate.promise
      await route.continue()
    }
    await page.route(source, hold)
    let image
    let at
    try {
      await page.goto(origin + '/', { waitUntil: 'commit' })
      await page.waitForFunction(() => document.querySelector('#opening img')?.naturalWidth > 0)
      await page.evaluate(() => document.fonts.ready)
      image = await page.evaluate(() => {
        const img = document.querySelector('#opening img')
        const sheet = document.getElementById('result')
        const hero = document.querySelector('h1').getBoundingClientRect()
        const tip = document.querySelector('.entry-brief').getBoundingClientRect()
        return {
          width: img.naturalWidth,
          height: img.naturalHeight,
          protected:
            sheet.inert &&
            sheet.hidden &&
            getComputedStyle(sheet).pointerEvents === 'none' &&
            Number(getComputedStyle(sheet).zIndex) < 0 &&
            getComputedStyle(img).backgroundColor === 'rgb(11, 16, 19)',
          title: hero.width > 70 && hero.y >= 0 && tip.top >= hero.bottom && tip.bottom <= innerHeight,
        }
      })
      assert.ok(image.protected, 'the preflight sheet must stay behind the opening and out of navigation')
      assert.ok(image.title, name + ' opening')
      if (width <= height) {
        const ratio = image.width / image.height
        assert.ok(Math.abs(ratio - width / height) < 0.2, name + ' has a portrait camera')
      }
      assert.ok(await page.locator('#launch').isHidden())
      assert.ok(await page.locator('header').isHidden())
      await page.screenshot({ path: join(output, 'entry-' + name + '.png') })
      at = performance.now()
    } finally {
      gate.resolve()
      await page.waitForLoadState('domcontentloaded')
      await page.unroute(source, hold)
    }
    await page.locator('#opening').waitFor({ state: 'detached', timeout: 8000 })
    const ms = +(performance.now() - at).toFixed(1)
    assert.ok(await page.locator('#menu').isHidden())
    assert.ok(await page.locator('#hud').isVisible())
    const glError = await page.evaluate(() =>
      document.getElementById('world').getContext('webgl2').getError(),
    )
    assert.equal(glError, 0)
    await page.screenshot({ path: join(output, 'live-' + name + '.png') })
    cases.push({ name, image, ms, glError })
  }
  return cases
}
