import * as T from 'three'
import { expect, test } from 'vitest'
import { launch } from '../sim/flight'
import { stage } from './stage'
import { pullLength } from './suit/glove'
import { Pilot } from './pilot'
import { SuitCamera } from './mounted'

const pilot = new Pilot()
const camera = new T.PerspectiveCamera(55, 16 / 9, 0.05, 6000)

test('the replay camera clears the pitching deck at a fixed distance, even when zoomed beneath the suit', () => {
  const s = launch(4000)
  const mount = new SuitCamera()
  mount.follow([])
  let nearest = Infinity,
    clearance = Infinity,
    centerError = 0
  for (const pitch of [-0.12, 0, 0.12]) {
    const deck = new T.Vector4(0.052, 1, pitch, 1.09)
    const normal = new T.Vector3(deck.x, deck.y, deck.z)
    for (const load of [0, 0.5, 1]) {
      pilot.pose(0.2, 0.15, 0, 1, 1)
      pilot.touchdown(normal.clone().normalize(), load, 1, 1)
      pilot.root.updateMatrixWorld()
      for (const zoom of [0, 2]) {
        mount.follow([])
        const focus = (zoom ? new T.Vector3(0, 0.332, 0.076) : new T.Vector3(0, -0.231, 0.041)).applyMatrix4(
          pilot.torso.matrixWorld,
        )
        for (let i = 0; i < 48; i++) {
          mount.move(Math.PI / 24, -3, zoom)
          mount.frame(camera, pilot, s, deck)
          clearance = Math.min(clearance, (normal.dot(camera.position) + deck.w) / normal.length())
          nearest = Math.min(nearest, camera.position.distanceTo(pilot.root.position))
          const point = focus.clone().project(camera)
          centerError = Math.max(centerError, Math.hypot(point.x, point.y))
        }
      }
    }
  }
  expect(nearest).toBeGreaterThan(2.5)
  expect(clearance).toBeGreaterThan(0.18999)
  expect(centerError).toBeLessThan(1e-9)
})

test('a nearby second lock owns its own close-up and orbit resets on a fresh tape', () => {
  const s = launch(4000)
  const mount = new SuitCamera()
  const marks = [
    { name: 'Left boot', part: 5, tick: 290 },
    { name: 'Helmet', part: 4, tick: 321 },
  ]
  const floor = new T.Vector4(0, 0, 0, 1)
  pilot.pose(0.7, -0.45, 0.2, 0, 1)
  pilot.root.updateMatrixWorld()
  mount.follow(marks)
  const eye = pilot.head.getWorldPosition(new T.Vector3())
  const focus = (tick: number) => {
    s.ticks = tick
    mount.frame(camera, pilot, s, floor)
    return eye.clone().project(camera)
  }
  expect(Math.abs(focus(290).y)).toBeGreaterThan(1)
  const hero = focus(321)
  expect(Math.hypot(hero.x, hero.y)).toBeLessThan(0.2)
  const initial = camera.position.clone(),
    fov = camera.fov
  mount.move(1.26, 0.32, 0.89)
  focus(321)
  expect(camera.position.distanceTo(initial)).toBeGreaterThan(2)
  expect(camera.fov).toBeLessThan(fov)
  mount.follow(marks)
  expect(focus(321)).toEqual(hero)
  expect(camera.position).toEqual(initial)
  expect(camera.fov).toBe(fov)
})

test('a rescue crossing the pilot centerline never reverses the view of the grip', () => {
  const s = stage('midair-rescue')!.s
  const crew = s.mission!.chute!
  const lens = new SuitCamera()
  lens.follow([])
  pilot.pose(0, 0, 0, 1, 1)
  pilot.root.updateMatrixWorld()
  const floor = new T.Vector4(0, 0, 0, 1)
  const previous = new T.Quaternion()
  let peak = 0,
    separation = Infinity
  for (let k = -30; k <= 30; k++) {
    const offset = new T.Vector3(k / 100, 0, 1.21).applyQuaternion(pilot.torso.quaternion)
    crew.x = s.x + offset.x
    crew.h = s.h + offset.y
    crew.z = s.z - offset.z
    lens.frame(camera, pilot, s, floor)
    if (k !== -30) peak = Math.max(peak, previous.angleTo(camera.quaternion))
    previous.copy(camera.quaternion)
    separation = Math.min(
      separation,
      Math.abs(offset.project(camera).x - pilot.root.position.clone().project(camera).x),
    )
  }
  expect(peak).toBeLessThan(0.012)
  expect(separation).toBeGreaterThan(0.4)
})

test('the close lens resolves the grip after the arm takes the load', () => {
  const s = stage('midair-rescue')!.s
  const arm = pilot.bones[s.mission!.chute!.grip!.hand]
  const lens = new SuitCamera()
  lens.follow([])
  lens.move(0, 0, 2)
  pilot.pose(0.6, 0, 0, 1, 1)
  pilot.root.updateMatrixWorld()
  const resolve = lens.frame(camera, pilot, s, new T.Vector4(0, 0, 0, 1))
  arm.rotateX(0.641)
  const point = arm.localToWorld(new T.Vector3(0, -pullLength, 0))
  resolve!()
  const grip = point.project(camera)
  expect(Math.hypot(grip.x, grip.y)).toBeLessThan(1e-9)
})
