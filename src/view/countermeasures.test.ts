import * as T from 'three'
import { expect, test } from 'vitest'
import { STEP, neutral } from '../sim/flight'
import { missionTick } from '../sim/mission'
import { fieldStrength } from '../sim/emitters'
import { countermeasures } from './countermeasures'
import { attitude } from './battle'
import { attackPose } from './attack'
import { Pilot } from './pilot'
import { stage } from './stage'
import { vaporBatch } from './vapor'

test('a parry follows the banked backplate and discharges to the fixed intercept on replay', () => {
  const { s } = stage('parry')!
  const m = s.mission!
  expect(fieldStrength(s)).toBe(1)
  expect(m.deflections).toHaveLength(1)
  const d = m.deflections[0]
  const hit = new T.Vector3(d.x - s.x, d.h - s.h, s.z - d.z)
  const pilot = new Pilot()
  const ends: T.Vector3[] = []
  const arc = countermeasures(
    new T.Group(),
    new T.DataTexture(),
    (_a, b) => ends.push(b.clone()),
    () => {},
  )
  s.bank = 0.72
  attackPose(pilot, s, attitude(m.axes), s.ticks * STEP)
  const update = () => arc.emit(s, pilot, s.ticks * STEP)
  update()
  expect(arc.guard.visible).toBe(true)
  const back = pilot.torso.getWorldQuaternion(new T.Quaternion())
  expect(arc.guard.quaternion.angleTo(back)).toBeLessThan(1e-6)
  expect(ends.some((b) => b.distanceTo(hit) < 1e-6)).toBe(true)
  const path = ends.splice(0)
  update()
  expect(ends).toEqual(path)
  ends.length = 0
  for (let i = 0; i < 60; i++) missionTick(s, neutral)
  update()
  expect(m.deflections).toEqual([])
  expect(ends).toEqual([])
  expect(arc.guard.visible).toBe(false)
})

test('a missile plume stores its entire path segment and resets when that slot is reused for mist', () => {
  const group = new T.Group()
  const batch = vaporBatch(group, new T.Texture(), 1)
  const segment = new T.Vector3(3, -4, 2)
  batch.segment(new T.Vector3(), segment, 0.5, 0.25)
  batch.flush()
  const mesh = group.children[0] as T.Mesh<T.InstancedBufferGeometry>
  const { centerSize, trail } = mesh.geometry.attributes
  expect(Array.from(centerSize.array)).toEqual([1.5, -2, 1, 0.5])
  expect(Array.from(trail.array)).toEqual([...segment.toArray(), 0.25])
  batch.add(0, 0, 0, 2, 0.5)
  batch.flush()
  expect(Array.from(trail.array)).toEqual([0, 0, 0, 0.5])
  batch.flush()
  expect(mesh.visible).toBe(false)
})

test('an airframe parry tracks the moving metal without manufacturing a seeker plume', () => {
  const { s } = stage('shield-pass', 95)!
  const m = s.mission!
  const d = m.deflections[0]
  expect(d.incoming).toBeUndefined()
  expect(d.surface?.speed).toBeCloseTo(364.02, 1)
  const { velocity, speed, age: remainder, normal } = d.surface!
  expect(speed).toBeGreaterThan(300)
  expect(remainder).toBeGreaterThan(0)
  expect(remainder).toBeLessThan(STEP)
  const age = (s.ticks - d.tick) * STEP + remainder
  const impact = new T.Vector3(
    d.x - s.x + velocity.x * age,
    d.h - s.h + velocity.h * age,
    s.z - d.z - velocity.z * age,
  )
  const axis = new T.Vector3(normal.x, normal.h, -normal.z)
  const pilot = new Pilot()
  const flares: T.Vector3[] = [],
    trails: T.Vector3[] = []
  const arc = countermeasures(
    new T.Group(),
    new T.DataTexture(),
    (a) => trails.push(a.clone()),
    (p) => flares.push(p.clone()),
  )
  attackPose(pilot, s, attitude(m.axes), s.ticks * STEP)
  arc.emit(s, pilot, s.ticks * STEP)
  expect(flares.some((p) => p.distanceTo(impact) < 1e-7)).toBe(true)
  const sparks = trails.filter((p) => p.distanceTo(impact) < 3 && axis.dot(p.clone().sub(impact)) > 0)
  expect(sparks.length).toBeGreaterThan(30)
  const recorded = trails.splice(0)
  arc.emit(s, pilot, s.ticks * STEP)
  expect(trails).toEqual(recorded)
})
