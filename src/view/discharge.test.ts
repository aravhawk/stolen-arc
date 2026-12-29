import * as T from 'three'
import { expect, test } from 'vitest'
import { electricalFlash } from '../sim/hazards'
import { stage } from './stage'
import { discharge } from './discharge'
import { distantStrike } from './lightning'

test('the strike stays connected with sub-3 cm sampling at close range in a single bounded draw', () => {
  const group = new T.Group()
  discharge(group)
  const { geometry } = group.children[0] as T.Mesh<T.InstancedBufferGeometry>
  const source = geometry.getAttribute('source')
  const sink = geometry.getAttribute('sink')
  const points = new Set(['0,0,0'])
  const a = new T.Vector3()
  const b = new T.Vector3()
  let longest = 0
  for (let i = 0; i < source.count; i++) {
    a.fromBufferAttribute(source, i)
    b.fromBufferAttribute(sink, i)
    // The generator visits each junction before any of its daughters.
    if (!points.has(a.toArray().join())) throw new Error(`Detached channel at span ${i}`)
    points.add(b.toArray().join())
    if (Math.min(a.length(), b.length()) < 6) longest = Math.max(longest, a.distanceTo(b))
  }
  expect(points.size).toBe(1 + source.count)
  const subdivisions = geometry.index!.count / 6
  // Nominal spacing along the chord before displacing the midpoints.
  expect(longest).toBeGreaterThan(0)
  expect(longest / subdivisions).toBeLessThan(0.03)
  expect(geometry.instanceCount * subdivisions * 2).toBeLessThan(80000)
})

test('the leader and return stroke hit the same column and release the entire effect after the flash', () => {
  const { s } = stage('lightning')!
  const m = s.mission!
  const h = m.hazards[0]
  const at = new T.Vector3(h.x - s.x, h.h - s.h, s.z - h.z)
  const group = new T.Group()
  const update = discharge(group)
  const mesh = group.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  const source = mesh.geometry.getAttribute('source')
  const sink = mesh.geometry.getAttribute('sink')
  expect(source.count).toBe(sink.count)
  expect(source.count).toBe(mesh.geometry.instanceCount)
  let roots = 0
  const branches = new Set<number>()
  for (let i = 0; i < source.count; i++) {
    if (Math.hypot(source.getX(i), source.getY(i), source.getZ(i)) === 0) roots++
    branches.add(source.getW(i))
    expect(sink.getW(i)).toBeGreaterThan(0)
  }
  expect(roots).toBe(2)
  expect(branches).toEqual(new Set([0, 1, 2]))
  const level = mesh.material.uniforms.power.value
  h.age = h.impact - 0.19
  update(at, h)
  expect(mesh.visible).toBe(true)
  const previous = mesh.quaternion.toArray()
  expect(electricalFlash(m)).toBe(0)
  const leader = level.y
  h.age = h.impact
  update(at, h)
  expect(level.y).toBeGreaterThan(leader * 6)
  expect(level.y).toBeCloseTo(electricalFlash(m) * 1.97)
  const low = h.impact + 0.089
  h.age = low
  update(at, h)
  const between = level.y
  h.age = h.impact + 0.143
  update(at, h)
  expect(level.y).toBeGreaterThan(between)
  expect(mesh.quaternion.toArray()).toEqual(previous)
  expect(mesh.position).toEqual(at)
  h.age = h.impact + 0.48
  update(at, h)
  expect(mesh.visible).toBe(false)
  update()
  expect(mesh.visible).toBe(false)
})

test('the cloud flash stays fixed between strokes and advances to a new position on the next beat', () => {
  const strike = (time: number) => distantStrike(time, 0, new T.Vector4())
  const start = strike(6.001),
    after = strike(6.217)
  expect(start.toArray().slice(0, 3)).toEqual(after.toArray().slice(0, 3))
  expect(start.w).toBeGreaterThan(0.98)
  expect(after.w).toBeGreaterThan(strike(6.124).w)
  expect(strike(7).w).toBeLessThan(0.001)
  const next = strike(13.901)
  expect(next.x).not.toBe(start.x)
  expect(next.z).not.toBe(start.z)
  expect(next.y).not.toBe(start.y)
})
