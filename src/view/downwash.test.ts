import * as T from 'three'
import { expect, test } from 'vitest'
import { suspension } from './brakes'
import { downwash, footprint } from './downwash'
import { Pilot } from './pilot'
import { skidHeat } from './skid'

test('the wet deck follows the boot bearings after shutdown without restarting the spray', () => {
  const ship = new T.Group()
  const pilot = new Pilot()
  const wash = downwash(ship, new T.DataTexture(), pilot)
  ship.position.y = -1.16
  pilot.brace(new T.Vector3(0, 1, 0), 0.95, 0.15)
  wash.update(0.15, 0, 0, 0.15, new T.Color(), 1)
  const [a, b] = wash.uniforms.ports.value
  expect(a.x).toBeCloseTo(-0.344, 5)
  expect(b.x).toBeCloseTo(0.344, 5)
  expect(a.w + b.w).toBe(0)
  pilot.touchdown(new T.Vector3(0, 1, 0), 0, 3)
  wash.update(3, 0, 1, 3, new T.Color(), 1)
  expect(a.x).toBeCloseTo(-0.244, 5)
  expect(b.x).toBeCloseTo(0.244, 5)
  expect(a.w + b.w).toBe(0)
  expect(skidHeat(6, 0.1)).toBe(0)
  expect(skidHeat(17, 0.1)).toBeGreaterThan(skidHeat(7, 0.1))
  expect(skidHeat(17, 0.1)).toBeGreaterThan(skidHeat(17, 0.2))
})

test('a nozzle strikes the pitched deck along its actual, tilted exhaust axis', () => {
  const ship = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.17, 1.4, -0.092)).setPosition(4, 1, -7)
  const inverse = ship.clone().invert()
  const port = new T.Vector4()
  for (const height of [0.122, 2, 8]) {
    for (const tilt of [-0.6, 0, 0.3]) {
      const ankle = ship.clone().multiply(new T.Matrix4().makeRotationZ(tilt).setPosition(3, height, -2))
      footprint(inverse, ankle, 0.78, port)
      const distance = height / Math.cos(tilt) - 0.114
      expect(port.x).toBeCloseTo(3 + height * Math.tan(tilt), 9)
      expect(port.y).toBeCloseTo(-2 + 0.012, 9)
      expect(port.z).toBeCloseTo(distance, 9)
      expect(port.w).toBeCloseTo((0.78 * Math.cos(tilt) ** 2) / (1 + (distance * 0.244) ** 2), 9)
    }
  }
  for (const [angle, height] of [
    [Math.PI, 1],
    [Math.PI / 2, 3],
    [0, -1],
  ]) {
    const ankle = ship.clone().multiply(new T.Matrix4().makeRotationZ(angle).setPosition(0, height, 0))
    expect(footprint(inverse, ankle, 1, port).w).toBe(0)
  }
})

test('landing struts start at the impact velocity and settle within their physical stroke', () => {
  for (const speed of [0, 1, 3, 4.5, 6]) {
    expect(suspension(0, speed)).toBe(0)
    expect((0.172 * suspension(1e-8, speed)) / 1e-8).toBeCloseTo(speed, 5)
    const samples = Array.from({ length: 145 }, (_, i) => suspension(i / 120, speed))
    expect(Math.max(...samples)).toBeLessThanOrEqual(1)
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0)
    expect(samples.at(-1)).toBeLessThan(0.01)
  }
})
