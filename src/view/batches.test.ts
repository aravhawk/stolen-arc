import * as T from 'three'
import { expect, test } from 'vitest'
import { coloredBatch } from './batches'
import { vaporBatch } from './vapor'

test('combat batches submit only live transforms and colors after a culled frame or an empty one', () => {
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 2400)
  const show = coloredBatch(mesh)
  show(2300)
  show(3)
  expect(mesh.visible).toBe(true)
  expect(mesh.count).toBe(3)
  const matrix = mesh.instanceMatrix
  const color = mesh.instanceColor!
  expect(matrix.updateRanges).toEqual([{ start: 0, count: 48 }])
  expect(color.updateRanges).toEqual([{ start: 0, count: 9 }])
  const saved = [matrix.version, color.version]
  show(0)
  expect(mesh.visible).toBe(false)
  expect(mesh.count).toBe(0)
  expect([matrix.version, color.version]).toEqual(saved)
  show(2400)
  expect(matrix.updateRanges).toEqual([{ start: 0, count: 38400 }])
  expect(color.updateRanges).toEqual([{ start: 0, count: 7200 }])
})

test('the trail stream resets both halves of the instance after a single-frame burst', () => {
  const scene = new T.Scene()
  const stream = vaporBatch(scene, new T.Texture(), 8)
  const { geometry } = scene.children[0] as T.Mesh<T.InstancedBufferGeometry>
  for (let i = 0; i < 11; i++) stream.segment(new T.Vector3(), new T.Vector3(1, 2, 3), 1, 1)
  stream.flush()
  expect(geometry.instanceCount).toBe(8)
  stream.flush()
  expect(geometry.instanceCount).toBe(0)
  stream.add(2, 4, 6, 1, 0.5)
  stream.flush()
  expect(geometry.instanceCount).toBe(1)
  for (const name of ['centerSize', 'trail']) {
    const attr = geometry.getAttribute(name) as T.InstancedBufferAttribute
    expect(attr.updateRanges).toEqual([{ start: 0, count: 4 }])
  }
  expect(Array.from(geometry.attributes.trail.array.slice(0, 4))).toEqual([0, 0, 0, 0.5])
})
