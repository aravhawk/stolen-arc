import { handlingCheck, observeDevice } from './handling-check.mjs'
import { lensCheck } from './lens-check.mjs'
import { layoutCheck, layoutProfile, measure } from './layout-check.mjs'
import { traceLabels } from './optics-check.mjs'
import { directorCheck } from './director-check.mjs'
import { drillCheck } from './drill-check.mjs'
import { ghostCheck } from './ghost-check.mjs'
import { touchCheck } from './touch-check.mjs'
import { jumpCheck } from './jump-check.mjs'
import { trailer } from './trailer.mjs'
import {
  connectPad,
  pressPad,
  preparePad,
  systemsCheck,
  formatsCheck,
  limitFormats,
} from './systems-check.mjs'
import { earlyStart, entryCheck, openingCheck, startup, titleFrames, traceStartup } from './startup.mjs'
import { distribution, profile } from './profile.mjs'
import {
  campaignCheck,
  escapeCheck,
  flightCheck,
  raceCheck,
  ramCheck,
  steeringCheck,
  handoffCheck,
  survivalCheck,
} from './flight-check.mjs'
// Run against a production build. The temporary browser profile is isolated
// from personal saves. Only screenshots and the measurements survive the run.
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const [, , directory, ...requests] = process.argv
if (!directory) throw Error('Usage: pnpm capture OUTPUT [title|hangar|drop|sortie|<shot> ...]')
const output = resolve(directory)
const scenes = requests.length
  ? requests
  : [
      'title',
      'hangar',
      'armor',
      'drop',
      'freefall',
      'lockon',
      'helmet-hud',
      'supersonic-flight',
      'sortie',
      'combat-salvo',
      'wreckage',
      'lightning',
      'detonation',
      'midair-rescue',
      'chute',
      'carrier-hoverslam',
      'rooftop',
      'rooftop-dive',
      'rooftop-hoverslam',
      'ocean-rig',
      'rig-dive',
      'rig-hoverslam',
      'hoverslam',
      'debrief',
    ]
const viewport = { width: Number(process.env.WIDTH || 1280), height: Number(process.env.HEIGHT || 720) }
const uncapped = !!process.env.UNCAPPED
const frames = Number(process.env.FRAMES || 0)
// Reproduce the inspection angles through the shipping drag/arrow controls.
// Each pair counts presses down and right from the initial full suit view.
const inspection = new Map([
  ['inspect', [0, 0]],
  ['face', [0, 2]],
  ['seal-bench', [0, 0, false, true]],
  ['seal-front', [0, 2, false, true]],
  ['seal-side', [0, 8, false, true]],
  ['seal-back', [0, -10, false, true]],
  ['seal-wide', [0, 0, true, true]],
  ['dorsal', [0, 13]],
  ['rail-bay', [0, 13, true]],
  ['rail-side', [1, 9, true]],
  ['rail-sweep', [1, 16, true]],
  ['calf-sweep', [5, 14, true]],
  ['waist', [2, 0]],
  ['harness', [2, 3]],
  ['wrist', [2, -2]],
  ['lumbar', [2, 13]],
  ['hips', [3, 3]],
  ['flank', [3, 7]],
  ['hamstrings', [3, 12]],
  ['greaves', [5, 0]],
  ['toes', [5, 2]],
  ['profile-boot', [5, -4]],
  ['calves', [5, 12]],
])
const checks = new Map([
  ['opening-check', openingCheck],
  ['entry-check', entryCheck],
  ['title-frames', titleFrames],
  ['director-check', directorCheck],
  ['drill-check', drillCheck],
  ['ghost-check', ghostCheck],
  ['race-check', raceCheck],
  ['trailer', trailer],
  ['jump-check', jumpCheck],
  ['touch-check', touchCheck],
  ['escape-check', escapeCheck],
  ['ram-check', ramCheck],
  ['steering-check', steeringCheck],
  ['handoff-check', handoffCheck],
  ['layout-check', layoutCheck],
  ['handling-check', handlingCheck],
  ['lens-check', lensCheck],
  ['systems-check', systemsCheck],
  ['formats-check', formatsCheck],
])
const errors = []
const report = { viewport, uncapped, frames, errors, scenes: {} }
const linux = process.platform === 'linux'
// The first device string can be correct even if Chromium moves page
// compositing to software once it has an actual window. Sample the live
// surface after the scene measurement, outside the timed interval.
async function checkSurface(cdp, scene) {
  const { gpu } = await cdp.send('SystemInfo.getInfo')
  const { gpu_compositing: compositor, webgl, webgpu, rasterization } = gpu.featureStatus
  const renderer = gpu.devices[0]?.deviceString
  const state = { compositor, webgl, webgpu, rasterization, renderer }
  report.presentation ??= state
  if (Object.keys(state).some((k) => state[k] !== report.presentation[k]))
    errors.push([scene, 'graphics path changed', state])
  if (
    !renderer ||
    /swiftshader|llvmpipe|software|lavapipe/i.test(renderer) ||
    ![compositor, webgl].every((s) => /^enabled(?:_on|_force)?$/.test(s))
  )
    errors.push([scene, 'hardware presentation unavailable', state])
}
const args = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--disable-software-rasterizer',
  ...(linux
    ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--enable-unsafe-webgpu']
    : []),
  // Emulation sets the page's pixel ratio. The headless compositor also
  // needs a 2× surface or tab recordings resolve to half the dimensions.
  ...(linux && process.env.TOUCH_PILOT ? ['--force-device-scale-factor=2'] : []),
  ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
]
await mkdir(output, { recursive: true })
const scratch = await mkdtemp(join(tmpdir(), 'hard-deck-'))
let server, browser
// Close the isolated browser on interruption, letting the same finally
// block drain the preview listener and Chromium's profile on every path.
const stop = () => {
  process.exitCode = 1
  void browser?.close()
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, stop)
try {
  process.env.TMPDIR = scratch
  server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  const origin = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    // Keep Playwright's software fallback disabled from launch. Only
    // the recorder needs the browser audio mix in its output.
    ignoreDefaultArgs: ['--enable-unsafe-swiftshader', ...(scenes.includes('trailer') ? ['--mute-audio'] : [])],
    // In headless Linux the full browser can force Vulkan through a
    // software compositor. The matching Chromium shell supports direct
    // presentation. Keep the native channel on desktop macOS.
    channel: linux ? undefined : 'chromium',
    args,
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  })
  if (process.exitCode) throw Error('Interrupted during launch')
  report.browser = browser.version()
  report.channel = linux ? 'chromium-headless-shell' : 'chromium'
  const cdp = await browser.newBrowserCDPSession()
  const device = (await cdp.send('SystemInfo.getInfo')).gpu.devices[0]
  report.renderer = device.deviceString
  if (!report.renderer || /swiftshader|llvmpipe|software|lavapipe/i.test(report.renderer))
    throw Error('No hardware GPU')
  console.log(report.browser, report.renderer)
  for (const request of scenes) {
    if (!/^[\w-]+$/.test(request)) throw Error('Bad capture name')
    // Staged frames may carry an explicit simulation tick, e.g.
    // seal--29 seal--30 seal--35. They share one Chromium instance.
    const [shot, offset, extra] = request.split('--')
    if (extra !== undefined) throw Error('Bad capture suffix ' + request)
    const menuStill =
      offset !== undefined &&
      (inspection.has(shot) ||
        ['title', 'title-rooftop', 'title-rig', 'daily', 'endless', 'hangar', 'routes', 'volume'].includes(
          shot,
        ))
    if (menuStill && (frames || uncapped || process.env.PROFILE))
      throw Error('Use live menus for timing measurements')
    const scene = menuStill ? shot : request
    const opticsCheck = process.env.OPTICS || scene === 'race-check'
    const maxTick = shot === 'intercept' || shot === 'reacquire' ? 40 * 120 : 1200
    if (offset !== undefined && (!/^\d+$/.test(offset) || Number(offset) > maxTick))
      throw Error('Bad tick ' + scene)
    const page = await browser.newPage({
      viewport,
      hasTouch: process.env.TOUCH === '1' || !!process.env.TOUCH_PILOT || scene === 'touch-check',
      isMobile: !!process.env.TOUCH_PILOT,
      deviceScaleFactor: process.env.TOUCH_PILOT ? 2 : 1,
      reducedMotion: process.env.REDUCE ? 'reduce' : 'no-preference',
    })
    try {
      page.on('pageerror', (e) => errors.push([scene, e.message]))
      page.on('console', (m) => {
        if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID|WebGLProgram: Shader Error/i.test(m.text()))
          errors.push([scene, m.text()])
      })
      page.on('response', (res) => {
        if (res.status() >= 400) errors.push([scene, res.url(), res.status()])
      })
      const lab = scene === 'hangar' || inspection.has(scene)
      const live =
        lab ||
        checks.has(scene) ||
        [
          'title',
          'title-rooftop',
          'title-rig',
          'drop',
          'sortie',
          'daily',
          'endless',
          'routes',
          'volume',
          'pause',
          'flight-check',
          'pad-check',
          'replay-check',
          'startup',
          'playthrough',
          'campaign-check',
          'campaign-timing',
          'survival-check',
          'daily-check',
        ].includes(scene)
      const params = new URLSearchParams('debug')
      if (scene === 'jump-check') params.set('jump', '1')
      if (scene === 'opening-check' || scene === 'title-frames') params.set('menuTick', '0')
      else if (menuStill) params.set('menuTick', offset)
      else if (!live) params.set('shot', shot)
      if (['intercept', 'volley', 'ripple', 'drill'].includes(shot)) {
        for (const key of ['THEATRE', 'FORMATION', 'SEED', 'SITE']) {
          if (process.env[key]) params.set(key.toLowerCase(), process.env[key])
        }
      }
      const advance = offset ?? process.env.ADVANCE
      if (!live && advance) params.set('advance', advance)
      if (process.env.BACKEND) params.set('backend', process.env.BACKEND)
      if (process.env.QUALITY || process.env.HELMET)
        await page.addInitScript(
          (settings) => {
            if (!localStorage.getItem('hard-deck.settings'))
              localStorage.setItem('hard-deck.settings', JSON.stringify(settings))
          },
          { quality: process.env.QUALITY, helmetView: process.env.HELMET === '1' || undefined },
        )
      if (scene === 'systems-check') await preparePad(page)
      if (scene === 'daily-check' && process.env.DAILY_DATE) {
        // Reproduce a particular release order without changing simulation time.
        await page.clock.setFixedTime(new Date(process.env.DAILY_DATE + 'T12:00:00Z'))
      }
      if (scene === 'startup') await page.addInitScript(traceStartup)
      if (scene === 'layout-check') await page.addInitScript(layoutProfile)
      if (scene === 'formats-check') await page.addInitScript(limitFormats)
      if (scene === 'handling-check') await page.addInitScript(observeDevice)
      if (scene === 'pad-check' || scene === 'handoff-check') await page.addInitScript(connectPad)
      if (process.env.PROFILE) await page.addInitScript(profile)
      if (opticsCheck) await page.addInitScript(traceLabels)
      let hash = ''
      if (scene === 'race-check') {
        const kit = await readFile(new URL('../submission/README.md', import.meta.url), 'utf8')
        // Skip the introductory jump. Only use the recording, always play on the local build.
        const site = Number(process.env.SITE ?? 0)
        const ghosts = kit.match(/#ghost=[\w-]+/g)
        if (![0, 1, 2].includes(site) || !ghosts?.[site + 1]) throw Error('Missing site challenge')
        hash = ghosts[site + 1]
      }
      await page.goto(origin + '?' + params + hash)
      await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0, null, {
        timeout: 10000,
      })
      await page.evaluate(() => document.fonts.ready)
      const first = await page.evaluate(() => performance.now())
      if (
        process.env.SITE &&
        [
          'flight-check',
          'playthrough',
          'pad-check',
          'replay-check',
          'campaign-check',
          'campaign-timing',
          'drill-check',
          'drop',
          'sortie',
        ].includes(scene)
      ) {
        const site = Number(process.env.SITE)
        if (![0, 1, 2].includes(site)) throw Error('Unknown site')
        for (let index = 0; index < site; index++) {
          if (scene === 'pad-check') await pressPad(page, 11)
          else await page.keyboard.press('l')
        }
        await page.waitForFunction((id) => window.__hardDeckDebug.flight().run.site === id, site, {
          timeout: 3000,
        })
      }
      const run = checks.get(scene)
      if (run) {
        report.scenes[scene] = await run(page, output)
        console.log(scene, report.scenes[scene])
        continue
      }
      if (scene === 'startup') {
        report.scenes.startup = await startup(page, first)
        report.scenes.earlyStart = await earlyStart(page)
        continue
      }
      if (['campaign-check', 'campaign-timing', 'daily-check'].includes(scene)) {
        report.scenes[scene] = await campaignCheck(page, output, {
          dailyOnly: scene === 'daily-check',
          photos: scene !== 'campaign-timing',
        })
        continue
      }
      if (scene === 'survival-check') {
        report.scenes[scene] = await survivalCheck(page, output)
        continue
      }
      if (['flight-check', 'playthrough', 'replay-check', 'pad-check'].includes(scene)) {
        const reportRun = await flightCheck(page, output, {
          photos: scene !== 'flight-check',
          replay: scene === 'replay-check',
          gamepad: scene === 'pad-check',
        })
        report.scenes[scene] = { ...reportRun, firstFrameMs: +first.toFixed(1) }
        continue
      }
      if (lab || ['daily', 'endless'].includes(scene))
        await page.locator('[data-mode="' + (lab ? 'lab' : scene) + '"]').click()
      if (scene === 'title-rooftop' || scene === 'title-rig') {
        await page.locator('#site').click()
        if (scene === 'title-rig') await page.locator('#site').click()
        await page.mouse.move(0, 0)
      }
      if (scene === 'routes') await page.locator('#choose').click()
      if (scene === 'volume') await page.locator('#sound').hover()
      if (inspection.has(scene)) {
        await page.locator('#inspect').click()
        const [steps, turn, deploy, unsealed] = inspection.get(scene)
        if (unsealed) await page.locator('#unseal').click()
        if (deploy) await page.locator('#deploy').click()
        for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowDown')
        for (let i = 0; i < Math.abs(turn); i++)
          await page.keyboard.press(turn < 0 ? 'ArrowLeft' : 'ArrowRight')
      }
      if (scene === 'drop' || scene === 'sortie') await page.keyboard.press(scene === 'drop' ? 'Enter' : 't')
      if (scene === 'pause') await page.keyboard.press('h')
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      )
      const action = await page.evaluate(() => performance.now())
      await page.waitForTimeout(380)
      const result = await page.evaluate(() => {
        const debug = window.__hardDeckDebug
        const stats = debug.stats()
        const gl = document.querySelector('#world').getContext('webgl2')
        const { ticks, run, h } = debug.flight()
        return {
          ...stats,
          glError: gl.getError(),
          ticks,
          theatre: run.theatre,
          site: run.site ?? 0,
          formation: run.formation ?? 0,
          seed: run.seed,
          altitude: h,
        }
      })
      if ((scene === 'title-rig' && result.site !== 2) || (scene === 'title-rooftop' && result.site !== 1))
        throw Error('Landing preview mismatch')
      if (result.glError) errors.push([scene, 'WebGL', result.glError])
      if (/swiftshader|llvmpipe|software|lavapipe/i.test(result.gpuName)) throw Error('Software renderer')
      if (live && ['drop', 'sortie'].includes(scene) && !result.ticks)
        throw Error('Failed to launch ' + scene)
      if (request === 'carrier-hoverslam' && result.oceanOrder !== 1)
        errors.push([scene, 'deck must occlude the ocean'])
      if (['title', 'waterline', 'portside', 'stern'].includes(scene) && result.oceanOrder !== 0)
        errors.push([scene, 'waterline must preserve the hull at equal depth'])
      if (!live && !result.ticks) throw Error('Unknown shot ' + scene)
      await page.screenshot({ path: join(output, request + '.png') })
      if (scene === 'debrief' || scene === 'impact' || (await page.locator('#result').isVisible())) {
        const { faults, lines } = await page.evaluate(measure, '#result')
        if (lines < 10 || faults.length) errors.push([scene, 'result layout', { faults, lines }])
        const download = page.waitForEvent('download')
        await page.locator('#download').click()
        await (await download).saveAs(join(output, scene + '-card.png'))
      }
      result.firstFrameMs = +first.toFixed(1)
      result.actionMs = +action.toFixed(1)
      if (frames && live && scene !== 'pause') {
        const intervals = await page.evaluate(async (count) => {
          const next = () => new Promise(requestAnimationFrame)
          for (let i = 0; i < 30; i++) await next()
          let previous = await next()
          const values = []
          while (values.length < count) {
            const now = await next()
            values.push(now - previous)
            previous = now
          }
          return values
        }, frames)
        result.timing = distribution(intervals)
      }
      if (menuStill) result.menuTick = Number(offset)
      for (const field of ['theatre', 'formation', 'seed', 'site']) {
        if (params.has(field) && Number(params.get(field)) !== result[field])
          errors.push([scene, field + ' mismatch', params.get(field), result[field]])
      }
      report.scenes[request] = result
      console.log(
        scene,
        result.backend,
        result.tier,
        result.calls,
        result.triangles,
        first.toFixed(1),
        result.timing || '',
      )
    } finally {
      if (opticsCheck && report.scenes[request]) {
        const optics = await page.evaluate(() => window.optics)
        report.scenes[request].optics = optics
        if (optics.faults) errors.push([scene, optics.faults, optics.examples])
      }
      if (report.scenes[request]) await checkSurface(cdp, request)
      await page.close()
    }
  }
  if (errors.length) throw Error(JSON.stringify(errors.slice(0, 4)))
} finally {
  try {
    await Promise.all([browser?.close(), server?.close()])
  } finally {
    await rm(scratch, { force: true, recursive: true })
    await writeFile(join(output, 'metrics.json'), JSON.stringify(report, null, 2) + '\n')
  }
}
