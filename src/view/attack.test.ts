import { weapons as replayWeapons } from '../legacy/encounter'
import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, neutral, STEP } from '../sim/flight'
import { missionTick, sortie } from '../sim/mission'
import { offset, orient, point } from '../sim/navigation'
import { spawn, weapons } from '../sim/encounter'
import { Pilot } from './pilot'
import { attitude } from './battle'
import { attackPose, bore, muzzle, pulseFlash } from './attack'
import { palmPort } from './suit/limbs'
import { docking } from './docking'
import { pulseMount } from '../sim/emitters'
import { upperBody } from '../sim/rails'
import { clearanceTime, handover, reachDistance } from '../sim/rescue'

test('only forward velocity flattens the rack and changes the reach of the pulse mounts', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const { forward, right, up } = m.axes
  orient(m.axes, 0.74, -0.91, 1.2)
  function move(along: number, across = 0, lift = 0) {
    const v = offset(offset(offset(point(), forward, along), right, across), up, lift)
    s.vx = v.x
    s.v = -v.h
    s.vz = v.z
  }
  for (const along of [0, 77.5, 155]) {
    move(along)
    const pitch = upperBody(s, m).pitch
    const ports = [-1, 1].map((side) => pulseMount(s, m, side))
    for (const [across, lift] of [
      [85, 0],
      [0, -90],
      [-240, 90],
    ]) {
      move(along || -135, across, lift)
      const frame = upperBody(s, m)
      expect(frame.dive).toBeCloseTo(along / 155, 10)
      expect(frame.pitch).toBeCloseTo(pitch, 10)
      for (const [i, side] of [-1, 1].entries()) {
        const mount = pulseMount(s, m, side)
        for (const key of ['x', 'h', 'z'] as const) expect(mount[key]).toBeCloseTo(ports[i][key], 10)
      }
    }
  }
})

test('the torso reaches into the slipstream for a loaded catch and releases with the shrouds', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  s.v = 62
  s.vz = 0
  const pilot = m.pod!
  Object.assign(pilot, { x: s.x, h: s.h, z: s.z + reachDistance })
  expect(upperBody(s, m).dive).toBe(0)
  pilot.z = s.z + (reachDistance + 2.35) * 0.5
  expect(upperBody(s, m).dive).toBeCloseTo(0.2, 8)
  pilot.z = s.z + 1.4
  expect(upperBody(s, m).dive).toBeCloseTo(0.4, 8)
  m.pod = undefined
  m.chute = { ...pilot, age: handover, heading: 0 }
  expect(upperBody(s, m).dive).toBeCloseTo(0.4, 8)
  m.chute.age = (handover + clearanceTime) / 2
  expect(upperBody(s, m).dive).toBeCloseTo(0.2, 8)
  m.chute.age = clearanceTime
  expect(upperBody(s, m).dive).toBe(0)
})

test('both pulse origins and bore axes align in a dive, bank and defensive roll', () => {
  const pilot = new Pilot()
  for (const speed of [0, 68, 181, 463])
    for (const roll of [0, 0.058, 0.16, 0.36])
      for (const bank of [-1, 0, 1]) {
        const s = launch(4000),
          m = sortie(s, true)
        s.bank = bank
        s.vz = speed
        m.dodge = roll
        m.dodgeSide = 1
        m.targets = []
        orient(m.axes, 0.41, 0.91, -0.49)
        for (let j = 0; j < 11 && !m.rounds.length; j++) weapons(s, m, { fire: true })
        expect(m.rounds).toHaveLength(2)
        pilot.root.position.set(0, 0, 0)
        attackPose(pilot, s, attitude(m.axes), 0.096)
        for (const [i, b] of m.rounds.entries()) {
          const forward = new T.Vector3(b.direction.x, b.direction.h, -b.direction.z)
          const origin = new T.Vector3(b.x - s.x, b.h - s.h, s.z - b.z).addScaledVector(
            forward,
            -STEP * s.run.suit.velocity,
          )
          const offset = muzzle(pilot, i).distanceTo(origin)
          expect(offset, `speed ${speed}, roll ${roll}, bank ${bank}, hand ${i}`).toBeLessThan(0.0001)
          const axis = palmPort(i === 0 ? 1 : -1).normal.applyQuaternion(
            pilot.wrists[i][1].getWorldQuaternion(new T.Quaternion()),
          )
          expect(axis.dot(forward)).toBeCloseTo(1, 6)
          const [glove, emitter] = pilot.wrists[i]
          expect(glove.quaternion.angleTo(emitter.quaternion)).toBeLessThan(1e-6)
        }
      }
})

test.each([['v1 tape', replayWeapons], ['manual', weapons]] as const)('%s connects both palm apertures to the exact firing line before the first flash', (version, fire) => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    clips = docking(scene, pilot)
  scene.add(pilot.root)
  clips.reset()
  const s = launch(4000),
    m = sortie(s, true)
  m.targets = []
  const t = spawn(m, 'drone', point(12, s.h + 7, 110), 99)
  t.velocity = point(37, -11, 7)
  for (let j = 0; j < 11 && !m.rounds.length; j++) fire(s, m, { fire: true })
  expect(m.rounds).toHaveLength(2)
  if (version === 'v1 tape') expect(m.pulseAim!.x).toBeGreaterThan(t.x)
  else {
    expect(m.pulseAim).toBeUndefined()
    for (const round of m.rounds) expect(round.direction).toEqual(m.axes.forward)
  }
  attackPose(pilot, s, attitude(m.axes), 0.096)
  clips.draw(s, false, () => {})
  for (const [i, b] of m.rounds.entries()) {
    const direction = new T.Vector3(b.direction.x, b.direction.h, -b.direction.z)
    const start = new T.Vector3(b.x - s.x, b.h - s.h, s.z - b.z).addScaledVector(
      direction,
      -STEP * s.run.suit.velocity,
    )
    expect(muzzle(pilot, i).distanceTo(start)).toBeLessThan(0.0001)
    const normal = palmPort(i === 0 ? 1 : -1).normal.applyQuaternion(
      pilot.wrists[i][1].getWorldQuaternion(new T.Quaternion()),
    )
    expect(normal.dot(direction)).toBeCloseTo(1, 6)
  }
})

test('a single tap produces one flash on ignition with no prefire light or repeated kick on retraction', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  missionTick(s, { ...neutral, fire: true })
  let previous = 1
  for (let i = 0; i < 33; i++) {
    const power = pulseFlash(s)
    if (i < 9) expect(power).toBe(0)
    else if (i === 9) expect(power).toBe(1)
    else expect(power).toBeLessThanOrEqual(previous)
    previous = power
    missionTick(s, neutral)
  }
  expect(m.extension).toBe(0)
  expect(pulseFlash(s)).toBe(0)
  expect(m.cues.filter((c) => c === 'pulse')).toHaveLength(1)
})

test('a crossing target at full bank keeps both apertures on the solved line through recoil', () => {
  const pilot = new Pilot()
  const s = launch(4000)
  const m = sortie(s, true)
  m.extension = 1
  m.pulseAt = 0
  for (const distance of [0.34, 2.8, 120])
    for (const dive of [0, 155])
      for (const bank of [-1, 1]) {
        s.bank = bank
        s.vz = dive
        m.pulseAim = point(s.x + 0.22 * distance, s.h - 0.1 * distance, s.z + distance)
        for (const t of [0, 5, 11]) {
          s.ticks = t
          pilot.root.position.set(0, 0, 0)
          attackPose(pilot, s, attitude(m.axes), t * STEP)
          for (const [i, side] of [-1, 1].entries()) {
            const p = pulseMount(s, m, side)
            const port = new T.Vector3(p.x, p.h, -p.z)
            const axis = new T.Vector3(0.22 * distance, -0.1 * distance, -distance).sub(port).normalize()
            const wrist = muzzle(pilot, i)
            const kick = port.sub(wrist)
            expect(kick.clone().cross(axis).length()).toBeLessThan(1e-5)
            expect(kick.dot(axis)).toBeCloseTo(t === 5 ? 0.031 : 0, 3)
            expect(bore(pilot, i).dot(axis)).toBeCloseTo(1, 6)
          }
        }
      }
})

test('any final clamp can carry a tap from freefall to the first pair without snapping or moving the bores', () => {
  const pilot = new Pilot()
  const scene = new T.Scene()
  scene.add(pilot.root)
  const clips = docking(scene, pilot)
  for (let final = 0; final < 7; final++) {
    const s = launch(4000)
    s.ticks = 1320
    s.pose = 0.7
    s.bank = -0.58
    for (const part of s.parts) part.locked = part.id !== final
    Object.assign(s.parts[final], { x: s.x - 0.5, z: s.z, h: s.h - 2.5, tumble: -0.33 })
    const load = { ...neutral, x: s.bank, pose: s.pose }
    for (let k = 0; k < 40 && !s.mission?.transfer; k++) missionTick(s, load)
    const m = s.mission!
    expect(m.transfer).toBeDefined()
    clips.reset()
    const pose = () => {
      pilot.root.position.setScalar(0)
      attackPose(pilot, s, attitude(m.axes), s.ticks * STEP)
      clips.kick(s)
      pilot.root.updateMatrixWorld(true)
      clips.draw(s, false, () => {})
    }
    pose()
    const wrist = muzzle(pilot, 0)
    missionTick(s, { ...neutral, fire: true })
    pose()
    expect(m.charging).toBe(true)
    expect(m.extension).toBeGreaterThan(0)
    expect(muzzle(pilot, 0).distanceTo(wrist)).toBeLessThan(0.1)
    for (let n = 1; n <= 16; n++) {
      expect(m.pulseAt).toBeUndefined()
      missionTick(s, neutral)
    }
    pose()
    expect(m.pulseAt).toBe(s.ticks)
    const pair = m.rounds.filter((b) => b.kind === 'bolt')
    expect(pair).toHaveLength(2)
    for (const [i, b] of pair.entries()) {
      const forward = new T.Vector3(b.direction.x, b.direction.h, -b.direction.z)
      const at = new T.Vector3(b.x - s.x, b.h - s.h, s.z - b.z).addScaledVector(
        forward,
        -STEP * s.run.suit.velocity,
      )
      expect(muzzle(pilot, i).distanceTo(at)).toBeLessThan(0.0001)
      expect(bore(pilot, i).dot(forward)).toBeCloseTo(1, 6)
    }
  }
})
