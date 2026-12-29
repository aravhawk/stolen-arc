// Production build only. Use an isolated headless tab and the real device
// bindings. The debug interface supplies observations, never commands.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

export const sizes = {
  phone: { width: 390, height: 844 },
  laptop: { width: 1440, height: 900 },
  uhd: { width: 3840, height: 2160 },
  card: { width: 1280, height: 720 },
  trailer: { width: 1920, height: 1080 },
}

export async function qualify(directory, labels, run) {
  const location = resolve(directory)
  await mkdir(location, { recursive: true })
  const original = process.env.TMPDIR
  const scratch = await mkdtemp(join(tmpdir(), 'flight-check-'))
  let server, browser
  const stop = () => {
    process.exitCode = 1
    void browser?.close()
  }
  const failures = []
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, stop)
  try {
    process.env.TMPDIR = scratch
    server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
    browser = await chromium.launch({
      headless: true, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
      ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--mute-audio'],
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-software-rasterizer',
        '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--enable-unsafe-webgpu'],
    })
    const info = await browser.newBrowserCDPSession()
    const { gpu } = await info.send('SystemInfo.getInfo')
    const renderer = gpu.devices[0]?.deviceString
    console.log(browser.version(), renderer)
    assert.match(renderer, /RTX 5070 Ti/i)
    assert.match(renderer, /Vulkan/i)
    assert.doesNotMatch(renderer, /swiftshader|llvmpipe|software|lavapipe/i)
    for (const k of ['gpu_compositing', 'webgl']) assert.match(gpu.featureStatus[k], /^enabled/)
    const base = server.resolvedUrls.local[0]
    for (const label of labels) {
      const viewport = sizes[label], mobile = label === 'phone'
      assert(viewport, label)
      const page = await browser.newPage({
        viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1,
        reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference',
      })
      const output = join(location, label)
      await mkdir(output, { recursive: true })
      const report = { viewport, mobile, renderer, browser: browser.version(), failures }
      page.on('pageerror', e => { failures.push(e.stack); console.error(e) })
      page.on('response', r => { if (r.status() >= 400) failures.push([r.status(), r.url()]) })
      page.on('console', m => {
        if (m.type() === 'error' || /GL_INVALID|WebGLProgram: Shader Error/i.test(m.text())) {
          failures.push(m.text())
          console.error(m.text().slice(0, 500))
        }
      })
      async function start(route = '?debug&jump') {
        await page.goto(base + route)
        await page.waitForFunction(() => !document.getElementById('opening') && !!window.__hardDeckDebug)
        await page.evaluate(async () => { await document.fonts.ready })
        await page.waitForTimeout(250)
      }
      const snap = async name => {
        const png = await page.screenshot({ path: join(output, name + '.png') })
        assert.equal(png.readUInt32BE(16), viewport.width, name)
        assert.equal(png.readUInt32BE(20), viewport.height, name)
      }
      try {
        await run({ label, viewport, mobile, report, page, output, start, snap })
        assert.deepEqual(failures, [])
      } finally {
        await writeFile(join(output, 'check.json'), JSON.stringify(report, null, 2))
        await page.close()
      }
    }
  } finally {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(signal, stop)
    await browser?.close()
    await server?.close()
    if (original === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = original
    await rm(scratch, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [, , dir, ...screens] = process.argv
  await qualify(dir, screens.length ? screens : ['phone', 'laptop', 'uhd'], async ({ start, page, snap, mobile, report }) => {
    await start()
    await snap('welcome')
    const button = page.locator('#start-training')
    if (mobile) await button.tap()
    else await button.click()
    await page.waitForTimeout(2820)
    await snap('opening')
    const skip = page.locator('#skip-opening')
    if (mobile) await skip.tap()
    else await skip.click()
    await page.waitForTimeout(630)
    await snap('start')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(230)
    await snap('pause')
    report.pause = await page.locator('dialog[open]').innerText({ timeout: 3000 })
  })
}
