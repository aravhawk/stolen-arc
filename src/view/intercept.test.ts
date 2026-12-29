import { recordedIntercept } from '../legacy/cameraFixtures'
import * as recorded from '../legacy'
import * as cues from '../legacy/guidance'
import * as T from 'three'
import { expect, test } from 'vitest'
import { theatres } from '../sim/campaign'
import { releaseZ, launch, neutral, PROBE, STEP, type Flight } from '../sim/flight'
import { docking } from './docking'
import { focusOnLatch, frameArmor, interceptView } from './intercept'
import { aperture, sealAge } from './iris'
import { SuitCamera } from './mounted'
import { Pilot } from './pilot'
import { chase } from './camera'
import { attitude } from './battle'
import { stage } from './stage'
import { missionTick } from '../sim/mission'
import { command, solution } from '../sim/guidance'
import { silhouette } from './markers'
import { powerEye } from './suit/receiver'
import { Finish } from './suit/finish'

function approach(id: number) {
  const s = launch(4000)
  for (const p of s.parts) {
    p.locked = p.id !== id
    p.x = p.z = 0
    p.h = s.h - PROBE
  }
  return s
}

test('the title lens separates bridge strakes and restores close clearance on deploy', () => {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const rig = chase(camera, false)
  const s = launch(4000)
  rig.update(s, true, 0, 1 / 60, 0)
  const depth = (distance: number) => new T.Vector3(0, 0, -distance).applyMatrix4(camera.projectionMatrix).z
  // After conversion to viewport depth, an 18 cm relief on the far side
  // of the island must span more than a quantization bin at 24 bits.
  expect((depth(1640.18) - depth(1640)) * 0.5 * (2 ** 24 - 1)).toBeGreaterThan(1)
  expect(depth(2)).toBeGreaterThan(-1)
  rig.update(s, false, 1 / 60, 1 / 60, 0)
  expect(depth(0.051)).toBeGreaterThan(-1)
})

test('the capture bearings stay continuous as a tumbling module crosses a full turn', () => {
  const scene = new T.Scene(),
    pilot = new Pilot()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  rig.reset()
  const s = launch(4000)
  pilot.pose(0.25, -0.36, 0, 0, 0)
  for (const gap of [18, 11, 6]) {
    for (const p of s.parts) Object.assign(p, { x: 0, z: 0, h: s.h - gap, tumble: Math.PI - 1e-5 })
    rig.draw(s, false, () => {})
    const before = pilot.parts.map((p) => p.quaternion.clone())
    for (const p of s.parts) p.tumble = -Math.PI + 1e-5
    rig.draw(s, false, () => {})
    for (const [i, part] of pilot.parts.entries())
      expect(part.quaternion.angleTo(before[i])).toBeLessThan(0.0001)
  }
})

function captureRig() {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = chase(camera, false),
    jaws = docking(scene, pilot),
    fit = frameArmor(camera, pilot)
  const outline = silhouette(pilot, camera)
  function reset() {
    rig.reset()
    jaws.reset()
  }
  function draw(s: Flight) {
    const t = s.ticks * STEP
    rig.update(s, false, t, 2 * STEP, 0)
    pilot.pose(s.pose, s.bank, s.yaw, 0, t)
    pilot.trim(s, t)
    jaws.kick(s)
    pilot.fitHelmet(s)
    pilot.root.updateMatrixWorld()
    jaws.draw(s, false, () => rig.hit())
    fit(s)
  }
  return { camera, pilot, outline, reset, draw }
}

test('all seven approach paths stay inside the director and clear the moving pilot', () => {
  const { camera, pilot, outline, reset, draw } = captureRig()
  const s = recorded.launch(4000),
    sample = new T.Vector3(),
    center = new T.Vector3(),
    previous = new T.Quaternion()
  const seen = s.parts.map(() => 0)
  const exposed = new Set<number>()
  reset()
  let controls = neutral,
    clearance = Infinity,
    edge = Infinity,
    lowerGap = Infinity,
    travel = 0,
    turn = 0
  while (!s.assembly && s.status === 'fall' && s.ticks < 4200) {
    if (s.ticks % 24 === 0) controls = { ...neutral, ...cues.command(s, cues.solution(s)!) }
    recorded.missionTick(s, controls)
    s.events.length = 0
    if (s.ticks % 2 || s.assembly) continue
    draw(s)
    // Power must be visible during ignition. An equally important cue
    // is the external canopy while the iris still leaves the centre clear.
    for (const id of [3, 4]) {
      const contact = s.parts[id].coupling
      if (!contact) continue
      const age = (s.ticks - contact.at) * STEP - contact.duration
      const helmet = id === 4
      if (helmet ? age < -0.085 || age > -0.044 : age < 0.035 || age > 0.09) continue
      const body = helmet ? pilot.head : pilot.torso
      const window = helmet ? new T.Vector3(0, 0.02, 0.148) : new T.Vector3(0, 0.132, 0.218)
      const rim = window.clone().setX(helmet ? 0.108 : 0.068)
      const normal = new T.Vector3(0, 0, 1).transformDirection(body.matrixWorld)
      body.localToWorld(window)
      expect(normal.dot(camera.position.clone().sub(window).normalize())).toBeGreaterThan(0.84)
      body.localToWorld(rim).project(camera)
      window.project(camera)
      const diameter = Math.hypot((rim.x - window.x) * 1280, (rim.y - window.y) * 720)
      expect(diameter).toBeGreaterThan(helmet ? 60 : 36)
      expect(Math.abs(window.y)).toBeLessThan(0.32)
      exposed.add(id)
    }
    // The cut to the sealed visor is covered by the closed iris. Check
    // translation independently: a rapid change in lens distance can
    // throw the pilot across the frame without turning the camera.
    sample.set(0, 0, 0).project(camera)
    if (s.ticks > 2 && !focusOnLatch(s)?.iris) {
      turn = Math.max(turn, camera.quaternion.angleTo(previous))
      travel = Math.max(travel, Math.hypot((sample.x - center.x) * 640, (sample.y - center.y) * 360))
    }
    center.copy(sample)
    previous.copy(camera.quaternion)
    const discs = outline(1280, 720)
    for (const d of discs) {
      if (Math.abs(d.x - 640) <= 104 + d.radius) lowerGap = Math.min(lowerGap, 632 - d.y - d.radius)
    }
    const { part, r } = cues.solution(s)!
    if (r.distance > 15) continue
    seen[part.id]++
    sample.copy(pilot.parts[part.id].position).project(camera)
    const x = 640 * (1 + sample.x),
      y = 360 * (1 - sample.y)
    edge = Math.min(edge, x - 153, 1127 - x, y - 112, 583 - y)
    for (const d of discs) clearance = Math.min(clearance, Math.hypot(x - d.x, y - d.y) - d.radius)
  }
  expect(seen.every((n) => n > 35)).toBe(true)
  expect([...exposed]).toEqual([3, 4])
  expect(s.assembly).toBeDefined()
  expect(edge).toBeGreaterThan(0)
  expect(clearance).toBeGreaterThan(0)
  expect(lowerGap).toBeGreaterThan(6)
  expect(travel).toBeLessThan(20)
  expect(turn).toBeLessThanOrEqual(4 / 60 + 1e-6)
})

test('an early crossing clears the boots and the steering cue through tuck, flare and winch pickup', () => {
  const { camera, pilot, outline, reset, draw } = captureRig()
  const origin = new T.Vector3(),
    last = new T.Vector3(),
    eye = new T.Vector3()
  // A canopy crossing first, a vertical core intercept in re-entry,
  // and three sustained inputs that fly across the first bearing.
  const paths = [
    [0, 3, 7059],
    [0, 3, 30589],
    [0, 3, 195299],
    [1, 2, 54119],
    [1, 2, 37648],
    [0, 2, 4706],
    [2, 0, 0, { x: -1, z: -1, pose: -1 }],
    [0, 3, 2353, { x: -1, z: 0, pose: 1 }],
    [1, 2, 25883, { x: -1, z: 0, pose: 0 }],
  ] as const
  for (const [theatre, formation, seed, held] of paths) {
    const s = launch(theatres[theatre].altitude, { theatre, formation, seed }, releaseZ)
    reset()
    let controls = neutral,
      gap = Infinity,
      foot = Infinity,
      margin = Infinity,
      step = 0
    const { part } = solution(s)!
    while (s.ticks < (held ? 118 : 396)) {
      if (s.ticks % 24 === 0) controls = { ...neutral, ...(held ?? command(s, solution(s)!)) }
      missionTick(s, controls)
      s.events.length = 0
      // The director retires this eye on contact and picks the next,
      // more distant part while the winch is still hauling this one in.
      if (part.locked) break
      if (s.ticks % 2) continue
      draw(s)
      origin.set(0, 0, 0).project(camera)
      if (s.ticks > 2) step = Math.max(step, Math.hypot(640 * (origin.x - last.x), 360 * (origin.y - last.y)))
      last.copy(origin)
      eye.copy(pilot.parts[part.id].position).project(camera)
      const x = 640 * (1 + eye.x),
        y = 360 * (1 - eye.y)
      margin = Math.min(margin, x - 153, 1127 - x, y - 112, 583 - y)
      for (const d of outline(1280, 720)) {
        gap = Math.min(gap, Math.hypot(x - d.x, y - d.y) - d.radius)
        if (Math.abs(d.x - 640) <= 104 + d.radius) foot = Math.min(foot, 632 - d.y - d.radius)
      }
    }
    expect(s.ticks).toBeGreaterThanOrEqual(118)
    if (!held) expect(part.locked).toBe(true)
    expect(step).toBeLessThan(20)
    expect(gap).toBeGreaterThan(10)
    expect(margin).toBeGreaterThan(0)
    expect(foot).toBeGreaterThan(6)
  }
})

test('reduced motion starts directly on the steering axes without a release orbit', () => {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const s = launch(4000)
  const rig = chase(camera, true)
  rig.reset()
  rig.update(s, false, 0, 1 / 60, 0)
  expect(camera.position.x).toBeCloseTo(0)
  expect(camera.position.length()).toBeCloseTo(4.16)
  expect(camera.fov).toBe(54)
})

test('trim keeps the palms outside the body during a bank, brake or dive', () => {
  const pilot = new Pilot()
  const s = launch(4000)
  let clearance = Infinity
  for (const pose of [-1, -0.5, 0, 0.5, 1])
    for (const bank of [-1, 0, 1])
      for (const direction of [-1, 0, 1])
        for (let tick = 0; tick < 960; tick += 17) {
          Object.assign(s, { bank, pose, ticks: tick, vx: bank * 27, vz: direction * 26 })
          pilot.pose(pose, bank, 0, 0, tick * STEP)
          pilot.trim(s, tick * STEP)
          for (const [i, wrists] of pilot.wrists.entries()) {
            const palm = wrists[0].localToWorld(new T.Vector3(0, -0.112, 0))
            const p = pilot.torso.worldToLocal(palm)
            const radial = Math.hypot(p.x, p.z)
            const edge = p.y > 0.32 ? 0.123 : p.y > -0.19 ? 0.213 : 0.167
            clearance = Math.min(clearance, radial - edge)
            if (p.x * (i ? -1 : 1) < 0) throw new Error('Crossed hands')
          }
        }
  expect(clearance).toBeGreaterThan(0.045)
})

test('the capture view keeps socket and jaws inside the instruments, then lets go on a rejected pass', () => {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const aim = new T.Vector3(),
    axis = new T.Vector3(),
    last = new T.Vector3()
  const rig = interceptView()
  for (let i = 0; i < 7; i++) {
    const s = approach(i)
    const p = s.parts[i]
    rig.reset()
    for (let j = 0; j <= 180; j++) {
      p.h = s.h - PROBE - Math.max(0, ((108 - j) * 11) / 60)
      if (j === 109) p.cooldown = 1
      const origin = camera.position.set(0, 3.28, 1.29)
      aim.set(0, -0.16, 0)
      camera.fov = rig.frame(s, 1 / 60, 0, aim, origin, 54)
      axis.subVectors(origin, aim).normalize()
      if (j) expect(axis.angleTo(last)).toBeLessThan(0.063)
      last.copy(axis)
      if (j === 108) {
        camera.lookAt(aim)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        for (const height of [0.16, -PROBE]) {
          const tip = new T.Vector3(0, height, 0).project(camera)
          expect(Math.abs(tip.x)).toBeLessThan(0.73)
          expect(Math.abs(tip.y), `module ${i}, height ${height}`).toBeLessThan(0.8)
        }
      }
    }
    expect(focusOnLatch(s)).toBeUndefined()
    expect(camera.fov).toBeCloseTo(54, 2)
  }
})

test('the visor stays in sight on overhead and far-boot approaches at either display phase', () => {
  const { camera, pilot, outline, reset, draw } = captureRig()
  const previous = new T.Vector3(),
    centre = new T.Vector3()
  // The first crossing puts the target behind the port calf. The second
  // approaches from above the pilot and the third reaches the right tape.
  for (const [theatre, formation, seed, aspect] of [
    [2, 2, 3668339987, 16 / 9],
    [2, 4, 2654435761, 16 / 9],
    [3, 0, 387276917, 4 / 3],
  ]) {
    camera.aspect = aspect
    const half = 360 * aspect
    const route = new URLSearchParams({
      theatre: String(theatre),
      formation: String(formation),
      seed: String(seed),
    })
    const link = stage('intercept', 3300, route)!.s.parts[4].coupling!
    const load = link.at + Math.ceil(link.duration / STEP)
    for (const tick of [load - 1, load]) {
      const { history, s } = stage('intercept', tick, route)!
      reset()
      let jump = 0,
        clearance = Infinity,
        tape = Infinity,
        width = Infinity,
        facing = 1,
        samples = 0
      for (const frame of [...history!, s]) {
        draw(frame)
        centre.set(0, 0, 0).project(camera)
        const age = (frame.ticks - link.at) * STEP - link.duration
        if (frame.ticks >= link.at && age < 0) {
          jump = Math.max(jump, Math.hypot((centre.x - previous.x) * half, (centre.y - previous.y) * 360))
        }
        previous.copy(centre)
        const cue = solution(frame)
        if (cue?.part.id === 4 && cue.r.distance < 15) {
          const tip = pilot.parts[4].position.clone().project(camera)
          const x = (tip.x + 1) * half,
            y = (1 - tip.y) * 360
          tape = Math.min(tape, x - 153, 2 * half - x - 153, y - 112, 583 - y)
          for (const d of outline(2 * half, 720)) {
            clearance = Math.min(clearance, Math.hypot(x - d.x, y - d.y) - d.radius)
          }
        }
        if (age < -0.085 || age > -0.044) continue
        const eye = pilot.head.localToWorld(new T.Vector3(0, 0.02, 0.148))
        const rim = pilot.head.localToWorld(new T.Vector3(0.108, 0.02, 0.148))
        const normal = new T.Vector3(0, 0, 1).transformDirection(pilot.head.matrixWorld)
        facing = Math.min(facing, normal.dot(camera.position.clone().sub(eye).normalize()))
        eye.project(camera)
        rim.project(camera)
        width = Math.min(width, 2 * Math.hypot((rim.x - eye.x) * half, (rim.y - eye.y) * 360))
        samples++
      }
      expect(samples).toBeGreaterThanOrEqual(2)
      expect(Number.isFinite(tape)).toBe(true)
      expect(tape).toBeGreaterThan(0)
      expect(clearance).toBeGreaterThan(10)
      expect(jump).toBeLessThan(20)
      expect(facing).toBeGreaterThan(0.83)
      expect(width).toBeGreaterThan(aspect > 1.5 ? 80 : 74)
    }
  }
})

test('the crown clears the shutter for a full view of both seated helmet halves at either display phase', () => {
  const { camera, pilot, reset, draw } = captureRig()
  // Include a helmet-first bank and a stern approach where the pressure
  // ring takes load just after the display has sampled the previous tick.
  for (const [theatre, formation, seed, aspect] of [
    [0, 0, 0, 16 / 9],
    [0, 3, 1013904226, 16 / 9],
    [3, 4, 0, 4 / 3],
    [2, 4, 1549107668, 1920 / 810],
  ]) {
    camera.aspect = aspect
    const half = Math.max(360, 555 / aspect)
    const route = new URLSearchParams({
      theatre: String(theatre),
      formation: String(formation),
      seed: String(seed),
    })
    const c = stage('intercept', 3300, route)!.s.parts[4].coupling!
    const end = c.at + Math.ceil(c.duration / STEP)
    for (const tick of [end - 2, end - 1]) {
      const { history, s } = stage('intercept', tick, route)!
      reset()
      let clearance = -Infinity
      for (const sample of [...history!, s]) {
        draw(sample)
        const age = sealAge(sample)
        if (age < -0.094 * c.duration || age >= 0) continue
        const normal = new T.Vector3(0, 0, 1).transformDirection(pilot.head.matrixWorld)
        const eye = pilot.head.localToWorld(new T.Vector3(0, 0.02, 0.148))
        expect(normal.dot(camera.position.clone().sub(eye).normalize())).toBeGreaterThan(0.9)
        // Reserve the 14 px tongue plus a 4 px gasket at the crown.
        const crown = pilot.head.localToWorld(new T.Vector3(0, 0.176, -0.023)).project(camera)
        clearance = Math.max(clearance, (half + 43) * aperture(age, -1) - half * crown.y - 18)
      }
      expect(clearance).toBeGreaterThan(0)
    }
  }
})

test('a seated helmet resets the external view exactly as the iris shuts', () => {
  const s = approach(4)
  const p = s.parts[4]
  s.thrust = true
  expect(focusOnLatch(s)).toBeUndefined()
  s.thrust = false
  expect(focusOnLatch(s)?.amount).toBe(1)
  p.locked = true
  p.coupling = { at: 0, duration: 0.28, x: 0, y: -PROBE, z: 0, closing: 11 }
  s.ticks = 33
  expect(focusOnLatch(s)?.iris).toBe(false)
  s.ticks++
  expect(focusOnLatch(s)?.iris).toBe(true)
  s.ticks += 45
  expect(focusOnLatch(s)).toBeUndefined()
})

test('all seven clamshells and the pilot fit the frame during oblique loaded approaches', () => {
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const jaws = docking(scene, pilot)
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const rig = chase(camera, false)
  const fit = frameArmor(camera, pilot)
  const v = new T.Vector3(),
    matrix = new T.Matrix4()
  for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
    camera.aspect = aspect
    for (let id = 0; id < 7; id++) {
      rig.reset()
      jaws.reset()
      const s = approach(id)
      const module = s.parts[id]
      let x = 0,
        y = 0
      s.bank = id % 2 ? -0.48 : 0.52
      for (let j = -126; j <= 34; j++) {
        const t = j * STEP
        s.ticks = j + 126
        const distance = PROBE + Math.max(0, -t * 11)
        module.x = distance * (id % 2 ? 0.27 : -0.34)
        module.h = s.h - 0.922 * distance
        module.z = 0.18 * distance
        if (j === 0) {
          module.locked = true
          module.coupling = {
            at: s.ticks,
            duration: 34 * STEP,
            x: module.x,
            y: module.h - s.h,
            z: -module.z,
            closing: 11,
          }
        }
        rig.update(s, false, t, STEP, 0)
        pilot.pose(0.44, s.bank, 0.123, 0, t)
        pilot.trim(s, t)
        pilot.fitHelmet(s)
        jaws.draw(s, false, () => {})
        if (j < 0) continue
        fit(s)
        pilot.root.traverseVisible((o) => {
          if (!(o instanceof T.Mesh)) return
          const { min, max } = o.geometry.boundingBox
          matrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld)
          matrix.premultiply(camera.projectionMatrix)
          for (let i = 0; i < 8; i++) {
            v.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(matrix)
            x = Math.max(x, Math.abs(v.x))
            y = Math.max(y, Math.abs(v.y))
          }
        })
      }
      expect(x, 'module ' + id).toBeLessThan(0.848)
      expect(y, 'module ' + id).toBeLessThan(0.836)
    }
  }
})

test('the winch inherits the incident transform, clears the body and fires once on each seated joint', () => {
  const scene = new T.Scene(),
    pilot = new Pilot()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  for (let i = 0; i < 7; i++) {
    const s = approach(i)
    const p = s.parts[i],
      part = pilot.parts[i]
    let strikes = 0
    const seat = () => {
      strikes++
    }
    rig.reset()
    pilot.pose(0.46, 0, 0, 0, 0)
    rig.draw(s, false, seat)
    const original = part.getWorldPosition(new T.Vector3()),
      rotation = part.getWorldQuaternion(new T.Quaternion())
    const liner = pilot.liners[i]
    if ([2, 3, 4, 5, 6].includes(i)) expect(liner?.visible).toBe(true)
    p.locked = true
    p.coupling = { at: 0, duration: 35 * STEP, x: 0, y: -PROBE, z: 0, closing: 11 }
    rig.draw(s, false, seat)
    expect(part.parent).toBe(pilot.bones[i])
    expect(part.getWorldPosition(new T.Vector3()).distanceTo(original)).toBeLessThan(1e-6)
    expect(part.getWorldQuaternion(new T.Quaternion()).angleTo(rotation)).toBeLessThan(1e-6)
    for (s.ticks = 1; s.ticks < 35; s.ticks++) {
      rig.draw(s, false, seat)
      if (liner) expect(liner.visible).toBe(true)
      if (i === 2 && Math.abs(part.position.z) < 0.24 && s.ticks < 24)
        expect(Math.abs(part.position.x)).toBeGreaterThan(0.39)
    }
    expect(strikes).toBe(0)
    rig.draw(s, false, seat)
    rig.draw(s, false, seat)
    expect(strikes).toBe(1)
    if (liner) expect(liner.visible).toBe(false)
    expect(part.position.length()).toBe(0)
    expect(part.quaternion.angleTo(new T.Quaternion())).toBe(0)
  }
})

test('the heel of either sliding jaw clears the locking ring in a bank', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    rig = docking(scene, pilot)
  scene.add(pilot.root)
  const s = approach(4)
  const p = s.parts[4]
  p.locked = true
  p.coupling = { at: 0, duration: 35 * STEP, x: 0, y: -PROBE, z: 0, closing: 10 }
  s.ticks = 26
  for (const side of [1, -1]) {
    rig.reset()
    pilot.head.rotation.set(-0.627, -side * 0.128, side * 0.079)
    pilot.fitHelmet(s)
    rig.draw(s, false, () => {})
    pilot.root.updateMatrixWorld(true)
    const ray = new T.Raycaster(new T.Vector3(-side * 0.094, 0.77, -0.031), new T.Vector3(0, -1, 0))
    const rim = ray.intersectObjects([pilot.parts[3], pilot.collar])[0]
    const heel = ray.intersectObject(pilot.parts[4]).at(-1)!
    expect(heel.point.y - rim.point.y).toBeGreaterThan(0.003)
  }
})

test('a high chest interception clears the face on the way around the helmet', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    rig = docking(scene, pilot)
  scene.add(pilot.root)
  const v = new T.Vector3(),
    local = new T.Matrix4()
  const chest = pilot.parts[3]
  for (const [x, y, z] of [
    [0.43, 1.64, -2.5],
    [-0.73, 2.48, 1.77],
  ]) {
    rig.reset()
    const s = approach(3)
    pilot.pose(0, 0.18, 0.04, 0, 0)
    const origin = pilot.torso.localToWorld(new T.Vector3(x, y, z))
    const p = s.parts[3]
    p.locked = true
    p.coupling = { at: 0, duration: 35 * STEP, x: origin.x, y: origin.y, z: origin.z, closing: 10 }
    let radius = Infinity
    for (s.ticks = 0; s.ticks <= 35; s.ticks++) {
      pilot.pose(0, 0.18, 0.04, 0, s.ticks * STEP)
      rig.kick(s)
      pilot.fitHelmet(s)
      rig.draw(s, false, () => {})
      pilot.root.updateMatrixWorld(true)
      for (const jaw of chest.children as T.Mesh[]) {
        local.copy(pilot.head.matrixWorld).invert().multiply(jaw.matrixWorld)
        const { position } = jaw.geometry.attributes,
          index = jaw.geometry.index!
        // Each jaw indexes a distinct half of the shared position stream.
        for (let j = 0; j < index.count; j++) {
          v.fromBufferAttribute(position, index.getX(j)).applyMatrix4(local)
          radius = Math.min(radius, v.lengthSq())
        }
      }
    }
    expect(Math.sqrt(radius)).toBeGreaterThan(0.106)
    expect(chest.position.length()).toBe(0)
  }
})

test('both cable bores and their brass seats clear the sternum plates', () => {
  const receiver = new Pilot().liners[3]!
  const coating = receiver.geometry.getAttribute('coating')
  const [x, y, z] = powerEye
  for (const side of [-1, 1]) {
    const axis = new T.Vector3(0.281 * side, -0.184, 1).normalize()
    const u = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), axis).normalize()
    const v = new T.Vector3().crossVectors(axis, u)
    for (let j = 0; j < 12; j++) {
      const a = (Math.PI * j) / 6
      for (const radius of [0.0075, 0.018, 0.024]) {
        const p = new T.Vector3(side * x, y, z)
          .addScaledVector(axis, 0.03)
          .addScaledVector(u, radius * Math.cos(a))
          .addScaledVector(v, radius * Math.sin(a))
        const hit = new T.Raycaster(p, axis.clone().negate()).intersectObject(receiver)[0]
        const slot = coating.getX(hit.face!.a)
        if (radius < 0.008) expect(slot).toBe(Finish.Exhaust)
        else expect([Finish.Brass, Finish.Rescue, Finish.Steel, Finish.Exhaust]).toContain(slot)
      }
    }
  }
})

test('the jaws meet clear of the inner plates before the power receiver bottoms out', () => {
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = docking(scene, pilot),
    liner = pilot.liners[3]!,
    shell = pilot.parts[3]
  let last = Infinity
  for (let tick = 24; tick <= 32; tick++) {
    const { s } = stage('receiver', tick)!
    rig.draw(s, false, () => {})
    expect(liner.visible).toBe(true)
    expect(shell.position.z - liner.position.z).toBeGreaterThan(0.017)
    const gap = shell.children[1].position.x
    expect(gap).toBeLessThan(last)
    last = gap
  }
  rig.draw(stage('receiver', 33)!.s, false, () => {})
  expect(liner.visible).toBe(false)
  expect(shell.position.z).toBe(0)
  rig.reset()
  rig.draw(stage('receiver')!.s, false, () => {})
  expect(liner.visible).toBe(true)
  expect(liner.position.z).toBe(0)
})

test('a cross-body pickup clears the helmet, chest and fingertips before closing around the wrist', () => {
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  const v = new T.Vector3()
  const reach = new T.Vector3()
  for (const id of [0, 1])
    for (const tuck of [0, 1]) {
      rig.reset()
      const s = approach(id),
        part = s.parts[id],
        side = id ? -1 : 1
      const pose = (tick: number) => {
        s.ticks = tick
        pilot.pose(tuck, s.bank, 0, 0, tick * STEP)
        pilot.trim(s, tick * STEP)
        pilot.root.updateMatrixWorld()
      }
      s.pose = tuck
      s.bank = 0.56 * side
      pose(0)
      // Start on the far side of the torso so a straight pull cuts
      // through the chest. Exercise both a spread and a tucked elbow.
      const start = pilot.torso.localToWorld(new T.Vector3(-3 * side, -0.87, 0.12)).setLength(PROBE)
      part.locked = true
      part.coupling = { at: 0, duration: 36 * STEP, closing: 11, x: start.x, y: start.y, z: start.z }
      let head = Infinity,
        chest = Infinity,
        finger = Infinity
      // Stop before the latch takes up the clearance at the wrist.
      for (let tick = 0; tick <= 30; tick++) {
        pose(tick)
        rig.draw(s, false, () => {})
        pilot.root.updateMatrixWorld()
        if (!tick) expect(pilot.parts[id].getWorldPosition(v).distanceTo(start)).toBeLessThan(1e-6)
        const center = pilot.head.getWorldPosition(new T.Vector3())
        const body = pilot.torso.getWorldPosition(new T.Vector3())
        pilot.wrists[id][0].localToWorld(reach.set(0, -0.146, 0))
        for (const root of [pilot.parts[id], pilot.shoulders[id]])
          root.traverseVisible((mesh) => {
            if (!(mesh instanceof T.Mesh)) return
            const { attributes, index, drawRange } = mesh.geometry as T.BufferGeometry
            const end = Math.min(index!.count, drawRange.start + drawRange.count)
            for (let j = drawRange.start; j < end; j++) {
              v.fromBufferAttribute(attributes.position, index!.getX(j)).applyMatrix4(mesh.matrixWorld)
              head = Math.min(head, center.distanceToSquared(v))
              chest = Math.min(chest, body.distanceToSquared(v))
              finger = Math.min(finger, reach.distanceToSquared(v))
            }
          })
      }
      expect(Math.sqrt(head)).toBeGreaterThan(0.16)
      expect(Math.sqrt(chest)).toBeGreaterThan(0.22)
      expect(Math.sqrt(finger)).toBeGreaterThan(0.052)
    }
})

test('each launcher and ankle follows its own moving jaw during capture', () => {
  const pilot = new Pilot()
  for (const id of [2, 5, 6]) {
    const fittings: T.Object3D[] = []
    pilot.parts[id].traverse((o) => {
      if (o.name === (id === 2 ? 'launcher' : 'sole')) fittings.push(o)
    })
    expect(fittings).toHaveLength(2)
    for (const fitting of fittings) {
      pilot.clamp(id, 1)
      const closed = fitting.getWorldPosition(new T.Vector3())
      pilot.clamp(id, 0)
      expect(fitting.getWorldPosition(new T.Vector3()).distanceTo(closed)).toBeGreaterThan(0.04)
    }
  }
})

test('both leaders run from the inner mask to the open helmet and retract before the seal', () => {
  const s = approach(4)
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  rig.reset()
  const line = scene.getObjectByName('Capture lines') as T.Mesh<T.BufferGeometry>
  const part = s.parts[4]
  part.locked = true
  part.coupling = { at: 0, duration: 36 * STEP, x: 0.2, y: -PROBE, z: 0.1, closing: 10 }
  const head = pilot.bones[4]
  const helmet = pilot.parts[4]
  const { position, normal } = line.geometry.attributes
  const v = new T.Vector3()
  function distanceTo(target: T.Vector3) {
    let distance = Infinity
    for (let j = 0; j < line.geometry.drawRange.count; j++) {
      const i = line.geometry.index!.getX(j)
      distance = Math.min(distance, v.fromBufferAttribute(position, i).distanceTo(target))
      if (Math.abs(v.fromBufferAttribute(normal, i).length() - 1) > 1e-5) throw new Error('Invalid normal')
    }
    return distance
  }
  for (const tick of [0, 17, 22, 31, 36]) {
    s.ticks = tick
    pilot.pose(0.4, Math.sin(tick) * 0.51, 0.53, 0, tick * STEP)
    rig.draw(s, false, () => {})
    const gap = helmet.children[1].position.x - helmet.children[0].position.x
    if (tick <= 22) {
      expect(line.visible).toBe(true)
      expect(gap).toBeGreaterThan(0.125)
      for (const [i, side] of [-1, 1].entries()) {
        const temple = head.localToWorld(new T.Vector3(0.0855 * side, 0.022, -0.024))
        const eye = helmet.children[i].localToWorld(new T.Vector3(0.104 * side, 0.022, -0.032))
        expect(distanceTo(temple)).toBeLessThan(0.013)
        expect(distanceTo(eye)).toBeLessThan(0.014)
      }
    } else {
      expect(line.visible).toBe(false)
      expect(helmet.position.length()).toBeCloseTo(0)
      if (tick < 36) expect(gap).toBeGreaterThan(0.02)
      else expect(gap).toBe(0)
    }
  }
})

test('the catch camera holds both crew in frame as the parachute deploys, then returns to the sight', () => {
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.05, 6000)
  const rig = chase(camera, false)
  for (const shot of ['midair-rescue', 'handover'])
    for (const side of [-1, 1]) {
      const { s } = stage(shot)!
      const p = s.mission!.chute!
      p.x = s.x + side * Math.abs(p.x - s.x)
      rig.reset()
      const last = new T.Quaternion()
      for (let j = 0; j < 90; j++) {
        rig.update(s, false, s.ticks * STEP, STEP, 0)
        if (j) expect(last.angleTo(camera.quaternion)).toBeLessThan(0.15)
        last.copy(camera.quaternion)
        if (j <= 49) {
          for (const center of [new T.Vector3(), new T.Vector3(p.x - s.x, p.h - s.h, s.z - p.z)]) {
            for (const h of [-1.08, 0.59]) {
              const uv = center
                .clone()
                .add(new T.Vector3(0, h, 0))
                .project(camera)
              expect(Math.abs(uv.y), `side ${side}, tick ${j}, height ${h}`).toBeLessThan(0.958)
              expect(Math.abs(uv.x)).toBeLessThan(0.8)
            }
          }
        }
        missionTick(s, neutral)
      }
      const eye = camera.position.clone().applyQuaternion(attitude(s.mission!.axes).invert())
      expect(eye.x).toBeCloseTo(1.28)
      expect(eye.z).toBeCloseTo(3.9)
    }
})

test('a staged re-entry follows the same seeded release and steering commands as live play', () => {
  const route = { theatre: 1, formation: 3, seed: 7299 } as const
  const params = new URLSearchParams('theatre=1&formation=3&seed=7299')
  const expected = launch(8500, route, releaseZ)
  const input = { ...neutral, ...command(expected, solution(expected)!) }
  for (let tick = 0; tick < 17; tick++) missionTick(expected, input)
  const { s } = stage('intercept', 17, params)!
  expect(s.run).toEqual(expected.run)
  expect(s.h).toBe(expected.h)
  expect(s.parts).toEqual(expected.parts)
  expect(stage('intercept', 17, new URLSearchParams('theatre=4'))).toBeUndefined()
  expect(stage('intercept', 17, new URLSearchParams('formation=6'))).toBeUndefined()
  expect(stage('intercept', 17, new URLSearchParams('seed=-1'))).toBeUndefined()
  expect(stage('armor', 17, params)!.s.run.theatre).toBe(0)
})

test('the falling replay holds the horizon and leads each closing clamp without chasing the metal', () => {
  const { pilot, camera, reset, draw } = captureRig()
  const lens = new SuitCamera()
  const floor = new T.Vector4(0, 0, 0, 1)
  const marks = recordedIntercept(3300)!.s.parts.map(({ id, coupling }) => ({
    part: id,
    name: 'lock',
    tick: coupling!.at + Math.round((0.61 * coupling!.duration) / STEP),
  }))
  lens.follow(marks)
  for (const { part, tick } of marks) {
    const cut = recordedIntercept(tick + 16)!
    const previous = new T.Vector3()
    let samples = 0
    reset()
    for (const frame of [...cut.history!, cut.s]) {
      draw(frame)
      if (frame.ticks < tick) continue
      lens.frame(camera, pilot, frame, floor)
      const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
      expect(up.y).toBeGreaterThan(Math.cos(T.MathUtils.degToRad(40)))
      // At 60 Hz the anchor should drift by less than two percent of
      // frame height, even as the far side of a jaw overtakes the pilot.
      const anchor = pilot.bones[part].getWorldPosition(new T.Vector3()).project(camera)
      if (samples) {
        const travel = Math.hypot((anchor.x - previous.x) * camera.aspect, anchor.y - previous.y)
        expect(travel).toBeLessThan(0.04)
      }
      previous.copy(anchor)
      samples++
    }
    expect(samples).toBe(9)
  }
})

test('the replay separates the gauntlet from the legs through a spread and a tucked capture', () => {
  const { pilot, camera, reset, draw } = captureRig()
  const lens = new SuitCamera()
  const floor = new T.Vector4(0, 0, 0, 1)
  const end = stage('intercept', 1200)!.s
  const screen = (joint: T.Group, y = 0) => {
    const p = joint.localToWorld(new T.Vector3(0, y, 0)).project(camera)
    return p.set(p.x * camera.aspect, p.y, 0)
  }
  for (const id of [0, 1]) {
    const c = end.parts[id].coupling!
    const tick = c.at + Math.round((0.61 * c.duration) / STEP)
    lens.follow([{ tick, part: id, name: 'lock' }])
    const cut = stage('intercept', tick + 16)!
    for (const pose of [0, 0.6, 1]) {
      reset()
      let gap = Infinity
      for (const frame of [...cut.history!, cut.s]) {
        const fall = { ...frame, pose }
        draw(fall)
        if (fall.ticks < tick) continue
        lens.frame(camera, pilot, fall, floor)
        const clamp = screen(pilot.parts[id], -0.18)
        for (const [i, hip] of pilot.legs.entries()) {
          const shin = pilot.bones[i + 5]
          for (const tip of [screen(hip), screen(shin, -0.43)]) {
            const line = new T.Line3(screen(shin), tip)
            const nearest = line.closestPointToPoint(clamp, true, new T.Vector3())
            gap = Math.min(gap, nearest.distanceTo(clamp))
          }
        }
      }
      expect(gap).toBeGreaterThan(0.25)
    }
  }
})

test('replay tracks the moving jaws from the lock marker through closure on low and high approaches', () => {
  const { pilot, camera, reset, draw } = captureRig()
  const lens = new SuitCamera()
  const point = new T.Vector3()
  const matrix = new T.Matrix4()
  const floor = new T.Vector4(0, 0, 0, 1)
  for (const [formation, seed, id] of [
    [3, 0, 2],
    [1, 55021, 6],
    [2, 1285, 5],
    [0, 0, 4],
  ]) {
    const route = new URLSearchParams({ formation: String(formation), seed: String(seed) })
    const end = stage('intercept', 3800, route)!.s
    const c = end.parts[id].coupling!
    const tick = c.at + Math.round((0.61 * c.duration) / STEP)
    const cut = stage('intercept', tick + 16, route)!
    lens.follow([{ tick, part: id, name: 'lock' }])
    reset()
    let extent = 0,
      samples = 0
    for (const frame of [...cut.history!, cut.s]) {
      draw(frame)
      if (frame.ticks < tick) continue
      lens.frame(camera, pilot, frame, floor)
      pilot.parts[id].updateWorldMatrix(true, true)
      pilot.parts[id].traverseVisible((o) => {
        if (!(o instanceof T.Mesh) || !o.geometry.attributes.coating) return
        matrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld).premultiply(camera.projectionMatrix)
        const vertices = o.geometry.attributes.position
        for (let j = 0; j < vertices.count; j++) {
          point.fromBufferAttribute(vertices, j).applyMatrix4(matrix)
          extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y))
        }
      })
      samples++
    }
    expect(samples).toBe(9)
    expect(extent).toBeGreaterThan(0.15)
    expect(extent).toBeLessThan(1)
  }
})

test('overtaking a helmet keeps the eye visible through the reversal without a camera cut', () => {
  const { camera, pilot, outline, draw, reset } = captureRig()
  // A late steering correction sends the helmet from the pilot's
  // left to the far side of the boots before the pilot can brake.
  const s = recorded.launch(theatres[3].altitude, { theatre: 3, formation: 0, seed: 2654435761 }, releaseZ)
  let controls = neutral,
    gap = Infinity,
    previous = 0,
    zoom = 1,
    opening = 0
  reset()
  while (!s.parts[4].coupling && s.ticks < 3000) {
    if (s.ticks % 42 === 0) {
      const cue = cues.solution(s)
      controls = cue ? { ...neutral, ...cues.command(s, cue) } : neutral
    }
    recorded.missionTick(s, controls)
    s.events.length = 0
    if (s.ticks % 2) continue
    draw(s)
    const cue = cues.solution(s)
    if (cue?.part.id !== 4 || cue.r.distance >= 15) continue
    opening = Math.min(opening, cue.r.closing)
    const scale = -camera.matrixWorldInverse.elements[14] / camera.projectionMatrix.elements[5]
    if (previous) zoom = Math.max(zoom, scale / previous, previous / scale)
    previous = scale
    const p = pilot.parts[4].position.clone().project(camera)
    const x = 640 * (1 + p.x),
      y = 360 * (1 - p.y)
    gap = Math.min(gap, x - 153, 1127 - x, y - 112, 583 - y)
    for (const disc of outline(1280, 720))
      gap = Math.min(gap, Math.hypot(x - disc.x, y - disc.y) - disc.radius)
  }
  expect(s.parts[4].coupling).toBeDefined()
  expect(opening).toBeLessThan(-7)
  expect(gap).toBeGreaterThan(10)
  expect(zoom).toBeLessThan(1.25)
})
