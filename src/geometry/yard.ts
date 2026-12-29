import * as T from 'three'

// Hard-surface fabrication for the ship and aircraft. Each yard emits one
// indexed draw with vertex colours. Top and bottom waterlines may differ,
// so sloped hulls and bridge glazing don't need stacks of cuboids.
export type Plan = [x: number, z: number][]
export type Vec = [x: number, y: number, z: number]
const black = new T.Color()
const lead = new T.Color()
const a = new T.Vector3(),
  b = new T.Vector3(),
  c = new T.Vector3()
const normal = new T.Vector3()
export function outline(cx: number, cz: number, w: number, d: number, cut: number): Plan {
  const x = cx - w / 2,
    X = cx + w / 2,
    z = cz - d / 2,
    Z = cz + d / 2
  const r = Math.min(cut, w * 0.49, d * 0.49)
  if (!r)
    return [
      [x, z],
      [x, Z],
      [X, Z],
      [X, z],
    ]
  return [
    [x + r, z],
    [x, z + r],
    [x, Z - r],
    [x + r, Z],
    [X - r, Z],
    [X, Z - r],
    [X, z + r],
    [X - r, z],
  ]
}
export function circle(x: number, z: number, r: number, n = 20): Plan {
  return Array.from({ length: n }, (_, i) => [
    x + r * Math.sin((i * 2 * Math.PI) / n),
    z + r * Math.cos((i * 2 * Math.PI) / n),
  ])
}

// Long hulls emit several hundred thousand triples before the first
// draw. Keep construction in the same precision as the uploaded buffer.
class Triples {
  private values = new Float32Array(768)
  length = 0
  push(x: number, y: number, z: number) {
    if (this.length === this.values.length) {
      const next = new Float32Array(this.length * 2)
      next.set(this.values)
      this.values = next
    }
    this.values[this.length++] = x
    this.values[this.length++] = y
    this.values[this.length++] = z
  }
  attribute() {
    return new T.BufferAttribute(this.values.slice(0, this.length), 3)
  }
}

export class Yard {
  private position = new Triples()
  private normals = new Triples()
  private colors = new Triples()
  private index: number[] = []
  get indexCount() {
    return this.index.length
  }

  private vertex(v: Vec) {
    this.position.push(v[0], v[1], v[2])
    this.normals.push(normal.x, normal.y, normal.z)
    this.colors.push(black.r, black.g, black.b)
  }

  facet(color: number, p: Vec, q: Vec, r: Vec, s?: Vec) {
    const start = this.position.length / 3
    a.fromArray(p)
    b.fromArray(q).sub(a)
    c.fromArray(r).sub(a)
    normal.crossVectors(b, c)
    // Where a strip closes to a point one half of the quad disappears.
    // Use the surviving triangle for its normal as well as its indices.
    if (normal.lengthSq() < 1e-22) {
      if (s) this.facet(color, p, r, s)
      return
    }
    if (s && b.fromArray(s).sub(a).cross(c).lengthSq() < 1e-22) s = undefined
    normal.normalize()
    black.setHex(color)
    this.vertex(p)
    this.vertex(q)
    this.vertex(r)
    if (s) this.vertex(s)
    this.index.push(start, start + 1, start + 2)
    if (s) this.index.push(start, start + 2, start + 3)
  }
  section(color: number, low: number, high: number, lower: Plan, upper = lower, cap = true) {
    const at = (points: Plan, i: number, y: number): Vec => [points[i][0], y, points[i][1]]
    const n = lower.length
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.facet(color, at(lower, i, low), at(lower, j, low), at(upper, j, high), at(upper, i, high))
      if (cap && i > 0 && j > 0) {
        this.facet(color, at(upper, 0, high), at(upper, i, high), at(upper, j, high))
        this.facet(color, at(lower, 0, low), at(lower, j, low), at(lower, i, low))
      }
    }
  }
  slab(color: number, x: number, y: number, z: number, w: number, h: number, d: number, cut = 0) {
    this.section(color, y - h / 2, y + h / 2, outline(x, z, w, d, cut))
  }
  pipe(color: number, from: Vec, to: Vec, radius: number, n = 5) {
    const axis = new T.Vector3(...to).sub(new T.Vector3(...from)).normalize()
    const radial = new T.Vector3(0, 1, 0)
    if (Math.abs(axis.y) > 0.96) radial.set(0, 0, 1)
    radial.cross(axis).normalize()
    const other = new T.Vector3().crossVectors(axis, radial)
    const point = (p: Vec, angle: number): Vec => [
      p[0] + radius * (radial.x * Math.cos(angle) + other.x * Math.sin(angle)),
      p[1] + radius * (radial.y * Math.cos(angle) + other.y * Math.sin(angle)),
      p[2] + radius * (radial.z * Math.cos(angle) + other.z * Math.sin(angle)),
    ]
    let lo = point(from, 0),
      hi = point(to, 0)
    for (let i = 1; i <= n; i++) {
      const t = (i * 2 * Math.PI) / n,
        nextLo = point(from, t),
        nextHi = point(to, t)
      this.facet(color, lo, nextLo, nextHi, hi)
      lo = nextLo
      hi = nextHi
    }
  }
  // Use one material for polished glazing and shadowed ducts. A negative
  // gain marks a pane, with its magnitude retaining the lighting scale.
  readonly exposure: [number, number, number][] = []
  finish(gain: number, coat: () => void) {
    const start = this.position.length / 3
    coat()
    this.exposure.push([start, this.position.length / 3, gain])
  }

  // Fair a two-dimensional lattice of measured stations. Adjacent plates
  // share lighting normals, including across a change of paint.
  skin(rows: Vec[][], colors: number[], loop = false) {
    const last = rows[0].length - 1
    const emit = (j: number) => {
      const row = rows[j]
      const start = this.position.length / 3
      for (let i = 0; i <= last; i++) {
        const before = loop && i === 0 ? last - 1 : Math.max(0, i - 1)
        const after = loop && i === last ? 1 : Math.min(last, i + 1)
        a.fromArray(row[after]).sub(b.fromArray(row[before]))
        c.fromArray(rows[Math.min(rows.length - 1, j + 1)][i]).sub(b.fromArray(rows[Math.max(0, j - 1)][i]))
        normal.crossVectors(a, c).normalize()
        this.position.push(...row[i])
        this.normals.push(normal.x, normal.y, normal.z)
        this.colors.push(black.r, black.g, black.b)
      }
      return start
    }
    // Share a station across adjacent strips unless the paint changes.
    let top = 0
    for (let j = 0; j < rows.length - 1; j++) {
      if (!j || colors[j] !== colors[j - 1]) {
        black.setHex(colors[j])
        top = emit(j)
      }
      const bottom = emit(j + 1)
      for (let i = 1; i <= last; i++) {
        const a = top + i,
          b = bottom + i
        this.index.push(a - 1, a, b - 1, b - 1, a, b)
      }
      top = bottom
    }
  }
  // A closed ring at each fuselage station. Shared vertices interpolate
  // the curved normal field all the way around the seam.
  loft(
    color: number,
    x: number,
    rows: [z: number, width: number, top: number, base: number][],
    n = 20,
    power = 1,
  ) {
    const start = this.position.length / 3
    const curve = (v: number, p: number) => (p === 1 ? v : Math.sign(v) * Math.pow(Math.abs(v), p))
    black.setHex(color)
    for (let j = 0; j < rows.length; j++) {
      const [z, w, top, base] = rows[j]
      const prev = rows[Math.max(j - 1, 0)],
        next = rows[Math.min(rows.length - 1, j + 1)]
      const ry = 0.5 * (top - base)
      for (let i = 0; i < n; i++) {
        const angle = (i * 2 * Math.PI) / n
        const cos = Math.cos(angle),
          sin = Math.sin(angle)
        const u = curve(cos, power),
          v = curve(sin, power)
        // The gradient of the superellipse gives the true transverse
        // normal, including through the near-flat shoulder of a chine.
        const nx = ry * curve(cos, 2 - power),
          ny = w * curve(sin, 2 - power)
        this.position.push(x + w * u, 0.5 * (top + base) + v * ry, z)
        const dz = next[0] - prev[0]
        const dx = u * (next[1] - prev[1])
        const dy = 0.5 * ((1 + v) * (next[2] - prev[2]) + (1 - v) * (next[3] - prev[3]))
        normal.set(nx * dz, ny * dz, -ny * dy - nx * dx).normalize()
        this.normals.push(normal.x, normal.y, normal.z)
        this.colors.push(black.r, black.g, black.b)
        const k = start + j * n + i,
          q = start + j * n + ((i + 1) % n)
        if (j) this.index.push(k - n, q - n, k, k, q - n, q)
        if (i >= 1 && i < n - 1) {
          if (!j) this.index.push(start, q, k)
          if (j === rows.length - 1) this.index.push(start + j * n, k, q)
        }
      }
    }
  }
  // A turned shell has a smooth normal around its circumference and
  // hard breaks at the lip, throat and nozzle. A partial turn forms
  // a removable access panel or a torn segment of engine cowling.
  // Each station finishes the strip from the previous one. An optional
  // fourth value shades the near edge for a continuous radial gradient.
  turn(
    x: number,
    h: number,
    profile: [radius: number, z: number, color: number, fromColor?: number][],
    segments = 36,
    from = 0,
    to = Math.PI * 2,
  ) {
    for (let j = 1; j < profile.length; j++) {
      const [a, b] = profile[j - 1],
        [r, z, color, fromColor] = profile[j]
      black.setHex(color)
      const start = fromColor === undefined ? black : lead.setHex(fromColor)
      const dz = z - b,
        dr = r - a
      const k = 1 / (Math.hypot(dz, dr) || 1)
      for (let i = 0; i <= segments; i++) {
        const angle = from + ((to - from) * i) / segments
        const u = Math.cos(angle),
          v = Math.sin(angle)
        const n = this.position.length / 3
        this.position.push(x + a * u, h + a * v, b)
        this.position.push(x + r * u, h + r * v, z)
        this.normals.push(u * dz * k, v * dz * k, -dr * k)
        this.normals.push(u * dz * k, v * dz * k, -dr * k)
        this.colors.push(start.r, start.g, start.b)
        this.colors.push(black.r, black.g, black.b)
        if (!i) continue
        if (a) this.index.push(n - 2, n, n - 1)
        if (r) this.index.push(n - 1, n, n + 1)
      }
    }
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', this.position.attribute())
    g.setAttribute('normal', this.normals.attribute())
    g.setAttribute('color', this.colors.attribute())
    g.setIndex(this.index)
    return g
  }
  flush(parent: T.Object3D, material: T.Material) {
    const mesh = new T.Mesh(this.geometry(), material)
    parent.add(mesh)
    return mesh
  }
}
