// Expectations tied to v1 inputs, including its steering servo and the
// former 3 m/s landing hold. Keep their numeric contracts on historical
// tapes while the live tests exercise the independent manual controls.
import { expect, test } from 'vitest'
import { loadout, theatres, type LandingSite, type Theatre } from './campaign'
import { spawn, directFire, pursuitCue, trackTarget } from './encounter'
import { launch, neutral, STEP, SAFE, type Flight } from './flight'
import { missionTick, sortie, landingDrill, type Controls } from './mission'
import { ignition, recoveryCue } from './guidance'
import { releaseTime } from './rescue'
import { burnWindow } from './landing'
import { ramAcceleration } from '../sim/ram'
import { delta, norm, orient, point } from '../sim/navigation'
import { record, type Sample } from '../sim/ghost'

function start() {
  const s = launch(4000),
    m = sortie(s, true)
  function run(seconds: number, input: Partial<Controls> = {}) {
    for (let j = 0; j < Math.round(seconds / STEP); j++) missionTick(s, { ...neutral, ...input })
  }
  return { s, m, run }
}
test('tracking waits through a crossing, turns before pursuit and stops on reacquisition', () => {
  for (const range of [255, 1450]) {
    const { s, m, run } = start()
    m.targets.length = 0
    const drone = spawn(m, 'drone', point(0, s.h, -range), 100, 50)
    run(0.2 - STEP)
    expect(pursuitCue(s, m, drone)).toBeUndefined()
    run(STEP)
    expect(trackTarget(s, m)).toBe(drone)
    expect(pursuitCue(s, m, drone)).toBe('track')
    run(1.3, { track: true })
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
test('the throttle trims to the actual stopping load and releases immediately', () => {
  const { s, m, run } = start()
  m.phase = 'deck'
  Object.assign(s, { h: 80, v: 3.08, vz: 0 })
  run(STEP, { burn: true })
  expect(m.twr).toBeCloseTo(1 + 0.08 / (9.81 * STEP), 10)
  expect(s.v).toBe(3)
  const flare = m.flare
  expect(flare).toBeGreaterThan(50)
  run(0.4, { burn: true })
  expect(m.twr).toBeCloseTo(1)
  expect(s.v).toBe(3)
  run(STEP)
  expect(m.twr).toBe(0)
  expect(s.v).toBeCloseTo(3 + 9.81 * STEP)
  expect(m.flare).toBe(flare)
})
const companion = (s: Flight) => ({
  h: s.h,
  x: s.x + 0.9,
  z: s.z + 0.7,
  vx: s.vx,
  v: s.v,
  vz: s.vz,
})

test('holding forward and boost during an assisted rescue burns clear of the lines before resuming acceleration', () => {
  for (const tilt of [-1.3, 0, 1.3]) {
    const s = launch(4000),
      m = sortie(s, true)
    s.vx = 12
    s.vz = 0
    s.v = 44
    orient(m.axes, 0, tilt, 0.45)
    m.pod = { ...companion(s), x: s.x, h: s.h + 1.25 * Math.sin(tilt), z: s.z + 1.25 * Math.cos(tilt) }
    const input = { ...neutral, boost: true, assist: true, throttle: 1 }
    missionTick(s, input)
    const c = m.chute!
    expect(c.grip?.overhead).toBeCloseTo(Math.max(0, -Math.sin(tilt)), 2)
    for (let j = 0; j < Math.ceil(releaseTime / STEP); j++) {
      missionTick(s, input)
      expect(s.boost).toBe(0)
      expect(m.twr * 9.81).toBeLessThanOrEqual(182 * s.run.suit.agility + 1e-8)
    }
    expect(m.fuel).toBe(1)
    expect(c.z - s.z).toBeGreaterThan(3.7)
    for (let j = 0; j < 48; j++) {
      missionTick(s, input)
      expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThan(3.7)
    }
    expect(s.boost).toBe(2)
    expect(m.fuel).toBeLessThan(1)
  }
})
function setup() {
  const s = launch(4000)
  const m = sortie(s, true)
  m.targets = []
  m.pod = undefined
  return { s, m }
}

test('a crossing missile takes an actual hit before the quarter-second deadline', () => {
  const { s, m } = setup()
  const t = spawn(m, 'strike', point(0, s.h, 30), 22)
  missionTick(s, { ...neutral, ram: true, fire: true })
  expect(m.ramLock).toBe(t.id)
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

test('approach trim damps idle drift while the stick still overrides it and ignition stays manual', () => {
  function approach(hud: number, x: number) {
    const s = launch(4000, { suit: loadout([1, 1, 1, 1, hud]) })
    const m = sortie(s, true)
    m.phase = 'deck'
    Object.assign(s, { x: 5, z: 3, h: 184, v: 53, vz: 0 })
    for (let j = 0; j < 60; j++) missionTick(s, { ...neutral, x })
    expect(s.thrust).toBe(false)
    return s
  }
  expect(approach(1, 0).x).toBe(5)
  expect(approach(5, 0).x).toBeLessThan(4)
  expect(approach(5, 1).x).toBeCloseTo(approach(1, 1).x)
  expect(approach(5, 1).z).toBeLessThan(3)
})
function enter(theatre: Theatre = 0, level = 1, site: LandingSite = 0) {
  const suit = loadout([level, level, level, level, level])
  const s = launch(theatres[theatre].altitude, { theatre, suit, site })
  const m = landingDrill(s)
  const samples: Sample[] = []
  function step(burn: boolean) {
    const steer = (error: number) => (Math.abs(error) < 1 ? 0 : -Math.sign(error))
    missionTick(s, { ...neutral, x: steer(s.x + s.vx / 6), z: steer(s.z + s.vz / 6), burn })
  }
  function land(at: number) {
    record(s, samples)
    while (s.status === 'fall' && s.ticks < 15 / STEP) {
      step(s.ticks >= at)
      record(s, samples)
    }
    return { s, m, samples }
  }
  return { s, m, step, land }
}

test('the same rig approach saves on tick 243 and hits at 10.79 m/s when input arrives 25 ms later', () => {
  for (const at of [243, 246]) {
    const { s, m } = enter(0, 1, 2)
    while (s.status === 'fall' && s.ticks < 15 / STEP) {
      // The drill pilot holds port and forward until the drift-corrected
      // offsets reach one metre. Keep those inputs fixed across both runs.
      const x = s.ticks >= 3 && s.ticks < 53 ? -1 : 0
      const z = s.ticks >= 3 && s.ticks < 51 ? 1 : 0
      missionTick(s, { ...neutral, x, z, burn: s.ticks >= at })
    }
    expect(s.status).toBe(at === 243 ? 'save' : 'impact')
    expect(m.ignitionTicks).toBe(243 - at)
    expect(m.touchdown).toBeCloseTo(at === 243 ? 2.922332 : 10.792749, 5)
  }
})
test.each([0, 1, 2] as const)(
  'the first amber frame sustains a safe sink through fuel exhaustion at site %i',
  (site) => {
    // Use the same hands-off lateral input as the forecast. The pilot
    // may still have to steer to keep the dot inside the horizontal gate.
    const { s, step } = enter(0, 1, site)
    const start = [217, 215, 215][site]
    while (s.ticks < start - 1) step(false)
    const window = () => burnWindow(s, ignition(s).available)
    const hold = { ...neutral, burn: true }
    expect(window().open).toBe(false)
    expect(s.events).not.toContainEqual({ kind: 'say', line: 'Burn' })
    const early = structuredClone(s)
    while (early.status === 'fall' && early.ticks < 1500) missionTick(early, hold)
    expect(early.mission!.touchdown).toBeGreaterThan(SAFE)
    step(false)
    expect(s.events).toContainEqual({ kind: 'say', line: 'Burn' })
    expect(window().open).toBe(true)
    while (s.mission!.reserve > 1e-8 && s.ticks < 1500) missionTick(s, hold)
    expect(s.status).toBe('fall')
    expect(window()).toMatchObject({ coast: true, dry: false, open: false })
    while (s.status === 'fall' && s.ticks < 1500) missionTick(s, hold)
    expect(s.mission!.touchdown).toBeLessThanOrEqual(SAFE)
  },
)

function transferring() {
  const { s, m } = enter(3)
  m.phase = 'return'
  m.approach = { x: 13, z: -20, h: 214 }
  m.drill = false
  Object.assign(s, { h: 1750, x: 310, z: -420, v: 27, vx: 30, vz: -39, thrust: true })
  return { s, m }
}

test('empty and braking transfers inhibit boost until the command changes', () => {
  const { s, m } = transferring()
  const open = { ...neutral, boost: true }
  m.fuel = 0.0001
  missionTick(s, open)
  expect(s.boost).toBeGreaterThan(0)
  expect(m.fuel).toBe(0)
  for (let i = 0; i < 40; i++) {
    missionTick(s, open)
    expect(s.boost).toBe(0)
  }
  expect(m.fuel).toBe(0)
  missionTick(s, neutral)
  expect(m.fuel).toBeGreaterThan(0)
  missionTick(s, open)
  expect(s.boost).toBeGreaterThan(0)
  Object.assign(s, { x: 13, z: -20, h: 414 })
  m.fuel = 0.8
  missionTick(s, open)
  expect(s.boost).toBe(0)
  expect(m.fuel).toBe(0.8)
})

test('the approach cue settles on the four-metre deck with delayed key changes', () => {
  // Follow the visor at 30 Hz, with the player reacting to what it
  // showed 267 ms earlier. Continuous oscillation would never settle.
  const { s, m } = transferring()
  const queue = Array.from({ length: 8 }, () => ({ x: 0, z: 0 }))
  let changes = 0
  let steering = queue[0]
  while (m.phase === 'return' && s.ticks < 10 / STEP) {
    if (s.ticks % 4 === 0) {
      const { x, z } = recoveryCue(s)
      queue.push({ x, z })
      const next = queue.shift()!
      if (next.x !== steering.x || next.z !== steering.z) changes++
      steering = next
    }
    missionTick(s, { ...neutral, ...steering })
  }
  expect(m.phase).toBe('deck')
  expect(changes).toBeLessThanOrEqual(5)
  expect(steering).toEqual({ x: 0, z: 0 })
  expect(recoveryCue(s).error).toBeLessThanOrEqual(theatres[3].radius)
})
