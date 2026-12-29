import { expect, test } from 'vitest'
import { mixState } from '../../audio'
import { density, shockSlope, soundSpeed } from '../air'
import { Clock, G, STEP, launch, neutral, senseLoad } from '../flight'
import { FlightRecorder } from '../recorder'
import { point } from '../navigation'
import { landingDrill, sortie } from '../mission'
import { spawn, weapons } from '../encounter'

test('pressure trim and acoustic thresholds follow the troposphere through the 8.5 km entry', () => {
  expect(density(0)).toBeCloseTo(1.225, 4)
  expect(density(4000)).toBeCloseTo(0.8191, 3)
  expect(density(8500)).toBeCloseTo(0.495, 2)
  expect(density(11000)).toBeCloseTo(0.364, 3)
  expect(density(20000)).toBeCloseTo(0.088, 3)
  expect(soundSpeed(0)).toBeCloseTo(340.3, 1)
  expect(soundSpeed(4000)).toBeCloseTo(324.6, 1)
  expect(soundSpeed(11000)).toBeCloseTo(295.07, 1)
  expect(soundSpeed(15000)).toBe(soundSpeed(11000))
  for (const mach of [1.025, 1.07, 1.3, 1.7, 2]) {
    const { sine, cosine } = shockSlope(mach)
    expect(Math.hypot(sine, cosine)).toBeCloseTo(1, 12)
    expect(Math.atan2(sine, cosine)).toBeCloseTo(Math.asin(1 / mach), 12)
  }
  expect(shockSlope(1).cosine).toBeGreaterThan(0)
})

test('the same velocity can earn a Mach kill and a sonic boom aloft but neither at sea level', () => {
  function pass(h: number) {
    const s = launch(4000)
    const m = sortie(s, true)
    m.targets.length = 0
    m.charge = 100
    s.h = h
    s.v = 0
    s.vz = 330
    spawn(m, 'drone', point(0, h, 80), 1)
    weapons(s, m, { beam: true })
    expect(m.notice).toBe(h === 4000 ? 'Mach   Overcharge / drone  +640' : 'Overcharge / drone  +320')
    expect(m.notice).not.toMatch(/[\u00b7\u2022\u2219\u22c5]/u)
    return { score: m.score, mach: mixState(s).mach }
  }
  expect(pass(40)).toEqual({ score: 320, mach: false })
  expect(pass(4000)).toEqual({ score: 640, mach: true })
})

test('the accelerometer separates a ballistic arc, a hover and a banked load', () => {
  const s = launch(4000)
  const dv = G * STEP
  for (let i = 0; i < 120; i++) senseLoad(s, 0, dv, 0)
  expect(s.gLoad).toBeCloseTo(Math.exp(-9), 10)
  const start = s.gLoad
  for (let i = 0; i < 120; i++) senseLoad(s, 0, 0, 0)
  expect(s.gLoad).toBeCloseTo(1 + (start - 1) * Math.exp(-9), 10)
  const hover = s.gLoad
  for (let i = 0; i < 120; i++) senseLoad(s, 3 * dv, -3 * dv, 0)
  expect(s.gLoad).toBeCloseTo(5 + (hover - 5) * Math.exp(-9), 10)
})

test('the indicated load preserves the short ignition transient across frame rates and tape seeks', () => {
  function approach(hz: number) {
    const s = launch(4000)
    const m = landingDrill(s)
    const clock = new Clock()
    const tape = new FlightRecorder()
    const readings = [s.gLoad]
    let expected = s.gLoad
    for (let frame = 0; frame < hz * 2; frame++)
      clock.advance(1 / hz, () => {
        const { vx, v, vz } = s
        tape.step(s, { ...neutral, burn: s.ticks >= 151 })
        const proper = Math.hypot(s.vx - vx, s.v - v - G * STEP, s.vz - vz) / (G * STEP)
        expected = proper + (expected - proper) * Math.exp(-9 * STEP)
        readings.push(s.gLoad)
        if (s.ticks === 152) {
          expect(m.twr).toBeCloseTo(4, 5)
          expect(s.gLoad).toBeLessThan(m.twr)
        }
      })
    expect(s.ticks).toBe(240)
    expect(s.gLoad).toBeCloseTo(expected, 9)
    const playback = tape.open()!
    for (const tick of [201, 119, 152, 160, 122]) {
      playback.seek(tick)
      expect(playback.flight.gLoad).toBe(readings[tick])
    }
    return readings
  }
  expect(approach(37)).toEqual(approach(120))
})
