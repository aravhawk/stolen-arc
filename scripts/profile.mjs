import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Optional instrumentation injected by the Playwright harness only.
// Query results are consumed after the GPU has signalled completion.
// No readPixels or synchronous GPU finish runs inside the measurement.
export function profile() {
  const call = requestAnimationFrame.bind(window)
  const data = (window.frameProfile = [])
  const pending = []
  let bytes = 0,
    streamed = 0,
    writes = 0,
    readbacks = 0,
    framebuffers = 0,
    links = 0,
    previous = 0
  const api = WebGL2RenderingContext.prototype
  const callsOver1ms = []
  for (const [host, methods] of [
    [Number.prototype, ['toLocaleString']],
    [api, ['texImage2D', 'texSubImage2D', 'texStorage2D', 'bufferData', 'readPixels', 'getBufferSubData']],
    [CanvasRenderingContext2D.prototype, ['fillText', 'measureText', 'drawImage']],
    [HTMLCanvasElement.prototype, ['toBlob']],
    [Worker.prototype, ['postMessage']],
    [window, ['createImageBitmap']],
  ]) {
    for (const k of methods) {
      const raw = host[k]
      if (!raw) continue
      host[k] = function (...args) {
        const start = performance.now()
        const value = raw.apply(this, args)
        const cost = performance.now() - start
        if (cost >= 1) callsOver1ms.push([k, +cost.toFixed(2)])
        return value
      }
    }
  }
  const upload = api.bufferData
  const rewrite = api.bufferSubData
  const link = api.linkProgram
  const allocate = api.createFramebuffer
  api.createFramebuffer = function () {
    framebuffers++
    return allocate.call(this)
  }
  api.bufferData = function (...args) {
    if (args[0] === this.PIXEL_PACK_BUFFER) readbacks++
    else bytes += typeof args[1] === 'number' ? args[1] : args[1]?.byteLength || 0
    return upload.apply(this, args)
  }
  // bufferData allocates storage. Count writes to existing buffers
  // independently, including WebGL2 typed-array subranges (in elements).
  api.bufferSubData = function (...args) {
    const data = args[2]
    const stride = data.BYTES_PER_ELEMENT ?? 1
    streamed += args[4] ? args[4] * stride : data.byteLength - (args[3] || 0) * stride
    writes++
    return rewrite.apply(this, args)
  }
  api.linkProgram = function (...args) {
    links++
    return link.apply(this, args)
  }
  let gl, timer
  window.requestAnimationFrame = (callback) =>
    call((stamp) => {
      const inspect = window.__hardDeckDebug
      if (!inspect || !window.qualification?.current) return callback(stamp)
      if (!gl) {
        gl = document.querySelector('#world').getContext('webgl2')
        timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
        window.preflightCalls = callsOver1ms.splice(0)
        bytes = streamed = writes = links = readbacks = framebuffers = 0
      }
      const current = inspect.stats().presented
      if (stamp === previous) return callback(stamp)
      const collecting = timer && !gl.getQuery(timer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)
      while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, sample } = pending.shift()
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT))
          sample.gpu = +(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6).toFixed(2)
        gl.deleteQuery(query)
      }
      const query = collecting && gl.createQuery()
      if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
      const start = performance.now()
      callback(stamp)
      const end = performance.now()
      if (query) gl.endQuery(timer.TIME_ELAPSED_EXT)
      const { presented, calls, triangles } = inspect.stats()
      const sample = {
        stamp: +stamp.toFixed(2),
        frame: previous ? +(stamp - previous).toFixed(2) : 0,
        delay: +(start - stamp).toFixed(2),
        cpu: +(end - start).toFixed(2),
        phase: window.qualification.phase,
        bytes,
        streamed,
        writes,
        readbacks,
        framebuffers,
        links,
        calls,
        triangles,
        ...(callsOver1ms.length ? { slow: callsOver1ms.splice(0) } : {}),
      }
      if (presented > current) {
        data.push(sample)
        previous = stamp
        bytes = streamed = writes = links = readbacks = framebuffers = 0
        if (query) pending.push({ query, sample })
      } else if (query) gl.deleteQuery(query)
    })
}

export function distribution(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  const q = (p) => +sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)]?.toFixed(2)
  return {
    frames: values.length,
    fps: +((1000 * values.length) / values.reduce((a, b) => a + b, 0)).toFixed(2),
    median: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: q(1),
    over20: values.filter((d) => d > 20).length,
  }
}

export async function startSampling(page, phase) {
  await page.evaluate((phase) => {
    window.qualification = { tasks: [], phase, frames: [], current: true }
    const log = window.qualification
    const observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) log.tasks.push(e.toJSON())
    })
    observer.observe({ type: 'long-animation-frame' })
    window.stopObserving = () => observer.disconnect()
    let last
    function sample(now) {
      if (last) log.frames.push([log.phase, now - last, now, +(performance.now() - now).toFixed(2)])
      last = now
      if (log.current) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  }, phase)
}

export async function stopSampling(page, output, route) {
  const { frames, tasks } = await page.evaluate(() => {
    window.qualification.current = false
    window.stopObserving()
    return window.qualification
  })
  if (process.env.PROFILE) {
    route.timeOrigin = await page.evaluate(() => performance.timeOrigin)
    const samples = await page.evaluate(() => window.frameProfile.splice(0))
    await writeFile(join(output, 'profile.json'), JSON.stringify(samples) + '\n')
    route.preflightCalls = await page.evaluate(() => window.preflightCalls?.splice(0))
    assert.ok(samples.length > 20, 'missing render samples')
    route.profile = {}
    for (const k of ['cpu', 'gpu', 'bytes', 'streamed', 'writes', 'delay']) {
      const top = samples.filter((s) => s[k] > 0).sort((a, b) => b[k] - a[k])
      if (top.length) {
        const p95 = top[Math.floor(0.05 * top.length)][k]
        route.profile[k] = { samples: top.length, p95, peak: top[0][k], at: top[0].stamp }
        console.log(k, 'p95', p95, 'peak', top[0][k], 'at', top[0].stamp)
      }
    }
    route.profile.bytesPerFrame = Math.round(samples.reduce((n, s) => n + s.streamed, 0) / samples.length)
    route.profile.uploads = samples.filter((s) => s.bytes > 0).length
    route.profile.readbacks = samples.reduce((n, s) => n + s.readbacks, 0)
    route.profile.framebuffers = samples.reduce((n, s) => n + s.framebuffers, 0)
    route.profile.links = samples.reduce((n, s) => n + s.links, 0)
  }
  const byPhase = [...new Set(frames.map(([name]) => name))]
  if (frames.length) {
    route.timing = distribution(frames.map((f) => f[1]))
    route.hitches = frames
      .flatMap(([name, duration, stamp, lag], i) =>
        duration > 20
          ? [{ name, duration: +duration.toFixed(1), stamp, lag, previousLag: frames[i - 1]?.[3] }]
          : [],
      )
      .slice(0, 32)
    if (tasks.length) await writeFile(join(output, 'long-frames.json'), JSON.stringify(tasks, null, 2) + '\n')
    route.phases = Object.fromEntries(
      byPhase.map((name) => [name, distribution(frames.filter((f) => f[0] === name).map((f) => f[1]))]),
    )
  }
  route.glError = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
  assert.equal(route.glError, 0)
  assert.ok(frames.length > 0, 'no display samples recorded')
}

// Reconstruct the first fully seated tick from the observed mechanical
// strokes, independent of the game's persisted personal best. The last
// probe can already be attached for several frames before this instant.
export function seatTick(flight) {
  if (!flight.parts.every((p) => p.locked && p.coupling)) return
  return Math.max(...flight.parts.map(({ coupling: c }) => c.at + Math.ceil(c.duration / (1 / 120))))
}
