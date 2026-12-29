import { expect, test } from 'vitest'
import { launch, neutral, STEP, type Flight, G, flightMass, suitedMass } from '../flight'
import { missionTick, sortie } from '../mission'
import { advanceCanopies, bearingLoad, releasing, releaseTime, rescue, type Crew } from '../rescue'
import { reaching } from '../guidance'

const companion = (s: Flight) => ({
  h: s.h,
  x: s.x + 0.9,
  z: s.z + 0.7,
  vx: s.vx,
  v: s.v,
  vz: s.vz,
})

test('a pilot crossing the sight never changes hands until the reach is broken', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  s.v = s.vx = s.vz = 0
  const p = (m.pod = { ...companion(s), x: s.x + 0.02, z: s.z + 6 })
  rescue(s, m)
  const hold = m.pod.grip!
  expect(hold.hand).toBe(1)
  p.x = s.x - 0.02
  rescue(s, m)
  expect(m.pod.grip).toBe(hold)
  p.z = s.z + 8
  rescue(s, m)
  expect(m.pod.grip).toBeUndefined()
  p.z = s.z + 1.4
  expect(rescue(s, m)).toBe(true)
  expect(m.chute?.grip?.hand).toBe(0)
})

test('a newly spawned pilot never takes over a loaded rescue or steals a second score', () => {
  const s = launch(4000, { mode: 'endless' })
  const m = sortie(s, true)
  s.vz = 0
  s.v = 44
  m.pod = companion(s)
  m.targets = []
  missionTick(s, neutral)
  const a = m.chute!
  expect(m.wave).toBe(2)
  expect(m.pod).toBeDefined()
  expect(bearingLoad(m)).toBe(a)
  for (let i = 0; i < 18; i++) missionTick(s, { ...neutral, assist: true, fire: true })
  expect(s.v).toBeGreaterThan(43)
  expect(releasing(m)).toBe(a)
  expect(reaching(s)).toBe(true)
  expect(m.rescued).toBe(1)
  expect(m.trigger).toBe(false)
  for (let i = 0; i < 68; i++) missionTick(s, neutral)
  expect(releasing(m)).toBeUndefined()
  expect(reaching(s)).toBe(false)
  m.pod = companion(s)
  missionTick(s, neutral)
  expect(m.rescued).toBe(2)
  expect(m.deployed).toEqual([a])
  expect(m.chute).not.toBe(a)
  const { h, age } = a
  for (let i = 0; i < 6; i++) missionTick(s, neutral)
  expect(a.h).toBeLessThan(h)
  expect(a.age).toBeCloseTo(age + 6 * STEP, 10)
})

test('the last rescue stays coupled through release and continues to descend on the return leg', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  m.wave = 3
  m.targets = []
  m.pod = companion(s)
  missionTick(s, neutral)
  const chute = m.chute!
  while (chute.age < releaseTime) {
    expect(m.phase).toBe('combat')
    missionTick(s, neutral)
  }
  expect(m.phase).toBe('return')
  const before = chute.h
  for (let i = 0; i < 20; i++) missionTick(s, neutral)
  expect(chute.h).toBeLessThan(before)
  expect(chute.age).toBeGreaterThan(releaseTime + 19 * STEP)
})

test('an ascending harness experiences downward drag and splashed canopies leave the formation', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const a: Crew = { ...companion(s), age: 3, heading: 1, v: -12 }
  m.deployed.push(a, { ...a, h: 0.03, v: 7 })
  m.chute = { ...a, h: 0.04, v: 7 }
  advanceCanopies(s, m)
  expect(a.v).toBeGreaterThan(-12 + 9.81 * STEP)
  expect(m.deployed).toEqual([a])
  expect(m.chute).toBeUndefined()
})


test('the first impulse conserves combined momentum after accounting for the unreefed crew weight', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const crew = (m.chute = { ...companion(s), age: 0, heading: 0, vx: 7, v: 31, vz: -9 })
  expect(suitedMass).toBeCloseTo(flightMass(s.parts.length), 10)
  const total = (k: 'vx' | 'v' | 'vz') => s[k] * suitedMass + crew[k] * 90
  const before = [total('vx'), total('v'), total('vz')]
  advanceCanopies(s, m)
  expect(total('vx')).toBeCloseTo(before[0], 9)
  expect(total('v')).toBeCloseTo(before[1] + 90 * G * STEP, 9)
  expect(total('vz')).toBeCloseTo(before[2], 9)
})
