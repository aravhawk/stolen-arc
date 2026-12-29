import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Exercise the game's vertex shader with opaque fragments. A wake
// 60 m below the lens must cover no pixels as it crosses the eye plane.
// The same plume in front of the lens must remain visible.
function trailCoverage(vertex) {
  const gl = new OffscreenCanvas(64, 64).getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  const program = gl.createProgram()
  function attach(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, `#version 300 es
    #define attribute in
    #define varying out
    #define uv vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1))
    #define position vec3(uv-.5,0.)
    const mat4 viewMatrix=mat4(1.);
    // Square 90 degree lens with a 5 cm near plane and infinite far plane.
    const mat4 projectionMatrix=mat4(1.,0.,0.,0., 0.,1.,0.,0., 0.,0.,-1.,-1., 0.,0.,-.1,0.);
    ${vertex}`)
  attach(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    out vec4 color;
    void main(){color=vec4(1.);}`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const pixels = new Uint8Array(64 * 64 * 4)
  const count = (y, z) => {
    gl.vertexAttrib4f(gl.getAttribLocation(program, 'centerSize'), 0, y, z, 0.4)
    gl.vertexAttrib4f(gl.getAttribLocation(program, 'trail'), 0, 0.57, 0.2, 0.19)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    return pixels.reduce((n, p, i) => n + Number(i % 4 === 0 && p > 0), 0)
  }
  const visible = count(0, -2)
  const stray = [-0.14, -0.08, -0.051, 0, 0.08].map((z) => count(-60, z))
  gl.deleteProgram(program)
  return { visible, stray, error: gl.getError() }
}

// Compare the presented pixels. Reading a texture before presentation
// cannot detect a lost transparent layer in the browser compositor.
function compare([gpu, gl, bare]) {
  const pixels = async (png) => {
    const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const { width, height } = image
    const canvas = new OffscreenCanvas(width, height)
    const c = canvas.getContext('2d', { willReadFrequently: true })
    c.drawImage(image, 0, 0)
    image.close()
    return c.getImageData(0, 0, width, height).data
  }
  return Promise.all([gpu, gl, bare].map(pixels)).then(([a, b, c]) => {
    let peak = 0,
      total = 0,
      above = 0,
      changed = 0,
      coated = 0,
      central = 0
    for (let i = 0; i < a.length; i += 4) {
      let worst = 0,
        change = 0
      for (let k = i; k < i + 3; k++) {
        const d = Math.abs(a[k] - b[k])
        total += d
        worst = Math.max(worst, d)
        change = Math.max(change, Math.abs(a[k] - c[k]))
      }
      peak = Math.max(peak, worst)
      if (worst > 8) above++
      if (change > 3) coated++
      if (change) {
        changed++
        const x = (((i / 4) % innerWidth) + 0.5) / innerWidth,
          y = (Math.floor(i / (4 * innerWidth)) + 0.5) / innerHeight
        if (Math.abs(x - 0.5) < 0.12 && Math.abs(y - 0.5) < 0.12) central++
      }
    }
    const count = a.length / 4
    return { count, peak, mean: total / (3 * count), above, changed, coated, central }
  })
}

export async function lensCheck(page, output) {
  const shader = await readFile(new URL('../src/view/shaders/vapor.vert.glsl', import.meta.url), 'utf8')
  const trail = await page.evaluate(trailCoverage, shader)
  assert.equal(trail.error, 0)
  assert.ok(trail.visible > 0, 'missing visible vapor trail')
  assert.ok(trail.stray.every((pixels) => pixels === 0), 'off-axis vapor flashed across the lens')
  const report = { trail }
  for (const shot of ['ingress', 'carrier-hoverslam', 'seal']) {
    const capture = async (name) =>
      (await page.screenshot({ path: join(output, shot + '-' + name + '.png') })).toString('base64')
    async function load(gl, advance) {
      const url = new URL(page.url())
      url.search = new URLSearchParams({ debug: '', shot, ...(gl ? { backend: 'gl' } : {}) }).toString()
      if (advance !== undefined) url.searchParams.set('advance', advance)
      await page.goto(url.href)
      await page.waitForFunction(() => window.__hardDeckDebug?.stats().presented > 0)
      const stats = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const error = document.querySelector('#world').getContext('webgl2').getError()
        return { ...window.__hardDeckDebug.stats(), error }
      })
      assert.equal(stats.backend, gl ? 'WebGL2' : 'WebGPU + WebGL2')
      assert.equal(stats.error, 0)
      return capture((gl ? 'gl' : 'gpu') + (advance ?? ''))
    }
    async function withoutTape(name) {
      const tape = page.locator('#tactical')
      await tape.evaluate((c) => (c.style.visibility = 'hidden'))
      const pixels = await capture(name)
      await tape.evaluate((c) => (c.style.visibility = ''))
      return pixels
    }
    if (shot === 'seal') {
      // The blade hides a camera change. No background pixel may
      // leak through the gasket during either tick of pressure dwell.
      const closed = await load(false, 30)
      const held = await load(false, 31)
      const gl = await load(true, 30)
      const seal = await page.evaluate(compare, [closed, gl, held])
      assert.equal(seal.changed, 0, 'pressure dwell must hold the same image')
      assert.equal(seal.coated, 0, 'scene leaked through closed stops')
      assert.ok(seal.mean < 0.6 && seal.above < seal.count * 0.0002, 'closed visor differs on WebGL')
      const opening = await page.evaluate(compare, [await load(false, 37), await load(true, 37), closed])
      assert.ok(opening.central > opening.count * 0.04, 'visor failed to open')
      assert.ok(opening.mean < 0.6 && opening.above < opening.count * 0.0002, 'moving stops differ on WebGL')
      report.seal = { closed: seal, opening }
      continue
    }
    const gpu = await load(false)
    const backing = shot === 'carrier-hoverslam' ? await withoutTape('gpu-shaded') : undefined
    await page.locator('#world + canvas').evaluate((c) => (c.style.visibility = 'hidden'))
    const bare = await capture('bare')
    const gl = await load(true)
    const stats = await page.evaluate(compare, [gpu, gl, bare])
    if (backing) {
      // Keep the deck still and isolate the backing from the tape glyphs.
      // A clean camera must recover the edges without moving the sight.
      const shade = await withoutTape('gl-shaded')
      await page.evaluate(() => {
        document.getElementById('hud').hidden = true
        window.dispatchEvent(new Event('resize'))
      })
      const mask = await page.evaluate(compare, [shade, backing, await capture('clear')])
      assert.equal(mask.central, 0, 'instrument shade moved into the sight')
      assert.ok(mask.coated > mask.count * 0.2, 'missing instrument shade')
      assert.ok(mask.mean < 0.6 && mask.above < mask.count * 0.0002, 'mismatched instrument backings')
      stats.shaded = mask.coated
    }
    report[shot] = stats
    assert.ok(stats.coated > stats.count * 0.04, shot + ' missing optical layer')
    assert.equal(stats.central, 0, shot + ' obstructed sightline')
    assert.ok(stats.mean < 0.6 && stats.above < stats.count * 0.0002, shot + ' mismatched composites')
  }
  return report
}
