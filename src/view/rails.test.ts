import * as T from 'three'
import { expect, test } from 'vitest'
import { loadout } from '../sim/campaign'
import { spawn, weapons } from '../sim/encounter'
import { launch, neutral, STEP } from '../sim/flight'
import { sortie } from '../sim/mission'
import { orient, point, type Point } from '../sim/navigation'
import { bankSize, carriageTip, outlet } from '../sim/rails'
import { FlightRecorder } from '../sim/recorder'
import { attackPose } from './attack'
import { attitude } from './battle'
import { Pilot } from './pilot'

test('a tap launches on release and the recorded rail coasts back through the same partial stroke', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const log = new FlightRecorder(),
    positions = [m.railTravel]
  for (let i = 0; i < 44; i++) {
    log.step(s, { ...neutral, paint: i === 0 })
    positions.push(m.railTravel)
    if (i === 1) {
      expect(m.locks).toEqual([])
      expect(m.rounds).toHaveLength(1)
      expect(m.rounds[0]).toMatchObject({ kind: 'salvo', station: 0, age: STEP })
    }
  }
  expect(positions[1]).toBeGreaterThan(0)
  expect(positions[2]).toBeGreaterThan(positions[1])
  expect(positions[3]).toBe(1)
  expect(positions[18]).toBeGreaterThan(0)
  expect(positions[18]).toBeLessThan(1)
  expect(positions.at(-1)).toBe(0)
  const tape = log.open()!
  for (const t of [21, 2, 39, 6, 1, 34, 20, 0]) {
    const frame = tape.seek(t).mission!
    expect(frame.railTravel).toBe(positions[t])
    if (t === 2) expect(frame.rounds[0].trail).toHaveLength(1)
  }
})

test('the salvo leaves unique outlets and clears the pilot in a dive, an inverted roll and a palm strike', () => {
  const pilot = new Pilot()
  let spacing = Infinity,
    gap = Infinity,
    error = 0
  for (const rack of [1, 2, 3, 4, 5])
    for (const [speed, bank, roll, fire, reverse = 0] of [
      [0, 1, 0, false],
      [0, -1, 0.16, true],
      [46, -1, 0.24, true],
      [57, -1, 0.24, true],
      [137, 0.78, 0.314, true],
      [480, -0.85, 0.37, false],
      [0, 0.85, 0, false, 1],
      [21, -0.91, 0, false, 0.67],
      [42, 0.3, 0.16, true, 0.44],
    ] as const) {
      const s = launch(4000, { suit: loadout([1, 1, rack, 1, 1]) })
      const m = sortie(s, true)
      m.pod = undefined
      s.bank = bank
      s.vz = speed
      m.extension = +fire
      m.dodge = roll
      m.dodgeSide = 1
      m.reverseStroke = reverse
      if (reverse) m.jetTrim = point(0.2, -0.98, 0)
      m.railTravel = 1
      orient(m.axes, 0.53, 0.27, -0.31)
      const capacity = s.run.suit.capacity
      while (m.targets.length < capacity) spawn(m, 'drone', point(0, s.h, 170), 80)
      m.locks = m.targets
        .map((t) => t.id)
        .slice(0, capacity)
        .reverse()
      weapons(s, m, { fire })
      pilot.root.position.setScalar(0)
      attackPose(pilot, s, attitude(m.axes), 0)
      pilot.fitHelmet(s)
      pilot.root.updateMatrixWorld(true)
      const envelope: [T.Vector3, number][] = [
        [pilot.head.localToWorld(new T.Vector3(0, 0.005, 0)), 0.15],
        ...pilot.arms.map((arm): [T.Vector3, number] => [arm.getWorldPosition(new T.Vector3()), 0.118]),
        ...pilot.bones
          .slice(0, 2)
          .map((elbow): [T.Vector3, number] => [elbow.localToWorld(new T.Vector3(0, -0.302, 0)), 0.111]),
      ]
      const local = (p: Point) => new T.Vector3(p.x - s.x, p.h - s.h, s.z - p.z)
      const mouths: T.Vector3[] = []
      for (const b of m.rounds) {
        if (b.kind !== 'salvo') continue
        const index = b.station % 2
        const { x, z } = outlet(b.station >> 1, bankSize(capacity, index))
        const aperture = pilot.rails[index].pod.localToWorld(new T.Vector3(x, carriageTip, z))
        const from = local(b.trail[0])
        error = Math.max(error, from.distanceTo(aperture))
        for (const other of mouths) spacing = Math.min(spacing, from.distanceTo(other))
        mouths.push(from)
        const launch = new T.Line3(from, local(b))
        for (const [center, radius] of envelope) {
          const near = launch.closestPointToPoint(center, true, new T.Vector3())
          gap = Math.min(gap, near.distanceTo(center) - radius)
        }
      }
      expect(mouths).toHaveLength(capacity)
    }
  expect(error).toBeLessThan(0.0001)
  expect(spacing).toBeGreaterThan(0.021)
  expect(gap).toBeGreaterThan(0.03)
})

test('cassette upgrades share resident buffers and expose only their own ports', () => {
  const pilot = new Pilot()
  const base = pilot.rails[0].pod.geometry
  for (let capacity = 8; capacity <= 12; capacity++) {
    pilot.positionRails(1, 0, 2, 0, capacity)
    for (const [i, { pod }] of pilot.rails.entries()) {
      const g = pod.geometry
      expect(g.index).toBe(base.index)
      for (const name of Object.keys(base.attributes))
        expect(g.getAttribute(name)).toBe(base.getAttribute(name))
      const { start, count } = g.drawRange
      const p = g.getAttribute('position')
      const mouths = new Set<string>()
      for (let j = start; j < start + count; j++) {
        const k = g.index!.getX(j)
        if (Math.abs(p.getY(k) - carriageTip) < 1e-7)
          mouths.add([p.getX(k), p.getZ(k)].map((n) => n.toFixed(5)).join(','))
      }
      const cells = bankSize(capacity, i)
      expect(mouths.size).toBe(cells)
      for (let j = 0; j < cells; j++) {
        const { x, z } = outlet(j, cells)
        expect(mouths.has([x, z].map((n) => n.toFixed(5)).join(','))).toBe(true)
      }
    }
  }
})

test('the launch tubes stay open and the slide stays engaged as the two banks extend', () => {
  const pilot = new Pilot()
  const ray = new T.Raycaster()
  const up = new T.Vector3(0, 1, 0)
  const stowed = pilot.rails.map(({ pod }) => pod.getWorldPosition(new T.Vector3()))
  let overlap = Infinity,
    shift = 0,
    blocked = 0
  // Probe the bore from inside a full cassette through the fairing.
  for (const travel of [0.025, 0.1, 0.21, 0.39, 0.52, 0.6, 0.76, 0.864, 1, 0.7, 0.4, 0]) {
    pilot.positionRails(travel, 1, 1, 1, 12)
    pilot.root.updateMatrixWorld(true)
    for (const [i, { track, slider, pod, pivot, side }] of pilot.rails.entries()) {
      const jaw = pivot.parent!
      expect(jaw).toBe(pilot.parts[2].children[1 - i])
      if (!travel) {
        expect(track.visible || slider.visible).toBe(false)
        expect(pod.getWorldPosition(new T.Vector3()).distanceTo(stowed[i])).toBeLessThan(1e-6)
        continue
      }
      const base = track.getWorldPosition(new T.Vector3())
      const socket = jaw.localToWorld(new T.Vector3(0.064 * side, 0.257, -0.155))
      const joint = slider.getWorldPosition(new T.Vector3())
      const cheek = pod.localToWorld(new T.Vector3(-0.055 * side, -0.036, 0))
      shift = Math.max(shift, base.distanceTo(socket), joint.distanceTo(cheek))
      const axis = joint.sub(base).normalize()
      const top = track.localToWorld(new T.Vector3(0, track.geometry.boundingBox!.max.y, 0))
      const end = slider.localToWorld(new T.Vector3(0, slider.geometry.boundingBox!.min.y, 0))
      overlap = Math.min(overlap, top.sub(end).dot(axis))
      ray.ray.direction.copy(up).transformDirection(pod.matrixWorld)
      ray.far = 0.15
      for (let j = 0; j < 6; j++) {
        const { x, z } = outlet(j, 6)
        pod.localToWorld(ray.ray.origin.set(x, -0.076, z))
        blocked += ray.intersectObjects([jaw, track, slider], false).length
      }
    }
  }
  expect(shift).toBeLessThan(0.00001)
  expect(overlap).toBeGreaterThan(0.018)
  expect(blocked).toBe(0)
})

function lipTriangles(jaw: T.Mesh, side: number) {
  const { index, attributes } = jaw.geometry
  const result: T.Triangle[] = []
  for (let i = 0; i < (index?.count ?? attributes.position.count); i += 3) {
    const t = new T.Triangle().setFromAttributeAndIndices(
      attributes.position,
      index?.getX(i) ?? i,
      index?.getX(i + 1) ?? i + 1,
      index?.getX(i + 2) ?? i + 2,
    )
    if (Math.max(t.a.y, t.b.y, t.c.y) < 0.205 || Math.min(t.a.y, t.b.y, t.c.y) > 0.277) continue
    if (Math.max(t.a.x * side, t.b.x * side, t.c.x * side) < 0.156) continue
    result.push(t)
  }
  return result
}

test('the back plate clears the lower edge of both magazines at peak recoil', () => {
  const pilot = new Pilot()
  const ray = new T.Ray(new T.Vector3(), new T.Vector3(0, 0, -1))
  const hit = new T.Vector3()
  const lips = pilot.rails.map(({ pivot, side }) => lipTriangles(pivot.parent! as T.Mesh, side))
  const local = new T.Matrix4(),
    point = new T.Vector3()
  // At two thirds travel the yawing heel of the pod is still below
  // the fairing. Read the inner skin along a section through the heel.
  for (const travel of [0.645, 0.663, 0.684, 0.697, 0.705]) {
    pilot.positionRails(travel, 0, 0.016, 0, 12)
    pilot.root.updateMatrixWorld(true)
    for (const [j, { pod, pivot, side }] of pilot.rails.entries()) {
      const jaw = pivot.parent! as T.Mesh
      const g = pod.geometry
      local.copy(jaw.matrixWorld).invert().multiply(pod.matrixWorld)
      let samples = 0,
        gap = Infinity
      for (let i = 0; i < g.attributes.position.count; i++) {
        point.fromBufferAttribute(g.attributes.position, i).applyMatrix4(local)
        if (point.z > -0.175 || point.y > 0.277 || point.y < 0.205 || side * point.x < 0.156) continue
        ray.origin.set(point.x, point.y, -0.139)
        for (const { a, b, c } of lips[j]) {
          if (point.y < Math.min(a.y, b.y, c.y) || point.y > Math.max(a.y, b.y, c.y)) continue
          if (!ray.intersectTriangle(a, b, c, false, hit)) continue
          samples++
          gap = Math.min(gap, point.z - hit.z)
        }
      }
      expect(samples).toBeGreaterThan(0)
      expect(gap).toBeGreaterThan(0.002)
    }
  }
})
