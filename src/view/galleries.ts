import { ladderXs } from './bridge'
import { type Plan, type Vec, Yard } from './yard'

const iron = 0x142028,
  ash = 0x333f47,
  plate = 0x5f6a70,
  rail = 0x909a97,
  red = 0x9e3825,
  lamp = 0xf6bc73

// A gangway is built out from the inclined shell. Handrails stop at
// access ladders, with the knee braces attached below the walking surface.
function walkway(frame: Yard, lights: Yard, start: Vec, end: Vec, backX: number, backZ: number) {
  const [x, h, z] = start,
    dx = end[0] - x,
    dz = end[2] - z,
    bays = Math.round(Math.hypot(dx, dz) / 1.28)
  const at = (i: number, lift: number, depth = 0): Vec => [
    x + (dx * i) / bays + backX * depth,
    h + lift,
    z + (dz * i) / bays + backZ * depth,
  ]
  const deck = (y: number, height: number, color: number) =>
    frame.slab(
      color,
      x + (dx + backX) * 0.5,
      h + y,
      z + (dz + backZ) * 0.5,
      Math.abs(dx + backX),
      height,
      Math.abs(dz + backZ),
    )
  deck(-0.157, 0.163, iron)
  deck(-0.038, 0.103, plate)
  for (let i = 0; i <= bays; i++) {
    frame.pipe(rail, at(i, 0), at(i, 1.055), 0.032, 4)
    if (i % 2 === 0 || i === bays) frame.pipe(plate, at(i, -0.169, 0.033), at(i, -1.38, 1), 0.084, 5)
    if (i % 5 === 1) {
      frame.slab(ash, ...at(i, -0.253), 0.54, 0.254, 0.56, 0.09)
      lights.slab(lamp, ...at(i, -0.334), 0.46, 0.133, 0.58, 0.078)
    }
  }
  for (const k of [0.47, 1.024]) {
    frame.pipe(rail, at(0, k), at(bays, k), 0.037)
    if (!backX) frame.pipe(rail, at(0, k), at(0, k, 0.91), 0.037)
    frame.pipe(rail, at(bays, k), at(bays, k, 0.91), 0.037)
  }
}

// Wrap around the clipped corners of the navigating bridge. The side
// gangways supply the first and last post and share these end stations.
function forwardWalk(frame: Yard, lights: Yard, h: number, x: number, z: number, lip: number, w: number) {
  const points: [number, number][] = [
    [-x, z],
    [-x, lip + x - w],
    [-w, lip],
    [w, lip],
    [x, lip + x - w],
    [x, z],
  ]
  const plan = points.map(([dx, dz]): [number, number] => [24 + dx, dz])
  const floor = (p: Plan) => {
    frame.section(iron, h - 0.2385, h - 0.084, p)
    frame.section(plate, h - 0.084, h + 0.0135, p)
  }
  if (h === 8.2) {
    // Split the upper floor into convex panels around both ladder wells.
    const [a, b] = ladderXs,
      gap = 0.494,
      sill = -96.812
    floor([...plan.slice(0, 3), [a - gap, lip], [a - gap, z]])
    floor([[b + gap, z], [b + gap, lip], ...plan.slice(3)])
    floor([
      [a + gap, z],
      [a + gap, lip],
      [b - gap, lip],
      [b - gap, z],
    ])
    for (const c of ladderXs) {
      floor([
        [c - gap, sill],
        [c - gap, lip],
        [c + gap, lip],
        [c + gap, sill],
      ])
      frame.slab(rail, c, h + 0.021, sill - 0.031, 2 * gap, 0.036, 0.072)
    }
  } else floor(plan)
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1],
      [c, d] = points[i]
    const span = Math.hypot(c - a, d - b)
    const bays = Math.max(1, Math.round(span / 1.2))
    const at = (u: number, dy: number, reach = 0): Vec => [
      24 + a + (c - a) * u - ((d - b) * reach) / span,
      h + dy,
      b + (d - b) * u + ((c - a) * reach) / span,
    ]
    for (const k of [0.47, 1.024]) frame.pipe(rail, at(0, k), at(1, k), 0.037)
    for (let j = i === 1 ? 1 : 0; j < bays; j++) {
      const u = j / bays
      frame.pipe(rail, at(u, 0), at(u, 1.055), 0.032, 4)
      if (j % 2 === 0) frame.pipe(plate, at(u, -0.187, 0.094), at(u, -1.3, 2.46), 0.086)
    }
    if (i === 1 || i === 5) continue
    for (const u of i === 3 ? [0.21, 0.79] : [0.47]) {
      frame.slab(ash, ...at(u, -0.268, 0.222), 0.536, 0.21, 0.485, 0.139)
      lights.slab(lamp, ...at(u, -0.391, 0.222), 0.421, 0.096, 0.336, 0.086)
    }
  }
}

// The paired trunks carry through both inspection levels. The two ribs
// on the vent banks keep the slats visible in oblique light from the deck.
export function galleries(frame: Yard, lights: Yard) {
  forwardWalk(frame, lights, 3.34, 8.15, -94, -99.57, 4.32)
  forwardWalk(frame, lights, 8.2, 7.68, -90.35, -97.74, 3.88)
  for (const side of [-1, 1]) {
    const x = (r: number) => 24 + side * r
    const face = (r: number, h: number, z: number): Vec => [x(r), h, z]
    walkway(frame, lights, face(8.15, 3.34, -94), face(8.15, 3.34, -68), -side * 2.49, 0)
    walkway(frame, lights, face(7.68, 8.2, -90.35), face(7.68, 8.2, -70.2), -side * 2.72, 0)
    const vents = (z: number, h: number, w: number, d: number, n: number, r: number) => {
      frame.slab(ash, x(r - 0.53), h, z, 1.14, d + 0.242, w + 0.28, 0.068)
      frame.slab(iron, x(r), h, z, 0.166, d, w)
      const pitch = d / n
      for (let i = 0; i < n; i++) {
        const height = h - d * 0.5 + pitch * (i + 0.5)
        frame.facet(
          i % 4 === 0 ? rail : plate,
          face(r + 0.202, height - pitch * 0.17, z - w / 2),
          face(r + 0.202, height - pitch * 0.17, z + w / 2),
          face(r + 0.102, height + 0.33 * pitch, z + w / 2),
          face(r + 0.102, height + 0.33 * pitch, z - w / 2),
        )
      }
      for (const k of [-0.39, 0, 0.39]) frame.slab(ash, x(r + 0.193), h, z + w * k, 0.159, d + 0.098, 0.069)
    }
    vents(-89.3, 1.71, 6.5, 2.21, 12, 6.95)
    vents(-72.74, 5.89, 4.16, 2.56, 10, 6.63)
    vents(-86.28, 10.49, 5.37, 2.54, 10, 6.29)
    for (const z of [-81.82, -76.85, -71.87]) {
      frame.slab(ash, x(6.39), 1.48, z, 1.66, 2.94, 4.31, 0.159)
      frame.slab(iron, x(7.186), 1.35, z, 0.131, 2.64, 3.9)
      for (let i = 0; i < 9; i++) frame.slab(plate, x(7.257), 0.177 + i * 0.283, z, 0.047, 0.264, 3.77)
      for (const k of [-1, 0, 1]) {
        frame.slab(iron, x(7.29), 1.96, z + k * 1.097, 0.066, 0.55, 0.997)
        lights.slab(k < 0 ? 0x607788 : 0xb89262, x(7.316), 1.96, z + k * 1.097, 0.026, 0.43, 0.871)
      }
    }
    for (const z of [-90.029, -77.81, -77.155, -69.265]) {
      const slender = z > -77.4
      const pt = (h: number) => face(7.41 - 0.071 * h, h, z)
      const r = slender ? 0.111 : 0.213
      frame.pipe(slender ? ash : plate, pt(0.19), pt(13.87), r, 7)
      for (let i = 0; i < 8; i++) {
        const h = 1.16 + i * 1.64
        frame.pipe(rail, pt(h), pt(h + 0.137), r + 0.047, 7)
      }
    }
    for (const [r, h, z, w, n] of [
      [6.77, 5.42, -83.447, 9.53, 8],
      [6.24, 10.28, -74.661, 5.336, 5],
    ]) {
      frame.slab(ash, x(r - 0.66), h, z, 1.54, 2.64, w + 0.611, 0.22)
      frame.slab(iron, x(r + 0.137), h, z, 0.153, 0.982, w)
      for (let i = 0; i < n; i++) {
        const pos = z + w * ((i + 0.5) / n - 0.5)
        lights.slab(
          (7 * i + 1) % 5 < 2 ? 0xb07d4e : 0x223138,
          x(r + 0.22),
          h,
          pos,
          0.026,
          0.746,
          w / n - 0.19,
        )
        frame.slab(plate, x(r + 0.246), h + 0.457, pos, 0.267, 0.084, w / n)
      }
      frame.slab(iron, x(r + 0.21), h - 1.04, z, 0.238, 0.124, w)
      frame.slab(rail, x(r + 0.206), h + 0.968, z, 0.45, 0.152, w + 0.49)
    }
    for (const [r, z, h] of [
      [7, -80, 4.37],
      [6.68, -81.5, 9.03],
    ]) {
      frame.slab(red, x(r), h, z, 0.4, 0.999, 0.786, 0.068)
      frame.slab(rail, x(r + 0.211), h + 0.28, z, 0.063, 0.147, 0.642)
    }
    for (const k of [-0.389, 0.389])
      frame.pipe(rail, face(7.31, 3.321, -75.668 + k), face(6.94, 8.9, -75.668 + k), 0.048)
    for (let i = 0; i < 16; i++) {
      const foot = (d: number) => face(7.298 - i * 0.02, 3.58 + i * 0.296, -75.668 + d)
      frame.pipe(rail, foot(-0.38), foot(0.38), 0.041)
    }
  }
  // Aft signal gallery, with two staggered heater banks and exposed feeds.
  walkway(frame, lights, [17.51, 17.898, -67.323], [31.644, 17.898, -67.323], 0, -3.6)
  for (const side of [-1, 1]) {
    const x = 24.586 + side * 1.907
    frame.slab(plate, x, 19.868, -69.75, 3.39, 2.808, 2.458, 0.304)
    frame.slab(iron, x, 19.837, -68.49, 3.013, 2.343, 0.169)
    for (let i = 0; i < 9; i++) frame.slab(plate, x, 18.842 + i * 0.245, -68.371, 2.819, 0.083, 0.268)
    for (const k of [-0.737, 0.737]) frame.slab(ash, x + k, 19.843, -68.174, 0.116, 2.659, 0.17)
    for (const j of [0, 1, 2]) {
      const inlet = (h: number): Vec => [
        24.591 + side * (4.1 + j * 0.533),
        h,
        -69.17 - 0.142 * (h - 17) - 0.49 * j,
      ]
      frame.pipe(ash, inlet(16.839), inlet(21.994), 0.204, 8)
      for (const h of [17.239, 19.011, 20.635]) frame.pipe(rail, inlet(h), inlet(h + 0.118), 0.236, 8)
    }
  }
}
