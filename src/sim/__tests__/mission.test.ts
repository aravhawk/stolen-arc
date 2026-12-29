import { recovery, sortieControls } from './pilot'
import { conflict, defense } from '../conflict'
import { chargeTime } from '../emitters'
import { discharge, electricalFlash, fragment } from '../hazards'
import { expect, test } from 'vitest'
import { activeMission, launch, neutral, STEP, stoppingDistance } from '../flight'
import { missionTick, sortie, type Controls } from '../mission'
import {
  award,
  enemies,
  protectedCore,
  spawn,
  tier,
  wave,
  directFire,
  pursuitCue,
  trackTarget,
  coolEmitters,
  cutoutTime,
} from '../encounter'
import { clearance, dot, norm, orient, point, speed, surface } from '../navigation'

function start() {
  const s = launch(4000),
    m = sortie(s, true)
  function run(seconds: number, input: Partial<Controls> = {}) {
    for (let j = 0; j < Math.round(seconds / STEP); j++) missionTick(s, { ...neutral, ...input })
  }
  return { s, m, run }
}
test('final matched boot opens combat without changing position or losing a lock', () => {
  const s = launch(4000)
  s.parts.slice(0, 6).forEach((p) => (p.locked = true))
  Object.assign(s.parts[6], { h: 3997, x: 0, z: 0 })
  missionTick(s, neutral)
  expect(s.mission).toMatchObject({ phase: 'combat', quick: false, wave: 1 })
  expect(s.h).toBeCloseTo(4000 - 75 * STEP)
  expect(s.events).toContainEqual({ kind: 'lock', id: 6 })
  expect(s.mission!.score).toBeGreaterThan(start().m.score)
})
test('steering and single-boot torque survive the last capture without priming flight boost', () => {
  const s = launch(4000)
  for (const p of s.parts.slice(0, 6)) p.locked = true
  Object.assign(s.parts[6], { x: -2, z: 0, h: s.h + 1, v: s.v })
  const input = { ...neutral, left: true, burn: true }
  missionTick(s, input)
  const m = s.mission!
  expect(m.elapsed).toBe(0)
  const last = s.parts[6].coupling!
  const seats = last.at + Math.ceil(last.duration / STEP)
  for (let tick = s.ticks; tick < seats; tick++) {
    expect(activeMission(s)).toBeUndefined()
    expect(s).toMatchObject({ thrust: true, boost: -1 })
    expect(s.spin).toBeGreaterThan(0)
    missionTick(s, input)
  }
  expect(s.ticks).toBe(seats)
  expect(activeMission(s)).toBe(m)
  expect(m.elapsed).toBe(0)
  expect(s).toMatchObject({ thrust: true, boost: 0, spin: 0 })
  missionTick(s, { ...neutral, boost: true })
  expect(m.elapsed).toBe(STEP)
  expect(s.boost).toBe(2)
})

test('the powered turn keeps existing boot thrust and opens the manifold over the knee stroke', () => {
  for (const burn of [false, true]) {
    const s = launch(4000)
    for (const p of s.parts.slice(0, 6)) p.locked = true
    Object.assign(s.parts[6], { x: 0, z: 0, h: s.h + 2, v: s.v })
    for (let k = 0; k < 40 && !activeMission(s); k++) missionTick(s, { ...neutral, burn })
    const m = activeMission(s)!
    expect(m.elapsed).toBe(0)
    expect(m.twr).toBe(burn ? 2 : 1)
    expect(m.transfer!.brace).toBe(burn ? s.brace : 0)
    if (burn) expect(s.brace).toBeGreaterThan(0.8)
    const last = s.h
    for (let k = 1; k <= 48; k++) {
      const before = m.twr
      missionTick(s, { ...neutral, lift: 1 })
      expect(m.twr).toBeGreaterThan(before)
      expect(m.twr - before).toBeLessThan(0.56)
      if (k === 24) expect(m.transfer!.travel).toBeCloseTo(0.5, 10)
    }
    expect(m.transfer).toBeUndefined()
    expect(m.drive!.limit).toBe(182 * s.run.suit.agility)
    expect(s.h).toBeLessThan(last - 20)
    expect(s.v).toBeGreaterThan(33)
  }
})

test('body frame stays orthonormal through inverted flight, strafe, lift and Mach transition', () => {
  const { s, m, run } = start()
  run(2, { yaw: Math.PI / 2, roll: Math.PI / 2 })
  expect(m.axes.forward.z).toBeCloseTo(-1)
  run(0.6, { yaw: 2, roll: 3, x: 1, lift: 1 })
  expect(Math.abs(s.vx)).toBeGreaterThan(5)
  expect(Math.abs(s.v)).toBeGreaterThan(5)
  run(1, { boost: true })
  expect(speed(s)).toBeGreaterThan(343)
  expect(dot(m.axes.right, m.axes.up)).toBeCloseTo(0, 9)
  expect(norm(m.axes.forward)).toBeCloseTo(1, 9)
  run(0.1, { left: true })
  expect(m.dodge).toBeGreaterThan(0)
  run(0.5, { left: true })
  expect(m.dodge).toBe(0)
})
test('pulses charge, fire in pairs, respect cycle and recover from thermal lock', () => {
  const { s, m, run } = start()
  run(0.05, { fire: true })
  expect(m.rounds).toHaveLength(0)
  run(0.06, { fire: true })
  expect(m.rounds.map((b) => b.kind)).toEqual(['bolt', 'bolt'])
  run(1.7, { fire: true })
  expect(s.hot).toBe(true)
  run(2)
  expect(s.hot).toBe(false)
  expect(s.heat).toBeLessThan(0.2)
})
test('the sight suggests a manual turn after a crossing and stops on reacquisition', () => {
  for (const range of [255, 1450]) {
    const { s, m, run } = start()
    m.targets.length = 0
    const drone = spawn(m, 'drone', point(0, s.h, -range), 100, 50)
    run(0.2 - STEP)
    expect(pursuitCue(s, m, drone)).toBeUndefined()
    run(STEP)
    expect(trackTarget(s, m)).toBe(drone)
    expect(pursuitCue(s, m, drone)).toBe('track')
    run(1.4, { yaw: Math.PI / 1.4 })
    if (range === 255) {
      expect(directFire(s, m)).toBe(drone)
      expect(pursuitCue(s, m, drone)).toBeUndefined()
    } else {
      expect(directFire(s, m)).toBeUndefined()
      expect(pursuitCue(s, m, drone)).toBe('pursue')
      m.fuel = 0
      expect(pursuitCue(s, m, drone)).toBe('close')
    }
  }
})

test('the emitter timer counts down to the first tick below the heat reset mark', () => {
  const { s } = start()
  s.hot = true
  s.heat = 1
  const ticks = Math.round(cutoutTime(s) / STEP)
  expect(ticks).toBe(213)
  for (let i = ticks; i > 0; i--) {
    expect(s.hot).toBe(true)
    expect(cutoutTime(s)).toBeCloseTo(i * STEP, 9)
    coolEmitters(s)
  }
  expect(s.hot).toBe(false)
  expect(cutoutTime(s)).toBe(0)
})

test('eight unique paints launch together, track moving drones and enforce reload', () => {
  const { m, run } = start()
  run(1.3, { paint: true })
  expect(new Set(m.locks).size).toBe(8)
  run(STEP)
  expect(m.rounds).toHaveLength(8)
  run(1, { paint: true })
  expect(m.locks).toEqual([])
  expect(m.reload).toBeGreaterThan(2)
  expect(m.targets).toHaveLength(0)
  expect(m.score).toBeGreaterThan(320 * 8)
})
test('beam needs full charge, sweeps missiles and ends after discharge', () => {
  const { s, m, run } = start()
  m.targets = []
  spawn(m, 'strike', point(0, s.h, 220), 22)
  run(0.1, { beam: true })
  expect(m.beam).toBe(0)
  m.charge = 100
  run(0.1, { beam: true })
  expect(m.targets).toHaveLength(0)
  expect(m.charge).toBeLessThan(15)
  expect(m.beam).toBeGreaterThan(2)
  run(2.2)
  expect(m.beamEnd).toBeUndefined()
})
test('timed shield converts a seeker into a damaging return, a late one breaks the chain', () => {
  const { s, m, run } = start()
  const drone = m.targets[0]
  const contact = point(0, s.h, 19)
  spawn(m, 'seeker', contact, 12)
  run(STEP, { shield: true })
  expect(m.rounds[0].kind).toBe('return')
  expect(m.deflections).toHaveLength(1)
  expect(m.deflections[0]).toMatchObject({ ...contact, tick: s.ticks })
  expect(m.cues).toContain('redirect')
  expect(m.cues).not.toContain('catch')
  expect(m.combo).toBe(4)
  run(0.5)
  expect(m.deflections).toHaveLength(0)
  expect(drone.hp).toBeLessThanOrEqual(0)
  spawn(m, 'seeker', point(s.x, s.h, s.z), 12)
  run(STEP, { shield: true })
  expect(m.armor).toBe(90)
  expect(m.combo).toBe(0)
})
test('catch requires a velocity match and deploys the chute once', () => {
  const { s, m, run } = start()
  Object.assign(m.pod!, { x: 0, h: s.h, z: 1, v: 55 })
  run(STEP)
  expect(m.rescued).toBe(0)
  s.v = 55
  s.vz = 0
  run(0.2)
  expect(m.rescued).toBe(1)
  expect(m.pod).toBeUndefined()
  expect(m.chute).toBeDefined()
  expect(m.charge).toBe(100)
})
test('turbines protect the core, turrets fire independently, beam strips exposed armor', () => {
  const { s, m, run } = start()
  m.targets = []
  wave(s, m, 3)
  for (const t of m.targets) if (t.kind === 'turret') t.cooldown = 0
  enemies(s, m)
  expect(m.targets.filter((t) => t.kind === 'seeker')).toHaveLength(2)
  const core = m.targets.find((t) => t.kind === 'core')!
  m.charge = 100
  run(0.3, { beam: true })
  expect(core.hp).toBe(core.max)
  const turbines = m.targets.filter((t) => t.kind === 'turbine')
  expect(turbines).toHaveLength(2)
  turbines[0].hp = 0
  expect(protectedCore(m, core)).toBe(true)
  turbines[1].hp = 0
  expect(protectedCore(m, core)).toBe(false)
  run(1)
  expect(core.hp).toBeLessThan(core.max)
})
test('landing uses relative deck velocity and rejects misses, hard hits and excessive drift', () => {
  for (const [x, v, vx, success] of [
    [1, 4, 0, 1],
    [12, 4, 0, 0],
    [1, 20, 0, 0],
    [1, 4, 10, 0],
  ]) {
    const { s, m, run } = start()
    m.phase = 'deck'
    s.x = x
    s.vx = vx
    s.v = v
    s.vz = 0
    s.h = surface(0, x, 0) + 1.17
    run(0.2, { burn: true })
    expect(s.status).toBe(success ? 'save' : 'impact')
    expect(clearance(s)).toBeCloseTo(0)
  }
  expect(surface(0, 7, 0)).not.toBeCloseTo(surface(1, 7, 0))
})
test('style caps, expires and rewards hull and precision', () => {
  const { m, run } = start()
  for (let j = 0; j < 24; j++) award(m, 100, 'chain')
  expect(tier(m)).toBe(6)
  expect(m.score).toBeGreaterThan(2400)
  m.targets = []
  m.pod!.h = 3000
  run(7.1)
  expect(tier(m)).toBe(0)
  function score(x: number, hull: number) {
    const { s, m, run } = start()
    m.phase = 'deck'
    m.hull = hull
    s.x = x
    s.vz = 0
    s.v = 4
    s.h = surface(0, x, 0) + 1.17
    run(0.1, { burn: true })
    return m.score
  }
  expect(score(0, 100)).toBeGreaterThan(score(5, 100))
  expect(score(0, 100)).toBeGreaterThan(score(0, 50))
})
test('a quick sortie can rescue both pods, clear all contacts and land on controls alone', () => {
  const { s, m } = start()
  for (let j = 0; j < 120 * 120 && s.status === 'fall'; j++) {
    missionTick(s, sortieControls(s))
  }
  expect({ phase: m.phase, wave: m.wave, rescued: m.rescued, result: s.status, reason: m.reason }).toEqual({
    phase: 'deck',
    wave: 3,
    rescued: 2,
    result: 'save',
    reason: '',
  })
})

test('an undefended barrage destroys the carrier and ends scoring', () => {
  const { s, m, run } = start()
  m.targets = []
  for (let j = 0; j < 7; j++) spawn(m, 'strike', point(0, 14, 1), 22)
  run(STEP)
  expect(m.hull).toBe(0)
  expect(s.status).toBe('impact')
  expect(m.reason).toBe('Carrier lost')
  const frozen = structuredClone(s)
  run(1, { fire: true })
  expect(s).toEqual(frozen)
})

test('ram reaches a close target but cannot repeat during cooldown', () => {
  const { s, m, run } = start()
  const t = spawn(m, 'strike', point(0, s.h, 30), 22)
  orient(m.axes, 0, -1.05, 0) // lead the falling missile by hand
  run(0.25, { ram: true })
  expect(t.hp).toBeLessThanOrEqual(0)
  expect(m.cues.filter((c) => c === 'ram')).toHaveLength(1)
  run(0.75, { ram: true })
  expect(m.ram).toBe(0)
  expect(m.fist).toBeGreaterThan(0)
})

test('a missed pod crosses the water once, without awarding a catch', () => {
  const { m, run } = start()
  m.pod!.h = 0.1
  run(0.5)
  expect(m.lost).toBe(1)
  expect(m.rescued).toBe(0)
  expect(m.chute).toBeUndefined()
})


test('a sub-tick flare is measured at six m/s and must precede contact', () => {
  const sink = 6.13
  const stop = (sink * sink - 36) / (2 * 29.43)
  for (const margin of [-0.01, 0.01]) {
    const { s, m, run } = start()
    m.phase = 'deck'
    const initial = surface(s.phaseOffset, 0, 0)
    const rise = (surface(s.phaseOffset + STEP, 0, 0) - initial) / STEP
    Object.assign(s, { x: 0, z: 0, vx: 0, vz: 0, v: sink - rise, h: initial + 1.16 + stop + margin })
    run(STEP, { burn: true })
    expect(m.touchdown).toBeCloseTo(Math.sqrt(36 - 2 * 29.43 * margin), 9)
    if (margin < 0) {
      expect(s.status).toBe('impact')
      expect(m.flare).toBeUndefined()
    } else {
      expect(s.status).toBe('save')
      expect(m.flare).toBeCloseTo(margin, 9)
    }
  }
})

test('the faster rising side of the deck can turn a marginal burn into a hard landing', () => {
  const results = [0, 140].map((ticks) => {
    const { s, m, run } = start()
    m.phase = 'deck'
    s.v = 5.95
    s.vz = 0
    s.ticks = ticks
    s.h = surface(ticks * STEP, 0, 0) + 1.18
    run(STEP, { burn: true })
    return s.status
  })
  expect(results).toEqual(['save', 'impact'])
})

test('the rescue envelope needs arm’s reach, then the canopy reefs before supporting the pilot', () => {
  const { s, m, run } = start()
  Object.assign(m.pod!, { x: 0, h: s.h, z: 4, v: 55, vx: 0, vz: 0 })
  s.v = 55
  s.vz = 0
  run(STEP)
  expect(m.rescued).toBe(0)
  m.pod!.z = 1
  run(STEP)
  const initial = m.chute!.v
  expect(initial).toBeGreaterThan(54)
  run(0.15)
  expect(m.chute!.v).toBeGreaterThan(48)
  run(3)
  expect(m.chute!.v).toBeCloseTo(7, 1)
  expect(m.rescued).toBe(1)
})

test('multi-axis thrust shares a finite force budget, including gravity', () => {
  const { s, m, run } = start()
  const vz = s.vz
  run(STEP, { boost: true, lift: 1, x: 1, pitch: 0.5 })
  const force = Math.hypot(s.vx, s.v - 9.81 * STEP, s.vz - vz) / STEP
  expect(force).toBeCloseTo(m.twr * 9.81)
  expect(force).toBeLessThanOrEqual(421.001)
  expect(s.vz).toBeGreaterThan(vz)
  expect(s.vz).toBeLessThan(vz + 4)
})
test('the pilot can lead the return, spending boost and removing cross-range before the burn', () => {
  function enter() {
    const { s, m, run } = start()
    m.targets = []
    m.pod = undefined
    m.wave = 3
    run(STEP)
    expect(m.phase).toBe('return')
    return { s, m, run }
  }
  const coast = enter(),
    aim = enter()
  coast.run(1.5)
  aim.run(0.4, { boost: true, x: -1, z: 1 })
  aim.run(0.2, { boost: true, z: 1 })
  aim.run(0.9, { boost: true, lift: -1 })
  expect(aim.s.h).toBeLessThan(coast.s.h)
  expect(aim.m.fuel).toBeLessThan(coast.m.fuel)
  for (let i = 0; i < 1500 && aim.m.phase === 'return'; i++) aim.run(STEP, recovery(aim.s))
  expect(aim.m.phase).toBe('deck')
  expect(aim.s.v).toBeLessThan(70)
  expect(Math.hypot(aim.s.x, aim.s.z)).toBeLessThan(2)
  expect(aim.s.h).toBeGreaterThan(stoppingDistance(aim.s.v))
})

test('lightning keeps a continuous forecast and the first shield cue covers the strike', () => {
  for (const offset of [-1, 0]) {
    const s = launch(4000)
    const m = sortie(s, true)
    s.vz = 0
    m.targets.length = 0
    discharge(s, m)
    const h = m.hazards[0]
    const steps = Math.round(h.impact / STEP)
    const cue = steps - Math.ceil(s.run.suit.parry / STEP)
    const gaps: number[] = []
    for (let n = 0; n < steps; n++) {
      const alert = conflict(s, m)
      if (alert?.kind !== 'Lightning') gaps.push(n)
      else {
        expect(alert.time).toBeCloseTo((steps - n) * STEP, 10)
        if (!offset && n === cue) expect(defense(s, m, alert)).toBe('shield')
        if (!offset && n > cue) expect(defense(s, m, alert)).toBe('covered')
      }
      missionTick(s, { ...neutral, shield: n === cue + offset })
    }
    expect(gaps).toEqual([])
    expect(h.spent).toBe(true)
    expect(electricalFlash(m)).toBeGreaterThan(0.99)
    expect(m.cues.filter((c) => c === 'thunder')).toHaveLength(1)
    expect(m.armor).toBe(offset === 0 ? 100 : 90)
    expect(conflict(s, m)).toBeUndefined()
  }
})
test('lightning strikes a fixed column. Leaving it or timing a shield avoids the hit', () => {
  for (const action of ['coast', 'move', 'parry']) {
    const { s, m, run } = start()
    m.targets = []
    s.vz = 0
    discharge(s, m)
    run(1.22, { x: action === 'move' ? 1 : 0, boost: action === 'move' })
    expect(m.armor).toBe(100)
    run(0.38, { shield: action === 'parry' })
    expect(m.armor).toBe(action === 'coast' ? 90 : 100)
    expect(m.cues.filter((c) => c === 'thunder')).toHaveLength(1)
    expect(electricalFlash(m)).toBeGreaterThan(0.2)
    if (action === 'parry') expect(m.score).toBeGreaterThan(0)
    run(1)
    expect(m.hazards).toHaveLength(0)
  }
})
test('a detached engine flies under gravity and keeps the parent airframe’s lateral velocity', () => {
  const { s, m, run } = start()
  s.vz = 0
  m.targets = []
  fragment(s, m, point(0, s.h, 150), point(18, 0, 0))
  fragment(s, m, point(0, s.h, 150))
  run(0.9)
  expect(m.hazards[0].h).toBeGreaterThan(s.h)
  expect(m.hazards[0].x).toBeCloseTo(16.2)
  expect(m.hazards[1].x).toBe(0)
  run(0.6)
  expect(m.armor).toBe(90)
  expect(m.hazards).toHaveLength(1)
})

test('a live final probe acquires the wave before the boot carries thrust', () => {
  const s = launch(4000)
  for (const p of s.parts.slice(0, 6)) p.locked = true
  Object.assign(s.parts[6], { x: 0, z: 0, h: s.h - 3 })
  missionTick(s, neutral)
  expect(s.mission?.targets).toHaveLength(8)
  expect(s.thrust).toBe(false)
  for (let j = 0; j < 23; j++) missionTick(s, { ...neutral, x: 1 })
  expect(s.thrust).toBe(false)
  expect(s.vx).toBeGreaterThan(5)
  for (let j = 0; j < 18; j++) missionTick(s, neutral)
  expect(s.thrust).toBe(true)
  expect(s.mission!.elapsed).toBeGreaterThan(0)
})

test('rescue interlock cuts an active beam, holds fire and leaves defensive controls available', () => {
  const { s, m, run } = start()
  s.vz = 0
  m.charge = 100
  run(STEP, { beam: true })
  expect(m.beamEnd).toBeDefined()
  Object.assign(m.pod!, { x: 0, h: s.h, z: 1.34, v: s.v, vx: 0, vz: 0 })
  run(STEP, { beam: true, fire: true, ram: true, shield: true })
  expect(m.rescued).toBe(1)
  expect(m.beamEnd).toBeUndefined()
  expect(m.shield).toBeGreaterThan(0)
  run(0.35, { beam: true, fire: true, ram: true })
  expect(m).toMatchObject({ beam: 0, trigger: false, ram: 0, charge: 100 })
  run(0.21, { beam: true })
  expect(m.beamEnd).toBeDefined()
})

test('the suit temporarily yields station keeping to the shared load at a diving catch', () => {
  const { s, m, run } = start()
  Object.assign(s, { v: 65, vx: 2, vz: 0 })
  Object.assign(m.pod!, { x: 0, h: s.h, z: 1.32, v: 62, vx: 0, vz: -3 })
  run(STEP)
  const a = m.chute!
  const separation = () => Math.hypot(a.x - s.x, a.h - s.h, a.z - s.z)
  const dv = () => Math.hypot(a.vx - s.vx, a.vz - s.vz, a.v - s.v)
  expect(dv()).toBeGreaterThan(3)
  run(0.15)
  expect(separation()).toBeLessThan(1.44)
  expect(dv()).toBeLessThan(0.4)
  expect(s.v).toBeGreaterThan(60)
  run(0.35)
  expect(separation()).toBeGreaterThan(4)
  expect(s.v).toBeLessThan(30)
})

test('a released parachute retains its heading when the suit flies around it', () => {
  const { s, m, run } = start()
  Object.assign(s, { vx: 0, vz: 0 })
  Object.assign(m.pod!, { x: s.x + 0.9, h: s.h, z: s.z + 0.9, v: s.v, vx: 0, vz: 0 })
  run(STEP)
  const { heading } = m.chute!
  expect(heading).toBeCloseTo(-Math.PI / 4, 1)
  s.x += 60
  run(1.5)
  expect(m.chute!.heading).toBe(heading)
})

test('a one-tick trigger tap completes a single charge unless a pilot enters the firing arc', () => {
  const { s, m, run } = start()
  run(STEP, { fire: true })
  expect(m.charging).toBe(true)
  expect(m.extension).toBeGreaterThan(0)
  expect(m.rounds).toHaveLength(0)
  run(0.09)
  expect(m.rounds).toHaveLength(2)
  expect(m.charging).toBe(false)
  run(0.22)
  expect(m.cues.filter((cue) => cue === 'pulse')).toHaveLength(1)
  expect(m.extension).toBe(0)
  run(STEP, { fire: true })
  expect(m.charging).toBe(true)
  Object.assign(m.pod!, { x: s.x, h: s.h + 2, z: s.z + 2, vx: s.vx, v: s.v, vz: s.vz })
  run(STEP)
  expect(m).toMatchObject({ trigger: false, charging: false, extension: 0 })
  m.pod = undefined
  run(0.22)
  expect(m.cues.filter((cue) => cue === 'pulse')).toHaveLength(1)
})

test('palm ignition takes exactly one charge interval from the input edge', () => {
  const { s, m, run } = start()
  run(STEP, { fire: true })
  const edge = s.ticks
  run(chargeTime - STEP)
  expect(m.rounds).toHaveLength(0)
  expect(m.cues).not.toContain('pulse')
  run(STEP)
  expect(m.rounds).toHaveLength(2)
  expect(m.cues).toContain('pulse')
  expect(m.pulseAt).toBe(s.ticks)
  expect((s.ticks - edge) * STEP).toBeCloseTo(chargeTime, 12)
})

test('clearing the last patrol disarms a pending charge and an active burst before the return leg', () => {
  for (const age of [STEP, 0.1]) {
    const { s, m, run } = start()
    run(age, { fire: true })
    expect(m.trigger).toBe(true)
    expect(m.charging).toBe(age < chargeTime)
    expect(m.extension).toBeGreaterThan(0)
    m.targets = []
    m.pod = undefined
    m.wave = 3
    run(STEP, { fire: true })
    expect(m.phase).toBe('return')
    expect(m).toMatchObject({ trigger: false, charging: false, cycle: 0, extension: 0 })
    expect(m.pulseAim).toBeUndefined()
    expect(m.pulseAt).toBeUndefined()
    expect(m.rounds).toHaveLength(0)
    run(3, { fire: true })
    expect(m.extension).toBe(0)
    expect(s.heat).toBe(0)
  }
})
