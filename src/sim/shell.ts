import { Triangle, Vector3, type BufferGeometry } from 'three'
import { structure } from '../geometry/aircraft'
import { point, type Point } from './navigation'
import { penetration } from './visibility'

export const suitRadius = 0.53
const radius2 = suitRadius * suitRadius

// The draw indices follow the aircraft's skin. Group adjacent triangles
// at two scales, without reordering the draw or keeping a second mesh.
const stride = 12 * 3
const cellsPerPage = 16
type Index = { pages: Float32Array; cells: Float32Array; low: Vector3; high: Vector3; radius: number }
const clusters = new WeakMap<BufferGeometry, Index>()
function bounds(g: BufferGeometry) {
  const cached = clusters.get(g)
  if (cached) return cached
  const indices = g.index!.array,
    vertices = g.attributes.position.array
  const low = new Vector3(Infinity, Infinity, Infinity),
    high = new Vector3(-Infinity, -Infinity, -Infinity)
  let radius = 0
  const cells = new Float32Array(6 * Math.ceil(indices.length / stride))
  for (let i = 0, k = 0; i < indices.length; i += stride, k += 6) {
    let x = Infinity,
      y = Infinity,
      z = Infinity,
      X = -Infinity,
      Y = -Infinity,
      Z = -Infinity
    const end = Math.min(indices.length, i + stride)
    for (let j = i; j < end; j++) {
      const at = 3 * indices[j]
      radius = Math.max(radius, vertices[at] ** 2 + vertices[at + 1] ** 2)
      x = Math.min(x, vertices[at])
      X = Math.max(X, vertices[at])
      y = Math.min(y, vertices[at + 1])
      Y = Math.max(Y, vertices[at + 1])
      z = Math.min(z, vertices[at + 2])
      Z = Math.max(Z, vertices[at + 2])
    }
    low.x = Math.min(low.x, x)
    low.y = Math.min(low.y, y)
    low.z = Math.min(low.z, z)
    high.x = Math.max(high.x, X)
    high.y = Math.max(high.y, Y)
    high.z = Math.max(high.z, Z)
    cells[k] = x
    cells[k + 1] = y
    cells[k + 2] = z
    cells[k + 3] = X
    cells[k + 4] = Y
    cells[k + 5] = Z
  }
  const pages = new Float32Array(6 * Math.ceil(cells.length / (6 * cellsPerPage)))
  for (let i = 0; i < pages.length; i += 6) {
    const start = i * cellsPerPage
    const end = Math.min(start + 6 * cellsPerPage, cells.length)
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity,
        max = -Infinity
      for (let j = start + axis; j < end; j += 6) {
        min = Math.min(min, cells[j])
        max = Math.max(max, cells[j + 3])
      }
      pages[i + axis] = min
      pages[i + axis + 3] = max
    }
  }
  const index = { pages, cells, low, high, radius: Math.sqrt(radius) }
  clusters.set(g, index)
  return index
}

// One synchronous sweep at a time. Return a copy of the contact
// normal so a test against a second hardpoint cannot move it.
const fanEnd = new Vector3(),
  start = new Vector3(),
  travel = new Vector3(),
  normal = new Vector3()
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3()
const e = new Vector3(),
  f = new Vector3(),
  w = new Vector3(),
  n = new Vector3()
let first = 1,
  length2 = 0

// A triangle dilated by the suit envelope has two offset faces,
// cylindrical edges and spherical corners. Intersect the whole segment
// with each patch. A hit on a leading edge need never cross a face.
function edge(p: Vector3, q: Vector3) {
  w.subVectors(start, p)
  const proj = -w.dot(travel),
    separation = w.lengthSq() - radius2
  const at = penetration(length2, proj, separation, 0)
  if (at < first) {
    first = at
    normal.copy(w).addScaledVector(travel, at)
  }
  e.subVectors(q, p)
  const size = e.lengthSq()
  if (!size) return
  const tilt = travel.dot(e),
    along = w.dot(e)
  const t = penetration(
    length2 - (tilt * tilt) / size,
    proj + (tilt * along) / size,
    separation - (along * along) / size,
    0,
  )
  if (t >= first) return
  const u = (along + tilt * t) / size
  if (u <= 0 || u >= 1) return
  first = t
  normal.copy(w).addScaledVector(travel, t).addScaledVector(e, -u)
}
function face() {
  n.crossVectors(e.subVectors(b, a), f.subVectors(c, a)).normalize()
  const h = n.dot(w.subVectors(start, a)),
    v = n.dot(travel)
  const limit = h + v * first
  if ((h > suitRadius && limit > suitRadius) || (h < -suitRadius && limit < -suitRadius)) return
  if (h * v < 0) {
    const t = Math.max(0, (Math.abs(h) - suitRadius) / Math.abs(v))
    if (t >= first) return
    if (Triangle.containsPoint(w.copy(start).addScaledVector(travel, t), a, b, c)) {
      first = t
      normal.copy(n).multiplyScalar(Math.sign(h))
      return
    }
  }
  edge(a, b)
  edge(b, c)
  edge(c, a)
}
// Shorten the swept volume after each new closest contact. A high-speed
// pass can otherwise walk every blade and fitting behind the first hit.
const sweepLow = new Vector3(),
  sweepHigh = new Vector3()
function boundSweep() {
  sweepHigh.copy(start).addScaledVector(travel, first)
  sweepLow.copy(start).min(sweepHigh).addScalar(-suitRadius)
  sweepHigh.max(start).addScalar(suitRadius)
}
function beyond(u: number, v: number, w: number, low: number, high: number) {
  return (u < low && v < low && w < low) || (u > high && v > high && w > high)
}
function separated(data: Float32Array, k: number) {
  return (
    data[k + 5] < sweepLow.z ||
    data[k + 2] > sweepHigh.z ||
    data[k] > sweepHigh.x ||
    data[k + 3] < sweepLow.x ||
    data[k + 1] > sweepHigh.y ||
    data[k + 4] < sweepLow.y
  )
}

function sweep(mesh: BufferGeometry) {
  const { pages, cells, low, high } = bounds(mesh)
  const indices = mesh.index!.array,
    p = mesh.attributes.position.array
  boundSweep()
  if (
    low.x > sweepHigh.x ||
    low.y > sweepHigh.y ||
    low.z > sweepHigh.z ||
    high.x < sweepLow.x ||
    high.y < sweepLow.y ||
    high.z < sweepLow.z
  )
    return
  for (let page = 0; page < pages.length; page += 6) {
    if (separated(pages, page)) continue
    const last = Math.min((page + 6) * cellsPerPage, cells.length)
    for (let k = page * cellsPerPage; k < last; k += 6) {
      if (separated(cells, k)) continue
      const begin = k * (stride / 6)
      const end = Math.min(begin + stride, indices.length)
      for (let j = begin; j < end; j += 3) {
        a.fromArray(p, indices[j] * 3)
        b.fromArray(p, indices[j + 1] * 3)
        c.fromArray(p, indices[j + 2] * 3)
        if (
          beyond(a.z, b.z, c.z, sweepLow.z, sweepHigh.z) ||
          beyond(a.x, b.x, c.x, sweepLow.x, sweepHigh.x) ||
          beyond(a.y, b.y, c.y, sweepLow.y, sweepHigh.y)
        )
          continue
        const previous = first
        face()
        if (first < previous) boundSweep()
      }
    }
  }
}

// Build the small spatial index during startup with the aircraft,
// well before the first supersonic approach.
export function prepareAirframes() {
  for (const kind of ['core', 'turbine', 'turret'] as const) {
    const { body, lamps, rotor } = structure(kind)
    bounds(body)
    bounds(lamps)
    if (rotor) bounds(rotor)
  }
}

function result() {
  if (first >= 1) return
  normal.normalize()
  return { time: first, normal: point(normal.x, normal.y, normal.z), closing: -travel.dot(normal) }
}

// Compare stationary nacelle and rotating compressor in their own
// frames. Keep each arc short through the throat, where a blade can
// strike even a hovering pilot. Closing travel includes blade speed.
function blades(rotor: BufferGeometry, from: Point, to: Point, angle: number, turn: number, limit: number) {
  const { low, high, radius } = bounds(rotor)
  if (Math.max(from.z, to.z) < low.z - suitRadius || Math.min(from.z, to.z) > high.z + suitRadius) return
  const dx = to.x - from.x,
    dy = to.h - from.h,
    dz = to.z - from.z
  const near = Math.max(0, Math.min(limit, -(from.x * dx + from.h * dy) / (dx * dx + dy * dy || 1)))
  if ((from.x + dx * near) ** 2 + (from.h + dy * near) ** 2 > (radius + suitRadius) ** 2) return
  const steps = Math.max(1, Math.ceil(Math.abs(turn) * 64))
  const end = fanEnd
  function inFan(out: Vector3, t: number) {
    const theta = angle + turn * t,
      c = Math.cos(theta),
      s = Math.sin(theta)
    const x = from.x + dx * t,
      y = from.h + dy * t
    out.set(x * c + y * s, y * c - x * s, from.z + dz * t)
  }
  inFan(start, 0)
  for (let i = 0; i < steps * limit; i++) {
    inFan(end, (i + 1) / steps)
    travel.subVectors(end, start)
    length2 = travel.lengthSq()
    first = Math.min(1, steps * limit - i)
    const before = first
    if (length2) sweep(rotor)
    if (first < before) {
      const time = (i + first) / steps
      const theta = angle + turn * time,
        c = Math.cos(theta),
        s = Math.sin(theta)
      normal.normalize()
      return {
        time,
        normal: point(normal.x * c - normal.y * s, normal.y * c + normal.x * s, normal.z),
        closing: -travel.dot(normal) * steps,
      }
    }
    start.copy(end)
  }
}

export function prepareSurface(meshes: BufferGeometry[]) {
  for (const g of meshes) bounds(g)
}

function beginSweep(from: Point, to: Point) {
  start.set(from.x, from.h, from.z)
  travel.set(to.x - from.x, to.h - from.h, to.z - from.z)
  length2 = travel.lengthSq()
  first = 1
}
export function surfaceContact(from: Point, to: Point, meshes: BufferGeometry[]) {
  beginSweep(from, to)
  if (length2) for (const mesh of meshes) sweep(mesh)
  return result()
}

export function contact(kind: 'core' | 'turbine' | 'turret', from: Point, to: Point, angle = 0, turn = 0) {
  const g = structure(kind)
  beginSweep(from, to)
  if (length2) {
    sweep(g.body)
    sweep(g.lamps)
  }
  const stationary = result()
  if (!g.rotor) return stationary
  return blades(g.rotor, from, to, angle, turn, first) ?? stationary
}
