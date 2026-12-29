import * as T from 'three'
import type { Lens } from './sites'
import { circle, type Vec, Yard } from './yard'

const primer = 0xad3726,
  enamel = 0xe4e6db,
  zinc = 0x94a4aa,
  plate = 0x4f6065,
  black = 0x19262b,
  yellow = 0xffad26,
  red = 0xff3918,
  warm = 0xffbb5c,
  cold = 0xc5f7ff

// Tube stock for the jacket, trusses, railings and running rigging.
// Widest first so the same buffer serves a kilometre-high view and
// the final approach. End faces are buried in the adjacent members.
export class Tubes {
  private pieces: [number, Vec, Vec, number][] = []
  pipe(color: number, a: Vec, b: Vec, radius: number) {
    this.pieces.push([color, a, b, radius])
  }

  // Bend the run through a quarter-turn at each elbow. Tangents on
  // either side of the turn are taken from the adjacent pipe spools.
  run(color: number, radius: number, ...stations: Vec[]) {
    const point = new T.Vector3()
    const overlap = new T.Vector3()
    let previous = stations[0]
    for (let i = 1; i < stations.length - 1; i++) {
      const corner = new T.Vector3(...stations[i])
      const u = new T.Vector3(...stations[i - 1]).sub(corner),
        v = new T.Vector3(...stations[i + 1]).sub(corner)
      const bend = Math.min(radius * 2.47, u.length() * 0.43, v.length() * 0.43)
      u.setLength(bend)
      v.setLength(bend)
      for (let k = 0; k <= 4; k++) {
        const a = (k * Math.PI) / 8
        const next = point
          .copy(corner)
          .addScaledVector(u, 1 - Math.sin(a))
          .addScaledVector(v, 1 - Math.cos(a))
          .toArray()
        // The tube instances are open at both ends. Extend each arc
        // segment by the mitre at its join so there are no pinholes.
        overlap
          .fromArray(next)
          .sub(point.fromArray(previous))
          .setLength(radius * 0.21)
        const from = point.sub(overlap).toArray()
        this.pipe(color, from, point.fromArray(next).add(overlap).toArray(), radius)
        previous = next
      }
    }
    this.pipe(color, previous, stations[stations.length - 1], radius)
  }

  rail(x: number, y: number, z: number, w: number, d: number, color = yellow) {
    for (const side of [-1, 1]) {
      const a = x + (side * w) / 2,
        b = z + (side * d) / 2
      for (const h of [y + 0.52, y + 1.07]) {
        this.pipe(color, [a, h, b], [a, h, 2 * z - b], 0.041)
        this.pipe(color, [a, h, b], [2 * x - a, h, b], 0.041)
      }
      const nx = Math.ceil(w / 2.05),
        nz = Math.ceil(d / 2.05)
      for (let i = 0; i < nx; i++) {
        const px = a - (side * w * i) / nx
        this.pipe(color, [px, y, b], [px, y + 1.1, b], 0.039)
      }
      for (let i = 0; i < nz; i++) {
        const pz = b - (side * d * i) / nz
        this.pipe(color, [a, y, pz], [a, y + 1.1, pz], 0.039)
      }
    }
  }

  stock() {
    this.pieces.sort((a, b) => b[3] - a[3])
    const geometry = new T.CylinderGeometry(1, 1, 1, 6, 1, true)
    const matrices = new Float32Array(16 * this.pieces.length)
    const colors = new Float32Array(3 * this.pieces.length)
    const up = new T.Vector3(0, 1, 0),
      axis = new T.Vector3(),
      position = new T.Vector3(),
      scale = new T.Vector3(),
      q = new T.Quaternion(),
      mat = new T.Matrix4(),
      tint = new T.Color()
    const radii = new Float32Array(this.pieces.length)
    this.pieces.forEach(([color, a, b, r], i) => {
      axis.fromArray(b).sub(position.fromArray(a))
      position.addScaledVector(axis, 0.5)
      scale.set(r, axis.length(), r)
      q.setFromUnitVectors(up, axis.normalize())
      mat.compose(position, q, scale).toArray(matrices, i * 16)
      tint.setHex(color).toArray(colors, i * 3)
      radii[i] = r
    })
    return { geometry, matrices, colors, radii }
  }
}

export type Rig = { steel: Yard; fittings: Yard; glass: Yard; tubes: Tubes; lens: Lens }

// A tapered four-chord drilling tower. All ladder brackets, racking
// boards and sheaves reference the same bay stations as the lattice.
export function derrick({ steel, fittings, tubes, glass, lens }: Rig) {
  const x = 8,
    z = -55
  const half = (i: number) => 7.6 - i * 0.47
  const floor = (i: number) => 6 + i * 4.72
  const at = (i: number, j: number): Vec => [
    x + (j % 4 < 2 ? -1 : 1) * half(i),
    floor(i),
    z + (j % 4 === 1 || j % 4 === 2 ? 1 : -1) * half(i),
  ]
  // Substructure under the rotary table. Leave an open slot for the
  // riser, with the mud pumps and service galleries to either side.
  steel.slab(black, x, -0.18, z - 2, 18, 10, 14, 1.3)
  for (const s of [-1, 1]) {
    steel.slab(plate, x + s * 8.14, -0.17, z + 6.53, 4.92, 9.88, 5.6, 0.24)
    for (let i = 0; i < 6; i++) {
      const px = x + s * (6.19 + i * 0.75)
      tubes.pipe(i % 2 ? zinc : primer, [px, -5, z + 9.5], [px, 4.71, z + 9.5], 0.122)
    }
    for (let i = 0; i < 4; i++) {
      const px = x + s * (1.6 + i * 1.17)
      steel.pipe(i ? zinc : yellow, [px, -5, z + 7.31], [px, 4.7, z + 7.31], 0.36, 8)
      fittings.pipe(plate, [px, 0.57, z + 7.31], [px, 0.88, z + 7.31], 0.52, 8)
    }
  }
  for (const px of [-10, -5.31, 5.31, 10]) {
    steel.slab(primer, x + px, -0.14, z + 10, 0.41, 9.84, 0.71)
    tubes.pipe(primer, [x + px, -4.82, z + 10], [x + px * 0.54, 4.51, z + 10], 0.16)
    lens(x + px, 3.92, z + 10.76, 0.39, warm, 2.86)
    glass.slab(warm, x + px, 3.92, z + 10.75, 0.86, 0.187, 0.18)
  }
  for (const height of [-0.16, 2.14]) {
    steel.slab(black, x, height, z + 9.12, 21.7, 0.22, 2.71)
    tubes.rail(x, height + 0.1, z + 9.12, 21.64, 2.51)
  }
  steel.slab(black, x, 4.74, z, 23, 1.04, 22, 1.18)
  steel.slab(primer, x, 5.52, z, 22.75, 0.7, 21.7, 1.09)
  tubes.rail(x, 5.88, z, 22.24, 21.24)
  steel.section(black, 5.84, 6.03, circle(x, z, 2.82))
  steel.section(plate, 6, 6.31, circle(x, z, 2.29))
  for (const s of [-1, 1]) {
    const px = x + s * 8.5
    steel.slab(zinc, px, 7.37, z - 5.5, 4.01, 3.1, 6.4, 0.38)
    fittings.slab(black, px, 7.92, z - 2.27, 3.17, 1.02, 0.14)
    for (let i = 0; i < 3; i++)
      glass.slab(i === 1 ? 0x84622f : 0x467181, px - 1.01 + i, 7.92, z - 2.19, 0.9, 0.77, 0.083)
  }
  for (let i = 0; i < 12; i++) {
    const color = Math.floor(i / 2) % 2 ? primer : enamel
    for (let j = 0; j < 4; j++) {
      const p = at(i, j),
        q = at(i + 1, j)
      steel.pipe(color, p, q, 0.31 - 0.0083 * i, 8)
      tubes.pipe(color, p, at(i, j + 1), 0.146)
      tubes.pipe(color, p, at(i + 1, j + 1), 0.118)
      tubes.pipe(color, q, at(i, j + 1), 0.118)
      if (i % 2 === 0) lens(p[0], p[1], p[2], 0.32, j === 1 ? cold : warm, 1.44)
    }
  }
  // Traveling block, guide rails and the reeved drill line.
  for (const side of [-1, 1]) {
    steel.pipe(zinc, [x + side * 1.26, 6, z], [x + side * 1.26, floor(12), z], 0.188, 8)
    for (let k = -3; k <= 3; k++) {
      tubes.pipe(black, [x + side * 0.68, 34, z + k * 0.29], [x + side * 0.68, floor(12), z + k * 0.29], 0.05)
    }
  }
  steel.pipe(zinc, [x, 6, z], [x, 33, z], 0.51, 12)
  for (const y of [9, 17, 25]) steel.section(plate, y, y + 0.53, circle(x, z, 0.71, 12))
  steel.slab(yellow, x, 31, z, 2.17, 6, 2.8, 0.56)
  steel.slab(black, x, 33.14, z, 2.28, 0.67, 2.91, 0.52)
  for (const i of [2, 5, 8, 11]) {
    const y = floor(i),
      b = half(i),
      w = 2 * b + 2.7
    for (const side of [-1, 1]) {
      const px = x + side * b
      steel.slab(plate, px, y, z, 2.6, 0.34, w)
      fittings.slab(yellow, px + side * 1.31, y, z, 0.085, 0.23, w)
      glass.slab(warm, px, y - 0.24, z + b + 1.34, 1.1, 0.11, 0.18)
    }
    steel.slab(plate, x, y, z + b, 2 * b - 2.61, 0.32, 2.6)
    tubes.rail(x, y + 0.165, z, w, w)
  }
  // Drill pipe stands racked vertically against the fingerboard.
  for (let i = 0; i < 17; i++) {
    const px = x - 6.7 + (i % 3) * 0.39,
      pz = z + 4.4 - i * 0.54
    tubes.pipe(i % 3 ? plate : zinc, [px, 6, pz], [px, 31.6 + (i % 3) * 0.28, pz], 0.182)
  }
  const crown = floor(12)
  steel.slab(black, x, crown, z, 6.82, 1.13, 7.1, 0.38)
  steel.slab(primer, x, crown + 0.8, z, 7.12, 0.52, 7.37, 0.38)
  tubes.rail(x, crown + 1.04, z, 6.92, 7)
  steel.slab(enamel, x, crown + 2.17, z, 2.7, 2.22, 4.6, 0.55)
  for (const side of [-1, 1]) {
    const px = x + side * 2.82
    for (const dz of [-2.91, 2.91]) {
      tubes.pipe(zinc, [px, crown + 1, z + dz], [px, crown + 3.3, z + dz], 0.106)
      lens(px, crown + 3.42, z + dz, 0.59, red, 7.6, 1)
      lens(px, crown + 0.26, z + dz, 0.39, warm, 2.9)
    }
    tubes.pipe(plate, [px, crown, z], [x + side * 16, 0, z - 15], 0.068)
  }
}

// The hoists of the two pedestal cranes and the flare line share
// triangular lattice stock. All dimensions below are in rig metres.
function jib({ steel, tubes }: Rig, from: Vec, to: Vec, cells: number, color: number, size: number) {
  const dx = to[0] - from[0],
    dz = to[2] - from[2],
    length = Math.hypot(dx, dz)
  const at = (i: number, side: number): Vec => {
    const t = i / cells,
      r = size * (0.53 + 0.47 * Math.min(1, i, (cells - i) * 0.5))
    return [
      from[0] + dx * t + (side * r * dz) / length,
      from[1] + (to[1] - from[1]) * t + (side ? -0.6 : 1.26) * r,
      from[2] + dz * t - (side * r * dx) / length,
    ]
  }
  for (let i = 0; i < cells; i++) {
    const top = at(i, 0)
    for (const side of [-1, 0, 1]) steel.pipe(color, at(i, side), at(i + 1, side), size * 0.126, 6)
    for (const side of [-1, 1]) {
      const p = at(i, side)
      tubes.pipe(color, top, p, 0.078)
      tubes.pipe(color, i % 2 ? top : p, at(i + 1, i % 2 ? side : 0), 0.091)
    }
    tubes.pipe(color, at(i, -1), at(i, 1), 0.078)
    tubes.pipe(color, at(i, -1), at(i + 1, 1), 0.074)
  }
}

function crane(rig: Rig, x: number, z: number, tip: Vec) {
  const { steel, fittings, glass, tubes, lens } = rig
  const side = Math.sign(x),
    color = 0xffab1c
  steel.section(plate, -6, 0, circle(x, z, 3.36), circle(x, z, 2.41))
  steel.section(yellow, 0, 6.4, circle(x, z, 2.36), circle(x, z, 1.92))
  steel.section(black, 6.4, 6.98, circle(x, z, 2.7))
  steel.slab(color, x, 7.43, z, 10.6, 1, 5.9, 0.61)
  steel.slab(enamel, x - side * 1.89, 9.2, z, 6.4, 2.62, 5.21, 0.31)
  steel.slab(plate, x - side * 4.4, 9.17, z, 2.26, 2.95, 5.68, 0.22)
  steel.slab(black, x + side * 2.6, 9.35, z + 1.8, 2.35, 2.72, 2.27, 0.28)
  for (let i = 0; i < 3; i++)
    glass.slab(i ? 0xb08b55 : 0xffd38a, x + side * (1.84 + i * 0.75), 9.62, z + 2.946, 0.6, 1.43, 0.063)
  fittings.slab(yellow, x + side * 2.6, 10.81, z + 1.8, 2.7, 0.22, 2.56)
  tubes.rail(x, 7.91, z, 10.28, 5.77)
  for (const j of [-1, 1]) {
    const top: Vec = [x - side * 1.7, 17.5, z + j * 0.91]
    for (const dx of [-3, 2.26]) tubes.pipe(color, [x + dx, 8.1, z + j * 2], top, 0.215)
    tubes.pipe(black, top, [tip[0], tip[1], tip[2] + j * 0.48], 0.062)
    tubes.pipe(black, top, [x + (tip[0] - x) * 0.68, 8 + (tip[1] - 8) * 0.68, z + (tip[2] - z) * 0.68], 0.06)
    tubes.pipe(black, [x - side * 4, 9, z + j * 1.7], top, 0.072)
  }
  steel.slab(black, x - side * 1.7, 17.5, z, 1.22, 1.06, 2.5, 0.22)
  lens(x - side * 1.7, 18.24, z, 0.39, red, 6.1, 1)
  lens(x + side * 3, 7, z + 2.63, 0.49, cold, 2.6)
  jib(rig, [x + side * 3.8, 8.82, z], tip, 14, color, 1.33)
  steel.slab(color, ...tip, 1.91, 1.92, 1.84, 0.49)
  steel.turn(
    tip[0],
    tip[1],
    [
      [0, tip[2] + 0.64, plate],
      [0.81, tip[2] + 0.89, plate],
      [0.73, tip[2] + 1.07, black],
      [0.37, tip[2] + 1.08, yellow],
      [0.19, tip[2] + 1.12, plate],
      [0, tip[2] + 1.18, zinc],
    ],
    12,
  )
  lens(tip[0], tip[1] + 1.1, tip[2], 0.52, red, 6.8, 1)
  for (const h of [0.45, 4.78, 6.19]) fittings.section(plate, h, h + 0.21, circle(x, z, 2.46 - h * 0.065, 16))
  for (let i = 0; i < 2; i++) {
    const px = x + (i ? 1.7 : 1.21)
    tubes.pipe(yellow, [px, -4.93, z + 2.66], [px, 7.42, z + 2.66], 0.061)
  }
  for (let y = -4.82; y < 7.32; y += 0.36)
    tubes.pipe(zinc, [x + 1.21, y, z + 2.66], [x + 1.7, y, z + 2.66], 0.046)
}

export function cranes(rig: Rig) {
  const port: Vec = [-61, 31, -17],
    starboard: Vec = [54, 23, -108]
  crane(rig, -31, -33, port)
  crane(rig, 31.5, -85, starboard)
  const steel = new Yard(),
    length = 17
  for (const s of [-1, 1]) steel.pipe(zinc, [s * 0.72, 0, 0], [s * 0.53, -length, 0], 0.108, 8)
  steel.section(
    yellow,
    -length - 0.73,
    -length + 0.69,
    [
      [-0.58, -0.34],
      [-0.58, 0.34],
      [0.58, 0.34],
      [0.58, -0.34],
    ],
    [
      [-0.83, -0.39],
      [-0.83, 0.39],
      [0.83, 0.39],
      [0.83, -0.39],
    ],
  )
  steel.slab(black, 0, -length + 0.13, 0, 1.51, 0.31, 0.88, 0.08)
  steel.slab(black, 0, -length - 0.65, 0, 1.19, 0.39, 0.91, 0.11)
  steel.turn(
    0,
    -length,
    [
      [0, 0.43, plate],
      [0.25, 0.46, zinc],
      [0.23, 0.52, yellow],
      [0, 0.57, black],
    ],
    10,
  )
  steel.pipe(plate, [0, -length - 0.53, 0], [0, -length - 1.36, 0], 0.23, 10)
  const throat: Vec[][] = []
  for (let i = 0; i <= 18; i++) {
    const a = i * 0.258,
      section: Vec[] = []
    const gauge = 0.18 - 0.157 * Math.max(0, (i - 12) / 6)
    for (let k = 0; k <= 10; k++) {
      const b = k * Math.PI * 0.2,
        r = 0.56 + gauge * Math.cos(b)
      section.push([-r * Math.sin(a), -length - 1.67 + r * Math.cos(a), gauge * Math.sin(b)])
    }
    throat.push(section)
  }
  steel.skin(throat, Array(18).fill(zinc), true)
  // Suspend both blocks from their own sheaves. The small-angle period
  // follows cable length and seeking to any tick restores both poses.
  const rotation = new T.Euler()
  const omega = Math.sqrt(9.80665 / length)
  function suspend(i: number, time: number, matrix: T.Matrix4) {
    const phase = omega * time + i * 2.14
    rotation.set(0.052 * Math.sin(phase), 0.16 * Math.sin(0.7 * phase), -0.026 + 0.047 * Math.cos(phase))
    matrix.makeRotationFromEuler(rotation).setPosition(...(i ? starboard : port))
    return matrix
  }
  return { hook: steel.geometry(), suspend }
}
export const flareTip: Vec = [62, 24, -62]
export function flareLine(rig: Rig) {
  const { steel, tubes, lens } = rig
  const root: Vec = [31, 1, -69],
    end: Vec = [flareTip[0], flareTip[1] - 5, flareTip[2]]
  steel.slab(plate, 31, -1, -69, 4, 8, 5, 0.38)
  jib(rig, root, end, 16, primer, 1.49)
  steel.pipe(zinc, root, end, 0.42, 12)
  steel.pipe(plate, end, flareTip, 0.66, 12)
  steel.slab(black, end[0], end[1], end[2], 3.92, 0.32, 4.06, 0.51)
  tubes.rail(end[0], end[1] + 0.16, end[2], 3.73, 3.85)
  for (const side of [-1, 1]) {
    tubes.pipe(plate, [31, 2, -69 + side * 7], [31, 18, -69], 0.22)
    tubes.pipe(black, [31, 18, -69 + side * 0.3], [end[0], end[1], end[2] + side], 0.072)
    tubes.pipe(black, [31, 18, -69], [12, 0, -69 + side * 5], 0.067)
  }
  lens(31, 18.21, -69, 0.47, red, 5.9, 1)
  lens(...flareTip, 1.72, 0xff9126, 8.45)
}
