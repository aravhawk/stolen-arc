import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, STEP, type Flight } from '../sim/flight'
import { sortie } from '../sim/mission'
import { clearance, soleHeight, surface } from '../sim/navigation'
import { attackPose, muzzle } from './attack'
import { attitude } from './battle'
import { carrierFix } from './director'
import { helmetCamera } from './headset'
import { Pilot } from './pilot'
import { reflectOnDeck } from './reflection'
import { stage } from './stage'

test('the approach marker tracks the moving H and turns with the bow until the paint resolves', () => {
  const camera = new T.PerspectiveCamera(85, 16 / 9, 0.05, 6000)
  camera.rotateX(-1.3)
  camera.rotateZ(0.58)
  camera.updateMatrixWorld()
  const ship = new T.Object3D()
  const project = (v: T.Vector3) => {
    v.project(camera)
    return { x: (1 + v.x) * 640, y: (1 - v.y) * 360, behind: v.z > 1 || v.z < -1 }
  }
  const map = ({ x, h, z }: { x: number; h: number; z: number }) => project(new T.Vector3(x, h, -z))
  for (const bearing of [-2.9, -1.4, 0, 1.7, 3]) {
    ship.position.set(94, -1560, -192)
    ship.rotation.set(0.037, bearing, -0.084)
    ship.updateMatrixWorld()
    const fix = carrierFix(map, ship.matrixWorld, 1280, 720)!
    const center = project(ship.position.clone())
    const bow = project(ship.localToWorld(new T.Vector3(0, 0, -10)))
    expect(fix.x).toBeCloseTo(center.x, 7)
    expect(fix.y).toBeCloseTo(center.y, 7)
    expect(fix.bearing).toBeCloseTo(Math.atan2(bow.x - center.x, center.y - bow.y), 7)
    expect(fix.alpha).toBe(1)
  }
  for (const depth of [200, -1500]) {
    ship.position.set(0, -depth, 0)
    ship.updateMatrixWorld()
    expect(carrierFix(map, ship.matrixWorld, 1280, 720)).toBeUndefined()
  }
})

function rig() {
  const pilot = new Pilot()
  reflectOnDeck(pilot.root)
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const helmet = helmetCamera(camera, pilot, false)
  const sees = (o: T.Object3D) => camera.layers.test(o.layers)
  function frame(s: Flight) {
    attackPose(pilot, s, attitude(s.mission!.axes), s.ticks * STEP)
    pilot.fitHelmet(s)
    pilot.root.updateMatrixWorld()
    helmet.frame(s, s.h, false)
  }
  return { camera, pilot, helmet, sees, frame }
}

test('only the primary eye loses its shell, from tactical handoff until an external cut', () => {
  const { camera, pilot, helmet, sees } = rig()
  const s = launch(4000)
  sortie(s, true)
  s.assembly = 0
  const shell = pilot.parts[4].getObjectByName('visor')!
  expect(sees(shell)).toBe(true)
  helmet.enabled = true
  s.ticks = Math.round(0.4 / STEP)
  helmet.frame(s, s.h, false)
  expect(helmet.active).toBe(false)
  s.ticks = Math.round(0.46 / STEP)
  helmet.frame(s, s.h, false)
  expect(helmet.active).toBe(true)
  expect(sees(shell)).toBe(false)
  expect(sees(pilot.frame)).toBe(false)
  expect(sees(pilot.parts[0].getObjectByName('palm emitter')!)).toBe(true)
  expect(shell.layers.isEnabled(2)).toBe(true)
  helmet.frame(s, s.h, true)
  expect(sees(shell)).toBe(true)
  expect(sees(pilot.frame)).toBe(true)
  helmet.frame(s, s.h, false)
  helmet.reset()
  expect(helmet.enabled).toBe(true)
  expect(sees(shell)).toBe(true)
  expect(camera.layers.isEnabled(0)).toBe(true)
})

test('the extended palm stays beside the sight as the real shot converges on the flight axis', () => {
  const { camera, pilot, helmet, frame } = rig()
  helmet.enabled = true
  for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
    const { s } = stage('volley', 132)!
    camera.aspect = aspect
    frame(s)
    const axis = new T.Vector3(0, 0, -164).applyQuaternion(attitude(s.mission!.axes)).project(camera)
    expect(Math.abs(axis.x)).toBeLessThan(0.01)
    expect(Math.abs(axis.y)).toBeLessThan(0.05)
    const emitter = muzzle(pilot, 1).project(camera)
    expect(emitter.x).toBeGreaterThan(0.32)
    expect(emitter.x).toBeLessThan(0.98)
    expect(emitter.y).toBeLessThan(-0.24)
    expect(emitter.y).toBeGreaterThan(-0.91)
  }
})

test('acquire a pilot through a steep catch and release the sight smoothly to the flight axes', () => {
  const { camera, helmet, frame } = rig()
  helmet.enabled = true
  const previous = new T.Quaternion()
  for (const shot of ['climbing-rescue', 'diving-rescue', 'midair-rescue']) {
    for (let i = 0; i <= 80; i += 4) {
      const { s } = stage(shot, i)!
      frame(s)
      if (i) expect(previous.angleTo(camera.quaternion), shot + ' frame ' + i).toBeLessThan(0.32)
      previous.copy(camera.quaternion)
      const m = s.mission!
      if (!i) {
        const p = m.chute ?? m.pod!
        const pilot = new T.Vector3(p.x - s.x, p.h - s.h, s.z - p.z).project(camera)
        expect(pilot.z).toBeLessThan(1)
        expect(Math.max(Math.abs(pilot.x), Math.abs(pilot.y))).toBeLessThan(0.35)
      }
      if (i === 80) expect(camera.quaternion.angleTo(attitude(m.axes))).toBeLessThan(0.04)
    }
  }
})

test('look down past the boots for the ignition cue, then pick up the horizon as the ship rises', () => {
  const { camera, pilot, helmet } = rig()
  helmet.enabled = true
  const down = new T.Vector3(0, -1, 0)
  const axis = new T.Vector3()
  for (const tick of [271, 442, 490]) {
    const { s } = stage('drill', tick)!
    pilot.pose(0, 0, 0, 1, s.ticks * STEP)
    pilot.arrest(1, 0, 0)
    pilot.root.updateMatrixWorld()
    helmet.frame(s, clearance(s) + soleHeight, false)
    expect(helmet.active).toBe(true)
    camera.getWorldDirection(axis)
    if (tick === 271) {
      const t = s.ticks * STEP + s.phaseOffset
      const spot = new T.Vector3(-s.x, surface(t, 0, 0) - s.h, s.z).project(camera)
      expect(Math.max(Math.abs(spot.x), Math.abs(spot.y))).toBeLessThan(0.3)
      expect(axis.dot(down)).toBeGreaterThan(0.97)
    } else expect(axis.dot(down)).toBeLessThan(0.58)
  }
})
