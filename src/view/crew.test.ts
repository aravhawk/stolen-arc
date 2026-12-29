import * as T from 'three'
import { expect, test } from 'vitest'
import { crewMember, poseCrew } from './crew'
import { resolveCrew } from './rescueRange'

function skins(root: T.Group) {
  const skins: T.BufferGeometry[] = []
  root.children[0].traverse((child) => {
    if (child instanceof T.Mesh) skins.push(child.geometry)
  })
  return skins
}

test('distant flight gear sheds subpixel faces without changing the upload or another crew member', () => {
  const a = crewMember(),
    b = crewMember()
  const near = skins(a)
  const triangles = (surfaces: T.BufferGeometry[]) => surfaces.reduce((n, g) => n + g.drawRange.count / 3, 0)
  b.position.set(0, 0, 90)
  resolveCrew(b, 662)
  const far = skins(b)
  expect(triangles(far)).toBeLessThan(triangles(near) * 0.2)
  for (const [i, patch] of far.entries()) {
    const close = near[i]
    expect(patch.index).toBe(close.index)
    expect(patch.attributes.position).toBe(close.attributes.position)
    expect(patch.drawRange.start).toBe(close.drawRange.count)
    expect(patch.drawRange.start + patch.drawRange.count).toBe(close.index!.count)
    expect(patch.drawRange.count).toBeGreaterThan(0)
  }
  // The same range is a close pass through a longer lens.
  resolveCrew(b, 1324)
  for (const [i, patch] of skins(b).entries()) expect(patch).toBe(near[i])
  resolveCrew(b, 662)
  b.position.z = 18
  resolveCrew(b, 662)
  for (const [i, patch] of skins(b).entries()) expect(patch).toBe(near[i])
  for (const [i, patch] of skins(a).entries()) expect(patch).toBe(near[i])
})

test('both oxygen line fittings remain seated as the helmet scans and the chute opens', () => {
  const crew = crewMember()
  const body = crew.children[0],
    head = body.children[0],
    hose = body.children[5]
  const regulator = new T.Vector3(0, -0.067, 0.177).addScaledVector(
    new T.Vector3(0, -0.44, 1).normalize(),
    0.024,
  )
  crew.position.set(1.4, 9.2, 7.8)
  crew.rotation.y = 1.2
  for (let i = 0; i < 70; i++) {
    poseCrew(crew, i * 0.053, (i - 6) / 120)
    const inlet = body.localToWorld(new T.Vector3(-0.039, 0.014, 0.204))
    const valve = head.localToWorld(regulator.clone())
    expect(hose.getWorldPosition(new T.Vector3()).distanceTo(inlet)).toBeLessThan(1e-6)
    expect(hose.localToWorld(new T.Vector3(0, 0.314, 0)).distanceTo(valve)).toBeLessThan(1e-6)
    expect(hose.scale.y).toBeGreaterThan(0.79)
    expect(hose.scale.y).toBeLessThan(1.12)
  }
})

test('each suspension line meets its own sewn tab on the lower skin throughout opening', () => {
  const crew = crewMember()
  const [wing, lines] = crew.children[1].children as [T.Mesh, T.InstancedMesh]
  const { position, uv } = wing.geometry.attributes
  const tabs = new Map<number, T.Vector3>()
  // Locate the reinforcement stitch in the rendered cloth independently
  // of the line solver. Signed U addresses the underside by cell.
  for (let i = 0; i < uv.count; i++) {
    const cell = -uv.getX(i) - 1
    if (cell < 0 || Math.abs(cell - Math.round(cell)) > 1e-5) continue
    const row = [0.08, 0.58, 0.93].findIndex((v) => Math.abs(v - uv.getY(i)) < 1e-5)
    if (row < 0) continue
    const key = 3 * Math.round(cell) + row
    const point = new T.Vector3().fromBufferAttribute(position, i)
    if (tabs.has(key)) expect(point.distanceTo(tabs.get(key)!)).toBeLessThan(1e-6)
    tabs.set(key, point)
  }
  expect(tabs.size).toBe(30)
  expect(lines.count).toBe(4 + tabs.size)
  const transform = new T.Matrix4()
  for (const overhead of [0, 1]) {
    for (const age of [0.14, 0.31, 0.67, 1.05, 1.42]) {
      poseCrew(crew, 2 + age, age, { hand: 1, sleeve: 1, overhead })
      for (const [number, tab] of tabs) {
        lines.getMatrixAt(4 + number, transform)
        const end = new T.Vector3(0, 0.5, 0).applyMatrix4(transform)
        expect(end.distanceTo(tab.clone().applyMatrix4(wing.matrix))).toBeLessThan(1e-6)
      }
    }
  }
})
