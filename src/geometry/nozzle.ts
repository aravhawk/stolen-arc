import { black, graphite, magnesium, soot } from './airframe'
import type { Yard, Vec } from './yard'

// Locations are in the parent airframe, with +Z looking forward.
// The exhaust volume is rooted in the same lip as the cooling petals.
export const outboard = { x: 0, y: 0, z: -13.62, r: 2.88 }
export const inboard = { x: 9.12, y: 1.06, z: -23.16, r: 2.49 }

export function nozzle(y: Yard, lamp: Yard, outer: boolean, side = 1) {
  const end = outer ? outboard : inboard
  const { y: h, z, r } = end
  const x = end.x * side
  const point = (a: number, u: number, d: number): Vec => [
    x + r * u * Math.cos(a),
    h + r * u * Math.sin(a),
    z + r * d,
  ]
  const n = outer ? 24 : 18,
    da = (Math.PI * 2) / n
  // Lay the flame holder deep in the shadow of the shroud. The inner
  // cone, radial gutters and hot outer slots remain legible end-on.
  y.finish(0.36, () =>
    y.turn(
      x,
      h,
      [
        [r, z, black],
        [0.817 * r, z + 0.79 * r, soot],
        [0.692 * r, z + 1.08 * r, graphite],
        [0, z + 1.112 * r, black],
      ],
      n * 2,
    ),
  )
  lamp.turn(
    x,
    h,
    [
      [0.691 * r, z + r * 0.99, 0x611710],
      [0, z + r * 1.05, 0xec6c30],
    ],
    n * 2,
  )
  y.finish(0.78, () =>
    y.turn(
      x,
      h,
      [
        [0, z + r * 0.94, soot],
        [0.254 * r, z + r * 0.837, black],
        [0.209 * r, z + r * 0.644, magnesium],
        [0.167 * r, z + r * 0.59, 0x492a0a],
        [0, z + r * 0.55, 0x391908],
      ],
      n,
    ),
  )
  for (let j = 0; j < n; j++) {
    const a = j * da,
      b = a + da
    const heat = Math.sin(j * 17.16) * Math.cos(j * 3.27)
    const color = heat < -0.46 ? 0x9e3011 : heat > 0.38 ? 0xff6923 : 0xe54913
    lamp.turn(
      x,
      h,
      [
        [0.919 * r, z + 0.26 * r, 0x9f3213],
        [0.812 * r, z + 0.729 * r, heat > 0.42 ? 0x912915 : 0x571710],
        [0.7 * r, z + 0.924 * r, color],
        [0.27 * r, z + 0.962 * r, heat < -0.37 ? 0xf0671a : 0xff8128],
        [0.16 * r, z + 0.85 * r, 0xf4580d],
      ],
      2,
      a + 0.018,
      b - 0.012,
    )
    // Alternating titanium overlaps and dark relief cuts catch the aft key.
    const metal = outer ? 1.117 : 1.073
    y.facet(
      j % 4 ? 0x625344 : 0x8a7156,
      point(a, 1.006, 0.012),
      point(b - 0.03, 1.006, 0.012),
      point(b - 0.042, metal, -0.116),
      point(a, metal, -0.116),
    )
    y.facet(
      0x29231f,
      point(a - 0.015, 0.99, 0.018),
      point(a + 0.012, 0.99, 0.018),
      point(a + 0.022, metal + 0.003, -0.118),
      point(a - 0.019, metal + 0.003, -0.118),
    )
    const u = a + 0.067
    lamp.facet(
      heat < 0.49 ? 0x46190a : 0x8c2d0c,
      point(a, 0.214, 0.842),
      point(u, 0.223, 0.843),
      point(u + 0.087, 0.755, 0.778),
      point(a + 0.087, 0.751, 0.772),
    )
    y.facet(
      j % 3 ? 0x44302b : 0x613124,
      point(a, 0.986, 0.038),
      point(b - 0.018, 0.986, 0.038),
      point(b - 0.052, 0.862, 0.403),
      point(a, 0.862, 0.422),
    )
    lamp.facet(
      heat < 0.4 ? 0x802616 : 0xcf4d26,
      point(a, 0.951, 0.111),
      point(a + 0.039, 0.951, 0.111),
      point(a + 0.05, 0.819, 0.664),
      point(a, 0.812, 0.671),
    )
  }
  lamp.turn(
    x,
    h,
    [
      [0.495 * r, z + 0.819 * r, 0x5a1b0b],
      [0.454 * r, z + 0.8 * r, 0x501811],
      [0.44 * r, z + 0.847 * r, 0xff8741],
    ],
    n * 2,
  )
}
