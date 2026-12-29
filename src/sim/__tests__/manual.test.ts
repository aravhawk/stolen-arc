import { expect, test } from 'vitest'
import { catchable, captureLimits, launch, neutral, tick, STEP, type Flight } from '../flight'
import { firstFlight } from '../jump'
import { landingDrill, missionTick, sortie, type Controls } from '../mission'
import { Checkpoints, skills } from '../training'
import { frame, point } from '../navigation'
import { spawn, weapons } from '../encounter'
import { student } from './pilot'

function drain(s: Flight) {
  s.events.length = 0
  if (s.mission) s.mission.cues.length = 0
}

test('no input applies zero lateral pull to either body, including inside the old 15 m range', () => {
  for (const sign of [-1, 1]) {
    const s = firstFlight()
    const part = s.parts[3]
    Object.assign(part, { x: 7 * sign, z: s.z + 4, h: s.h - 11 })
    const start = structuredClone(part)
    for (let i = 0; i < 240; i++) missionTick(s, neutral)
    expect([s.x, s.vx, s.vz, s.yaw]).toEqual([0, 0, 0, 0])
    expect([part.x, part.z, part.vx, part.vz]).toEqual([start.x, start.z, 0, 0])
    expect(part.locked).toBe(false)
  }
  const passive = firstFlight()
  while (passive.status === 'fall') missionTick(passive, neutral)
  expect(passive.parts.every((p) => !p.locked)).toBe(true)
  expect(passive.status).toBe('impact')
})

test('steering away on the last tick vetoes contact even at millimetre separation', () => {
  for (const training of [false, true])
    for (const shortReach of [false, true])
      for (const distance of [0.001, 0.02, 0.3, 1, 2.8, 4.9])
        for (let angle = 0; angle < 16; angle++) {
          const s = training ? firstFlight() : launch(4000)
          const x = Math.cos(angle * Math.PI / 8), z = Math.sin(angle * Math.PI / 8)
          const p = s.parts[0]
          Object.assign(p, { x: distance * x, z: s.z + distance * z, h: s.h - 0.1, v: s.v, tumble: 0 })
          for (let t = 0; t < 120; t++) tick(s, { ...neutral, x: -x, z: -z, shortReach })
          expect(p.locked).toBe(false)
          expect(p.coupling).toBeUndefined()
        }
})

test('the last line needs real reach, speed, angle, and closing alignment', () => {
  const s = firstFlight(), p = s.parts[0]
  Object.assign(p, { x: 1, z: s.z, h: s.h, v: s.v, tumble: 0 })
  expect(catchable(s, p, neutral)).toBe(true)
  p.x = captureLimits.training
  expect(catchable(s, p, neutral)).toBe(true)
  p.x += 0.001
  expect(catchable(s, p, neutral)).toBe(false)
  p.x = 2
  s.overrides = { shortReach: true }
  expect(catchable(s, p, neutral)).toBe(false)
  p.x = 1
  expect(catchable(s, p, neutral)).toBe(true)
  for (const change of [{ vx: 2.01 }, { vx: -11.01 }, { v: s.v - 17.01 }, { tumble: Math.PI / 5 + 0.001 }]) {
    expect(catchable(s, { ...p, ...change }, neutral)).toBe(false)
  }
})

function prepared(phase: 'drop' | 'combat' | 'rescue' | 'return' | 'land') {
  const s = launch(4000)
  if (phase === 'land') landingDrill(s)
  else if (phase !== 'drop') {
    const m = sortie(s, true)
    if (phase === 'rescue') m.targets = []
    if (phase === 'return') {
      m.phase = 'return'
      m.approach = point(0, 214, 0)
    }
  }
  Object.assign(s, { vx: 5, vz: -7, spin: 0.4 })
  return s
}

test('a held direction completely bypasses steadying on both axes and spin in every phase', () => {
  for (const phase of ['drop', 'combat', 'rescue', 'return', 'land'] as const) {
    for (const direction of [{ x: 0.01 }, { x: -1 }, { z: -0.5 }, { z: 1 }, { x: 0.4, z: -0.65 }]) {
      const on = prepared(phase), off = structuredClone(on)
      for (let n = 0; n < 31; n++) {
        missionTick(on, { ...neutral, ...direction })
        missionTick(off, { ...neutral, ...direction, freeDrift: true })
      }
      for (const field of ['x', 'z', 'vx', 'vz', 'spin', 'v', 'h'] as const)
        expect(on[field], phase + ' ' + field).toBe(off[field])
    }
    const s = prepared(phase)
    missionTick(s, neutral)
    expect(Math.hypot(s.vx, s.vz)).toBeLessThan(Math.hypot(5, 7))
  }
})

test('no neutral hover, target turn, automatic return, deck centering or constant-speed creep', () => {
  for (const phase of ['combat', 'rescue', 'return', 'land'] as const) {
    const s = prepared(phase), m = s.mission!
    Object.assign(s, { x: 8, z: -3, vx: 0, vz: 0, v: 0 })
    const before = s.h
    for (let j = 0; j < 60; j++) missionTick(s, { ...neutral, assist: true, track: true })
    expect([s.x, s.z, s.vx, s.vz]).toEqual([8, -3, 0, 0])
    expect(s.h).toBeLessThan(before)
    expect(m.axes).toEqual(frame())
    if (phase === 'land') {
      s.v = 3
      for (let j = 0; j < 480; j++) missionTick(s, { ...neutral, burn: true })
      expect(s.v).toBeLessThan(0)
    }
  }
})

test('pulses, beam and an off-axis ram never turn toward the selected contact', () => {
  const s = prepared('combat'), m = s.mission!
  m.targets = []
  const t = spawn(m, 'drone', point(22, s.h, s.z + 110), 100, 50)
  t.velocity.x = -30
  for (let j = 0; j < 11; j++) weapons(s, m, { fire: true })
  expect(m.rounds).toHaveLength(2)
  for (const bolt of m.rounds) expect(bolt.direction).toEqual(m.axes.forward)
  m.charge = 100
  weapons(s, m, { beam: true })
  expect(m.beamEnd).toEqual(point(s.x, s.h, s.z + 1250))
  expect(t.hp).toBe(100)
  m.beam = 0
  Object.assign(s, { vx: 0, vz: 0 })
  for (let j = 0; j < 15; j++) missionTick(s, { ...neutral, ram: true })
  expect(s.vx).toBe(0)
  expect(m.axes).toEqual(frame())
})

test('one continuous student flight completes the full syllabus and restores each approach', () => {
  const s = firstFlight()
  const visits = new Set<string>()
  const saves = new Checkpoints()
  const checked = new Set<string>()
  const finalStages = new Set<string>()
  let i: Controls = neutral
  while (s.status === 'fall' && s.ticks < 450 / STEP) {
    if (!visits.has('thrust') && s.lesson!.skill === 'thrust') expect(s.ticks * STEP).toBeLessThan(140)
    visits.add(s.lesson!.skill)
    if (s.ticks % 6 === 0) i = student(s)
    missionTick(s, i)
    drain(s)
    saves.observe(s)
    if (saves.stage && saves.tick === s.ticks) {
      checked.add(saves.stage)
      const retry = saves.retry()!
      const mark = retry.lesson!.skill
      if (mark === 'hook' || mark === 'turn' || mark === 'return' || mark === 'land') finalStages.add(saves.stage)
      expect(retry.ticks).toBe(s.ticks)
      expect(retry.mission).toEqual(s.mission)
      expect(retry.parts).toEqual(s.parts)
      if (s.mission) {
        retry.mission!.armor = 0
        expect(saves.retry()!.mission!.armor).toBe(s.mission.armor)
      }
    }
  }
  expect([...visits], JSON.stringify({ time: s.ticks * STEP, x: s.x, h: s.h, z: s.z, mission: s.mission?.phase,
    lesson: s.lesson, count: s.parts.filter(p => p.locked).length, reason: s.mission?.reason })).toEqual(skills)
  expect([...finalStages]).toEqual(['rescue', 'return', 'land'])
  expect([...checked]).toEqual(['catch', 'boost', 'land', 'workshop', 'range', 'pursuit', 'open', 'approach',
    'attack', 'net', 'rescue', 'bridge', 'return', 'test'])
  expect(s.status, JSON.stringify({ reason: s.mission?.reason, speed: s.mission?.touchdown, at: [s.x, s.h, s.z] })).toBe('save')
  expect(s.mission!.rescued).toBe(1)
  expect(s.mission!.touchdown).toBeLessThanOrEqual(6)
})

test('a new steer-away command wins before incoming momentum crosses the centreline', () => {
  for (const sign of [-1, 1]) {
    const s = firstFlight()
    const p = s.parts[0]
    s.vx = sign * 2
    Object.assign(p, { x: sign * 0.003, z: s.z, h: s.h - 1, v: s.v })
    tick(s, { ...neutral, x: -sign })
    expect(s.x * sign).toBeGreaterThan(p.x * sign)
    expect(p.locked).toBe(false)
    const flight = prepared('rescue')
    const m = flight.mission!
    Object.assign(flight, { vx: 0, vz: 0, v: 0 })
    Object.assign(m.pod!, { x: flight.x + sign * 0.2, z: flight.z, h: flight.h, v: 0, vx: 0, vz: 0 })
    missionTick(flight, { ...neutral, x: -sign })
    expect(m.rescued).toBe(0)
    expect(m.pod).toBeDefined()
  }
})
