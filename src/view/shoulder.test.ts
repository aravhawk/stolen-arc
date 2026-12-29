import * as T from 'three'
import { expect, test } from 'vitest'
import { theatres } from '../sim/campaign'
import { launch, neutral, PROBE, releaseZ, STEP } from '../sim/flight'
import { command, solution } from '../sim/guidance'
import { missionTick } from '../sim/mission'
import { docking } from './docking'
import { filings } from './filings'
import { Pilot } from './pilot'
import { Finish } from './suit/finish'
import { shoulderEye } from './suit/shoulder'

test('each shoulder rides its outside jaw, takes a third line, and sparks once at the matching socket', () => {
  const scene = new T.Scene(),
    pilot = new Pilot()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  const cable = scene.getObjectByName('Capture lines') as T.Mesh
  const emitters = new T.Scene(),
    field = filings(emitters)
  const sparks = (emitters.children[0] as T.Mesh<T.InstancedBufferGeometry>).geometry
  const v = new T.Vector3()
  for (const i of [0, 1]) {
    const s = launch(4000),
      part = pilot.parts[i],
      pad = pilot.shoulders[i],
      arm = pilot.arms[i]
    for (const p of s.parts) p.locked = p.id !== i
    const p = s.parts[i]
    Object.assign(p, { x: 0, z: 0, h: s.h - PROBE })
    rig.reset()
    field.reset()
    const struck: number[] = []
    function draw() {
      pilot.pose(0.25, -0.36, 0.13, 0, s.ticks * STEP)
      rig.draw(s, false, (id) => {
        struck.push(id)
        field.seat(part, s, id, 1, arm)
      })
    }
    draw()
    expect(pad.parent).toBe(part.children[1 - i])
    expect(pad.visible).toBe(true)
    p.locked = true
    p.coupling = { at: 0, duration: 36 * STEP, x: 0, y: -PROBE, z: 0, closing: 10 }
    s.ticks = 21
    draw()
    expect(pad.parent).toBe(arm)
    expect(pad.position.length()).toBeGreaterThan(0.3)
    const endpoint = pad.localToWorld(shoulderEye(i, new T.Vector3()))
    function nearest(target: T.Vector3) {
      let nearest = Infinity
      for (let j = 0; j < cable.geometry.drawRange.count; j++) {
        v.fromBufferAttribute(cable.geometry.attributes.position, cable.geometry.index!.getX(j))
        nearest = Math.min(nearest, v.distanceTo(target))
      }
      return nearest
    }
    expect(cable.visible).toBe(true)
    expect(nearest(endpoint)).toBeLessThan(0.014)
    expect(nearest(arm.localToWorld(shoulderEye(i, new T.Vector3())))).toBeLessThan(0.014)
    expect(struck).toHaveLength(0)
    s.ticks = 36
    draw()
    draw()
    expect(struck).toEqual([i])
    expect(pad.visible).toBe(false)
    expect(cable.visible).toBe(false)
    expect(pad.position.lengthSq()).toBe(0)
    expect(pad.quaternion.w).toBe(1)
    const collet = arm.localToWorld(shoulderEye(i, new T.Vector3()))
    let pins = 0
    for (let j = 0; j < sparks.instanceCount; j++)
      if (v.fromBufferAttribute(sparks.attributes.seat, j).distanceTo(collet) < 1e-5) pins++
    expect(pins).toBe(24)
    expect(sparks.instanceCount).toBe(74)
    p.locked = false
    p.coupling = undefined
    rig.reset()
    draw()
    expect(pad.parent).toBe(part.children[1 - i])
  }
})

test('wrist lines clear the hand, take the shoulder load and rewind onto the same sockets', () => {
  const scene = new T.Scene(),
    pilot = new Pilot()
  scene.add(pilot.root)
  const rig = docking(scene, pilot)
  const line = scene.getObjectByName('Capture lines') as T.Mesh<T.BufferGeometry>
  const { index, attributes } = line.geometry
  const edge = new T.Line3(),
    closest = new T.Vector3()
  for (const id of [0, 1]) {
    rig.reset()
    const s = launch(4000)
    s.pose = 0.27
    s.bank = id ? -0.46 : 0.46
    const at = 307
    for (const p of s.parts) p.locked = true
    function pose(tick: number) {
      s.ticks = at + tick
      pilot.pose(s.pose, s.bank, 0, 0, s.ticks * STEP)
      pilot.trim(s, s.ticks * STEP)
      pilot.root.updateMatrixWorld()
    }
    // Intercept beyond the fingertips. A straight pull between the
    // pickup eyes would drive the inside cable through the fingers.
    pose(0)
    const elbow = pilot.bones[id]
    const { x, y, z } = elbow.localToWorld(new T.Vector3(id ? -0.6 : 0.6, -PROBE, 0.76)).setLength(PROBE)
    s.parts[id].coupling = { at, duration: 36 * STEP, x, y, z, closing: 10 }
    function draw(tick: number) {
      pose(tick)
      rig.draw(s, false, () => {})
      return line.geometry.drawRange.count
    }
    const pair = draw(0)
    expect(pair).toBeGreaterThan(0)
    const palm = elbow.localToWorld(new T.Vector3(0, -0.354, 0))
    let gap = Infinity
    for (let k = 0; k < pair; k++) {
      edge.start.fromBufferAttribute(attributes.position, index!.getX(k))
      edge.end.fromBufferAttribute(attributes.position, index!.getX(k % 3 === 2 ? k - 2 : k + 1))
      edge.closestPointToPoint(palm, true, closest)
      gap = Math.min(gap, palm.distanceTo(closest))
    }
    expect(gap).toBeGreaterThan(0.06)
    const frame = (tick: number) => {
      const count = draw(tick)
      let end = 0
      for (let k = 0; k < count; k++) end = Math.max(end, index!.getX(k) + 1)
      return attributes.position.array.slice(0, end * 3)
    }
    const wrist = frame(14)
    expect(line.geometry.drawRange.count).toBe(pair)
    const shoulder = frame(21)
    expect(line.geometry.drawRange.count).toBe(1.5 * pair)
    expect(draw(36)).toBe(0)
    expect(frame(21)).toEqual(shoulder)
    expect(frame(14)).toEqual(wrist)
  }
})

test('inboard and overhead catches take the plates around both forearms and below the seal', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    rig = docking(scene, pilot)
  scene.add(pilot.root)
  const local = new T.Matrix4(),
    v = new T.Vector3()
  let gap = Infinity
  function clear(mesh: T.Mesh, joint: T.Group, low: number, high: number, radius: number) {
    local.copy(joint.matrixWorld).invert().multiply(mesh.matrixWorld)
    const vertices = mesh.geometry.attributes.position
    const { start, count } = mesh.geometry.drawRange
    const indices = mesh.geometry.index!
    for (let j = start; j < start + count; j++) {
      v.fromBufferAttribute(vertices, indices.getX(j)).applyMatrix4(local)
      v.y -= T.MathUtils.clamp(v.y, low, high)
      gap = Math.min(gap, v.length() - radius)
    }
  }
  // Alternate formation, initial tumble and control sampling interval.
  for (const [seed, theatre, formation, lag] of [
    [0, 1, 4, 9],
    [19933319, 2, 4, 55],
    [139533233, 3, 1, 60],
  ] as const) {
    const s = launch(theatres[theatre].altitude, { theatre, formation, seed }, releaseZ)
    rig.reset()
    let controls = neutral
    const checked = [0, 0]
    while (s.status === 'fall' && s.ticks < 4200) {
      if (s.ticks % lag === 0) {
        const aim = solution(s)
        controls = aim ? { ...neutral, ...command(s, aim) } : neutral
      }
      missionTick(s, controls)
      s.events.length = 0
      let complete = true
      for (const i of [0, 1]) {
        const c = s.parts[i].coupling
        if (c && (s.ticks - c.at) * STEP > c.duration) continue
        complete = false
        if (!c) continue
        const t = s.ticks * STEP
        pilot.pose(s.pose, s.bank, s.yaw, 0, t)
        pilot.trim(s, t)
        rig.kick(s)
        rig.draw(s, false, () => {})
        pilot.root.updateMatrixWorld(true)
        const pad = pilot.shoulders[i]
        clear(pad, pilot.head, 0.002, 0.06, 0.123)
        for (let j = 0; j < 2; j++) clear(pad, pilot.bones[j], -0.265, 0, 0.067)
        checked[i]++
      }
      if (complete) break
    }
    expect(Math.min(...checked)).toBeGreaterThan(30)
  }
  expect(gap).toBeGreaterThan(0.01)
})

test('both shoulder caps cover their graphite lining all the way across the crown', () => {
  const pilot = new Pilot()
  pilot.root.updateMatrixWorld(true)
  for (const i of [0, 1]) {
    const arm = pilot.arms[i].getObjectByName('upper arm') as T.Mesh
    const side = i ? -1 : 1
    const down = new T.Vector3(0, -1, 0).transformDirection(arm.matrixWorld)
    for (const dx of [-0.008, -0.002, 0, 0.002, 0.008]) {
      const origin = arm.localToWorld(new T.Vector3(side * (-0.016 + dx), 0.25, -0.012))
      const hits = new T.Raycaster(origin, down, 0, 0.155).intersectObject(arm)
      expect(hits.map((h) => arm.geometry.attributes.coating.getX(h.face!.a))).toEqual([
        Finish.Paint,
        Finish.Graphite,
      ])
      expect(hits[1].distance - hits[0].distance).toBeCloseTo(0.0065, 3)
      for (const hit of hits) expect(hit.face!.normal.y).toBeGreaterThan(0.99)
    }
  }
})

test('each shoulder keeps its own grain field through transfer, leaving the hull stencil intact', () => {
  const pilot = new Pilot()
  const sheets = new Set<number>()
  for (let i = 0; i < 2; i++) {
    const arm = pilot.arms[i].getObjectByName('upper arm') as T.Mesh
    const codes = new Set<number>()
    const g = arm.geometry
    const coat = g.attributes.coating
    for (let j = 0; j < coat.count; j++) codes.add(coat.getW(j))
    expect(codes.delete(0)).toBe(true)
    expect(codes.size).toBe(1)
    const [sheet] = codes
    expect(sheet).toBeLessThan(-1)
    sheets.add(sheet)
    pilot.seatShoulder(i, false)
    expect(arm.geometry.attributes.coating).toBe(coat)
    expect(pilot.shoulders[i].geometry.attributes.coating).toBe(coat)
  }
  expect(sheets.size).toBe(2)
})

test('the sealed sleeve skips both fittings using the same buffers as the moving sections', () => {
  const pilot = new Pilot()
  const v = new T.Vector3()
  for (const i of [0, 1]) {
    const mesh = pilot.arms[i].getObjectByName('upper arm') as T.Mesh
    const sealed = mesh.geometry,
      plate = pilot.shoulders[i].geometry
    pilot.seatShoulder(i, false)
    const open = mesh.geometry
    const boundary = plate.drawRange.start
    expect(open.drawRange.count).toBe(boundary)
    expect(sealed.drawRange.start).toBeGreaterThan(0)
    expect(sealed.drawRange.start + sealed.drawRange.count).toBeGreaterThan(boundary)
    expect(sealed.drawRange.start + sealed.drawRange.count).toBeLessThan(plate.index!.count)
    for (const part of [open, plate]) {
      expect(part.index).toBe(sealed.index)
      expect(part.attributes.position).toBe(sealed.attributes.position)
      const { start, count } = part.drawRange
      const bounds = new T.Box3()
      for (let j = start; j < start + count; j++)
        bounds.expandByPoint(v.fromBufferAttribute(part.attributes.position, part.index!.getX(j)))
      expect(bounds).toEqual(part.boundingBox)
    }
    pilot.seatShoulder(i, true)
    expect(mesh.geometry).toBe(sealed)
  }
})
