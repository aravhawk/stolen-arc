import { recordedIngress } from '../legacy/cameraFixtures'
import * as recorded from '../legacy'
import { rain } from './rain'
import * as T from 'three'
import { expect, test } from 'vitest'
import { neutral, STEP } from '../sim/flight'
import { theatres } from '../sim/campaign'
import { landingStance, turnAge, turnTime } from './transfer'
import { missionTick } from '../sim/mission'
import { orient, speed, surface } from '../sim/navigation'
import { soundSpeed } from '../sim/air'
import { stage } from './stage'
import { vapor } from './plasma'
import { chase } from './camera'
import { attitude } from './battle'

test('the condensation shell follows air velocity through a slip and narrows as Mach increases', () => {
  const root = new T.Scene()
  const update = vapor(root, new T.DirectionalLight())
  const front = root.children[0]
  const s = stage('mach-pass')!.s
  const velocity = new T.Vector3(s.vx, -s.v, -s.vz).normalize()
  const axis = new T.Vector3(0, 1, 0).applyQuaternion(attitude(s.mission!.axes))
  expect(Math.abs(velocity.dot(axis))).toBeLessThan(0.9)
  const noseAxis = new T.Vector3(0, 0, -1).applyQuaternion(attitude(s.mission!.axes))
  expect(velocity.angleTo(noseAxis)).toBeGreaterThan(0.12)
  let last = Infinity
  for (const mach of [1, speed(s) / soundSpeed(s.h), 1.6, 2]) {
    update(0, 0.78, mach, s)
    expect(front.visible).toBe(true)
    const nose = front.localToWorld(new T.Vector3(0, 1.18, 0))
    const aft = front.localToWorld(new T.Vector3(0, -1.64, 0))
    expect(nose.clone().sub(aft).normalize().dot(velocity)).toBeCloseTo(1, 8)
    const tip = new T.Vector3(0.012, 1.18, 0)
    const edge = new T.Vector3(2.6, -1.64, 0)
    const slope = front.localToWorld(tip).sub(front.localToWorld(edge)).normalize()
    const theta = slope.angleTo(velocity)
    expect(theta).toBeLessThan(last)
    if (mach > 1) expect(Math.sin(theta)).toBeCloseTo(1 / mach, 7)
    last = theta
  }
  update(0, 0, 0.5, s)
  expect(front.visible).toBe(false)
})

test('view rays meet the unit shock at the rendered depth through bank, slip and a sun change', () => {
  const scene = new T.Scene()
  const light = new T.DirectionalLight(0x9cb6dc, 4.27)
  const camera = new T.PerspectiveCamera(63, 16 / 9, 0.05, 6000)
  const vaporFrame = vapor(scene, light)
  const s = stage('mach-pass')!.s
  const cone = scene.children[0]
  const { shockView, shockMist, shockTint, shockSun } = vaporFrame.air
  for (const mach of [1.025, 1.37, 2.14]) {
    s.vx += 55
    const air = new T.Vector3(s.vx, -s.v, -s.vz).normalize()
    camera.position.set(-2 * mach, 1, 6)
    camera.lookAt(0, 0, 0)
    camera.rotateZ(mach * 1.7)
    light.position.set(0.31, mach, -0.56)
    light.intensity = 4.27 * mach * mach
    vaporFrame(11 + mach, 0.67, mach, s)
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    vaporFrame.view(camera)
    expect(shockMist.value.toArray()).toEqual([0.67, 11 + mach])
    expect(shockSun.value.y).toBeCloseTo(air.dot(light.position.clone().normalize()), 9)
    expect(shockTint.value.b).toBeCloseTo(light.color.b * mach, 9)
    // Build a point on the cone from the physical half angle. Project it
    // and reconstruct it using the same positive Z depth as the lens.
    const tip = cone.localToWorld(new T.Vector3(0, 1.18, 0))
    const across = air.clone().cross(camera.up).normalize()
    const x = 1.64 / mach
    const p = tip.addScaledVector(air, -Math.sqrt(1.64 ** 2 - x * x)).addScaledVector(across, x)
    const eye = p.clone().applyMatrix4(camera.matrixWorldInverse)
    const ndc = p.clone().project(camera)
    const extent = Math.tan(T.MathUtils.degToRad(camera.fov / 2))
    const q = new T.Vector3(ndc.x * extent * camera.aspect, ndc.y * extent, -1)
      .multiplyScalar(-eye.z)
      .applyMatrix4(shockView.value)
    expect(q.y).toBeCloseTo(1.64 / Math.hypot(2.6 - 0.012, 2.82), 9)
    expect(Math.hypot(q.x, q.z)).toBeCloseTo(q.y, 9)
  }
  vaporFrame(14, 0, 0.71, s)
  vaporFrame.view(camera)
  expect(shockMist.value.x).toBe(0)
  expect(cone.children).toHaveLength(0)
})

test('a fast inverted intercept can turn home without the camera cutting through the pilot', () => {
  for (const pitch of [-1.53, -0.22, 0, 1.55]) {
    const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
    const rig = chase(camera, false)
    const s = stage('mach-pass')!.s
    const m = s.mission!
    orient(m.axes, 1.19, pitch, 3.06)
    s.bank = 0.82
    rig.update(s, false, 0, STEP, 0)
    const last = camera.position.clone()
    let lens = camera.fov
    const q = camera.quaternion.clone()
    m.phase = 'return'
    m.elapsed = 0
    m.approach = { x: 0, h: 214, z: 0 }
    for (let i = 0; i <= 180; i++) {
      rig.update(s, false, i * STEP, STEP, 0)
      expect(camera.position.length()).toBeGreaterThan(1.56)
      expect(last.distanceTo(camera.position)).toBeLessThan(0.29)
      expect(camera.quaternion.angleTo(q)).toBeLessThan(0.065)
      expect(Math.abs(camera.fov - lens)).toBeLessThan(0.49)
      last.copy(camera.position)
      lens = camera.fov
      q.copy(camera.quaternion)
      missionTick(s, neutral)
    }
  }
})

test('a victory directly over the ship keeps turning through the release onto final', () => {
  const s = recorded.launch(4000)
  const m = recorded.sortie(s, true)
  m.wave = theatres[s.run.theatre].waves
  m.targets.length = 0
  m.pod = undefined
  Object.assign(s, { x: 13, z: -20, h: 265, v: 0, vx: 0, vz: 0 })
  orient(m.axes, 0.7, -0.12, 2.4)
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const rig = chase(camera, false)
  recorded.missionTick(s, neutral)
  expect(m.phase).toBe('return')
  expect(turnAge(s)).toBe(0)
  rig.update(s, false, s.ticks * STEP, STEP, 0)
  let onFinal = false
  const q = camera.quaternion.clone(),
    eye = camera.position.clone()
  for (let i = 1; i <= 180; i++) {
    const stance = landingStance(s)
    recorded.missionTick(s, neutral)
    if (!onFinal && m.phase === 'deck') {
      expect(stance).toBe(1)
      expect(turnAge(s)).toBeLessThan(turnTime)
      onFinal = true
    }
    expect(turnAge(s)).toBeCloseTo(i * STEP, 8)
    rig.update(s, false, s.ticks * STEP, STEP, 0)
    expect(camera.quaternion.angleTo(q)).toBeLessThan(0.04)
    expect(camera.position.distanceTo(eye)).toBeLessThan(0.14)
    expect(camera.position.length()).toBeGreaterThan(3)
    eye.copy(camera.position)
    q.copy(camera.quaternion)
  }
  expect(onFinal).toBe(true)
})

test('the approach view separates the landing circle from the diving suit as the deck grows', () => {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const rig = chase(camera, false)
  const s = recordedIngress()
  let span = 0
  for (let i = 0; i < 1100; i++) {
    rig.update(s, false, s.ticks * STEP, STEP, 0)
    const origin = new T.Vector3().project(camera)
    const t = s.ticks * STEP + s.phaseOffset
    const at = new T.Vector3(-s.x, surface(t, 0, 0) - s.h, s.z).project(camera)
    expect(Math.abs(at.x)).toBeLessThan(0.77)
    expect(Math.abs(at.y)).toBeLessThan(0.77)
    if (s.h > 625) expect(at.x - origin.x).toBeGreaterThan(0.17)
    const bow = new T.Vector3(-s.x, surface(t, 0, 240) - s.h, s.z - 240).project(camera)
    if (i % 100 === 0) {
      expect(bow.distanceTo(at)).toBeGreaterThan(span)
      span = bow.distanceTo(at)
    }
    recorded.missionTick(s, neutral)
  }
  expect(s.h).toBeLessThan(340)
})

test('rain advects in local render coordinates through a slip and reuses the same drops on retry', () => {
  const scene = new T.Scene()
  const update = rain(scene)
  const s = stage('mach-pass')!.s
  const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  const seeds = mesh.geometry.attributes.seed
  const { offset, velocity, exposure } = mesh.material.uniforms
  update(s, 8.61, false, 1)
  expect(velocity.value).toEqual(new T.Vector3(s.vx, -s.v, -s.vz))
  const box = exposure.value.y
  expect(offset.value).toEqual(new T.Vector3(s.x % box, s.h % box, -s.z % box))
  const count = mesh.geometry.instanceCount
  update(s, 8.61, false, 0.45)
  expect(mesh.geometry.instanceCount).toBe(Math.round(0.45 * count))
  expect(mesh.geometry.attributes.seed).toBe(seeds)
  update(s, 2, true, 1)
  expect(velocity.value.length()).toBe(0)
  update(s, 0, true, 0)
  expect(mesh.visible).toBe(false)
})

test('a single weather boundary controls the wet visor and the switch to ice above the storm', () => {
  const scene = new T.Scene()
  const update = rain(scene)
  const s = stage('mach-pass')!.s
  const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  const ice = mesh.material.uniforms.ice.value as T.Vector3
  for (const [h, wet] of [
    [2000, 1],
    [2600, 1],
    [2990, 0.5],
    [3380, 0],
    [8500, 0],
  ]) {
    s.h = h
    expect(update(s, 3.1, false, 1)).toBeCloseTo(wet, 8)
    expect(ice.x).toBeCloseTo(1 - wet, 8)
  }
  const rush = ice.clone()
  s.vx = s.v = s.vz = 0
  expect(update(s, 4.2, false, 1)).toBe(0)
  expect(ice.y).toBeLessThan(rush.y * 0.5)
  expect(ice.z).toBeLessThan(rush.z * 0.3)
  expect(update(s, 0, true, 1)).toBe(1)
  expect(ice.x).toBe(0)
  expect(update(s, 0, false, 0)).toBe(0)
})
