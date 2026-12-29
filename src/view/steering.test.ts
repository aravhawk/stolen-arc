import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, neutral, powered, roll, STEP, steering, tick, type Flight } from '../sim/flight'
import { Pilot } from './pilot'
import { stage } from './stage'
import { Steering } from './steering'
import { Finish } from './suit/finish'
import { palmOutlets } from './suit/limbs'

function frame(p: Pilot, driver: Steering, s: Flight, dt = 2 * STEP, flare = 0, snap = false) {
  const t = s.ticks * STEP
  p.root.position.setScalar(0)
  p.root.rotation.set(0, 0, roll(s.spin))
  p.pose(s.pose, s.bank, s.yaw, flare, t)
  if (flare) p.arrest(flare, s.bank, 0)
  else p.trim(s, t)
  driver.update(p, s, flare, dt, snap)
  p.root.updateMatrixWorld(true)
}

function rig() {
  const p = new Pilot()
  for (let i = 0; i < p.parts.length; i++) p.clamp(i, 1)
  const driver = new Steering()
  return { p, driver, hands: [driver.left, driver.right] }
}

test('a gauntlet has fixed trim until the second wrist actually seats', () => {
  const s = launch(4000)
  const { driver, p } = rig()
  const input = { ...neutral, x: 1, z: -1, left: true }
  s.parts[0].locked = true
  s.parts[1].locked = true
  s.parts[1].coupling = { at: s.ticks, duration: 32 * STEP, x: 1, y: -2, z: 1, closing: 10 }
  tick(s, input)
  expect(powered(s, 1)).toBe(false)
  expect(steering(s)).toMatchObject({ x: -1, z: 0 })
  frame(p, driver, s, STEP)
  expect(driver.left.charge).toBeGreaterThan(0)
  expect(driver.right.charge).toBe(0)
  tick(s, neutral)
  frame(p, driver, s, STEP)
  expect(driver.left.flow).toBe(0)
  expect(driver.left.charge).toBe(0)
  while (s.ticks < 32) tick(s, input)
  expect(powered(s, 1)).toBe(true)
  expect(steering(s)).toMatchObject({ x: 1, z: -1 })
  tick(s, { ...neutral, right: true })
  expect(steering(s)).toMatchObject({ x: 1, z: 0.6 })
  tick(s, { ...neutral, right: true, left: true })
  expect(steering(s)).toMatchObject({ x: 0, z: 0.6 })
})

test('the steering power channels address the two machined apertures independently', () => {
  const { p } = rig()
  for (const [i, [, port]] of p.wrists.entries()) {
    const g = (port.children[0] as T.Mesh).geometry
    const { coating, position } = g.attributes
    let min = Infinity,
      n = 0
    for (let j = 0; j < coating.count; j++) {
      if (![Finish.Throat, Finish.Injector].includes(coating.getX(j))) continue
      min = Math.min(min, position.getX(j) * (i ? 1 : -1))
      n++
    }
    expect(n).toBeGreaterThan(0)
    expect(min).toBeGreaterThan(0.02)
  }
})

test('cross-feed slews both wrists, closes on reversal and clears the plated silhouette', () => {
  const { p, driver, hands } = rig()
  const seen = [0, 0]
  const early = stage('sideslip', 950)!.history!
  const late = stage('sideslip', 1168)!.history!
  const frames = [...early.filter((s) => s.ticks >= 750 && s.ticks < late[0].ticks), ...late]
  const visible: T.Mesh[] = []
  p.root.traverseVisible((o) => {
    if (o instanceof T.Mesh) visible.push(o)
  })
  const ray = new T.Raycaster(undefined, undefined, 0.009, 1.6)
  let maxStep = 0,
    changes = 0,
    rays = 0
  for (const s of frames) {
    const before = [...p.arms, p.bones[0], p.bones[1]].map((o) => o.quaternion.clone())
    frame(p, driver, s)
    const demand = steering(s)
    const target = new T.Vector3(-demand.x, 0, demand.z).normalize()
    if (s !== frames[0])
      for (const [k, bone] of [...p.arms, p.bones[0], p.bones[1]].entries())
        maxStep = Math.max(maxStep, before[k].angleTo(bone.quaternion))
    if (s.ticks === 1036) {
      expect(hands.map((h) => h.flow)).toEqual([0, 0])
      changes++
    }
    for (const [i, hand] of hands.entries()) {
      const firing = s.boost === 2 || s.boost === (i ? 1 : -1)
      expect(hand.charge > 0).toBe(firing)
      if (!firing) expect(hand.flow).toBe(0)
      if (!hand.flow) continue
      seen[i]++
      const { normal, aperture } = palmOutlets[i]
      const [glove, port] = p.wrists[i]
      expect(glove.quaternion.angleTo(port.quaternion)).toBeLessThan(1e-6)
      ray.ray.direction.copy(normal).transformDirection(port.matrixWorld)
      expect(ray.ray.direction.dot(target)).toBeGreaterThan(hand.flow === 1 ? 0.997 : 0.967)
      if (s.ticks % 12 === 0) {
        ray.ray.origin.copy(aperture).applyMatrix4(port.matrixWorld)
        expect(ray.intersectObjects(visible, false)).toHaveLength(0)
        rays++
      }
    }
  }
  expect(maxStep).toBeLessThan(0.21)
  expect(Math.min(...seen)).toBeGreaterThan(48)
  expect(changes).toBe(1)
  expect(rays).toBeGreaterThan(20)
  expect(driver.active).toBe(false)
})

test('opposed wrists still clear the suit during an uneven low-altitude burn and reset on retry', () => {
  const { p, driver, hands } = rig(),
    { s } = stage('armor')!
  s.boost = 2
  s.thrust = true
  const directions = [-1, 1]
  const ray = new T.Raycaster(undefined, undefined, 0.009, 1.6)
  for (const x of directions) {
    Object.assign(s, { bank: x * 0.83, spin: x * 1.15, yaw: x * 0.3, pose: -0.53 })
    s.stick.x = x
    frame(p, driver, s, 2 * STEP, 0.88, true)
    for (const [i, hand] of hands.entries()) {
      expect(hand.flow).toBe(1)
      const jet = palmOutlets[i],
        wrist = p.wrists[i][1].matrixWorld
      ray.ray.origin.copy(jet.aperture).applyMatrix4(wrist)
      ray.ray.direction.copy(jet.normal).transformDirection(wrist)
      expect(ray.ray.direction.x).toBeCloseTo(-x, 6)
      const visible: T.Mesh[] = []
      p.root.traverseVisible((o) => {
        if (o instanceof T.Mesh) visible.push(o)
      })
      expect(ray.intersectObjects(visible, false)).toHaveLength(0)
    }
  }
  driver.reset()
  expect(driver.active).toBe(false)
  for (const h of hands) expect([h.flow, h.charge, h.weight]).toEqual([0, 0, 0])
})
