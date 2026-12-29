import { expect, test } from 'vitest'
import { directFire, spawn } from '../encounter'
import { launch, neutral, STEP, suitedMass } from '../flight'
import { missionTick, sortie } from '../mission'
import { delta, norm, orient, point } from '../navigation'
import { ramAcceleration, ramWeight, ramWindow, strike } from '../ram'

function setup() {
  const s = launch(4000)
  const m = sortie(s, true)
  m.targets = []
  m.pod = undefined
  return { s, m }
}

test('manual lead intercepts a crossing missile before the quarter-second deadline', () => {
  const { s, m } = setup()
  const t = spawn(m, 'strike', point(0, s.h, 30), 22)
  orient(m.axes, 0, -1.05, 0)
  missionTick(s, { ...neutral, ram: true, fire: true })
  expect(m.ramLock).toBeUndefined()
  expect(m.trigger).toBe(false)
  for (let i = 1; i < 30 && t.hp > 0; i++) {
    missionTick(s, neutral)
    expect(m.twr * 9.81).toBeLessThanOrEqual(ramAcceleration + 1e-7)
  }
  expect(t.hp).toBeLessThanOrEqual(0)
  expect(norm(delta(s, t))).toBeLessThan(4)
  expect(m.strike!.speed).toBeGreaterThan(120)
  expect(m.strike!.debris?.kind).toBe('seeker')
  expect(m.cues.filter((c) => c === 'strike')).toHaveLength(1)
  expect(m.ramLock).toBeUndefined()
  expect(m.ram).toBe(0)
})

test('the sweep catches the first missile between ticks and never hits a neighbour or a target astern', () => {
  const { s, m } = setup()
  const start = point(0, s.h, 0)
  const station = (x: number, z: number) => {
    const t = spawn(m, 'strike', point(x, s.h, z), 22)
    t.velocity.h = -70
    return t
  }
  station(0, -0.3)
  station(0, 2.46)
  station(1.08, 1.36)
  const near = station(0, 1.68)
  s.vz = 420
  s.z = s.vz * STEP
  const hits: number[] = []
  strike(s, m, start, (t) => {
    hits.push(t.id)
    t.hp = 0
  })
  expect(hits).toEqual([near.id])
  expect(s.z).toBeLessThan(420 * STEP)
  expect(s.vz).toBeLessThan(420)
  expect(s.vz).toBeGreaterThan(0)
})

test('wreckage blocks a ram and a receding target cannot take a second hit from inside its shell', () => {
  const { s, m } = setup()
  const start = point(0, s.h, 0)
  const t = spawn(m, 'drone', point(0, s.h, 6), 36)
  m.hazards.push({
    ...point(0, s.h, 0.8),
    kind: 'debris',
    age: 0,
    impact: 0.5,
    spent: false,
    velocity: point(),
    radius: 0.41,
  })
  s.z = 2.1
  const fail = () => {
    throw new Error('No closing contact')
  }
  strike(s, m, start, fail)
  m.hazards = []
  t.z = 3
  s.z = -0.2
  strike(s, m, start, fail)
  expect(m.strike).toBeUndefined()
})

test('one pass transfers normal kinetic energy only once and rebounds off a surviving hull', () => {
  const { s, m } = setup()
  const ship = spawn(m, 'core', point(0, s.h, 28), 480)
  for (let j = 0; j < 45; j++) missionTick(s, { ...neutral, ram: true })
  const impact = m.strike!
  const damage = (0.5 * suitedMass * impact.speed ** 2) / 12200
  expect(damage).toBeGreaterThan(0)
  expect(damage).toBeLessThan(205)
  expect(ship.hp).toBeCloseTo(480 - damage, 8)
  expect(m.cues.filter((c) => c === 'strike')).toHaveLength(1)
  expect(s.vz).toBeLessThan(0)
  expect(m.fist).toBeGreaterThan(0)
})

test('a turbine shield turns aside an on-axis impact without damaging the core or the mounts', () => {
  const { s, m } = setup()
  const ship = spawn(m, 'core', point(0, s.h, 63), 480)
  const fan = spawn(m, 'turbine', point(28, s.h + 1, 63), 125)
  for (let i = 0; i < 38; i++) missionTick(s, { ...neutral, ram: true })
  expect(m.cues).toContain('strike')
  expect(ship.hp).toBe(ship.max)
  expect(fan.hp).toBe(fan.max)
  expect(m.score).toBe(0)
})

test('the visor estimates reach from closing speed and rejects an unattainable crossing', () => {
  const { s, m } = setup()
  const t = spawn(m, 'drone', point(0, s.h, 120), 36)
  s.vz = 0
  expect(ramWindow(s, t)).toBe(false)
  s.vz = 320
  expect(ramWindow(s, t)).toBe(true)
  t.velocity.x = 242
  t.velocity.z = 91
  expect(ramWindow(s, t)).toBe(false)
  t.z = 45
  expect(ramWindow(s, t)).toBe(false)
  t.velocity = point()
  expect(ramWindow(s, t)).toBe(true)
})

test('the ram retains the contact inside the gate when the key was pressed', () => {
  const { s, m } = setup()
  s.vz = 290
  const t = spawn(m, 'drone', point(6.09, s.h, 24), 36)
  expect(directFire(s, m)).toBe(t)
  missionTick(s, { ...neutral, ram: true })
  expect(directFire(s, m)).toBeUndefined()
  expect(m.ramLock).toBe(t.id)
})

test('breaking away to rescue a pilot cancels the burst without a second camera swing', () => {
  const { s, m } = setup()
  missionTick(s, { ...neutral, ram: true })
  expect(m.ram).toBeGreaterThan(0)
  m.pod = { x: 4, h: s.h - 64, z: s.z + 120, v: 43, vx: 0, vz: 5 }
  for (let j = 0; j < 78; j++) {
    missionTick(s, { ...neutral, left: j === 0 })
    expect(m.ram).toBe(0)
    expect(ramWeight(s, m, 0.19, 0.24)).toBe(0)
  }
})

test('an incoming seeker physically screens its launcher from an otherwise lethal blow', () => {
  const { s, m } = setup()
  m.wave = 3
  const launcher = spawn(m, 'drone', point(0, s.h, 52), 36, 0)
  for (let j = 0; j < 45; j++) missionTick(s, { ...neutral, ram: true })
  expect(m.strike!.debris?.kind).toBe('seeker')
  expect(m.targets).toEqual([launcher])
  expect(launcher.hp).toBe(launcher.max)
  expect(m.phase).toBe('combat')
})

test('a finishing hit remains steerable through recoil before the turn home', () => {
  const { s, m } = setup()
  m.wave = 3
  spawn(m, 'drone', point(0, s.h, 52), 36, 3)
  orient(m.axes, -0.052, -0.09, 0) // aim ahead of the crossing drone
  for (let j = 0; j < 45 && !m.strike; j++) missionTick(s, { ...neutral, ram: true })
  expect(m.strike).toBeDefined()
  expect(m.targets).toHaveLength(0)
  expect(m.phase).toBe('combat')
  const z = m.axes.right.z
  missionTick(s, { ...neutral, yaw: 2 })
  expect(m.axes.right.z).not.toBe(z)
  for (let j = 0; j < 40; j++) missionTick(s, neutral)
  expect(m.phase).toBe('return')
  expect(ramWeight(s, m, 0.19, 0.24)).toBe(0)
})

test('early contact recovers once and stays settled when the fracture expires', () => {
  const { s, m } = setup()
  s.vz = 240
  spawn(m, 'drone', point(0, s.h, 14), 36, 3)
  spawn(m, 'drone', point(125, s.h + 60, 240), 36, 3)
  missionTick(s, { ...neutral, ram: true })
  for (let j = 0; j < 8; j++) missionTick(s, neutral)
  expect(m.strike).toBeDefined()
  expect(ramWeight(s, m, 0.191, 0.244)).toBeGreaterThan(0)
  for (let j = 0; j < 80; j++) {
    missionTick(s, neutral)
    if (j > 34) expect(ramWeight(s, m, 0.191, 0.244)).toBe(0)
  }
  expect(m.strike).toBeUndefined()
  expect(m.fist).toBeGreaterThan(0)
})
