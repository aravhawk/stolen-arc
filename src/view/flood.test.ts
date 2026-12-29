import * as T from 'three'
import { expect, test } from 'vitest'
import { recoveryLight, pivot } from './flood'
import { Yard } from './yard'
import { stage } from './stage'

test('the collimator, light on the suit and beam stay registered on a moving deck', () => {
  const lamp = new T.Vector4(),
    beam = recoveryLight(new T.DataTexture(), lamp)
  const camera = new T.PerspectiveCamera(48, 16 / 9, 0.05, 6000)
  const ship = new T.Group()
  const deckRun = stage('carrier-hoverslam')!.s
  const lens = beam.mount(new Yard(), ship, new T.MeshBasicMaterial())
  camera.position.set(1.44, 2.32, 4.5)
  camera.lookAt(0, 0, 0)
  camera.rotateZ(-0.22)
  camera.updateMatrixWorld()
  const { floodView, floodAxis, floodPower } = beam.air
  const target = new T.Vector3()
  for (let j = 0; j <= 20; j++) {
    const t = j / 20
    const pilot = new T.Vector3(-11 + 24 * t, 104 - 103 * t, -23 + 51 * t)
    ship.rotation.set(0.13 * t, -0.088, 0.12 - 0.17 * t)
    ship.position.copy(pilot).negate().applyQuaternion(ship.quaternion)
    beam.update(deckRun, ship, camera, 120, false, true)
    ship.updateMatrixWorld(true)
    const origin = pivot.clone().applyMatrix4(ship.matrixWorld)
    const axis = floodAxis.value.clone().transformDirection(ship.matrixWorld)
    const along = -origin.dot(axis)
    expect(origin.clone().addScaledVector(axis, along).length()).toBeLessThan(0.121)
    expect(origin.distanceTo(target.set(lamp.x, lamp.y, lamp.z))).toBeLessThan(1e-9)
    expect(lamp.w).toBeGreaterThan(0)
    expect(lens.getWorldDirection(target).distanceTo(axis)).toBeLessThan(1e-9)
    const fromEye = origin.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(floodView.value)
    expect(fromEye.distanceTo(pivot)).toBeLessThan(1e-9)
  }
  // The lamp still illuminates the landing area when a missed approach
  // carries the pilot outside the mechanical stops. No light follows home.
  ship.rotation.set(0, 0, 0)
  ship.position.set(-17.59, -9.198, 0)
  beam.update(deckRun, ship, camera, 40, false, true)
  expect(lamp.w).toBeGreaterThan(floodPower.value * 0.25)
  expect(lamp.w).toBeLessThan(floodPower.value * 0.75)
  ship.position.set(-60, -19, 0)
  beam.update(deckRun, ship, camera, 40, false, true)
  expect(lamp.w).toBe(0)
  expect(floodPower.value).toBeGreaterThan(0)
  beam.update(deckRun, ship, camera, 40, true, false)
  expect(floodPower.value).toBe(0)
  expect(ship.children[0].visible).toBe(false)
})
