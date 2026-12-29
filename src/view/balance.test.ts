import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, neutral, STEP, type Flight } from '../sim/flight'
import { missionTick, sortie } from '../sim/mission'
import { attackPose, beamExit, beamRadius, bore, muzzle } from './attack'
import { attitude } from './battle'
import { Pilot } from './pilot'
import { stage } from './stage'

function pose(p: Pilot, s: Flight) {
  p.root.position.setScalar(0)
  attackPose(p, s, attitude(s.mission!.axes), s.ticks * STEP)
  p.fitHelmet(s)
  p.root.updateMatrixWorld(true)
}

function clear(p: Pilot, start: T.Vector3, axis: T.Vector3, radius: number) {
  const ray = new T.Raycaster(start.clone(), axis, 0, 1.4)
  const rim = new T.Vector3(1, 0, 0).cross(axis).normalize().multiplyScalar(radius)
  for (let i = 0; i < 8; i++) {
    ray.ray.origin.copy(start).add(rim.applyAxisAngle(axis, Math.PI / 4))
    expect(ray.intersectObject(p.root)).toHaveLength(0)
  }
}

test('climb keeps the ankle gimbals vertical and braking follows acceleration after stick release', () => {
  const p = new Pilot(),
    s = launch(4000),
    m = sortie(s, true)
  s.vz = 0
  for (let j = 0; j < 65; j++) missionTick(s, { ...neutral, lift: 1 })
  expect(-s.v).toBeGreaterThan(70)
  pose(p, s)
  const axis = (i: number) => new T.Vector3(0, -1, 0).transformDirection(p.ankles[i][0].matrixWorld)
  for (const i of [0, 1]) expect(axis(i).y).toBeCloseTo(-1, 6)
  for (let j = 0; j < 64; j++) missionTick(s, { ...neutral, x: 1, lift: 1 })
  pose(p, s)
  expect(axis(0).x).toBeLessThan(-0.45)
  for (let j = 0; j < 20; j++) missionTick(s, neutral)
  expect(s.vx).toBeGreaterThan(0)
  expect(m.jetTrim.x).toBeLessThan(0)
  pose(p, s)
  for (const i of [0, 1]) {
    const [boot, sole] = p.ankles[i]
    expect(axis(i).x).toBeGreaterThan(0)
    expect(boot.quaternion.angleTo(sole.quaternion)).toBeLessThan(1e-6)
    expect(boot.quaternion.angleTo(new T.Quaternion())).toBeLessThanOrEqual(Math.PI / 10 + 1e-7)
  }
})

test('palm lift waits for the valve stroke, clears the cuffs and cuts at the trigger edge', () => {
  const p = new Pilot()
  for (const tick of [12, 21, 44, 60, 61, 69, 104]) {
    const { s } = stage('reversal', tick)!
    pose(p, s)
    if (tick !== 44 && tick !== 60) {
      expect(p.palmShare).toBe(0)
      continue
    }
    expect(p.palmShare).toBeCloseTo(1, 6)
    for (const i of [0, 1]) {
      const [glove, emitter] = p.wrists[i]
      expect(glove.quaternion.angleTo(emitter.quaternion)).toBeLessThan(1e-6)
      expect(glove.quaternion.angleTo(new T.Quaternion())).toBeLessThan(0.4 * Math.PI)
      const axis = bore(p, i)
      expect(axis.y).toBeGreaterThan(0.9)
      clear(p, muzzle(p, i), axis, 0.017)
    }
  }
})

test('the palm valves close at the edge of the rescue envelope even with reverse already engaged', () => {
  const p = new Pilot()
  const { s } = stage('reversal', 55)!
  const m = s.mission!
  pose(p, s)
  expect(p.palmShare).toBe(1)
  m.pod = { x: s.x, h: s.h, z: s.z + 6.999, v: s.v, vz: s.vz, vx: s.vx }
  const prev = p.arms[0].quaternion.clone()
  pose(p, s)
  expect(p.palmShare).toBe(0)
  expect(p.arms[0].quaternion.angleTo(prev)).toBeLessThan(0.003)
  missionTick(s, neutral)
  expect(m.reverseStroke).toBeLessThan(1)
  expect(m.reverseStroke).toBeGreaterThan(0.9)
})

test('the beam and ram respond immediately without snapping the arms out of reverse lift', () => {
  const p = new Pilot()
  const joints = [...p.arms, ...p.bones.slice(0, 2), ...p.wrists.map((pair) => pair[0]), ...p.legs]
  for (const action of ['beam', 'ram'] as const) {
    const s = stage('reversal', 55)!.s
    const m = s.mission!
    m.charge = 100
    pose(p, s)
    expect(p.palmShare).toBe(1)
    const prev = joints.map((o) => o.getWorldQuaternion(new T.Quaternion()))
    let peak = 0
    for (let i = 0; i < 27; i++) {
      missionTick(s, { ...neutral, [action]: i === 0 })
      if (!i) expect(m[action]).toBeGreaterThan(0)
      pose(p, s)
      expect(p.palmShare).toBe(0)
      for (const [j, o] of joints.entries()) {
        const q = o.getWorldQuaternion(new T.Quaternion())
        peak = Math.max(peak, q.angleTo(prev[j]))
        prev[j] = q
      }
    }
    expect(peak).toBeLessThan(0.69)
  }
})

test('the full beam diameter clears the chest and helmet while pitching out of a fast dive', () => {
  const p = new Pilot(),
    s = launch(4000),
    m = sortie(s, true)
  s.vz = 191
  m.beam = 1
  s.bank = -1
  const target = new T.Vector3(0, 410, -1250)
  for (const travel of [0, 0.06, 0.36, 0.5, 1]) {
    m.beamStroke = travel
    pose(p, s)
    const port = beamExit(p, target, new T.Vector3())
    clear(p, port, target.clone().sub(port).normalize(), beamRadius)
  }
})

test('the beam pass advances a single flight clock through a real turbine separation', () => {
  for (const shot of ['combat-salvo', 'broadside']) {
    const { s } = stage(shot)!
    const start = s.ticks
    const advance = shot === 'broadside' ? { ...neutral, throttle: 1 } : neutral
    for (let i = 0; i < 37; i++) missionTick(s, advance)
    const { s: frame } = stage(shot, 37)!
    const m = frame.mission!
    expect(frame.ticks).toBe(start + 37)
    expect(m.targets.filter((t) => t.kind === 'turbine')).toHaveLength(1)
    expect(m.hazards.some((event) => event.kind === 'debris')).toBe(true)
    expect(m.hazards).toEqual(s.mission!.hazards)
    expect(m.beamEnd).toBeDefined()
    expect(m.beamEnd).toEqual(s.mission!.beamEnd)
  }
})
