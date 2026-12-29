import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, neutral, STEP, stoppingDistance } from '../sim/flight'
import { landingDrill, missionTick } from '../sim/mission'
import { clearance } from '../sim/navigation'
import { bore, muzzle } from './attack'
import { chase } from './camera'
import { downwash } from './downwash'
import { Pilot } from './pilot'
import { plasma } from './plasma'
import { prepareBurn, stabilize } from './stabilizers'
import { palmRadiusRatio } from './suit/limbs'

test('the legs swing ahead of the ignition window, and trim follows actual acceleration after stick release', () => {
  for (const v of [24, 52, 75]) {
    const gate = stoppingDistance(v)
    expect(prepareBurn(v, gate + 75)).toBe(0)
    expect(prepareBurn(v, gate + 42)).toBeCloseTo(0.5, 1)
    expect(prepareBurn(v, gate + 8)).toBe(1)
  }
  const s = launch(4000)
  const m = landingDrill(s)
  missionTick(s, { ...neutral, x: 1, z: -1, burn: true })
  const { vx, vz } = s
  expect(m.trimX).toBeGreaterThan(0)
  expect(m.trimZ).toBeLessThan(0)
  missionTick(s, neutral)
  expect(m.trimX).toBeCloseTo((s.vx - vx) / STEP, 9)
  expect(m.trimZ).toBeCloseTo((s.vz - vz) / STEP, 9)
  expect(m.trimX).toBeLessThan(0)
  expect(m.trimZ).toBeGreaterThan(0)
  expect(m.twr).toBe(0)
})

test('the palm bores clear both cuffs in a bank and stow before the next drop', () => {
  const p = new Pilot()
  const m = landingDrill(launch(4000))
  const ray = new T.Raycaster()
  const rest = new T.Quaternion()
  const up = new T.Vector3(0, 1, 0)
  for (const bank of [-0.24, 0.24])
    for (const sign of [-1, 1]) {
      p.pose(0, bank, 0, 1, 1)
      p.arrest(1, bank, 0)
      Object.assign(m, { twr: 4, trimX: sign * 132, trimZ: -sign * 132 })
      p.palmShare = stabilize(p, m, 1, 0, 0)
      expect(p.palmShare).toBeCloseTo(0.125, 7)
      p.root.updateMatrixWorld(true)
      for (const i of [0, 1]) {
        const wrist = p.wrists[i][0]
        expect(wrist.quaternion.angleTo(rest)).toBeLessThan(Math.PI * 0.4)
        expect(wrist.quaternion.angleTo(p.wrists[i][1].quaternion)).toBeLessThan(1e-6)
        expect(p.gloves[i].morphTargetInfluences).toEqual([0, 1])
        const axis = bore(p, i)
        expect(axis.dot(up)).toBeLessThan(-0.94)
        expect(axis.x * (i ? 1 : -1)).toBeGreaterThan(0.07)
        expect(axis.z * sign).toBeLessThan(0)
        const radius = new T.Vector3(0, 0, 0.017).applyQuaternion(
          wrist.getWorldQuaternion(new T.Quaternion()),
        )
        ray.ray.direction.copy(axis)
        for (let j = 0; j < 6; j++) {
          ray.ray.origin.copy(muzzle(p, i)).add(radius.applyAxisAngle(axis, Math.PI / 3))
          expect(ray.intersectObject(p.bones[i])).toHaveLength(0)
        }
        const ankle = p.ankles[i][0]
        expect(ankle.quaternion.angleTo(rest)).toBeLessThanOrEqual(Math.PI / 10 + 1e-7)
        expect(new T.Vector3(0, -1, 0).transformDirection(ankle.matrixWorld).y).toBeLessThan(-0.97)
      }
    }
  p.pose(0, 0, 0, 0, 0)
  expect(p.palmShare).toBe(0)
  for (const glove of p.gloves) expect(glove.morphTargetInfluences).toEqual([0, 0])
})

test('the palm flash, exhaust and spray strike the same point on a rolling deck', () => {
  const p = new Pilot()
  const m = landingDrill(launch(4000))
  const ship = new T.Group()
  const wash = downwash(ship, new T.DataTexture(), p)
  const jets = p.wrists.map((pair, i) => plasma(pair[1], i, true))
  const tint = new T.Color()
  const up = new T.Vector3(0, 1, 0)
  for (const roll of [-0.07, 0, 0.07]) {
    ship.position.set(0.42, -1.56, 0.28)
    ship.rotation.set(0.055, 0.014, roll)
    const normal = up.clone().applyQuaternion(ship.quaternion)
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, ship.position)
    const cut = new T.Vector4(...normal.toArray(), plane.constant)
    p.pose(0, 0, 0, 1, 2)
    p.touchdown(normal, 0, 2)
    m.twr = 4
    p.palmShare = stabilize(p, m, 1, 0, 1)
    wash.update(2, 0.4, 1, -1, tint, 1)
    const ports = wash.uniforms.ports.value
    for (const i of [0, 1]) {
      const gas = jets[i](2, true, tint, 1, cut)!
      const jet = gas.mesh.matrixWorld
      const start = new T.Vector3().setFromMatrixPosition(jet)
      const axis = new T.Vector3(0, -1, 0).transformDirection(jet)
      expect(start.distanceTo(muzzle(p, i))).toBeLessThan(1e-8)
      expect(axis.dot(bore(p, i))).toBeCloseTo(1, 8)
      const port = ports[i + 2]
      const hit = ship.localToWorld(new T.Vector3(port.x, 0, port.y))
      expect(hit.distanceTo(start.addScaledVector(axis, port.z))).toBeLessThan(1e-8)
      const flux = (port.w * (1 + ((port.z * 0.244) / palmRadiusRatio) ** 2)) / axis.dot(normal) ** 2
      expect(flux).toBeCloseTo(p.palmShare, 8)
      expect(ports[i].w * (1 + (ports[i].z * 0.244) ** 2) + flux).toBeCloseTo(1, 8)
    }
    wash.update(2.13, 0, 0, 0.13, tint, 1)
    expect(ports.every((port) => port.w === 0)).toBe(true)
  }
})

test('the chase mount enters the last forty metres without a step in angular velocity', () => {
  const s = launch(4000)
  landingDrill(s)
  const camera = new T.PerspectiveCamera(63, 16 / 9)
  const mount = chase(camera, false)
  const previous = new T.Quaternion()
  let speed = 0,
    peak = 0,
    frames = 0
  while (s.status === 'fall' && clearance(s) > 34 && s.ticks < 480) {
    missionTick(s, { ...neutral, burn: s.ticks >= 240 })
    if (s.ticks % 2) continue
    mount.update(s, false, s.ticks * STEP, 2 * STEP, Number(s.thrust))
    const next = T.MathUtils.radToDeg(camera.quaternion.angleTo(previous)) / (2 * STEP)
    if (clearance(s) < 46) {
      peak = Math.max(peak, Math.abs(next - speed))
      frames++
    }
    previous.copy(camera.quaternion)
    speed = next
  }
  expect(frames).toBeGreaterThan(10)
  expect(peak).toBeLessThan(3)
})
