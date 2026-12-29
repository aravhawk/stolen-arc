import * as T from 'three'
import type { Finish } from './finish'

// All measurements are metres. The two coordinates of a patch run left to
// right and bottom to top. Its third parameter offsets the physical skin.
export type Skin = (u: number, v: number, lift: number) => T.Vector3
type Curve = number | ((t: number) => number)
export type Station = [height: number, radius: number, depth: number, sweep?: number, shift?: number]
export const pi = Math.PI
export const sides = [-1, 1]
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
const sample = (curve: Curve, t: number) => (typeof curve === 'number' ? curve : curve(t))

// Rigid, non-interleaved skin. The culling sphere is centred on the same
// box the docking camera needs. Retain both while the vertices are hot.
export function fitSkin(g: T.BufferGeometry, xyz = g.attributes.position.array) {
  const box = (g.boundingBox = new T.Box3().setFromArray(xyz))
  const center = box.getCenter(new T.Vector3())
  let max = 0
  for (let i = 0; i < xyz.length; i += 3) {
    const x = xyz[i] - center.x,
      y = xyz[i + 1] - center.y,
      z = xyz[i + 2] - center.z
    max = Math.max(max, x * x + y * y + z * z)
  }
  g.boundingSphere = new T.Sphere(center, Math.sqrt(max))
}

// Monotone Hermite splines preserve the exact crown, waist and joint radii.
// Interpolating a sequence of ellipses linearly leaves visible horizontal bands.
function rail(rows: Station[], axis: 1 | 2 | 3 | 4) {
  const values = rows.map((row) => row[axis] ?? 0)
  const slope = values.slice(1).map((v, i) => (v - values[i]) / (rows[i + 1][0] - rows[i][0]))
  const d = values.map((_, i) => {
    const a = slope[i - 1],
      b = slope[i]
    if (i === 0) return b
    if (i === slope.length) return a
    return a * b > 0 ? (2 * a * b) / (a + b) : 0
  })
  return (i: number, t: number, span: number) =>
    mix(values[i], values[i + 1], t * t * (3 - 2 * t)) + span * t * (1 - t) * (d[i] * (1 - t) - d[i + 1] * t)
}

// Wrap an angular coordinate (radians from the breastbone) around a shaped
// cross section. Higher powers flatten the frontal plane of a hard shell.
export function hull(rows: Station[], power = 2, warp?: (p: T.Vector3, a: number, y: number) => void): Skin {
  const w = rail(rows, 1),
    depth = rail(rows, 2),
    sweep = rail(rows, 3),
    shift = rail(rows, 4)
  return (a, y, lift) => {
    let i = 0
    while (i < rows.length - 2 && rows[i + 1][0] < y) i++
    const span = rows[i + 1][0] - rows[i][0]
    const t = Math.max(0, Math.min(1, (y - rows[i][0]) / span))
    const x = Math.sin(a),
      z = Math.cos(a)
    const k = power === 2 ? 1 : (Math.abs(x) ** power + Math.abs(z) ** power) ** (-1 / power)
    const p = new T.Vector3(
      shift(i, t, span) + x * k * (w(i, t, span) + lift),
      y,
      sweep(i, t, span) + z * k * (depth(i, t, span) + lift),
    )
    warp?.(p, a, y)
    return p
  }
}

// A round-ended shell. Radii near its apex vary with the square root of
// the remaining height. Keep unit slope at the transition so the original
// lower stations and their mating faces can be used without any remapping.
export function cappedHull(
  rows: Station[],
  shoulder: number,
  power: number,
  warp?: Parameters<typeof hull>[2],
): Skin {
  const rise = rows[rows.length - 1][0] - shoulder
  const station = (y: number) =>
    y <= shoulder ? y : shoulder + 2 * rise * (1 - Math.sqrt(Math.max(0, 1 - (y - shoulder) / rise)))
  const contour = hull(
    rows.map(([y, w, d, z, x]) => [station(y), w, d, z, x]),
    power,
    warp,
  )
  return (a, y, h) => {
    if (y <= shoulder) return contour(a, y, h)
    // Turn the wall thickness upward with the shell so nested coats
    // have the correct separation even on the axis.
    const t = Math.min(1, (y - shoulder) / rise)
    const p = contour(a, station(y), h * Math.sqrt(1 - t * t))
    p.y = y + h * t * t
    return p
  }
}

// Spend the final few bands on the short turn through the crown.
export const rounded =
  (skin: Skin): Skin =>
  (u, v, h) =>
    skin(u, v + v * v * (1 - v), h)

export function cut(skin: Skin, left: Curve, right: Curve, low: Curve, high: Curve): Skin {
  return (u, v, h) =>
    skin(mix(sample(left, v), sample(right, v), u), mix(sample(low, u), sample(high, u), v), h)
}
export function offset(skin: Skin, height: number | ((u: number, v: number) => number)): Skin {
  return (u, v, h) => skin(u, v, h + (typeof height === 'number' ? height : height(u, v)))
}
export function mirror(skin: Skin, side: number): Skin {
  return (u, v, h) => {
    const p = skin(u, v, h)
    p.x *= side
    return p
  }
}
export function frame(center: T.Vector3, normal: T.Vector3) {
  const z = normal.clone().normalize()
  const x = new T.Vector3(0, 1, 0)
  if (Math.abs(z.y) > 0.98) x.set(0, 0, -1)
  x.cross(z).normalize()
  const y = new T.Vector3().crossVectors(z, x)
  return (a: number, b: number, h: number) =>
    center.clone().addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, h)
}

// Seat a fastener on the outward normal of a curved or mirrored panel.
export function tangentFrame(s: Skin, u: number, v: number, h: number) {
  const p = s(u, v, h)
  const n = s(u + 0.001, v, h)
    .sub(p)
    .cross(s(u, v + 0.001, h).sub(p))
  if (n.dot(s(u, v, h + 0.001).sub(p)) < 0) n.negate()
  return frame(p, n)
}

function grid(n: number | number[], skin: Skin, lift: number, bevel: number, vertical = false) {
  if (typeof n !== 'number') return n
  if (!bevel) return Array.from({ length: n + 1 }, (_, i) => i / n)
  let length = 0
  let prev = skin(vertical ? 0.5 : 0, vertical ? 0 : 0.5, lift)
  for (let i = 1; i <= 6; i++) {
    const p = skin(vertical ? 0.5 : i / 6, vertical ? i / 6 : 0.5, lift)
    length += p.distanceTo(prev)
    prev = p
  }
  const inset = Math.min(0.28, bevel / Math.max(length, 0.0001))
  return [
    0,
    inset * 0.22,
    ...Array.from({ length: n + 1 }, (_, i) => mix(inset, 1 - inset, i / n)),
    1 - inset * 0.22,
    1,
  ]
}

// Count each patch before tessellation so its vertices go straight into
// the final GPU buffers. No growing number arrays or flattening pass.
class SurfaceBuffers {
  readonly xyz: T.BufferAttribute
  readonly normals: Float32Array
  readonly data: T.BufferAttribute
  readonly uv: T.BufferAttribute
  readonly index: Uint16Array | Uint32Array
  vertex = 0
  private cursor = 0
  constructor(vertices: number, indices: number) {
    this.xyz = new T.BufferAttribute(new Float32Array(vertices * 3), 3)
    this.normals = new Float32Array(vertices * 3)
    // Four signed bytes hold the finish, two percentage masks and
    // the stencil or sheet code. Decode the masks before interpolation.
    this.data = new T.BufferAttribute(new Int8Array(vertices * 4), 4)
    this.uv = new T.BufferAttribute(new Float32Array(vertices * 2), 2)
    this.index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices)
  }
  point(p: T.Vector3, finish: Finish, u: number, v: number, edge: number, label: number) {
    const i = this.vertex++
    this.xyz.setXYZ(i, p.x, p.y, p.z)
    this.data.setXYZW(i, finish, edge === 0 ? 32 : edge === 1 ? 83 : 100, edge === 1 ? 100 : 0, label)
    this.uv.setXY(i, u, v)
  }
  triangle(a: number, b: number, c: number) {
    this.index[this.cursor++] = a
    this.index[this.cursor++] = b
    this.index[this.cursor++] = c
    // Accumulate area-weighted surface normals while the three vertices
    // are still hot. The bevels share vertices across adjacent faces.
    const p = this.xyz.array
    const i = a * 3,
      j = b * 3,
      k = c * 3
    const ax = p[i] - p[j],
      ay = p[i + 1] - p[j + 1],
      az = p[i + 2] - p[j + 2]
    const cx = p[k] - p[j],
      cy = p[k + 1] - p[j + 1],
      cz = p[k + 2] - p[j + 2]
    const nx = cy * az - cz * ay,
      ny = cz * ax - cx * az,
      nz = cx * ay - cy * ax
    for (let n = this.cursor - 3; n < this.cursor; n++) {
      const offset = this.index[n] * 3
      this.normals[offset] += nx
      this.normals[offset + 1] += ny
      this.normals[offset + 2] += nz
    }
  }
}

type PatchGrid = (
  start: number,
  width: number,
  height: number,
  flip: boolean,
  closed: boolean,
  bevel: boolean,
) => void

export class Panels {
  // Nonnegative coating.w values index a stencil. On unmarked panels,
  // store a negative sheet number to shift grain and beads together.
  constructor(private readonly sheet = 0) {}

  private vertices = 0
  private indices = 0
  get end() {
    return { vertices: this.vertices, indices: this.indices }
  }
  private patches: ((target: SurfaceBuffers, sample?: PatchGrid) => void)[] = []

  // A physical return and machined chamfer at the perimeter catch highlights
  // even in profile. The two outside rings also carry the cavity and wear mask.
  panel(
    skin: Skin,
    finish: Finish,
    lift: number,
    cols: number | number[] = 12,
    rows: number | number[] = 8,
    bevel = 0.002,
    closed: boolean | 'pole' = false,
    label = -1 - this.sheet,
  ) {
    const pole = closed === 'pole'
    const us = grid(cols, skin, lift, closed ? 0 : bevel)
    const vs = grid(rows, skin, lift, bevel, true)
    // A formed dome has a bevel at the mouth only. End its last
    // uniform band in a fan sharing one vertex and one normal.
    const height = vs.length - (pole ? (bevel ? 2 : 1) : 0)
    const width = us.length
    this.vertices += width * height + Number(pole)
    this.indices += (width - 1) * ((height - 1) * 6 + (pole ? 3 : 0))
    const mid = skin(0.51, 0.51, lift)
    const normal = skin(0.52, 0.51, lift)
      .sub(mid)
      .cross(skin(0.51, 0.52, lift).sub(mid))
    const flip = normal.dot(skin(0.51, 0.51, lift + 0.001).sub(mid)) < 0
    // Mirror the shell, never the lettering printed on it.
    const usInk = flip && label >= 0 ? us.map((u) => 1 - u) : us
    this.patches.push((buffer, sample) => {
      const start = buffer.vertex
      sample?.(start, width, height, flip, !!closed, bevel > 0)
      for (let j = 0; j < height; j++)
        for (let i = 0; i < width; i++) {
          const edge = bevel
            ? Math.min(closed ? 4 : Math.min(i, width - 1 - i), j, pole ? 4 : height - 1 - j)
            : 4
          const h = lift - bevel * (edge === 0 ? 1.5 : edge === 1 ? 0.26 : 0)
          const p = skin(us[i], vs[j], h)
          buffer.point(p, finish, usInk[i], vs[j], edge, label)
          if (!i || !j) continue
          const d = start + j * width + i,
            a = d - width - 1,
            b = a + 1,
            c = d - 1
          if (flip) {
            buffer.triangle(a, c, b)
            buffer.triangle(c, d, b)
          } else {
            buffer.triangle(a, b, c)
            buffer.triangle(b, d, c)
          }
        }
      if (pole) {
        const tip = buffer.vertex
        buffer.point(skin(0.5, 1, lift), finish, 0.5, 1, 4, label)
        for (let k = tip - width; k < tip - 1; k++) {
          if (flip) buffer.triangle(k, tip, k + 1)
          else buffer.triangle(k, k + 1, tip)
        }
      }
    })
  }

  sleeve(skin: Skin, finish: Finish, low: Curve, high: Curve, lift = 0, cols = 36, rows = 10, bevel = 0.001) {
    this.panel(cut(skin, -pi, pi, low, high), finish, lift, cols, rows, bevel, true)
  }

  // Moving surfaces expose their backs and edges. Form a continuous
  // metal return from each chamfer to the inner skin.
  foil(
    skin: Skin,
    paint: Finish,
    metal: Finish,
    top: number,
    bottom: number,
    cols: number,
    rows: number,
    radius = 0.002,
  ) {
    // Both faces and the returns share every edge sample. A uniformly
    // spaced return cuts across the chamfer on a curved shell.
    const bevel = Math.min(radius, (top - bottom) * 0.5)
    const us = grid(cols, skin, top, bevel)
    const vs = grid(rows, skin, top, bevel, true)
    this.panel(skin, paint, top, us, vs, bevel)
    this.panel((u, v, h) => skin(u, v, bottom - h), metal, 0, us, vs, 0)
    for (const edge of [0, 1]) {
      const rim = (h: number) => (edge === 1 ? edge + h : -h)
      const lift = (v: number) => mix(bottom, top - 1.5 * bevel, v)
      this.panel((u, v, h) => skin(rim(h), u, lift(v)), metal, 0, vs, 1, 0)
      this.panel((u, v, h) => skin(u, rim(h), lift(v)), metal, 0, us, 1, 0)
    }
  }

  // A turned cap ends on a single centre vertex. A quad grid pinched to
  // zero radius leaves one zero-area triangle per sector and a zero normal.
  cap(rim: (u: number) => T.Vector3, center: T.Vector3, normal: T.Vector3, finish: Finish, sectors: number) {
    this.vertices += sectors + 2
    this.indices += sectors * 3
    const reverse =
      rim(0)
        .sub(center)
        .cross(rim(1 / sectors).sub(center))
        .dot(normal) < 0
    this.patches.push((buffer) => {
      const start = buffer.vertex
      buffer.point(center, finish, 0.5, 0.5, 4, -1 - this.sheet)
      for (let i = 0; i <= sectors; i++) {
        const u = i / sectors
        const p = rim(u)
        buffer.point(p, finish, u, 0, 4, -1 - this.sheet)
        if (!i) continue
        const a = start + i
        if (reverse) buffer.triangle(start, a + 1, a)
        else buffer.triangle(start, a, a + 1)
      }
    })
  }

  // Turned hardware can have any number of concentric shoulders. Profiles
  // progress from the outer diameter into the socket.
  socket(
    plane: Skin,
    rings: [radius: number, height: number, finish: Finish][],
    segments = 24,
    start = 0,
    end = 2 * pi,
  ) {
    for (let i = 1; i < rings.length; i++) {
      const [r0, h0] = rings[i - 1],
        [r1, h1, mat] = rings[i]
      const skin: Skin = (u, v, h) => {
        const a = mix(start, end, u)
        const r = mix(r0, r1, v) + (h1 - h0) * h
        return plane(Math.cos(a) * r, Math.sin(a) * r, mix(h0, h1, v) + (r0 - r1) * h)
      }
      if (r1 === 0) {
        const center = plane(0, 0, h1)
        this.cap((u) => skin(u, 0, 0), center, plane(0, 0, h1 + 1).sub(center), mat, segments)
      } else this.panel(skin, mat, 0, segments, 1, 0)
    }
  }
  rivet(s: Skin, u: number, v: number, h: number, r: number, rim: Finish, dark: Finish) {
    const plane = tangentFrame(s, u, v, h)
    this.socket(
      plane,
      [
        [r, -0.0002, dark],
        [r * 0.9, 0.0006, dark],
        [r * 0.56, 0.0008, rim],
        [0, 0.0009, dark],
      ],
      8,
    )
  }
  mesh(sample?: PatchGrid) {
    const buffer = new SurfaceBuffers(this.vertices, this.indices)
    for (const patch of this.patches) patch(buffer, sample)
    const g = new T.BufferGeometry()
    g.setAttribute('position', buffer.xyz)
    g.setAttribute('coating', buffer.data)
    g.setAttribute('uv', buffer.uv)
    g.setIndex(new T.BufferAttribute(buffer.index, 1))
    g.setAttribute('normal', new T.BufferAttribute(buffer.normals, 3))
    g.normalizeNormals()
    fitSkin(g)
    return g
  }
}

// A moving section and its parent share one immutable GPU allocation.
// Use only the vertices of this section to frame it while detached.
export function section(mesh: T.BufferGeometry, start: Panels['end'], end: Panels['end']) {
  const g = new T.BufferGeometry()
  for (const [name, attr] of Object.entries(mesh.attributes)) g.setAttribute(name, attr)
  g.setIndex(mesh.index)
  g.setDrawRange(start.indices, end.indices - start.indices)
  fitSkin(g, g.attributes.position.array.subarray(start.vertices * 3, end.vertices * 3))
  return g
}

// The two legs use the same tooling. Reflect the finished surfaces
// instead of sampling the splines twice. Leave joint space right handed
// so capture eyes, flap hinges and the ankle pivot keep their coordinates.
export function opposite(skins: T.BufferGeometry[]) {
  const positions = skins[0].getAttribute('position').clone()
  const normals = skins[0].getAttribute('normal').clone()
  for (const a of [positions, normals]) for (let i = 0; i < a.array.length; i += 3) a.array[i] = -a.array[i]
  const faces = new Map<T.BufferAttribute, T.BufferAttribute>()
  return skins.map((source) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', positions)
    g.setAttribute('normal', normals)
    g.setAttribute('uv', source.getAttribute('uv'))
    g.setAttribute('coating', source.getAttribute('coating'))
    const index = source.index!
    let reflected = faces.get(index)
    if (!reflected) {
      reflected = index.clone()
      const a = reflected.array
      for (let i = 0; i < a.length; i += 3) {
        const b = a[i + 1]
        a[i + 1] = a[i + 2]
        a[i + 2] = b
      }
      faces.set(index, reflected)
    }
    g.setIndex(reflected)
    g.setDrawRange(source.drawRange.start, source.drawRange.count)
    const box = source.boundingBox!.clone()
    const x = box.min.x
    box.min.x = -box.max.x
    box.max.x = -x
    g.boundingBox = box
    g.boundingSphere = source.boundingSphere!.clone()
    if (g.boundingSphere.center.x) g.boundingSphere.center.x *= -1
    return g
  })
}
