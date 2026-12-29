import * as T from 'three'
import { expect, test } from 'vitest'
import { frame, orient, point, dot, delta } from '../sim/navigation'
import { separate, vent } from '../sim/gunship'
import { launch } from '../sim/flight'
import { sortie } from '../sim/mission'
import { breakup } from './breakup'
import { aircraft } from './fleet'
import { attitude } from './battle'
import { stage } from './stage'

test('the destroyed hull retains its flight axes and vents each cell once across a phase change', () => {
  const s = launch(4000),
    m = sortie(s, true)
  m.bearing = 1.18
  m.elapsed = 1.45
  const hull = { ...point(11, 53, 15), velocity: point(34, -1, 9) }
  const wreck = (m.wreck = separate(m, hull))
  m.elapsed = m.bearing = 0
  m.phase = 'return'
  hull.x += 400
  hull.velocity.x = 0
  expect(wreck.velocity.x).toBe(34)
  expect(wreck.at.x).toBe(11)
  vent(m, 0.04)
  expect(m.blasts).toHaveLength(0)
  vent(m, 0.01)
  expect(m.blasts).toHaveLength(1)
  const b = m.blasts[0]
  const d = delta(point(11 + 34 * 0.042, 53 - 0.042, 15 + 9 * 0.042), b)
  expect(dot(d, wreck.axes.right)).toBeCloseTo(-7, 8)
  expect(dot(d, wreck.axes.forward)).toBeCloseTo(-15, 8)
  expect(dot(d, wreck.axes.up)).toBeCloseTo(2, 8)
  expect(b.age).toBeCloseTo(0.008, 8)
  vent(m, 0.4)
  vent(m, 1)
  expect(m.blasts.map((b) => b.size)).toEqual([12, 16, 9, 8])
  vent(m, 5)
  expect(m.wreck).toBeUndefined()
  const hit = stage('breakup')!.s.mission!
  expect(hit.targets.some((t) => t.kind === 'core')).toBe(false)
  expect(hit.wreck?.velocity).toEqual(point(8, -3, 6))
  expect(hit.cues).toContain('rupture')
})

test('every intact triangle transfers once to a ballistic section and begins at aircraft velocity', () => {
  const ship = aircraft('core')
  const host = new T.Group()
  const update = breakup(host, ship)
  const hull = (ship.children[0] as T.Mesh).geometry
  const root = host.getObjectByName('fracture')!
  const chunks = root.getObjectByName('sections')!.children as T.Mesh[]
  const fragments = root.getObjectByName('shreds') as T.Mesh<T.InstancedBufferGeometry>
  expect(chunks).toHaveLength(6)
  const axes = frame()
  orient(axes, 2.3, -0.19, 0.22)
  const direction = attitude(axes)
  const at = new T.Vector3(-70, 18, 170)
  const impact = { at: point(), axes, velocity: point(-6, 4.1, 13.45), age: 0 }
  update(impact, at, direction)
  expect(root.visible).toBe(true)
  expect(fragments.visible).toBe(false)
  let indices = 0
  for (const p of chunks) {
    expect(p.geometry.getIndex()).toBe(hull.getIndex())
    expect(p.geometry.attributes.position).toBe(hull.attributes.position)
    expect(p.geometry.drawRange.start).toBe(indices)
    expect(p.geometry.drawRange.count % 3).toBe(0)
    expect(p.geometry.drawRange.count).toBeGreaterThan(100)
    indices += p.geometry.drawRange.count
    expect(p.position.length()).toBeLessThan(1e-9)
    expect(p.quaternion.w).toBeCloseTo(1)
  }
  expect(indices).toBe(hull.getIndex()!.count)
  impact.age = 1e-6
  update(impact, at, direction)
  for (const p of chunks) {
    const initial = p.position.clone().applyQuaternion(direction).divideScalar(impact.age)
    expect(initial.distanceTo(new T.Vector3(-6, 4.1, -13.45))).toBeLessThan(0.00001)
  }
  impact.age = 1.15
  update(impact, at, direction)
  expect(fragments.visible).toBe(true)
  const capacity = fragments.geometry.getAttribute('launch').count
  expect(fragments.geometry.instanceCount).toBe(capacity)
  expect(fragments.geometry.getAttribute('spin').count).toBe(capacity)
  expect(fragments.geometry.getAttribute('size').count).toBe(capacity)
  expect(fragments.geometry.attributes.normal.array.every(Number.isFinite)).toBe(true)
  const pose = chunks.map((p) => p.position.clone())
  expect(new Set(chunks.map((p) => p.quaternion.w))).toHaveLength(chunks.length)
  expect(pose[3].distanceTo(pose[5])).toBeGreaterThan(20)
  update()
  expect(root.visible).toBe(false)
  update(impact, at, direction)
  expect(chunks.map((p) => p.position)).toEqual(pose)
  update(impact, at, direction, [], 0.45)
  expect(fragments.geometry.instanceCount).toBe(Math.ceil(capacity * 0.45))
})

test('thermal rupture preserves the clear glass and dark intake ducts on each section', () => {
  const ship = aircraft('core')
  const host = new T.Group()
  breakup(host, ship)
  const start = (ship.children[0] as T.Mesh).geometry.getAttribute('state')
  const parts = host.getObjectByName('sections')!.children as T.Mesh[]
  const state = parts[0].geometry.getAttribute('state')
  let glass = 0,
    throat = 0,
    invalid = 0
  for (let i = 0; i < start.count; i++) {
    const gain = start.getX(i)
    if (gain < 0) glass++
    if (gain > 0 && gain < 0.15) throat++
    if (state.getX(i) !== gain || state.getY(i) >= 0 || start.getY(i) !== 0) invalid++
  }
  expect(glass).toBeGreaterThan(0)
  expect(throat).toBeGreaterThan(0)
  expect(invalid).toBe(0)
  for (const part of parts) expect(part.geometry.getAttribute('state')).toBe(state)
})
