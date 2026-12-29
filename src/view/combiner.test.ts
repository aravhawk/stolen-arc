import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, neutral, STEP } from '../sim/flight'
import { deckSink, dropCue, ignition } from '../sim/guidance'
import { landingDrill, missionTick, sortie } from '../sim/mission'
import { clearance, speed } from '../sim/navigation'
import { opening, sweep } from './closure'
import { combiner } from './combiner'
import { altitudeStep } from './scales'

const gap = (v: T.Vector4) => Math.atan2(v.z, v.w)

test('the combiner blanks on separation and hands the capture index to the launcher', () => {
  const s = launch(4000)
  const out = new T.Vector4()
  expect(combiner(out, s, false, true).w).toBeLessThan(0)
  s.parts[4].locked = true
  combiner(out, s, false, true)
  expect(gap(out)).toBeCloseTo(opening(dropCue(s).focus!.gap, 9), 6)
  expect(out.x).toBe((s.h / 10) % 5)
  expect(out.y).toBe((s.v / 2) % 5)
  const m = sortie(s, true)
  s.vx = 37
  for (let i = 0; i <= s.run.suit.capacity; i++) {
    if (i) m.locks.push(i)
    combiner(out, s, false, true)
    expect(gap(out)).toBeCloseTo(sweep * (1 - i / s.run.suit.capacity), 6)
    expect(out.y).toBeCloseTo((speed(s) / 5) % 5, 6)
  }
  expect(combiner(out, s, false, false).w).toBeLessThan(0)
  expect(gap(combiner(out, s, true, false))).toBeCloseTo(sweep / 2, 6)
})

test('the exterior burn index follows the powered stop and both tapes follow the pitching deck', () => {
  const s = launch(4000)
  landingDrill(s)
  const out = new T.Vector4()
  let peak = 0,
    minimum = Infinity,
    heave = 0
  // Fly through the ignition cue, including the first negative margin.
  for (let i = 0; i < 4 / STEP && s.status === 'fall'; i++) {
    const { available } = ignition(s)
    const h = clearance(s)
    combiner(out, s, false, true)
    expect(gap(out)).toBeCloseTo(opening(available, 36), 6)
    expect(out.x).toBeCloseTo((h / altitudeStep(h, true)) % 5, 6)
    expect(out.y).toBeCloseTo(deckSink(s) % 5, 6)
    heave = Math.max(heave, Math.abs(deckSink(s) - s.v))
    peak = Math.max(peak, gap(out))
    minimum = Math.min(minimum, gap(out))
    if (available < 0) break
    missionTick(s, neutral)
  }
  expect(peak).toBeGreaterThan(0.9)
  expect(minimum).toBe(0)
  expect(heave).toBeGreaterThan(0.1)
})
