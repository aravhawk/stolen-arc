import * as T from 'three'
import { expect, test } from 'vitest'
import { leaders } from './leaders'

test('a loaded line rounds the guide, keeps both ferrules and retracts without a stale draw', () => {
  const scene = new T.Scene()
  const spool = leaders(scene, 2)
  const mesh = scene.getObjectByName('Capture lines') as T.Mesh<T.BufferGeometry>
  const g = mesh.geometry
  const { position, normal, uv } = g.attributes
  const path = Array.from({ length: 17 }, (_, i) => new T.Vector3(Math.min(0, i - 8), Math.max(0, i - 8), 0))
  spool.curved(path)
  spool.flush()
  const perLine = g.drawRange.count
  const pair = Math.max(...g.index!.array.subarray(0, perLine)) + 1
  const point = new T.Vector3(),
    axis = new T.Vector3()
  let diagonal = 0
  for (let i = 0; i < pair; i += 2) {
    point.fromBufferAttribute(position, i)
    axis.fromBufferAttribute(normal, i)
    expect(axis.length()).toBeCloseTo(1, 6)
    expect(uv.getX(i)).toBe(-uv.getX(i + 1))
    if (i === 0 || i === pair - 2) {
      expect(point).toEqual(i === 0 ? path[0] : path[16])
      expect(uv.getY(i)).toBe(1)
    }
    if (axis.x > 0.1 && axis.y > 0.1) {
      expect(point.x).toBeLessThan(0)
      expect(point.y).toBeGreaterThan(0)
      expect(point.length()).toBeLessThan(0.37)
      expect(uv.getX(i + 1)).toBeCloseTo(0.002, 6)
      diagonal++
    }
  }
  expect(diagonal).toBeGreaterThanOrEqual(4)
  spool.curved(path)
  spool.draw(path[0], path[16])
  spool.flush()
  expect(g.drawRange.count).toBe(2 * perLine)
  spool.draw(path[1], path[1])
  spool.flush()
  expect(mesh.visible).toBe(false)
  expect(g.drawRange.count).toBe(0)
  expect((position as T.BufferAttribute).updateRanges).toEqual([])
})
