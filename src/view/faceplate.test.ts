import { recordedIntercept } from '../legacy/cameraFixtures'
import * as T from 'three'
import { test, expect } from 'vitest'
import { STEP, launch, powered, neutral, assemblyTime, seating } from '../sim/flight'
import { docking } from './docking'
import { missionTick } from '../sim/mission'
import { latchView, latchShot } from './faceLock'
import { aperture, sealAge, tacticalView } from './iris'
import { Pilot } from './pilot'
import { stage } from './stage'
import { Finish } from './suit/finish'
import { helmetEye } from './suit/guide'
import { bearingY, bearingZ, pistonEnd, pistonSeat, ramLength, studEnd } from './suit/helmet'

// The V is a physical light pipe. Its centre must remain visible
// through the whole sweep, even at the split between the two leaves.
test('the conductor stays exposed from the central seam to both swept ends', () => {
  const pilot = new Pilot()
  const helmet = pilot.parts[4]
  pilot.root.updateMatrixWorld(true)
  const sight = new T.Raycaster()
  for (const side of [-1, 1]) {
    for (const u of [0.0004, 0.03, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.84]) {
      // The brow wraps an ellipse (112 mm by 140 mm at eye level).
      // Its curve parameter is not the bearing of a ray from the centre.
      const a = Math.atan(0.8 * Math.tan(side * u * 1.222))
      sight.ray.origin.set(0.33 * Math.sin(a), 0.011 + 0.056 * u - 0.023 * u * u, 0.33 * Math.cos(a))
      sight.ray.direction.set(-Math.sin(a), 0, -Math.cos(a))
      sight.ray.applyMatrix4(helmet.matrixWorld)
      const hits = sight.intersectObject(helmet)
      const face = (hit: T.Intersection) =>
        (hit.object as T.Mesh).geometry.attributes.coating.getX(hit.face!.a)
      expect(face(hits[0])).toBe(Finish.Projector)
      expect(face(hits[1])).toBe(Finish.Glass)
      expect(hits[1].distance - hits[0].distance).toBeGreaterThan(0.0004)
    }
  }
})

test('the face is machined gold over a return and a separate red shell', () => {
  const pilot = new Pilot()
  const helmet = pilot.parts[4]
  pilot.root.updateMatrixWorld(true)
  const sight = new T.Raycaster()
  for (const side of [-1, 1]) {
    for (const [x, y] of [
      [0.04, 0.071],
      [0.023, -0.024],
      [0.055, 0.06],
    ]) {
      sight.ray.origin.set(x * side, y, 0.27)
      sight.ray.direction.set(0, 0, -1)
      sight.ray.applyMatrix4(helmet.matrixWorld)
      const rows = sight
        .intersectObject(helmet)
        .map((h) => [(h.object as T.Mesh).geometry.attributes.coating.getX(h.face!.a), h.distance])
      expect(rows[0][0]).toBe(Finish.Trim)
      expect(rows.slice(1, 4).map((r) => r[0])).toEqual([Finish.Graphite, Finish.Rubber, Finish.Paint])
      expect(rows[2][1] - rows[0][1]).toBeGreaterThan(0.0035)
      expect(rows[3][1] - rows[2][1]).toBeGreaterThan(0.001)
    }
  }
})

test('the crown and inner mask meet across the apex without a hole or a pinched normal', () => {
  const pilot = new Pilot()
  pilot.root.updateMatrixWorld(true)
  for (const sign of [-1, 1]) {
    for (const x of [0.00004, 0.002, 0.006]) {
      for (const layer of [pilot.parts[4], pilot.liners[4]!]) {
        const origin = layer.localToWorld(new T.Vector3(sign * x, 0.25, -0.0225))
        const down = new T.Vector3(0, -1, 0).transformDirection(layer.matrixWorld)
        const hits = new T.Raycaster(origin, down, 0, 0.11).intersectObject(layer)
        const materials = hits.map((hit) =>
          (hit.object as T.Mesh).geometry.attributes.coating.getX(hit.face!.a),
        )
        if (layer === pilot.parts[4]) {
          expect(materials).toEqual([Finish.Paint, Finish.Rubber])
          const thickness = hits[1].distance - hits[0].distance
          expect(thickness).toBeCloseTo(0.005, 3)
        } else expect(materials).toEqual([Finish.Carbon])
        for (const hit of hits) expect(hit.face!.normal.y).toBeGreaterThan(0.995)
      }
    }
  }
})

test('the downhill cheek clears the locking dog as it retracts in a hard bank', () => {
  const pilot = new Pilot()
  const s = launch(4000)
  s.parts[4].locked = true
  s.parts[4].coupling = { at: 0, duration: 35 * STEP, x: 0.48, y: 2.5, z: 1.83, closing: 11 }
  s.ticks = 25
  pilot.helmetStroke(25 / 35)
  const probe = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  for (const side of [-1, 1]) {
    pilot.head.rotation.set(-0.71, 0.14 * side, -0.12 * side)
    pilot.fitHelmet(s)
    pilot.root.updateMatrixWorld(true)
    probe.ray.origin.set(0.0985 * side, pilot.torso.position.y + 0.7, -0.0325)
    const seat = probe.intersectObject(pilot.collar)[0]
    const heel = probe.intersectObject(pilot.parts[4]).at(-1)!
    expect(heel.point.y - seat.point.y).toBeGreaterThan(0.003)
  }
})

test('both faceplate pistons and contact studs stay seated throughout the cam stroke', () => {
  const pilot = new Pilot()
  const jaws = pilot.parts[4].children
  const pin = new T.Vector3(),
    bearing = new T.Vector3()
  let previous = Infinity,
    worst = 0
  for (let tick = 0; tick <= 120; tick++) {
    pilot.helmetStroke(tick / 120)
    pilot.root.updateMatrixWorld()
    const [left, right] = jaws
    expect(left.position.x).toBe(-right.position.x)
    if (tick >= 80) expect(right.position.x).toBeLessThanOrEqual(previous)
    if (tick === 76) expect(right.position.x).toBeGreaterThan(0.13)
    previous = right.position.x
    for (const [j, jaw] of jaws.entries()) {
      const sign = j ? 1 : -1
      const leaf = jaw.getObjectByName('visor')!
      const guide = jaw.getObjectByName('visor pin')!
      const ram = jaw.getObjectByName('faceplate piston')!
      if (tick === 0) expect(leaf.parent!.rotation.x).toBeLessThan(-0.6)
      if (tick === 120) expect(leaf.parent!.rotation.x).toBe(0)
      // Check all three interfaces, including the end of the drive
      // rod which follows a compound curve through the last few mm.
      guide.localToWorld(pin.set(0, 0, 0.004))
      leaf.localToWorld(bearing.copy(studEnd).setX(sign * studEnd.x))
      worst = Math.max(worst, pin.distanceTo(bearing))
      ram.getWorldPosition(pin)
      jaw.localToWorld(bearing.copy(pistonSeat).setX(sign * pistonSeat.x))
      worst = Math.max(worst, pin.distanceTo(bearing))
      expect(ram.visible).toBe(tick < 108)
      if (ram.visible) {
        ram.localToWorld(pin.set(0, 0, ramLength))
        leaf.localToWorld(bearing.copy(pistonEnd).setX(sign * pistonEnd.x))
        worst = Math.max(worst, pin.distanceTo(bearing))
      }
    }
  }
  expect(worst).toBeLessThan(1e-6)
})

test('the visor stays follow the two reel bearings until the cams seat, then stow on a restart', () => {
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  rig.reset()
  const jaws = pilot.parts[4].children
  const stays = pilot.head.children.filter((node) => node.name === 'visor stay') as T.Mesh[]
  expect(stays).toHaveLength(2)
  for (const tick of [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 24]) {
    const { s } = stage('canopy', tick)!
    rig.draw(s, false, () => {})
    for (const [i, stay] of stays.entries()) {
      expect(stay.visible).toBe(tick > 20 && tick < 31)
      if (!stay.visible) continue
      const sign = i ? 1 : -1
      const port = pilot.head.localToWorld(new T.Vector3(sign * helmetEye[0], bearingY, helmetEye[2]))
      const pin = jaws[i].localToWorld(new T.Vector3(sign * helmetEye[3], bearingY, bearingZ))
      const base = stay.getWorldPosition(new T.Vector3())
      const tip = stay.localToWorld(new T.Vector3(0, 0, stay.geometry.boundingBox!.max.z))
      expect(base.distanceTo(port)).toBeLessThan(0.005)
      expect(
        new T.Line3(base, pin).closestPointToPoint(tip, true, new T.Vector3()).distanceTo(tip),
      ).toBeLessThan(1e-6)
      if (tick >= 24) expect(tip.distanceTo(pin)).toBeLessThan(1e-6)
      else expect(tip.distanceTo(pin)).toBeGreaterThan(0.002)
    }
  }
  rig.reset()
  expect(stays.some((stay) => stay.visible)).toBe(false)
})

test('the inner mask remains visible under closed jaws until the acoustic load transfers once', () => {
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  rig.reset()
  const liner = pilot.liners[4]!,
    helmet = pilot.parts[4],
    leaf = helmet.getObjectByName('visor')!
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: '',
  } as T.WebGLProgramParametersWithUniforms
  pilot.coating.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  const feed: T.Vector4 = shader.uniforms.finish.value[Finish.Projector]
  let previous = 0
  const fired: number[] = []
  const age = 34
  for (let tick = 1; tick <= age + 3; tick++) {
    const { s } = stage('canopy', tick)!
    const part = s.parts[4]
    expect(part.coupling!.duration).toBe(age * STEP)
    pilot.pose(0, 0, 0, 0, tick * STEP, true)
    rig.draw(s, false, (id) => fired.push(id))
    if (tick < 30) expect(feed.w).toBe(0)
    else if (tick < age) {
      expect(feed.w).toBeGreaterThan(previous)
      expect(feed.w).toBeLessThan(1)
    } else expect(feed.w).toBe(1)
    previous = feed.w
    expect(powered(s, 4)).toBe(tick >= age)
    expect(liner.visible).toBe(tick < age)
    if (tick === age - 3) {
      expect(feed.w).toBeGreaterThan(0.5)
      expect(aperture(sealAge(s))).toBeGreaterThan(0.4)
      expect(helmet.children[1].position.x).toBe(0)
      expect(leaf.parent!.quaternion.angleTo(new T.Quaternion())).toBeCloseTo(0, 5)
      expect(fired).toEqual([])
    }
  }
  expect(fired).toEqual([4])

  // Restart sends the closed package away with the feed disconnected.
  rig.reset()
  const loose = launch(4000)
  loose.parts[4].x = loose.x + 32
  loose.parts[4].h = loose.h
  rig.draw(loose, false, () => {})
  expect(helmet.visible).toBe(true)
  expect(feed.w).toBe(0)
})

test('the open helmet carries the load around the pilot before reeling the twin catches home', () => {
  const pilot = new Pilot(),
    scene = new T.Scene()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  const lines = scene.getObjectByName('Capture lines') as T.Mesh
  const helmet = pilot.parts[4]
  for (const x of [-1.92, 0, 1.92]) {
    const s = launch(4000)
    for (const part of s.parts) part.locked = true
    pilot.pose(0, 0, 0, 0, 0)
    const pickup = pilot.head.localToWorld(
      x ? new T.Vector3(x, -2.85, -0.098) : new T.Vector3(0, -2.7, -1.82),
    )
    s.parts[4].coupling = { at: 0, duration: 36 * STEP, x: pickup.x, y: pickup.y, z: pickup.z, closing: 10 }
    rig.reset()
    for (const tick of [0, 12, 27, 36]) {
      s.ticks = tick
      rig.draw(s, false, () => {})
      if (!tick) expect(helmet.getWorldPosition(new T.Vector3()).distanceTo(pickup)).toBeLessThan(1e-6)
      if (tick === 12) {
        if (x) {
          expect(helmet.position.x * Math.sign(x)).toBeGreaterThan(0.8)
          expect(new T.Vector3(0, 0, 1).applyQuaternion(helmet.quaternion).x * Math.sign(x)).toBeGreaterThan(
            0.5,
          )
        } else expect(helmet.position.y).toBeGreaterThan(0.4)
      }
      if (tick === 27) {
        expect(helmet.position.length()).toBeCloseTo(0)
        expect(helmet.children[1].position.x).toBeGreaterThan(0.07)
        expect(lines.visible).toBe(true)
      }
    }
    expect(lines.visible).toBe(false)
  }
})

test('the outer leaves wait for the last load and strike together once, independent of helmet order', () => {
  const pilot = new Pilot()
  const scene = new T.Scene()
  scene.add(pilot.root)
  const clips = docking(scene, pilot)
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.042, 5000)
  const mask = pilot.parts[4].children.map((jaw) => jaw.getObjectByName('visor')!.parent!)
  for (const formation of [0, 3, 4]) {
    // Start from the actual contact in each run so the seat tick comes
    // from measured cable length, not a fixed animation duration.
    const route = new URLSearchParams({ formation: String(formation) })
    const arc = recordedIntercept(3390, route)!
    const s = arc.history!.find((frame) => frame.assembly !== undefined)!
    const m = s.mission!
    clips.reset()
    expect(powered(s, 4)).toBe(true)
    expect(seating(s)).toBe(true)
    let actuations = 0,
      frames = 0,
      last = Infinity
    m.cues.length = 0
    while (latchShot(s)) {
      pilot.pose(s.pose, s.bank, s.yaw, s.brace, s.ticks * STEP)
      pilot.trim(s, s.ticks * STEP)
      pilot.fitHelmet(s)
      pilot.root.updateMatrixWorld()
      clips.draw(s, false, () => {})
      const gap = mask[1].position.x - mask[0].position.x
      expect(gap).toBeLessThanOrEqual(last)
      if (!assemblyTime(s)) {
        expect(gap).toBeGreaterThan(0.02)
        expect(m.cues).not.toContain('interlock')
      }
      if (m.cues.includes('interlock')) {
        expect(last).toBeGreaterThan(0)
        expect(gap).toBe(0)
        expect(s.parts.every((part) => powered(s, part.id))).toBe(true)
        actuations++
      }
      last = gap
      latchView(camera, pilot, s)
      const crown = pilot.head.localToWorld(new T.Vector3(0, 0.162, 0)).project(camera)
      const core = pilot.torso.localToWorld(new T.Vector3(0, 0.133, 0.228)).project(camera)
      expect(Math.max(Math.abs(crown.x), Math.abs(core.x), crown.y, -core.y)).toBeLessThan(1)
      m.cues.length = 0
      missionTick(s, neutral)
      if (++frames > 96) throw new Error('Latch camera did not yield to combat')
    }
    expect(actuations).toBe(1)
    expect(last).toBe(0)
    expect(tacticalView(s)).toBe(true)
  }
})
