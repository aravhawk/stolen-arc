import * as T from 'three'
import { expect, test } from 'vitest'
import { canopyCoverage, canopyProbe, rainBand, stormLight } from './radiance'
import { patina } from './suit/patina'

test('the first visible canopy reuses the panorama prepared for each quality setting', () => {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.05, 6000)
  const head = new T.Object3D()
  head.position.z = -1
  head.updateMatrixWorld()
  for (const [budget, width] of [[1080, 512], [800, 320], [560, 192]]) {
    const sizes: number[][] = []
    const renderer = {
      domElement: { height: 720, addEventListener() {} },
      extensions: { has: () => true },
      initRenderTarget(target: T.WebGLRenderTarget) {
        sizes.push([target.width, target.height])
        target.addEventListener('dispose', () => sizes.push([]))
      },
    } as unknown as T.WebGLRenderer
    const probe = canopyProbe(renderer)
    probe.warm(budget)
    expect(probe.update(head, camera, budget)).toBe(1)
    expect(sizes).toEqual([[width, width / 2]])
  }
})

test('the weather panorama fades with angle and projected size and culls invisible canopies', () => {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.05, 6000)
  const head = new T.Object3D()
  function view(x: number, y: number, z: number, rotation = 0, height = 720) {
    head.position.set(x, y, z)
    head.rotation.y = rotation
    head.updateMatrixWorld()
    return canopyCoverage(head, camera, height)
  }
  expect(view(0, 0, -1)).toBe(1)
  expect(view(0, 0, -1, Math.PI * 0.64)).toBeGreaterThan(0)
  expect(view(0, 0, -1, Math.PI * 0.64)).toBeLessThan(1)
  expect(view(0, 0, -1, Math.PI)).toBe(0)
  expect(view(0, 0, -8)).toBeLessThan(view(0, 0, -8, 0, 1440))
  expect(view(0, 0, -80)).toBe(0)
  expect(view(0, 0, 1, Math.PI)).toBe(0)
  expect(view(2, 0, -1)).toBe(0)
  expect(view(0, 1, -1)).toBe(0)
})

test('coat slopes wrap across the tile and vanish on dry enamel', () => {
  const { grain, relief } = patina()
  const n = grain.image.width
  const d = grain.image.data!,
    g = relief.image.data!
  const height = (x: number, y: number) => d[4 * (((y + n) % n) * n + ((x + n) % n)) + 3]
  const gradient = (a: number, b: number) => Math.round((255 + a - b) / 2)
  let wet = 0,
    incorrect = 0
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = 2 * (y * n + x)
      if (
        g[i] !== gradient(height(x + 1, y), height(x - 1, y)) ||
        g[i + 1] !== gradient(height(x, y + 1), height(x, y - 1))
      )
        incorrect++
      if (height(x, y) > 0) wet++
    }
  expect(incorrect).toBe(0)
  expect(wet).toBeGreaterThan(n * n * 0.02)
  expect(wet).toBeLessThan(n * n * 0.07)
})

test('the rain veil clears gradually when crossing the lower shelf in either direction', () => {
  expect(rainBand(20)).toBe(1)
  expect(rainBand(1195)).toBeCloseTo(0.5)
  expect(rainBand(1400)).toBe(0)
  let peak = 0
  for (let h = 1000; h < 1400; h++) peak = Math.max(peak, Math.abs(rainBand(h + 1) - rainBand(h)))
  expect(peak).toBeLessThan(0.008)
})

test('warm storm tops and predawn ice clear on a descent or a theatre change', () => {
  const weather = new T.Vector4()
  expect(stormLight(weather, 0, 4000).toArray()).toEqual([1, 1, 0, 0])
  expect(stormLight(weather, 1, 8500).toArray()).toEqual([0, 0, 1, 1])
  for (let theatre = 0; theatre <= 3; theatre++) {
    const last = stormLight(weather, theatre, 8500).clone()
    for (let h = 8490; h > 0; h -= 10) {
      stormLight(weather, theatre, h)
      for (let i = 0; i < 4; i++) {
        const change = last.getComponent(i) - weather.getComponent(i)
        if (change < 0 || change > 0.018) throw Error('Light jump at ' + h + ' m')
      }
      last.copy(weather)
    }
    expect(weather.toArray()).toEqual([0, 0, 0, 0])
  }
  stormLight(weather, 0, 3600)
  expect(stormLight(weather, 3, 3600).toArray()).toEqual([0, 0, 0, 0])
})
