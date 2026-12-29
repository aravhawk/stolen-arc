import { expect, test } from 'vitest'
import { mixState } from '../audio'
import { launch, powered, STEP } from '../sim/flight'
import { aperture, sealAge } from './iris'
import { focusOnLatch } from './intercept'
import { stage } from './stage'

test('the aperture closes exactly on the acoustic seal, never at the first probe contact', () => {
  const flight = launch(4000)
  expect(aperture(sealAge(flight))).toBe(1)
  expect(mixState(flight).sealed).toBe(false)
  const helmet = flight.parts[4]
  helmet.locked = true
  expect(aperture(sealAge(flight))).toBe(1)
  expect(mixState(flight).sealed).toBe(true)
  // A clamp can seat between simulation steps. The shutter must cover the
  // first powered frame even when it misses the exact instant of contact.
  for (let i = 0; i < 31; i++) {
    const duration = 0.18 + 0.0034 * i
    helmet.coupling = { at: 500, duration, x: 1, y: -0.21, z: 2, closing: 14 }
    const first = 500 + Math.ceil(duration / STEP)
    for (let tick = first - 14; tick <= first + 23; tick++) {
      flight.ticks = tick
      const age = sealAge(flight)
      expect(mixState(flight).sealed).toBe(tick >= first)
      expect(powered(flight, 4)).toBe(age >= 0)
      if (tick === first || tick === first + 1) expect(aperture(age)).toBe(0)
      if (tick < first - 13 || tick > first + 22) expect(aperture(age)).toBe(1)
      if (tick === first - 1) expect(aperture(age)).toBeGreaterThan(0)
    }
  }
})

test('the brow leaves room for the closing crown, then seals and opens with the chin guard', () => {
  const flight = launch(4000)
  const helmet = flight.parts[4]
  helmet.locked = true
  // Pick a load 1 ms beyond an exact tick. Even a very late unpowered
  // frame must keep the external camera on the pressure helmet.
  helmet.coupling = { at: 100, duration: 34 * STEP + 0.001, x: 1, y: -0.21, z: 2, closing: 14 }
  flight.ticks = 134
  expect(focusOnLatch(flight)?.iris).toBe(false)
  expect(aperture(-0.025, -1)).toBeGreaterThan(0.72)
  expect(aperture(-0.025, 1)).toBeLessThan(0.5)
  // The lower jaw pauses at its stop for the last visible frame.
  expect(aperture(-0.015, -1)).toBeGreaterThan(0.6)
  expect(aperture(-0.015, 1)).toBeGreaterThan(0.42)
  expect(aperture(-0.015, 1)).toBeLessThan(0.5)
  flight.ticks++
  expect(focusOnLatch(flight)?.iris).toBe(true)
  for (const side of [-1, 1] as const) {
    expect(aperture(sealAge(flight), side)).toBe(0)
    expect(aperture(0.09, side)).toBe(aperture(0.09))
    for (let ms = -98; ms < 0; ms++)
      expect(aperture((ms + 1) / 1000, side)).toBeLessThanOrEqual(aperture(ms / 1000, side))
  }
})

test('the visible opening moves monotonically on each side of the pressure dwell', () => {
  const drop = Array.from({ length: 61 }, (_, tick) => aperture(sealAge(stage('seal', tick)!.s)))
  expect(drop[0]).toBe(1)
  expect(drop[30]).toBe(0)
  expect(drop[60]).toBe(1)
  for (let tick = 1; tick <= 30; tick++) expect(drop[tick]).toBeLessThanOrEqual(drop[tick - 1])
  for (let tick = 31; tick <= 60; tick++) expect(drop[tick]).toBeGreaterThanOrEqual(drop[tick - 1])
})
