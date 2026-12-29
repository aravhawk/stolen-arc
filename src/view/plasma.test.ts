import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, STEP } from '../sim/flight'
import { stage } from './stage'
import { heatColumn, jetLight, openJet, plasma, spill } from './plasma'
import { steeringPort } from './suit/limbs'
import { nozzleOffset } from './suit/sole'

test('each split jet lights on contact and admits flow through its own valve', () => {
  const feed = new T.Vector4(0, 0, 0, 0)
  const s = launch(4000)
  const read = (channel: number, demand: number) => openJet(feed, channel, s, demand)
  for (const [channel, id] of [5, 6, 0, 1].entries()) {
    const part = s.parts[id]
    part.locked = true
    const at = s.ticks
    part.coupling = { at, duration: 34.5 * STEP, x: 0, y: 0, z: 3, closing: 8 }
    s.ticks += 34
    expect(read(channel, 1)).toBe(0)
    expect(feed.getComponent(channel)).toBe(0)
    s.ticks++
    expect(read(channel, 0)).toBe(0)
    const strike = feed.getComponent(channel)
    s.ticks += 30
    expect(read(channel, 0)).toBe(0)
    const idle = feed.getComponent(channel)
    expect(idle).toBeGreaterThan(0)
    expect(strike).toBeGreaterThan(idle)
    expect(read(channel, 0.77)).toBe(0.77)
    expect(feed.getComponent(channel)).toBeGreaterThan(strike)
    expect(openJet(feed, channel, undefined, 1)).toBe(0)
    expect(feed.toArray()).toEqual([0, 0, 0, 0])
  }
})

test('one working boot, a thermal trip and the first relight tick use the flight bus', () => {
  const feed = new T.Vector4()
  const burn = (s: ReturnType<typeof launch>) => [0, 1].map((i) => openJet(feed, i, s, +s.thrust))
  expect(burn(stage('single-boot', 32)!.s)).toEqual([1, 0])
  expect(feed.y).toBe(0)
  for (const t of [360, 361, 600, 601]) {
    const s = stage('aux-cycle', t)!.s
    const live = t === 360 || t === 601
    expect(burn(s)).toEqual(live ? [1, 1] : [0, 0])
    expect(feed.x).toBe(feed.y)
    expect(Math.sign(feed.x)).toBe(live ? 1 : -1)
  }
})

test('hot gas and refraction share the moving aperture and the same tilted cutoff plane', () => {
  const view = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.71, 1.38, -0.26)).setPosition(7, -4, -8)
  const source = new T.Vector4()
  const axis = new T.Vector4()
  const white = new T.Color()
  for (const id of [0, 1, 5, 6]) {
    const g = new T.Group()
    const ignite = plasma(g, id)
    const center = id < 2 ? steeringPort(id === 0 ? 1 : -1).center : new T.Vector3(...nozzleOffset)
    const normal = id < 2 ? steeringPort(id === 0 ? 1 : -1).normal : new T.Vector3(0, -1, 0)
    if (id < 2) center.addScaledVector(normal, -0.005)
    expect(ignite(0, false, white, 1, new T.Vector4())).toBeUndefined()
    for (const pitch of [-0.35, 0, 0.68]) {
      g.rotation.set(pitch, 0.44, 0.11)
      g.position.set(0, 0.46, -2)
      const plane = new T.Vector4(0.036, 1, -0.019, 0)
      const jet = ignite(1.41, true, white, 1, plane)!
      const frame = view.clone().multiply(jet.mesh.matrixWorld)
      expect(heatColumn(frame, jet.plane, source, axis)).toBe(true)
      expect(source.w).toBeCloseTo(id < 2 ? 0.55 : 1, 9)
      expect(axis.w).toBeGreaterThan(0)
      expect(axis.w).toBeLessThan(1)
      const start = new T.Vector3(source.x, source.y, source.z)
      const direction = new T.Vector3(axis.x, axis.y, axis.z)
      const expected = g.localToWorld(center.clone()).applyMatrix4(view)
      expect(start.distanceTo(expected)).toBeLessThan(1e-9)
      const target = g.localToWorld(center.clone().add(normal)).applyMatrix4(view)
      expect(direction.clone().normalize().dot(target.sub(expected).normalize())).toBeCloseTo(1, 9)
      const contact = start.addScaledVector(direction, axis.w).applyMatrix4(view.clone().invert())
      expect(plane.dot(new T.Vector4(...contact.toArray(), 1))).toBeCloseTo(0, 9)
    }
  }
})

test('no refraction below deck and no false near clip when pointing away from it', () => {
  const frame = new T.Matrix4()
  const source = new T.Vector4()
  const axis = new T.Vector4()
  expect(heatColumn(frame, new T.Vector4(0, 1, 0, -0.02), source, axis)).toBe(false)
  expect(heatColumn(frame, new T.Vector4(0, 1, 0, 0), source, axis)).toBe(false)
  for (const p of [new T.Vector4(0, -1, 0, 0.4), new T.Vector4(0, 0, 0, 1), new T.Vector4(0, 1, 0, 17)]) {
    expect(heatColumn(frame, p, source, axis)).toBe(true)
    expect(axis.w).toBe(1)
  }
})

test('the section of a jet under a rolling deck contributes no local illumination', () => {
  const housing = new T.Group()
  const ignite = plasma(housing, 5)
  housing.rotation.set(0.28, 0.18, -0.14)
  const plane = new T.Vector4(0.12, 1, -0.09, 0)
  const color = new T.Color()
  const light = new T.Vector4()
  const at = new T.Vector3()
  const clear = (v: T.Vector3) => plane.dot(new T.Vector4(v.x, v.y, v.z, 1))
  const p = ignite(1.1, true, color, 1, plane)!
  const zero = clear(at.setFromMatrixPosition(p.mesh.matrixWorld))
  for (const h of [2, 0.45, 0.22, 0.07, 0.01, 0, -0.03]) {
    housing.position.y = h - zero
    const jet = ignite(1.1, true, color, 1, plane)!
    jetLight(light, jet, 0.4, 6)
    if (h <= 0) {
      expect(light.w).toBeLessThan(1e-15)
      continue
    }
    at.set(light.x, light.y, light.z)
    expect(clear(at)).toBeGreaterThan(h * 0.37)
    expect(clear(at)).toBeLessThan(h)
    const local = jet.mesh.worldToLocal(at)
    expect(Math.hypot(local.x, local.z)).toBeLessThan(1e-8)
    expect(light.w).toBeCloseTo(6 * (local.y / 0.4) ** 2, 8)
    if (h > 1) expect(light.w).toBe(6)
  }
  jetLight(light, undefined, 0.4, 6)
  expect(light.w).toBe(0)
})

test('a lone boot owns the light, two burning boots share it with a shot', () => {
  const lamp = new T.PointLight(),
    weapon = new T.PointLight(0x9cd6ff, 0, 3.3)
  const tint = new T.Color(0x60b6ff)
  const left = new T.Vector4(-0.25, -1.2, 0, 0)
  const right = new T.Vector4(0.25, -1.2, 0, 3)
  spill(lamp, weapon, left, right, tint)
  expect(lamp.position.toArray()).toEqual([0.25, -1.2, 0])
  expect(lamp.intensity).toBe(3)
  expect(weapon.intensity).toBe(0)
  left.w = 1
  spill(lamp, weapon, left, right, tint)
  expect([lamp.intensity, weapon.intensity]).toEqual([1, 3])
  expect([lamp.position.x, weapon.position.x]).toEqual([-0.25, 0.25])
  weapon.position.set(1, 2, 3)
  weapon.intensity = 8
  spill(lamp, weapon, left, right, tint)
  expect(weapon.position.toArray()).toEqual([1, 2, 3])
  expect(weapon.intensity).toBe(8)
  expect(lamp.intensity).toBe(4)
  expect(lamp.position.x).toBeCloseTo(0.125, 8)
  right.w = left.w = 0
  spill(lamp, weapon, left, right, tint)
  expect(lamp.intensity).toBe(0)
  expect(weapon.intensity).toBe(8)
})
