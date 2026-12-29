import * as T from 'three'
import { sequence } from '../sim/campaign'
import { sites } from '../sim/sites'
import { Yard, outline, type Vec } from './yard'
import { locationModel } from './sites'

// Hold the cables to the sloping deck at each hanger station. The centre
// span clears the channel, then both ramps meet the cross streets at grade.
function crossing(yard: Yard, lights: Yard, start: number, end: number, grade: number, z: number) {
  const deck = (t: number) => grade + 23 * Math.sin(Math.PI * t)
  const x = (t: number) => start + (end - start) * t
  const steel = 0x82919a
  const ashen = 0x495257
  for (const t of [0.24, 0.76]) {
    const at = x(t)
    for (const side of [-1, 1]) {
      const p = z + 9 * side
      yard.section(ashen, grade - 15, grade + 5, outline(at, p, 14, 11, 3))
      yard.section(steel, grade + 5, grade + 101, outline(at, p, 8, 6, 1.8), outline(at, p, 5, 4, 1))
      lights.slab(0xff5734, at, grade + 101.4, p, 1.2, 1.1, 1.2)
    }
    for (const offset of [12, 61, 88]) yard.slab(steel, at, grade + offset, z, 4, 3, 18)
  }
  const cable = (t: number) => {
    const a = t < 0.5 ? t : 1 - t
    if (a < 0.24) return grade + 2 + 97 * (a / 0.24) ** 1.55
    return grade + 34 + 65 * ((a - 0.5) / 0.26) ** 2
  }
  for (let i = 0; i < 50; i++) {
    const a = i / 50,
      b = (i + 1) / 50
    const edge = (t: number, side: number, offset = 0): Vec => [x(t), deck(t) + offset, z + 9 * side]
    yard.facet(0x31383f, edge(a, -1), edge(a, 1), edge(b, 1), edge(b, -1))
    for (const side of [-1, 1]) {
      const p = z + 9 * side
      const from = side > 0 ? a : b,
        to = side > 0 ? b : a
      yard.facet(steel, edge(from, side, -2), edge(to, side, -2), edge(to, side), edge(from, side))
      yard.pipe(steel, [x(a), cable(a), p], [x(b), cable(b), p], 0.6, 4)
      if (a > 0.1 && a < 0.9) yard.pipe(ashen, edge(a, side), [x(a), cable(a), p], 0.2, 4)
      if (i % 2 === 0) {
        yard.pipe(steel, edge(a, side), edge(a, side, 4), 0.17, 4)
        lights.slab(0xffb268, x(a), deck(a) + 4, p, 1.4, 0.68, 1.2)
      }
    }
  }
}

// City datum is the quay. All geometry is submitted in pad coordinates,
// including the split between the mirrored crowns and the lower floors.
export const grade = 8 - sites[1].datum
const east = 82,
  south = 92
const avenue = 13
type Plot = [x: number, z: number, w: number, d: number, yaw: number]
type Crown = 'flat' | 'spire' | 'rake' | 'lantern'
type Block = [column: number, row: number, height: number, crown: Crown]

// A stepped financial district to the west and a pair of linked towers
// on the east wharf leave a view of the sun along the central avenue.
const landmarks: Block[] = [
  [-2, -4, 305, 'spire'],
  [-4, -5, 322, 'rake'],
  [-3, -4, 275, 'flat'],
  [-4, -9, 344, 'lantern'],
  [-7, -10, 393, 'spire'],
  [-1, -8, 272, 'flat'],
  [1, -5, 327, 'rake'],
  [2, -5, 306, 'rake'],
  [3, -7, 373, 'lantern'],
  [2, -3, 295, 'flat'],
  [3, -3, 287, 'spire'],
  [1, -10, 293, 'flat'],
  [1, 3, 313, 'rake'],
  [4, 7, 374, 'spire'],
  [3, 7, 292, 'flat'],
  [1, 10, 323, 'lantern'],
  [-4, 2, 332, 'lantern'],
  [-2, 7, 300, 'flat'],
  [-5, 9, 382, 'spire'],
]

// The fragment shader takes normals from the deformed shell. Share all
// sixteen vertices, including the roof and the overhanging skybridge.
function shell() {
  const ring = outline(0, 0, 1, 1, 0.1)
  const position = [0, 1].flatMap((h) => ring.flatMap(([x, z]) => [x, h, z]))
  const indices: number[] = []
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8
    indices.push(i, j, j + 8, i, j + 8, i + 8)
    if (i && j) indices.push(8, i + 8, j + 8, 0, j, i)
  }
  return new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(position, 3))
    .setIndex(indices)
}

export const skylineModel = locationModel((lens) => {
  const random = sequence(0x384f)
  const shore = new Yard(),
    masts = new Yard(),
    lamps = new Yard()
  const lots = () => ({ data: [] as number[], radius: 0 })
  const below = lots(),
    crowns = lots()
  // Each façade has its own stable address, so the windows do not
  // shuffle when the pilot moves or the camera turns around.
  function build(
    [x, z, w, d, yaw]: Plot,
    base: number,
    roof: number,
    seed: number,
    cut: number,
    taper = 1,
    rake = 0,
  ) {
    const fabric = base >= 0 ? crowns : below
    fabric.data.push(x, z, w, d, base, roof, taper, cut)
    fabric.data.push(Math.cos(yaw), Math.sin(yaw), Math.round(seed * 64) / 64, rake)
    // Three sees only the unit shell. Bound the actual buildings, including
    // each sloped corner, so both batches can be culled during open flight.
    const axis = Math.hypot(x, z, Math.max(Math.abs(base), Math.abs(roof)))
    fabric.radius = Math.max(fabric.radius, axis + Math.hypot(w, d, rake) * 0.5)
  }
  function tower(plot: Plot, height: number, crown?: Crown) {
    const [x, z, w, d, yaw] = plot
    const seed = 1 + random() * 120
    const plan = (s: number, t = s): Plot => [x, z, w * s, d * t, yaw]
    const cut = crown === 'lantern' || random() < 0.14 ? 0.31 : 0.014 + 0.1 * random()
    const roof = grade + height
    const taper = crown === 'lantern' ? 0.77 : crown === 'spire' ? 0.9 : !crown && seed % 8 < 1 ? 0.85 : 1
    const extent = Math.min(roof, 0)
    build(plot, grade, extent, seed, cut, taper)
    if (roof > 0) {
      // Break at the mechanical floor to keep the reflection pass small.
      build(plan(taper), 0, roof, seed, cut, crown === 'lantern' ? 0.68 : 1, crown === 'rake' ? w * 0.26 : 0)
    }
    if (crown === 'spire') {
      for (let i = 0; i < 3; i++) {
        const k = 0.72 - 0.19 * i
        build(plan(k), roof + i * 12, roof + (i + 1) * 12, seed + 0.2, 0.21, 0.93)
      }
    } else if (crown === 'rake') {
      build(
        [x - w * 0.28, z, w * 0.19, d * 0.85, yaw],
        roof - w * 0.17,
        roof + 15,
        seed + 8,
        0.08,
        1,
        w * 0.046,
      )
      build([x - w * 0.28, z, w * 0.1, d * 0.74, yaw], roof + 15, roof + 19, -1, 0.1)
    } else if (crown === 'lantern') {
      build(plan(0.53), roof, roof + 10, seed + 1, 0.32, 0.94)
    } else {
      const top = random()
      if (top < 0.23) {
        build(plan(0.72, 0.76), roof, roof + height * 0.09, seed, 0.14, 0.94)
      } else if (top < 0.78) {
        const offset = 0.26 * w * (top < 0.55 ? 1 : -1)
        const xx = x + Math.cos(yaw) * offset,
          zz = z + Math.sin(yaw) * offset
        build(
          [xx, zz, w * 0.21, d * (0.16 + random() * 0.35), yaw],
          roof,
          roof + 1 + random() * 4,
          -seed,
          0.03,
        )
        if (Math.abs(x) + Math.abs(z) < 850 && top < 0.47) {
          const dx = Math.sin(yaw) * d,
            dz = Math.cos(yaw) * d
          for (let i = -1; i <= 1; i++) {
            build(
              [2 * x - xx + dx * i * 0.19, 2 * z - zz - dz * i * 0.19, w * 0.16, d * 0.12, yaw],
              roof,
              roof + 1.47,
              -seed,
              0.04,
            )
          }
        }
      }
    }
    if (crown) {
      const mast = { spire: 36, lantern: 10, rake: 19, flat: 7 }[crown]
      const px = crown === 'rake' ? x - w * 0.28 : x,
        y = roof + mast
      const length = crown === 'spire' ? 42 : 10
      masts.section(
        0x648399,
        y - 5,
        y + length * 0.6,
        outline(px, z, 3, 3, 0.6),
        outline(px, z, 1.3, 1.3, 0.3),
      )
      masts.pipe(0xa7a79b, [px, y + length * 0.6, z], [px, y + length, z], 0.36)
      lens(px, y + length + 0.25, z, 0.68, 0xff4730, 3.1, 1)
      if (crown === 'spire') {
        for (const dir of [-1, 1]) {
          const xx = x + dir * w * 0.4
          masts.slab(0x788a9a, xx, roof - 5, z, w * 0.046, 29, d * 0.68)
          lens(xx, roof + 9.7, z, 0.49, 0xff633b, 1.6)
          // Bronze piers step back through the successive crown terraces.
          for (let i = 0; i < 3; i++) {
            const half = (0.72 - 0.19 * i) * 0.5
            const cz = z + dir * d * half
            const h = roof + i * 12
            for (const rib of [-1, 0, 1]) {
              const cx = x + rib * half * w * 0.42
              masts.slab(0xad8a5e, cx, h + 6.2, cz, 1.12, 13.6, 1.23)
              masts.slab(0xffcb84, cx, h + 8, cz + dir * 0.63, 0.46, 8, 0.22)
            }
          }
          for (const dx of [-0.29, 0.29]) {
            masts.slab(0x937862, x + w * dx, roof * 0.5, z + d * 0.45 * dir, 0.86, roof, 0.82)
          }
        }
      } else if (crown === 'rake' && x > 0) {
        // The windward face of each raked tower carries the diagonal
        // bracing. Collars span the joint between the two truss stages.
        const face = z + Math.sign(-z) * d * 0.5
        const span = w * (0.5 - cut)
        for (const dir of [-1, 1]) {
          const x1 = x + dir * span,
            top = roof - dir * span * 0.26
          masts.pipe(0x6e8491, [x1, 0.63, face], [x, roof * 0.56, face], 0.48)
          masts.pipe(0x7b8e98, [x, roof * 0.56, face], [x1, top, face], 0.48)
          masts.pipe(0x728898, [x1, 0, face], [x1, top, face], 0.74)
        }
        masts.pipe(0xb2bed1, [x - span, roof + span * 0.26, face], [x + span, roof - span * 0.26, face], 0.71)
        masts.slab(0xb8bbc2, x, roof * 0.56, face, 2.1, 2.9, 1.62)
      }
    }
  }

  // Split parcels follow the same rights of way. Lower street-wall
  // buildings, set-back towers and cut-throughs vary the roof line.
  function block(x: number, z: number) {
    const r = Math.hypot(x, z)
    const type = random()
    const peak = r < 720 ? 213 : 185
    const h = 32 + Math.pow(random(), 1.5) * (peak - 32)
    const depth = south - avenue - 6
    const width = east - avenue - 6
    if (r < 690 && type < 0.22) {
      tower([x - 18, z + 13, 25, 45, 0], h * 0.83)
      tower([x + 12, z + 13, 29, 36, 0], h + 12)
      tower([x, z - 23, 58, 19, 0], h * 0.56)
    } else if (type < 0.47) {
      const narrow = random() < 0.5
      for (const i of [-1, 1]) {
        const w = narrow ? 21 + random() * 9 : width - random() * 21
        const d = narrow ? depth - random() * 21 : 21 + random() * 12
        const cx = x + (narrow ? 17 * i : 0)
        const cz = z + (narrow ? 0 : 19 * i)
        tower([cx, cz, w, d, 0], i > 0 ? h : 24 + random() * 97)
      }
    } else {
      const yaw = type > 0.84 ? random() * 0.52 : 0
      const size = type > 0.84 ? 0.65 : 1
      const d = (depth - 20 * random()) * size
      const w = (width - 20 * random()) * size
      tower([x + random() * 6 - 3, z + random() * 6 - 3, w, d, yaw], h)
    }
    if (r < 720 && type > 0.13) {
      build([x, z, width + 2, depth + 1, 0], grade, grade + 9 + random() * 15, random() * 80 + 1, 0.037)
    }
  }

  // Tidal seawalls. The quays step back at individual cross streets
  // instead of ending the road grid in a rectangular island.
  function district(first: number, widths: [number, number][], horizon = false) {
    for (let j = 0; j < widths.length; j++) {
      const row = first + j,
        z = row * south
      const [west, eastEnd] = widths[j]
      const width = (eastEnd - west + 1) * east,
        mid = (eastEnd + west) * east * 0.5
      shore.slab(0x373f49, mid, grade - 8, z, width, 16, south)
      for (const s of [-1, 1]) {
        const col = s === 1 ? eastEnd : west
        shore.slab(0x827b6e, mid + s * (width * 0.5 - 1.8), grade + 0.65, z, 2.3, 1.3, south)
        if ((row + col) % 3 === 0 && !horizon) {
          const count = 2 + Math.abs((col + row) % 2)
          for (let k = 0; k < count; k++) {
            const along = z + (k - 0.5 * (count - 1)) * 31
            const long = 34 + Math.abs((col * row) % 18)
            shore.slab(0x514d49, mid + s * (width + long) * 0.5, grade - 5, along, long, 9, 16)
            shore.slab(
              0x716e68,
              mid + s * (width * 0.5 + long * 0.4),
              grade + 0.84,
              along,
              long * 0.61,
              2.84,
              11,
            )
            lamps.slab(0xffb76c, mid + s * (width * 0.5 + long), grade + 1, along, 1.8, 1.3, 1.8)
          }
        }
      }
      for (let col = west; col <= eastEnd; col++) {
        const x = col * east
        if (!col && !row) continue
        if (horizon) {
          const h = 96 + Math.sqrt(random()) * 243
          const height = Math.abs(x) < 149 ? Math.min(247, h) : h
          const inset = 9 * random()
          // Across the inlet individual reflections are subpixel. Keep
          // the distant silhouettes in the main pass as a single shell.
          build([x + inset, z, 32 + random() * 36, 48 + inset, 0.06], grade, grade + height, h, 0.13, 0.88)
          continue
        }
        const feature = landmarks.find(([i, k]) => i === col && k === row)
        if (feature) {
          tower([x, z, 54, 59, 0], feature[2], feature[3])
          continue
        }
        block(x, z)
      }
    }
  }
  district(-12, [
    [-4, -2],
    [-6, 1],
    [-7, 1],
    [-7, 2],
    [-7, 2],
    [-6, 3],
    [-6, 4],
    [-5, 4],
    [-5, 4],
    [-5, 5],
    [-4, 5],
    [-4, 5],
    [-4, 5],
    [-4, 5],
    [-5, 5],
    [-5, 5],
    [-5, 5],
    [-6, 5],
    [-6, 5],
    [-6, 4],
    [-6, 4],
    [-6, 3],
    [-5, 2],
    [-3, 1],
    [-2, 0],
  ])
  district(-9, [
    [13, 13],
    [12, 14],
    [12, 15],
    [12, 15],
    [11, 16],
    [11, 16],
    [10, 17],
    [10, 17],
    [10, 17],
    [10, 17],
    [10, 17],
    [10, 16],
    [11, 16],
    [11, 15],
    [12, 15],
    [12, 14],
    [12, 13],
  ])
  district(-10, [
    [-16, -14],
    [-16, -13],
    [-17, -13],
    [-17, -13],
    [-18, -12],
    [-18, -12],
    [-18, -12],
    [-18, -12],
    [-17, -12],
    [-17, -12],
    [-16, -11],
    [-16, -11],
    [-16, -11],
    [-15, -11],
    [-13, -11],
    [-12, -11],
  ])
  district(
    -21,
    [
      [-8, 1],
      [-10, 3],
      [-13, 5],
      [-14, 5],
      [-14, 6],
      [-9, 7],
      [-4, 6],
      [1, 6],
      [4, 5],
    ],
    true,
  )
  district(
    -16,
    [
      [11, 13],
      [10, 17],
      [9, 17],
      [10, 18],
      [11, 15],
    ],
    true,
  )
  district(
    12,
    [
      [9, 11],
      [6, 13],
      [5, 14],
      [2, 14],
      [-2, 13],
      [-4, 10],
      [-3, 8],
      [-1, 5],
    ],
    true,
  )
  crossing(shore, lamps, -11.5 * east, -4.5 * east, grade, -1.5 * south)
  crossing(shore, lamps, 5.5 * east, 9.5 * east, grade, 0.5 * south)
  // The deck's shaft and projecting glazed observation galleries.
  build([0, 0, 61, 68, 0], grade, -18, 12, 0.12, 0.8)
  build([0, 0, 55, 62, 0], -18, -11, 4, 0.17)
  // The double-height skybridge spans the gap between the east towers.
  build([east * 1.5, -5 * south, 32, 19, 0], 12, 24, 23, 0.04)

  const body = shell()

  function batch({ data, radius }: ReturnType<typeof lots>) {
    const field = new T.InstancedBufferGeometry()
    field.setIndex(body.index)
    field.setAttribute('position', body.getAttribute('position'))
    const buf = new T.InstancedInterleavedBuffer(new Float32Array(data), 12)
    for (const [i, name] of ['plot', 'profile', 'style'].entries())
      field.setAttribute(name, new T.InterleavedBufferAttribute(buf, 4, i * 4))
    field.instanceCount = data.length / 12
    field.boundingSphere = new T.Sphere(new T.Vector3(), radius)
    return field
  }
  return {
    below: batch(below),
    crowns: batch(crowns),
    shore: shore.geometry(),
    lamps: lamps.geometry(),
    masts: masts.geometry(),
  }
})
