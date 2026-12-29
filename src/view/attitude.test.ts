import * as T from 'three'
import { expect, test } from 'vitest'
import { inertial, elevation } from './attitude'

const fly = { vx: 0, v: 0, vz: 90 }
test('the flight path follows inertia through a slip, independent of the gun axis and chase boom', () => {
  const camera = new T.PerspectiveCamera(90, 16 / 9, 0.01, 7000)
  const motion = { vx: 30, v: 12, vz: 120 }
  for (const roll of [0, 0.5, Math.PI / 2, -Math.PI]) {
    camera.position.set(12, -33, 9)
    camera.rotation.set(0, 0, roll)
    camera.updateMatrixWorld()
    const path = inertial(camera, motion, 720).velocity!
    const view = new T.Vector3(30, -12, -120).applyQuaternion(camera.quaternion.clone().invert())
    expect(path.x).toBeCloseTo(view.x * 3, 8)
    expect(path.y).toBeCloseTo(-view.y * 3, 8)
    expect(inertial(camera, { ...motion, vz: -1 }, 720).velocity).toBeUndefined()
  }
})
test('pitch marks stay on their true elevation even in an inverted, yawing climb or dive', () => {
  const camera = new T.PerspectiveCamera(56, 16 / 9, 0.01, 6000)
  const point = new T.Vector3()
  const rad = T.MathUtils.degToRad
  let worst = 0
  for (const fov of [42, 56, 81]) {
    camera.fov = fov
    camera.updateProjectionMatrix()
    for (const pitch of [-70, -24, 0, 33, 70]) {
      for (const roll of [-180, -97, -21, 0, 52, 90, 172]) {
        camera.rotation.set(rad(pitch), rad(53), rad(roll), 'YXZ')
        camera.updateMatrixWorld()
        const result = inertial(camera, fly, 720)
        expect(result.pitch).toBeCloseTo(rad(pitch), 9)
        for (const degrees of [pitch - 10, pitch, pitch + 10]) {
          for (const bearing of [-33, -14, 14, 33]) {
            const { x, y } = elevation(result, rad(degrees), rad(bearing))
            point
              .set(x / 640, -y / 360, 0.7)
              .unproject(camera)
              .normalize()
            worst = Math.max(worst, Math.abs(Math.asin(point.y) - rad(degrees)))
          }
        }
      }
    }
  }
  expect(worst).toBeLessThan(1e-10)
})
