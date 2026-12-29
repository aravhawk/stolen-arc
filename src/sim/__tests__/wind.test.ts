import { expect, test } from 'vitest'
import { mixState } from '../../audio'
import { DRIFT_DAMPING, GLIDE_RESPONSE, launch, neutral, STEP, tick } from '../flight'
import { sortie } from '../mission'
import { advection, windAt } from '../wind'

test('the first corridor opens in clear air and reverses smoothly through its shear layer', () => {
  const s = launch(4000)
  const wind = (u: number) => windAt(s, s.drop - 705 - 574 * u, 0)
  expect(windAt(s, s.h, 0)).toEqual({ x: 0, z: 0 })
  for (const edge of [0, 0.5, 1]) expect(wind(edge)).toEqual({ x: 0, z: 0 })
  for (const sign of [1, -1]) {
    const peak = wind(0.5 - sign / Math.sqrt(20))
    expect(peak.x).toBeCloseTo(sign * 3.7, 10)
    expect(peak.z).toBeCloseTo(-sign * 1.2, 10)
  }
  for (const u of [0.00001, 0.99999]) expect(Math.abs(wind(u).x)).toBeLessThan(3e-8)
})

test('the director integrates shear in either direction, omitting wind shared by both bodies', () => {
  const s = launch(4000, { seed: 916 })
  expect(s.wind).not.toBe(0)
  const h = s.drop - 843
  for (const sink of [0, 1e-7, -83, 64, 115, 390]) {
    const duration = 2.25
    const dt = duration / 2048
    let x = 0,
      z = 0
    for (let i = 0; i < 2048; i++) {
      const wind = windAt(s, h - sink * (i + 0.5) * dt, 0)
      x += wind.x * dt
      z += wind.z * dt
    }
    const advance = advection(s, h, sink, duration)
    expect(advance.x).toBeCloseTo(x, 5)
    expect(advance.z).toBeCloseTo(z, 5)
  }
  expect(advection(s, s.h, 110, 20)).toEqual({ x: 0, z: 0 })
})

test('separate drag responses, rain displacement and stereo wind follow the same moving air', () => {
  const s = launch(4000)
  s.h -= 864
  const p = s.parts[0]
  Object.assign(p, { x: 100, h: s.h })
  const local = windAt(s, s.h, STEP)
  tick(s, neutral)
  expect(s.vx).toBeCloseTo(local.x * STEP * GLIDE_RESPONSE)
  expect(s.vz).toBeCloseTo(local.z * STEP * GLIDE_RESPONSE)
  expect(p.vx).toBeCloseTo(local.x * STEP * DRIFT_DAMPING)
  expect(p.vz).toBeCloseTo(local.z * STEP * DRIFT_DAMPING)
  expect(s.airflow).toEqual({ x: local.x * STEP, z: local.z * STEP, vx: local.x, vz: local.z })
  const open = mixState(s)
  expect(open.shear).toBeLessThan(0)
  expect(open.speed).toBeCloseTo(Math.hypot(s.v, s.vx - local.x, s.vz - local.z))
  s.h = s.drop - 1120
  tick(s, neutral)
  expect(mixState(s).shear).toBeGreaterThan(0)
  s.parts[4].locked = true
  expect(mixState(s).wind).toBeLessThan(open.wind / 30)
  sortie(s, true)
  expect(mixState(s).shear).toBe(0)
})
