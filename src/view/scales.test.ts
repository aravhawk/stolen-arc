import { expect, test } from 'vitest'
import { altitudeStep, bearing, graduation, gaugeHeight } from './scales'

test('the zero and the limit mark coincide through the full optical handoff', () => {
  for (let i = 0; i <= 20; i++) {
    const glass = i / 20
    const a = graduation(0, glass)
    expect([a.u, a.v, a.angle]).toEqual([0, 0, 0])
    const high = graduation(-8, glass),
      low = graduation(8, glass)
    expect(high.u).toBe(low.u)
    expect(high.v).toBe(-low.v)
    expect(low.v).toBeGreaterThan(85)
    expect(low.v).toBeLessThanOrEqual(88)
  }
})

test('projected ticks stay normal to their arc while the seal engages', () => {
  for (let i = 1; i <= 20; i++) {
    const glass = i / 20
    for (const d of [-9.6, -4.7, 0.25, 3, 9.6]) {
      const a = graduation(d, glass)
      const b = graduation(d + 0.001, glass)
      const normal = (b.u - a.u) * Math.cos(a.angle) - (b.v - a.v) * Math.sin(a.angle)
      expect(Math.abs(normal)).toBeLessThan(1e-6)
      expect(b.v).toBeGreaterThan(a.v)
    }
  }
  // The outer limit cursor sits inside the 172 px optical keepout.
  const tip = graduation(10)
  expect(tip.u).toBeGreaterThan(60)
  expect(tip.v).toBeLessThan(100)
})

test('deck magnification is continuous through the last 55 m of a committed burn', () => {
  expect(altitudeStep(12, false)).toBe(10)
  expect(altitudeStep(14, true)).toBe(1)
  expect(altitudeStep(56, true)).toBe(5)
  let prior = graduation(3 / 5),
    peak = 0,
    reversed = false
  // The fastest descent advances at 75 m/s and the solver runs at 120 Hz.
  for (let height = 65; height >= 0; height -= 75 / 120) {
    const a = graduation(3 / altitudeStep(height, true))
    peak = Math.max(peak, Math.hypot(a.u - prior.u, a.v - prior.v))
    if (a.v < prior.v) reversed = true
    prior = a
  }
  expect(reversed).toBe(false)
  expect(peak).toBeLessThan(1)
})

test('the compass returns to carrier north across multiple port and starboard revolutions', () => {
  for (const turns of [-48, -4, -2, -1, 0, 1, 9, 120]) {
    expect(bearing(turns * 360)).toBe('000')
    expect(bearing(turns * 360 - 30)).toBe('330')
    expect(bearing(turns * 360 + 30)).toBe('030')
  }
})
test('the moving altitude scale stays below the challenge clock in portrait', () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [768, 1024],
  ]) {
    const scale = Math.min(width / 706, height / 944)
    const targetBottom = Math.min(height * 0.153, width * 0.23, 152) + 40
    const firstLabel = gaugeHeight(width / scale, height / scale) + graduation(-10, 0).v
    expect((firstLabel - 9) * scale).toBeGreaterThan(targetBottom)
  }
})

test('short-screen dials clear the touch detent but keep their position on taller panels', () => {
  const scale = 0.55,
    h = 320 / scale
  const thumb = (320 - 64 - 44) / scale
  const center = gaugeHeight(568 / scale, h, thumb)
  expect((center + 107) * scale).toBeLessThan(thumb * scale - 23)
  expect((center - 107) * scale).toBeGreaterThan(65)
  expect(gaugeHeight(1280, 720)).toBe(360)
  expect(gaugeHeight(706, 1520, 1200)).toBeCloseTo(1520 * 0.263)
})
