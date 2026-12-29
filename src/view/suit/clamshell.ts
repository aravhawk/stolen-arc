import * as T from 'three'
import { Finish } from './finish'
import { fitSkin, type Panels } from './surface'

// Clip in the joint's centre plane. A crossed edge produces exactly one
// new vertex, shared by both halves and all triangles incident on the edge.
// Cutting on triangle centroids leaves a sawtooth edge along the glazing.
export function clamshell(g: T.BufferGeometry, axis: 0 | 2 = 0, split = 0, start?: Panels['end']) {
  const index = g.getIndex()!
  const position = g.attributes.position
  split = Math.fround(split)
  const distance = (i: number) => position.getComponent(i, axis) - split
  const vertices = position.count
  const data = Object.entries(g.attributes).map(([name, source]) => ({
    name,
    source: source as T.BufferAttribute,
    extra: [] as number[],
  }))
  const stream = (id: string) => data.find((s) => s.name === id)!
  const coordinates = stream('position'),
    normals = stream('normal'),
    finish = stream('coating'),
    uv = stream('uv')
  function value(s: typeof coordinates, i: number, k: number) {
    return i < vertices ? s.source.getComponent(i, k) : s.extra[(i - vertices) * s.source.itemSize + k]
  }
  const edges = new Map<number, number>()
  const halves = [[], []] as number[][]
  const unit = new T.Vector3()
  function pointOnSeam(a: number, b: number) {
    const key = Math.min(a, b) * vertices + Math.max(a, b)
    const cached = edges.get(key)
    if (cached !== undefined) return cached
    const v = vertices + coordinates.extra.length / 3
    const x = distance(a),
      t = x / (x - distance(b))
    for (const s of data) {
      for (let j = 0; j < s.source.itemSize; j++) {
        const u = s.source.getComponent(a, j),
          w = s.source.getComponent(b, j)
        const lerp = u + (w - u) * t
        // Round a mask cut by the seam to its nearest percentage.
        // Truncating on byte conversion makes both lips too dark.
        s.extra.push(s === coordinates && j === axis ? split : s === finish ? Math.round(lerp) : lerp)
      }
    }
    // Interpolation across a fillet shortens its shading normal.
    const offset = normals.extra.length - 3
    unit.fromArray(normals.extra, offset).normalize().toArray(normals.extra, offset)
    edges.set(key, v)
    return v
  }
  // Close the cut through the physical thickness of the shell with a
  // nitrided return lip. Both bearings stay flush when the latch closes.
  function lip(side: number, a: number, b: number) {
    const start = vertices + coordinates.extra.length / 3
    const slot = value(finish, a, 0)
    if (slot === Finish.Ink || slot === Finish.Optic || slot === Finish.White) return
    const depth = slot === Finish.Rubber ? 0.005 : 0.0022
    for (const i of [a, b]) {
      const lateral = axis === 0 ? 2 : 0
      const y = value(coordinates, i, 1),
        z = value(coordinates, i, lateral)
      const ry = value(normals, i, 1),
        rz = value(normals, i, lateral)
      const n = side ? -1 : 1
      if (axis === 0) {
        coordinates.extra.push(split, y, z, split, y - ry * depth, z - rz * depth)
        normals.extra.push(n, 0, 0, n, 0, 0)
      } else {
        coordinates.extra.push(z, y, split, z - rz * depth, y - ry * depth, split)
        normals.extra.push(0, 0, n, 0, 0, n)
      }
      finish.extra.push(Finish.Steel, 78, 7, -1, Finish.Graphite, 38, 0, -1)
      uv.extra.push(0, 0, 0, 1)
    }
    const k = start
    halves[side].push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  // Register the two lips to ten microns. Slicing just a few microns
  // inside a rounded corner otherwise produces needle-like triangles.
  for (let i = start?.vertices ?? 0; i < vertices; i++)
    if (Math.abs(distance(i)) < 0.00001) position.setComponent(i, axis, split)
  const tri = [0, 0, 0],
    clipped: number[] = []
  for (let i = start?.indices ?? 0; i < index.count; i += 3) {
    tri[0] = index.getX(i)
    tri[1] = index.getX(i + 1)
    tri[2] = index.getX(i + 2)
    const x = distance(tri[0]),
      y = distance(tri[1]),
      z = distance(tri[2])
    if (Math.max(x, y, z) < 0 || Math.min(x, y, z) > 0) {
      halves[+(x > 0)].push(tri[0], tri[1], tri[2])
      continue
    }
    for (let side = 0; side < 2; side++) {
      clipped.length = 0
      for (let j = 0; j < 3; j++) {
        const a = tri[j],
          b = tri[(j + 1) % 3]
        const u = distance(a),
          v = distance(b)
        if (side ? u >= 0 : u <= 0) clipped.push(a)
        if (u * v < 0) clipped.push(pointOnSeam(a, b))
      }
      if (clipped.length < 3) continue
      for (let j = 2; j < clipped.length; j++) halves[side].push(clipped[0], clipped[j - 1], clipped[j])
      for (let j = 0; j < clipped.length; j++) {
        const a = clipped[j],
          b = clipped[(j + 1) % clipped.length]
        if (value(coordinates, a, axis) === split && value(coordinates, b, axis) === split) lip(side, a, b)
      }
    }
  }
  const pair = halves.map((indices) => new T.BufferGeometry().setIndex(indices))
  for (const { name, source, extra } of data) {
    const ArrayType = source.array instanceof Int8Array ? Int8Array : Float32Array
    const a = new ArrayType(source.array.length + extra.length)
    a.set(source.array)
    a.set(extra, source.array.length)
    const attr = new T.BufferAttribute(a, source.itemSize)
    for (const p of pair) p.setAttribute(name, attr)
  }
  // The two jaws index a shared position stream, including the new lip.
  // Measure it once, before the latch is visible in the flight camera.
  fitSkin(pair[0])
  pair[1].boundingBox = pair[0].boundingBox
  pair[1].boundingSphere = pair[0].boundingSphere
  return pair
}
