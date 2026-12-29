import * as T from 'three'
import { expect, test } from 'vitest'
import { aboard, rigPlan } from '../sim/footprint'
import { oceanRig } from './oceanRig'
import { deckSignals } from './signals'

test('the flare, cranes and safety net leave the full octagonal approach unobstructed', () => {
  const site = new T.Group()
  const update = oceanRig(site, deckSignals(false), new T.DataTexture())
  update(5, 0, 0)
  const point = new T.Vector3(),
    placement = new T.Matrix4()
  const corners = new Set<string>()
  let violations = 0,
    reflectedCrown = false,
    submerged = false
  site.traverseVisible((node) => {
    if (!(node instanceof T.Mesh) || node.material.transparent) return
    const reflected = node.layers.isEnabled(2)
    const vertices = node.geometry.attributes.position
    const count = node instanceof T.InstancedMesh ? node.count : 1
    for (let i = 0; i < count; i++) {
      if (node instanceof T.InstancedMesh) node.getMatrixAt(i, placement)
      else placement.identity()
      for (let j = 0; j < vertices.count; j++) {
        const { x, y, z } = point.fromBufferAttribute(vertices, j).applyMatrix4(placement)
        if (!Number.isFinite(x + y + z) || (y > -0.03 && aboard({ x, aft: z }, 2))) violations++
        if (Math.abs(y + 0.041) < 0.0001) corners.add([x, z].join())
        if (y > 60 && reflected) reflectedCrown = true
        if (y < -48 && !reflected) submerged = true
      }
    }
  })
  expect(violations).toBe(0)
  expect(corners).toEqual(new Set(rigPlan.map((corner) => corner.join())))
  expect(reflectedCrown).toBe(true)
  expect(submerged).toBe(true)
})

test('the rig sheds subpixel tubes in the dive and reconstructs a replay seek without new draws', () => {
  const site = new T.Group()
  const update = oceanRig(site, deckSignals(false), new T.DataTexture())
  function frame(time: number, height: number) {
    update(time, height, 0)
    let draws = 0,
      triangles = 0
    const pose: number[] = []
    site.traverseVisible((node) => {
      if (!(node instanceof T.Mesh)) return
      draws++
      const geometry: T.BufferGeometry = node.geometry
      const instances =
        node instanceof T.InstancedMesh
          ? node.count
          : geometry instanceof T.InstancedBufferGeometry
            ? geometry.instanceCount
            : 1
      triangles += (geometry.index!.count * instances) / 3
      if (node instanceof T.InstancedMesh && node.instanceMatrix.usage === T.DynamicDrawUsage)
        pose.push(...node.instanceMatrix.array)
    })
    return { triangles, draws, pose }
  }
  const close = frame(8, 3),
    approach = frame(6, 240),
    distant = frame(0, 2200)
  expect(close.draws).toBeLessThanOrEqual(10)
  expect(close.triangles).toBeLessThan(80000)
  expect(distant.triangles).toBeLessThan(approach.triangles)
  expect(approach.triangles).toBeLessThan(close.triangles)
  expect(close.pose).not.toEqual(approach.pose)
  expect(frame(8, 3)).toEqual(close)
})
