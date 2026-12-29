import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, neutral, STEP, type Flight } from '../sim/flight'
import { missionTick, sortie } from '../sim/mission'
import { orient } from '../sim/navigation'
import { approachGrip, clearanceTime, handover } from '../sim/rescue'
import { attackPose } from './attack'
import { attitude } from './battle'
import { chase } from './camera'
import { nozzleOffset } from './suit/sole'
import { crewMember, poseCrew } from './crew'
import { Pilot } from './pilot'
import { separationInput, stage } from './stage'

const crew = crewMember()
const pilot = new Pilot()
const catches = ['midair-rescue', 'climbing-rescue', 'diving-rescue'] as const

function pose(s: Flight, time: number) {
  const m = s.mission!
  const p = m.chute!
  const hold = p.grip!
  pilot.root.position.setScalar(0)
  attackPose(pilot, s, attitude(m.axes), time)
  crew.position.set(p.x - s.x, p.h - s.h, s.z - p.z)
  crew.rotation.set(0, p.heading, 0)
  return poseCrew(crew, time, p.age, hold, pilot)
}

function checkPose(s: Flight, time: number) {
  const hold = s.mission!.chute!.grip!
  const { hand, glove } = pose(s, time)!
  expect(hand).toBe(pilot.bones[hold.hand])
  expect(glove.parent).toBe(crew.children[0].children[hold.sleeve])
  const knuckles = (o: T.Object3D) => o.localToWorld(new T.Vector3(0, -0.398, 0))
  expect(knuckles(hand).distanceTo(knuckles(glove))).toBeLessThan(0.001)
  // A braced wrist used to leave the rendered glove 46 mm from the
  // load path, even while the two forearm targets coincided.
  const fingers = pilot.gloves[hold.hand]
  expect(knuckles(fingers).distanceTo(knuckles(glove))).toBeLessThan(0.001)
  expect(fingers.morphTargetInfluences![0]).toBe(1)
  expect(pilot.gloves[1 - hold.hand].morphTargetInfluences![0]).toBe(0)
}

test('the loaded glove closes inside the same camera bounds and releases without moving its palm port', () => {
  const p = new Pilot(),
    other = new Pilot()
  for (const [i, hand] of p.gloves.entries()) {
    const vertex = new T.Vector3(),
      rest = new T.Vector3()
    const { position } = hand.geometry.attributes
    p.flex(i, 1)
    expect(other.gloves[i].morphTargetInfluences![0]).toBe(0)
    let moved = 0
    for (let j = 0; j < position.count; j++) {
      rest.fromBufferAttribute(position, j)
      hand.getVertexPosition(j, vertex)
      if (
        !hand.geometry.boundingBox!.containsPoint(vertex) ||
        !hand.geometry.boundingSphere!.containsPoint(vertex)
      )
        throw new Error('Fingertip outside the draw bounds')
      if (rest.y > -0.32 && !vertex.equals(rest)) throw new Error('Palm moved during finger curl')
      if (vertex.y - rest.y > 0.02) moved++
    }
    expect(moved).toBeGreaterThan(0)
    p.pose(0, 0, 0, 0, 0)
    expect(hand.morphTargetInfluences![0]).toBe(0)
  }
})

test('the thrust hand fans clear of the nozzle and the opposing thumb stops short of the index pad', () => {
  const p = new Pilot()
  const hand = p.gloves[0]
  const rest = hand.geometry
  const { position } = rest.attributes
  const start = new T.Vector3(),
    v = new T.Vector3()
  // Normal of the common tangent between the two pads in a closed fist.
  const plane = new T.Vector3(0.5, -1, -0.25).normalize()
  let thumb = -Infinity,
    index = Infinity,
    spread = 0
  for (const weight of [-1, 1]) {
    p.flex(0, weight)
    const g = hand.geometry
    expect(g.attributes.position).toBe(position)
    expect(p.gloves[1].geometry).toBe(rest)
    for (let i = 0; i < position.count; i++) {
      start.fromBufferAttribute(position, i)
      hand.getVertexPosition(i, v)
      if (!g.boundingBox!.containsPoint(v) || !g.boundingSphere!.containsPoint(v))
        throw new Error('Open or closed hand escaped its culling volume')
      if (start.y > -0.32 && !v.equals(start)) throw new Error('Moving palm mount')
      // In the resting hand only these two fingers reach the radial
      // edge, and the distal joint of the thumb ends before the index.
      if (start.z <= 0.03 || start.y >= -0.35) continue
      if (start.y < -0.39) {
        if (weight > 0) index = Math.min(index, plane.dot(v))
      } else if (start.x < -0.025) {
        if (weight > 0) thumb = Math.max(thumb, plane.dot(v))
        else spread = Math.max(spread, v.z - start.z)
      }
    }
  }
  expect(index - thumb).toBeGreaterThan(0.0003)
  expect(index - thumb).toBeLessThan(0.002)
  expect(spread).toBeGreaterThan(0.035)
  p.flex(0, 0)
  expect(hand.geometry).toBe(rest)
})

test('each wrist steadies for the palm port to pass the thumb, then banks back into the wind', () => {
  const p = new Pilot()
  for (const i of [0, 1]) {
    const s = launch(4000)
    s.parts[i].coupling = { at: 240, duration: 36 * STEP, x: 0, y: -2, z: 0.1, closing: 11 }
    const [wrist, port] = p.wrists[i]
    const last = new T.Quaternion()
    const position = new T.Vector3()
    let travel = 0
    for (let k = 0; k <= 55; k++) {
      s.ticks = 240 + k
      s.pose = 0
      p.pose(0, 0, 0, 0, s.ticks * STEP)
      p.trim(s, s.ticks * STEP)
      p.armStroke(i, k / 36)
      if (k >= 31 && k <= 36) {
        wrist.worldToLocal(port.getWorldPosition(position))
        travel = Math.max(travel, Math.abs(position.x))
        // A tilted wrist used to drag the circular lip sideways
        // through the thumb in the last 20 mm of travel.
        expect(Math.abs(position.z)).toBeLessThan(0.0002)
      }
      if (k) expect(wrist.quaternion.angleTo(last)).toBeLessThan(0.08)
      last.copy(wrist.quaternion)
    }
    expect(travel).toBeGreaterThan(0.02)
    expect(Math.abs(wrist.rotation.y)).toBeGreaterThan(0.25)
  }
})

test('the arms stay paired throughout the loaded portion of level, climbing and diving rescues', () => {
  for (const scene of catches) {
    const { s } = stage(scene)!
    const p = s.mission!.chute!
    if (scene === 'climbing-rescue') expect(s.mission!.shield).toBeGreaterThan(0)
    const hold = p.grip
    for (let i = 0; i < Math.ceil(handover / STEP); i++) {
      expect(p.grip).toBe(hold)
      checkPose(s, s.ticks * STEP)
      missionTick(s, neutral)
    }
  }
})

test('the thumbs disengage and the finger pads separate sideways before the arms withdraw', () => {
  for (const shot of catches) {
    const { s } = stage(shot)!
    const hold = s.mission!.chute!.grip!
    const marker = new T.Vector3(0, -0.398, 0)
    for (let k = 0; k <= 43; k++) {
      const { glove } = pose(s, s.ticks * STEP)!
      const armor = pilot.gloves[hold.hand]
      const offset = armor.worldToLocal(glove.localToWorld(marker.clone())).sub(marker)
      for (const hand of [armor, glove as T.Mesh]) {
        const [closed, unhooking] = hand.morphTargetInfluences!
        if (k === 23) {
          expect(closed).toBeGreaterThan(0)
          expect(unhooking).toBeGreaterThan(0)
          expect(offset.length()).toBeLessThan(0.001)
        }
        if (k === 26) {
          expect(closed).toBe(0)
          expect(unhooking).toBe(1)
        }
        if (k === 43) expect(closed + unhooking).toBe(0)
      }
      if (k === 26) {
        expect(Math.abs(offset.x)).toBeGreaterThan(0.03)
        expect(Math.hypot(offset.y, offset.z)).toBeLessThan(0.002)
      }
      if (k === 30) expect(offset.y).toBeLessThan(-0.06)
      missionTick(s, neutral)
    }
  }
})

test('a shoulder crossing a half-turn on a steep handover follows a single arc', () => {
  const s = launch(4000, { seed: 224, theatre: 1, mode: 'endless' })
  const m = sortie(s, true)
  Object.assign(s, { v: 165.17, vx: 8.45, vz: -0.96, h: 2300, ticks: 3020 })
  orient(m.axes, 1.7974, -0.9091, 5.2336)
  m.targets.length = 0
  m.pod = undefined
  const pod = { x: s.x + 0.66, h: s.h - 1.04, z: s.z - 0.0985, v: 155, vx: 2, vz: 0 }
  const grip = approachGrip(s, m, pod)
  m.chute = { ...pod, age: 0, heading: -1.719, grip }
  const sleeve = crew.children[0].children[grip.sleeve]
  let last: T.Quaternion[] | undefined
  for (let k = 0; k <= 65; k++) {
    pose(s, s.ticks * STEP)
    const joints = [pilot.arms[grip.hand], pilot.bones[grip.hand], sleeve, sleeve.children[0]]
    const q = joints.map((o) => o.getWorldQuaternion(new T.Quaternion()))
    if (last) for (const [i, rotation] of q.entries()) expect(rotation.angleTo(last[i])).toBeLessThan(0.35)
    last = q
    missionTick(s, neutral)
  }
})

test('an inverted suit returns to reverse through neutral only after clearing the canopy', () => {
  const s = launch(4000, { mode: 'endless' })
  const m = sortie(s, true)
  Object.assign(s, { v: 45, vx: 0, vz: 0, h: 2300, ticks: 3020 })
  orient(m.axes, 0, 0, Math.PI)
  m.targets.length = 0
  m.pod = undefined
  const pod = { x: s.x + 0.1, h: s.h, z: s.z + 1.25, v: 45, vx: 0, vz: 0 }
  const grip = approachGrip(s, m, pod)
  m.chute = { ...pod, age: 0, heading: Math.atan2(-0.1, 1.25), grip }
  const previous = [new T.Quaternion(), new T.Quaternion()]
  let pressure = 0
  for (let k = 0; k <= 96; k++) {
    pose(s, s.ticks * STEP)
    if (m.chute.age < clearanceTime) {
      expect(pilot.palmShare).toBe(0)
      expect(m.reverseStroke).toBe(0)
    } else pressure = Math.max(pressure, pilot.palmShare)
    for (const [i, hand] of pilot.gloves.entries()) {
      const q = hand.getWorldQuaternion(new T.Quaternion())
      if (k) expect(q.angleTo(previous[i])).toBeLessThan(0.35)
      previous[i].copy(q)
    }
    missionTick(s, neutral)
  }
  expect(pressure).toBe(1)
})

test('a fast pass draws both arms inside the shoulders before the suit arrives', () => {
  const { s } = stage('midair-rescue')!
  const m = s.mission!
  const body = crew.children[0]
  const hold = m.chute!.grip!
  const time = s.ticks * STEP
  attackPose(pilot, s, attitude(m.axes), time)
  crew.position.set(0, 0, -2)
  crew.rotation.set(0, 0, 0)
  expect(poseCrew(crew, time, -1, hold, pilot, 90)).toBeUndefined()
  for (const arm of body.children.slice(1, 3)) {
    const forearm = arm.children[0] as T.Mesh
    const palm = body.worldToLocal(forearm.localToWorld(new T.Vector3(0, -0.398, 0)))
    expect(Math.abs(palm.x)).toBeLessThan(0.22)
    expect(Math.abs(palm.x)).toBeGreaterThan(0.072)
    expect(palm.z).toBeGreaterThan(0.18)
    expect(forearm.morphTargetInfluences).toEqual([0, 0])
  }
})

test('the unfolding wing clears both jets and stays inside the visor tapes through release', () => {
  for (const shot of catches)
    for (const aspect of [4 / 3, 16 / 9]) {
      const { s } = stage(shot)!
      const camera = new T.PerspectiveCamera(45, aspect, 0.035, 6000)
      const rig = chase(camera, false)
      const [wing] = crew.children[1].children as [T.Mesh]
      const fabric = wing.geometry.attributes.position
      const rays = [new T.Ray(), new T.Ray()]
      const vertex = new T.Vector3(),
        helmet = new T.Vector3()
      const sight = new T.Ray()
      let faceClearance = Infinity
      let closest = Infinity,
        edgeX = 0,
        edgeY = 0
      for (let k = 0; k <= 50; k++) {
        if (k % 2 === 0) {
          const time = s.ticks * STEP
          pose(s, time)
          rig.update(s, false, time, 2 * STEP, 0, shot)
          pilot.root.updateMatrixWorld()
          crew.updateMatrixWorld()
          for (const [index, ray] of rays.entries()) {
            const ankle = pilot.ankles[index][0].matrixWorld
            ray.origin.fromArray(nozzleOffset).applyMatrix4(ankle)
            ray.direction.set(0, -1, 0).transformDirection(ankle)
          }
          crew.children[0].children[0].getWorldPosition(helmet)
          sight.origin.copy(camera.position)
          sight.direction.subVectors(helmet, camera.position).normalize()
          const range = camera.position.distanceTo(helmet)
          if (crew.children[1].visible)
            for (let i = 0; i < fabric.count; i++) {
              vertex.fromBufferAttribute(fabric, i).applyMatrix4(wing.matrixWorld)
              for (const ray of rays) closest = Math.min(closest, ray.distanceToPoint(vertex))
              const distance = vertex.distanceTo(camera.position)
              if (distance < range)
                faceClearance = Math.min(faceClearance, (sight.distanceToPoint(vertex) * range) / distance)
              vertex.project(camera)
              edgeX = Math.max(edgeX, Math.abs(vertex.x))
              edgeY = Math.max(edgeY, Math.abs(vertex.y))
            }
        }
        missionTick(s, neutral)
      }
      expect(closest).toBeGreaterThan(1)
      expect(faceClearance).toBeGreaterThan(0.12)
      expect(edgeX).toBeGreaterThan(0)
      expect(edgeX).toBeLessThan(0.78)
      expect(edgeY).toBeLessThan(0.89)
    }
})

test('the forward boot clears each armoured surface in inverted and high-speed catches', () => {
  for (const [speed, elevation, roll, offset, time] of [
    [45, 0.06, (4 * Math.PI) / 3, -0.0025, 22],
    [65, 0.06, (4 * Math.PI) / 3, -0.0025, 22],
    [95, 0.04, (25 * Math.PI) / 18, -0.0025, 22],
    [120, 0.06, (7 * Math.PI) / 9, -0.0025, 34.2],
    [155, 0.06, (8 * Math.PI) / 9, -0.0025, 34.2],
    [45, 0.2, -2.6, 0.0025, 41.7],
    [65, 0.2, Math.PI, 0.0025, 22],
  ]) {
    const s = launch(4000)
    const m = sortie(s, true)
    Object.assign(s, { v: speed, vx: 0, vz: 0, ticks: 3000 })
    m.shield = 0.21
    orient(m.axes, 0, elevation, roll)
    const dz = Math.cos(elevation) * 1.25
    const p = {
      x: s.x + offset,
      h: s.h + Math.sin(elevation) * 1.25,
      z: s.z + dz,
      v: speed,
      vx: 0,
      vz: 0,
      age: 0.17,
      heading: Math.atan2(-offset, dz),
    }
    m.chute = { ...p, grip: approachGrip(s, m, p) }
    checkPose(s, time)
    crew.updateMatrixWorld()
    pilot.root.updateMatrixWorld()
    const boot = crew.children[0].children[4].children[0] as T.Mesh<T.BufferGeometry>
    const vertex = new T.Vector3()
    const points = boot.geometry.attributes.position
    let nearest = Infinity
    pilot.root.traverseVisible((mesh) => {
      if (!(mesh instanceof T.Mesh)) return
      const map = mesh.matrixWorld.clone().invert().multiply(boot.matrixWorld)
      const box = mesh.geometry.boundingBox!
      for (let i = 0; i < points.count; i++) {
        vertex.fromBufferAttribute(points, i).applyMatrix4(map)
        nearest = Math.min(nearest, box.distanceToPoint(vertex))
      }
    })
    expect(Number.isFinite(nearest)).toBe(true)
    expect(nearest).toBeGreaterThan(0.02)
  }
})

test('the fingertips of both gloves carry the load and open as the harness takes over', () => {
  function pads(mesh: T.Mesh) {
    const points: T.Vector3[] = []
    const p = new T.Vector3()
    const position = mesh.geometry.attributes.position
    for (let i = 0; i < position.count; i++) {
      mesh.getVertexPosition(i, p)
      if (Math.abs(p.x) < 1e-6 && Math.abs(p.y + 0.398) < 1e-6) points.push(mesh.localToWorld(p.clone()))
    }
    expect(points).toHaveLength(4)
    return points
  }
  for (const scene of catches) {
    const { s } = stage(scene)!
    const { glove } = pose(s, s.ticks * STEP)!
    const i = s.mission!.chute!.grip!.hand
    const armor = pilot.gloves[i]
    expect(armor.visible).toBe(true)
    const crewHand = glove as T.Mesh
    expect(crewHand.morphTargetInfluences![0]).toBe(1)
    const fabric = pads(crewHand)
    for (const point of pads(armor)) {
      expect(Math.min(...fabric.map((p) => point.distanceTo(p)))).toBeLessThan(0.001)
    }
    for (let k = 0; k < 72; k++) missionTick(s, neutral)
    pose(s, s.ticks * STEP)
    expect(crewHand.morphTargetInfluences![0]).toBe(0)
    expect(armor.visible).toBe(false)
    expect(pilot.gloves[i].visible).toBe(true)
  }
})

test('inverted recoveries keep both forearms clear without flipping sides around either helmet', () => {
  for (const [speed, pitch, roll, offset, time] of [
    [155, -1.05, -Math.PI / 2, -0.0025, 34.2],
    [45, -1.434, Math.PI / 12, 0.0025, 34.2],
    [155, -1.434, (2 * Math.PI) / 3, 0.0025, 34.2],
  ]) {
    const s = launch(4000)
    const m = sortie(s, true)
    Object.assign(s, { v: speed, vx: 0, vz: 0, ticks: 3000 })
    m.shield = 0.21
    orient(m.axes, 0, pitch, roll)
    const dz = 1.25 * Math.cos(pitch)
    const pod = { x: s.x + offset, h: s.h + 1.25 * Math.sin(pitch), z: s.z + dz, v: speed, vx: 0, vz: 0 }
    const p = (m.chute = { ...pod, age: 0, heading: Math.atan2(-offset, dz), grip: approachGrip(s, m, pod) })
    let last: T.Quaternion[] | undefined
    const nearest = new T.Vector3()
    for (let k = 0; k < Math.ceil(handover / STEP); k++) {
      p.age = k * STEP
      const { hand, glove } = pose(s, time + p.age)!
      const helmets = [
        pilot.head.localToWorld(new T.Vector3(0, 0.04, 0)),
        crew.children[0].children[0].localToWorld(new T.Vector3(0, 0.012, 0.01)),
      ]
      for (const arm of [hand, glove]) {
        const line = new T.Line3(
          arm.getWorldPosition(new T.Vector3()),
          arm.localToWorld(new T.Vector3(0, -0.398, 0)),
        )
        for (const centre of helmets)
          expect(line.closestPointToPoint(centre, true, nearest).distanceTo(centre)).toBeGreaterThan(0.21)
      }
      const now = [hand, glove, hand.parent!, glove.parent!].map((o) =>
        o.getWorldQuaternion(new T.Quaternion()),
      )
      if (last) for (const [i, q] of now.entries()) expect(q.angleTo(last[i])).toBeLessThan(0.18)
      last = now
    }
  }
})

test('a diving handover clears the tapes and hands the sight back without a roll reversal', () => {
  for (const aspect of [4 / 3, 16 / 9]) {
    const { s } = stage('diving-rescue')!
    const camera = new T.PerspectiveCamera(45, aspect, 0.035, 6000)
    const rig = chase(camera, false)
    const wing = crew.children[1].children[0] as T.Mesh
    const cloth = wing.geometry.attributes.position
    const v = new T.Vector3()
    let edge = 0,
      top = 0,
      angle = 0,
      helmetGap = Infinity
    for (let k = 0; k <= 96; k++) {
      const time = s.ticks * STEP
      const prev = camera.quaternion.clone()
      pose(s, time)
      rig.update(s, false, time, STEP, 0, 'diving-rescue')
      camera.updateMatrixWorld()
      crew.updateMatrixWorld()
      if (k) angle = Math.max(angle, camera.quaternion.angleTo(prev))
      const helmet = pilot.head.localToWorld(new T.Vector3(0, 0.026, 0.037)).project(camera)
      if (crew.children[1].visible)
        for (let i = 0; i < cloth.count; i++) {
          v.fromBufferAttribute(cloth, i).applyMatrix4(wing.matrixWorld).project(camera)
          helmetGap = Math.min(helmetGap, Math.hypot((v.x - helmet.x) * aspect, v.y - helmet.y))
          edge = Math.max(edge, Math.abs(v.x))
          top = Math.max(top, Math.abs(v.y))
        }
      missionTick(s, separationInput('diving-rescue', k))
    }
    expect(angle).toBeLessThan(0.07)
    expect(helmetGap).toBeGreaterThan(0.14)
    expect(edge).toBeGreaterThan(0.4)
    expect(edge).toBeLessThan(0.78)
    expect(top).toBeLessThan(0.89)
  }
})

test('an oblique rescue keeps the clasp in view and carries the camera through the last wave', () => {
  // The approach is mirrored about the flight path. The sleeve and hand
  // have already been selected at seven metres, before the descent steepens.
  for (const side of [1, -1])
    for (const aspect of [4 / 3, 16 / 9]) {
      const s = launch(4000),
        m = sortie(s, true)
      m.wave = 3
      m.targets.length = 0
      m.pod = undefined
      Object.assign(s, { ticks: 4940, v: 52.76, vx: 2.12 * side, vz: 1.63, h: 1426.64 })
      orient(m.axes, -0.8565 * side, -1.1, 0.4175 * side)
      m.chute = {
        x: s.x - 0.418 * side,
        h: s.h - 1.296,
        z: s.z + 0.362,
        v: 48.83,
        vx: 4 * side,
        vz: 0,
        heading: 0.8565 * side,
        age: 0,
        grip: { hand: side > 0 ? 1 : 0, sleeve: side > 0 ? 2 : 1, overhead: 0.86 },
      }
      const camera = new T.PerspectiveCamera(54, aspect, 0.035, 6000)
      const rig = chase(camera, false)
      let near = Infinity,
        turn = Infinity
      const previous = new T.Vector3()
      const sight = new T.Line3()
      const closest = new T.Vector3()
      for (let j = 0; j < 90; j++) {
        const time = s.ticks * STEP
        previous.copy(camera.position)
        rig.update(s, false, time, STEP, 0)
        if (m.chute.age < handover) {
          const { hand } = pose(s, time)!
          const point = hand.localToWorld(new T.Vector3(0, -0.398, 0))
          sight.set(camera.position, point)
          for (const head of [pilot.head, crew.children[0].children[0]]) {
            const center = head.localToWorld(new T.Vector3(0, 0.025, 0))
            near = Math.min(near, sight.closestPointToPoint(center, true, closest).distanceTo(center))
          }
        }
        if (m.returnAt === s.ticks) turn = previous.distanceTo(camera.position)
        missionTick(s, neutral)
      }
      expect(near).toBeGreaterThan(0.24)
      expect(turn).toBeLessThan(0.05)
    }
})

test('a high-speed crossing stays in chase view throughout the pass', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  Object.assign(s, { h: 2600, v: 65, vx: 2, vz: 460 })
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.035, 6000),
    rig = chase(camera, false)
  const pod = { x: s.x + 0.74, h: s.h - 0.68, z: s.z + 5, v: 65, vx: 2, vz: 0 }
  const p = (m.pod = { ...pod, grip: approachGrip(s, m, pod) })
  const cruise = attitude(m.axes)
  const eye = new T.Vector3()
  for (let k = 0; k <= 6; k++) {
    p.z = s.z + 10 - k * s.vz * STEP
    rig.update(s, false, s.ticks * STEP, STEP, 0)
    expect(camera.quaternion.angleTo(cruise)).toBeLessThan(1e-6)
    if (k === 0) eye.copy(camera.position)
    else expect(camera.position.distanceTo(eye)).toBeLessThan(1e-6)
    s.ticks++
  }
})
