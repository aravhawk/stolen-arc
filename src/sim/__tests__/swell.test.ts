import { test, expect } from 'vitest'
import { advance, point, surface } from '../navigation'
import { deck, swells, swellPhase, waterHeight } from '../swell'
import { launch, neutral, releaseZ, relative, STEP } from '../flight'
import { missionTick } from '../mission'

test('the drop corridor stays astern across the final contact without moving the ship', () => {
  const s = launch(4000, {}, releaseZ),
    local = launch(4000)
  for (const [i, p] of s.parts.entries()) expect(relative(s, p)).toEqual(relative(local, local.parts[i]))
  expect(s.z).toBeLessThan(-500)
  s.parts.slice(0, 6).forEach((p) => (p.locked = true))
  Object.assign(s.parts[6], { h: s.h - 2, x: s.x, z: s.z })
  missionTick(s, neutral)
  expect(s.mission?.phase).toBe('combat')
  expect(s.z).toBe(releaseZ)
})
test('ship responds to long swell, limiting bow excursions and heave speed', () => {
  for (const { omega, k } of swells) expect(omega ** 2).toBeCloseTo(9.81 * k)
  let vmax = 0,
    roll = 0,
    bow = 0
  for (let i = 0; i < 12000; i++) {
    const t = i * STEP,
      { h, dx, dz } = deck(t)
    vmax = Math.max(vmax, Math.abs(h - deck(t - STEP).h) / STEP)
    roll = Math.max(roll, Math.abs(dx))
    bow = Math.max(bow, Math.abs(dz * 247))
  }
  expect(vmax).toBeGreaterThan(0.68)
  expect(vmax).toBeLessThan(1.31)
  expect(roll).toBeGreaterThan(0.038)
  expect(bow).toBeLessThan(6)
})

test('radar datum follows the material point after horizontal swell displacement', () => {
  let maxError = 0
  for (let i = 0; i < 1200; i++) {
    const t = i * 0.71,
      x = 58 * Math.sin(i * 0.13),
      z = i - 861
    let u = x,
      v = z,
      h = 0
    for (const [j, w] of swells.entries()) {
      const a = w.k * (w.x * x + w.z * z) + swellPhase(j, t)
      u += w.x * w.amplitude * Math.cos(a)
      v += w.z * w.amplitude * Math.cos(a)
      h += w.amplitude * Math.sin(a)
    }
    maxError = Math.max(maxError, Math.abs(h - waterHeight(t, u, v)))
  }
  expect(maxError).toBeLessThan(0.0001)
})
test('a glancing water strike stops the integrator inside the tick even during a pull-up', () => {
  const dt = STEP * 0.25
  for (const [sink, down] of [
    [0.42, -120],
    [48, 17],
    [-0.012, 50],
    [40, 0],
  ]) {
    const s = Object.assign(launch(4000), {
      h: (sink + 0.5 * down * dt) * dt,
      v: sink,
      vx: -62,
      vz: 78,
      x: 0,
      z: -320,
    })
    const response = 5,
      gain = (1 - Math.exp(-STEP * response)) / STEP
    advance(s, point(s.vx + 35 / gain, -s.v - down / gain, s.vz - 9 / gain), response, 400)
    expect(s.h).toBe(0)
    expect(s.v).toBeCloseTo(sink + down * dt, 10)
    expect(s.vx).toBeCloseTo(-62 + 35 * dt, 10)
    expect(s.vz).toBeCloseTo(78 - 9 * dt, 10)
    expect(s.x).toBeCloseTo((-62 + 35 * dt * 0.5) * dt, 10)
    expect(s.z).toBeCloseTo(-320 + (78 - 9 * dt * 0.5) * dt, 10)
  }
})

test('deck forecasts resolve the exact phase between ticks and after a replay seek', () => {
  for (const at of [0, 1, 2048, 4096, 1.26, 1.07, 1.26, -0.4, 0, 8192, 0]) {
    const t = at * STEP
    const { h, dx, dz } = deck(t)
    expect(surface(t, 13, -71)).toBe(h + 13 * dx - 71 * dz)
    expect(surface(t, -7, 62)).toBe(h - 7 * dx + 62 * dz)
  }
})
