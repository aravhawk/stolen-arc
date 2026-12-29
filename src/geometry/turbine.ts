import { nozzle } from './nozzle'
import { black, graphite, skin, soot, stripe, bone, magnesium, red } from './airframe'
import { Yard, type Vec } from './yard'

const tau = Math.PI * 2,
  char = 0x181c20,
  nickel = 0x6a757d,
  caseMetal = 0x4d5a64
const temper = 0x594336,
  oxide = 0x6a2612,
  ember = 0xcd3306
const radial = (angle: number, r: number, z: number): Vec => [r * Math.cos(angle), r * Math.sin(angle), z]

// Each blade has a twisted chord and swept tip. The exposed edge of a
// sheared blade varies with azimuth, leaving only its compressor root.
function compressor(y: Yard, bent: boolean) {
  const n = 32
  for (let j = 0; j < n; j++) {
    const az = (tau * j) / n
    const span = bent ? 0.24 + 0.58 * (0.5 + 0.5 * Math.sin(j * 1.73)) : 1
    if (bent && j > 20 && j < 29) continue
    const p = (r: number, t: number): Vec => {
      const k = span * r
      const angle = az + 0.145 * k + 0.33 * k * k + t * (0.38 - 0.149 * k)
      const z =
        4.03 + 0.298 * k - 0.64 * k * k - t * (1.08 - 0.49 * k) + (bent ? 1.66 * Math.sin(j * 7) * k : 0)
      return radial(angle, 1.11 + k * 3.64, z)
    }
    for (let i = 0; i < 5; i++) {
      const a = i / 5,
        b = a + 0.2
      y.facet(nickel, p(a, 0), p(b, 0), p(b, 0.068), p(a, 0.068))
      y.facet(j % 3 ? soot : graphite, p(a, 0.068), p(b, 0.068), p(b, 0.56), p(a, 0.56))
      y.facet(char, p(a, 0.56), p(b, 0.56), p(b, 1), p(a, 1))
    }
  }
  y.turn(
    0,
    0,
    [
      [1.38, 1, graphite],
      [1.41, 3.71, graphite],
      [1.39, 4.16, skin],
      [1.34, 4.24, silverEdge],
      [1.25, 4.35, char],
      [1.04, 5.06, soot],
      [0.81, 5.49, soot],
      [0.57, 5.77, graphite],
      [0.28, 5.93, graphite],
      [0, 5.983, skin],
    ],
    32,
  )
  // A small high-visibility spinner spiral indicates rotation in shade.
  const swirl = (t: number, w: number) =>
    radial(9.42 * t, 0.162 + 0.994 * t + w, 6.014 - 0.34 * t - 0.868 * t * t)
  for (let j = 0; j < 24; j++) {
    const t = j / 24,
      u = (j + 1) / 24
    y.facet(bone, swirl(t, 0), swirl(u, 0), swirl(u, 0.084), swirl(t, 0.084))
  }
}
const silverEdge = 0x889298

function aftCowl(y: Yard, lamp: Yard) {
  y.turn(
    0,
    0,
    [
      [3.74, -13.86, soot],
      [3.26, -13.97, silverEdge],
      [2.88, -13.62, black],
    ],
    48,
  )
  nozzle(y, lamp, true)
  for (let i = 0; i < 18; i++) {
    const a = (i * tau) / 18
    y.turn(
      0,
      0,
      [
        [3.48, -13.91, char],
        [3.91, -13.81, i % 2 ? nickel : skin],
        [4.81, -10.95, graphite],
        [5.1, -10.64, soot],
      ],
      3,
      a,
      a + 0.336,
    )
    y.turn(
      0,
      0,
      [
        [4.69, -11.37, char],
        [4.78, -11.18, temper],
        [4.93, -10.66, char],
      ],
      2,
      a + 0.054,
      a + 0.205,
    )
    y.pipe(skin, radial(a, 4.59, -11.23), radial(a, 5.57, -9.23), 0.087, 5)
  }
}

export function turbine(y: Yard, lamp: Yard, fan: Yard) {
  compressor(fan, false)
  aftCowl(y, lamp)
  y.turn(
    0,
    0,
    [
      [3.42, -13.79, black],
      [4.89, -10.89, char],
      [5.18, -10.46, magnesium],
      [5.61, -9.35, soot],
      [6.06, -7.97, caseMetal],
      [6.48, -6.24, skin],
      [6.69, -4.4, soot],
      [6.84, 0.12, graphite],
      [6.78, 3.92, soot],
      [6.56, 5.13, skin],
      [6.19, 6.77, nickel],
      [6.16, 6.97, char],
      [6.08, 7.36, caseMetal],
      [5.99, 7.95, magnesium],
      [5.84, 8.19, silverEdge],
      [5.6, 8.38, bone],
      [5.34, 8.35, magnesium],
      [5.14, 8.19, skin],
      [5.06, 7.81, soot],
      [4.98, 7.51, black],
      [4.86, 6.52, char],
      [4.87, 6.3, magnesium],
      [4.83, 5.98, graphite],
      [4.8, 5.51, black],
      [4.8, 5.36, soot],
      [4.79, 3.6, char],
      [4.8, 1.62, black],
      [0, 1.61, black],
    ],
    56,
  )
  // The heated guide ring sits within the shadow of the nickel lip.
  lamp.turn(
    0,
    0,
    [
      [4.88, 7.43, oxide],
      [4.82, 7.29, ember],
      [4.82, 7.17, red],
      [4.78, 7.12, oxide],
    ],
    56,
  )
  for (let j = 0; j < 24; j++) {
    const a = (tau * j) / 24,
      b = a + 0.248
    const paint = j % 4 === 0 ? caseMetal : j % 4 === 2 ? soot : skin
    y.turn(
      0,
      0,
      [
        [6.37, -6.87, char],
        [6.88, -4.21, graphite],
        [7.01, -2.46, paint],
        [7.1, 1.96, paint],
        [6.88, 3.97, paint],
        [6.61, 4.97, soot],
      ],
      4,
      a,
      b,
    )
    y.turn(
      0,
      0,
      [
        [6.91, 3.94, char],
        [6.63, 5.31, paint],
        [6.28, 6.71, j % 8 === 0 ? stripe : caseMetal],
      ],
      4,
      a,
      b,
    )
    y.turn(
      0,
      0,
      [
        [6.28, 6.72, char],
        [6.24, 6.91, graphite],
        [6.18, 6.97, nickel],
      ],
      4,
      a,
      b,
    )
    if (j % 4 === 1) {
      for (let k = 0; k < 5; k++) {
        const z = -2.43 + k * 0.78,
          r = 7.056 + 0.018 * k
        y.turn(
          0,
          0,
          [
            [r, z, char],
            [r + 0.076, z + 0.28, black],
            [r, z + 0.38, magnesium],
          ],
          3,
          a + 0.035,
          b - 0.035,
        )
      }
    }
    if (j % 8 === 6)
      lamp.turn(
        0,
        0,
        [
          [6.09, 7.51, ember],
          [5.96, 8.15, red],
          [5.82, 8.27, ember],
        ],
        4,
        a,
        b,
      )
    if (j % 2 === 0) {
      y.pipe(black, radial(a, 5.39, 7.84), radial(a, 5.4, 8.42), 0.105, 6)
      y.pipe(magnesium, radial(a, 5.4, 8.4), radial(a, 5.4, 8.51), 0.054, 6)
    }
  }
  y.loft(
    caseMetal,
    0,
    [
      [-12.41, 0.74, 4.69, 3.31],
      [-7.96, 3.32, 6.86, 3.71],
      [-1.12, 4.16, 7.98, 4.62],
      [4.36, 3.64, 7.49, 5.37],
      [7.44, 2.33, 6.63, 5.43],
      [8.71, 1.39, 5.92, 5.34],
    ],
    24,
    0.6,
  )
  y.loft(
    graphite,
    0,
    [
      [-10.81, 0.89, -3.34, -4.81],
      [-4.41, 3.67, -3.6, -7.58],
      [0.67, 4.09, -5.74, -7.62],
      [6.6, 3.34, -5.08, -6.63],
      [8.84, 2.46, -4.91, -5.89],
    ],
    22,
    0.6,
  )
  for (const side of [-1, 1]) {
    const x = side * 5.69
    y.loft(
      soot,
      x,
      [
        [-8.3, 0.51, 0.77, -1.06],
        [-2.71, 1.86, 1.83, -1.99],
        [3.71, 1.71, 1.88, -1.47],
        [7.93, 0.84, 1.51, -1.1],
        [9.15, 0.28, 0.92, -0.43],
      ],
      18,
      0.71,
    )
    lamp.pipe(ember, [x, 0.42, 9.15], [x, 0.98, 9.11], 0.057)
  }
}

// Swept radius about the tumbling origin, including the torn vanes.
// Reserve the entire silhouette for the warning, outside the impact core.
export const wreckRadius = 13
export function wreck(y: Yard, lamp: Yard) {
  compressor(y, true)
  y.turn(
    0,
    0,
    [
      [0.65, -10.5, black],
      [1.21, -9.66, temper],
      [1.34, 2.91, char],
    ],
    20,
  )
  for (let j = 0; j < 17; j++) {
    const z = -9.1 + j * 0.56,
      r = 3.71 + 1.26 * Math.sin(j * 0.128)
    y.turn(
      0,
      0,
      [
        [r - 1.35, z, black],
        [r, z + 0.16, j % 2 ? temper : soot],
        [r - 0.12, z + 0.27, char],
        [r - 1.35, z + 0.49, graphite],
      ],
      20,
    )
    if (j % 4 === 1)
      lamp.turn(
        0,
        0,
        [
          [r - 0.07, z + 0.36, oxide],
          [r - 0.08, z + 0.42, ember],
        ],
        22,
      )
  }
  for (let j = 0; j < 22; j++) {
    const a = (tau * j) / 22,
      b = a + 0.279
    const h = Math.sin(77 * j),
      k = Math.cos(55 * j)
    const rim = 6.6 + 0.86 * h,
      z = 5.31 + 2.89 * k
    const point = (u: number, r: number, t: number) => radial(a + u * (b - a), r, t)
    if (j > 14 || j < 6 || j === 8) {
      y.turn(
        0,
        0,
        [
          [5.02, -9.13 + k, char],
          [5.91, -6.63 + h, temper],
          [6.64, -5.18 + h, char],
          [6.81, -0.16, soot],
          [rim, z, h > 0 ? caseMetal : graphite],
        ],
        4,
        a,
        b,
      )
      y.facet(
        char,
        point(0, rim, z),
        point(0.29, rim + 0.65, z + 2.47),
        point(0.68, rim + 0.41, z + 0.51),
        point(1, rim, z),
      )
      if (j < 4)
        y.turn(
          0,
          0,
          [
            [rim, z, soot],
            [5.89, 7.99, skin],
            [5.49, 8.33, silverEdge],
            [4.9, 7.8, char],
            [4.8, 3.81, black],
          ],
          4,
          a,
          b,
        )
    }
    const connector = point(0.6, 4.73, -0.46)
    y.pipe(nickel, point(0, 4.12, -8.44), connector, 0.139, 7)
    y.pipe(char, connector, point(0, 5.22 + h, z + 1), 0.176, 7)
    if (j % 3 === 0) {
      const twist = point(1, 5.36, 1.69 + h)
      lamp.pipe(ember, connector, twist, 0.12, 5)
      y.pipe(temper, twist, point(0.25, 6.12, 3.44 + k), 0.142, 5)
    }
  }
}
