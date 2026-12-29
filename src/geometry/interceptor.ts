import { droneNose } from './layout'
import { black, bone, graphite, magnesium, red, skin, soot, stripe, visor, white, wing } from './airframe'
import type { Vec, Yard } from './yard'

const ceramic = 0x596471
const ash = 0x393f48
const frame = 0x2b3038

// Twin buried intakes. The outer shoulder turns back into the duct
// at the bevel so the throat remains open from every approach angle.
function duct(y: Yard, lamps: Yard, side: number, distant: boolean) {
  const x = 2.47 * side
  type Mouth = [z: number, width: number, height: number, lip: number]
  function rim([z, w, h, lip]: Mouth): Vec[] {
    const squircle = (v: number) => Math.sign(v) * Math.abs(v) ** 0.57
    return Array.from({ length: distant ? 11 : 21 }, (_, i) => {
      const t = (i * Math.PI) / (distant ? 5 : 10)
      const u = squircle(Math.cos(t))
      const v = squircle(Math.sin(t))
      return [x + u * w + side * v * lip * 0.145, 0.125 + h * v, z - lip * (side * u * 0.21 - v * 0.16)]
    })
  }
  const cowling: Mouth[] = [
    [-3.58, 0.606, 0.613, 0],
    [-3.34, 0.704, 0.72, 0],
    [-2.31, 0.874, 0.81, 0.06],
    [-0.22, 0.922, 0.805, 0.23],
    [1.18, 0.809, 0.692, 0.77],
    [1.58, 0.79, 0.67, 0.97],
    [1.65, 0.779, 0.654, 1],
    [1.694, 0.762, 0.634, 1],
    [1.709, 0.744, 0.615, 1],
    [1.638, 0.699, 0.574, 0.93],
    [1.34, 0.677, 0.54, 0.61],
    [0.91, 0.625, 0.516, 0.16],
    [0.27, 0.518, 0.508, 0],
  ]
  if (distant) {
    y.skin(
      [0, 3, 5, 8, 12].map((i) => rim(cowling[i])),
      [skin, ceramic, magnesium, black],
    )
    y.turn(
      x,
      0.125,
      [
        [0, 0.27, soot],
        [0.72, 0.27, soot],
      ],
      8,
    )
    y.turn(
      x,
      0.125,
      [
        [0.605, -3.54, black],
        [0.472, -3.96, magnesium],
        [0, -3.82, black],
      ],
      8,
    )
    return
  }
  y.skin(cowling.map(rim), [
    frame,
    ash,
    skin,
    ceramic,
    skin,
    graphite,
    magnesium,
    bone,
    ash,
    graphite,
    0x10141b,
    black,
  ])
  y.turn(
    x,
    0.125,
    [
      [0, 0.238, black],
      [0.758, 0.23, black],
      [0.517, 0.33, frame],
      [0.486, 0.32, black],
    ],
    20,
  )
  for (let j = 0; j < 20; j++) {
    const t = (j * Math.PI) / 10
    const blade = (r: number, a: number, z: number): Vec => [x + r * Math.cos(a), 0.125 + r * Math.sin(a), z]
    y.facet(
      j % 2 ? 0x242b31 : 0x313843,
      blade(0.128, t, 0.325),
      blade(0.491, t + 0.34, 0.31),
      blade(0.49, t + 0.612, 0.347),
      blade(0.131, t + 0.29, 0.351),
    )
  }
  y.turn(
    x,
    0.125,
    [
      [0.174, 0.26, frame],
      [0.161, 0.409, ash],
      [0.137, 0.467, magnesium],
      [0.132, 0.487, skin],
      [0.097, 0.565, graphite],
      [0.032, 0.633, frame],
      [0, 0.637, black],
    ],
    12,
  )
  y.turn(
    x,
    0.125,
    [
      [0.605, -3.54, black],
      [0.528, -3.91, magnesium],
      [0.472, -3.96, graphite],
      [0.382, -3.7, ash],
      [0, -3.62, black],
    ],
    16,
  )
  lamps.turn(
    x,
    0.125,
    [
      [0.382, -3.71, red],
      [0.248, -3.79, red],
      [0, -3.76, stripe],
    ],
    12,
  )
  // A polished break on the top lip and a recessed inspection seam.
  for (const [z, material] of [
    [0.93, graphite],
    [0.877, stripe],
    [0.802, stripe],
  ]) {
    const u = rim([z, 0.846, 0.727, 0.74])
    for (let i = 1; i < 9; i++) y.pipe(material, u[i], u[i + 1], material === graphite ? 0.014 : 0.043, 4)
  }
}

function outer(y: Yard, lamps: Yard, side: number, distant: boolean) {
  const at = (x: number, h: number, z: number): Vec => [x * side, h, z]
  wing(
    y,
    ash,
    [
      [3.195, 0.12, 0.848, -3.195, 0.377],
      [4.14, 0.18, 0.41, -3.18, 0.247],
      [6.44, 0.45, -0.56, -2.75, 0.114],
      [7.76, 0.82, -1.39, -2.19, 0.069],
      [7.89, 0.861, -1.62, -2.11, 0.052],
    ],
    side,
    magnesium,
  )
  // Split elevons in the trailing edge and a continuous silver leading lip.
  wing(
    y,
    frame,
    [
      [3.61, 0.183, -2.06, -3.45, 0.137],
      [5.94, 0.333, -1.98, -2.99, 0.074],
      [7.43, 0.652, -1.87, -2.45, 0.042],
    ],
    side,
    graphite,
  )
  wing(
    y,
    ceramic,
    [
      [3.212, 0.18, 0.896, -1.17, 0.24],
      [4.12, 0.216, 0.48, -1.4, 0.182],
      [6.22, 0.459, -0.473, -1.42, 0.099],
    ],
    side,
    bone,
  )
  wing(
    y,
    graphite,
    [
      [2.86, 0.361, -1, -3.09, 0.161],
      [3.31, 1.32, -1.92, -3.29, 0.105],
      [3.94, 2.51, -3.09, -3.8, 0.057],
    ],
    side,
    magnesium,
    1.1,
  )
  wing(
    y,
    stripe,
    [
      [3.84, 2.326, -2.89, -3.74, 0.067],
      [3.91, 2.45, -3.001, -3.786, 0.064],
    ],
    side,
    stripe,
    1.1,
  )
  if (distant) return
  y.facet(bone, at(4.23, 0.28, 0.487), at(4.32, 0.312, 0.418), at(5.62, 0.53, -0.182), at(5.37, 0.46, -0.152))
  for (const k of [0, 0.125]) {
    const p = 6.439 + k
    y.facet(
      stripe,
      at(p, 0.507 + k * 0.28, -0.565 - k * 0.62),
      at(p + 0.056, 0.531 + k * 0.28, -0.594 - k * 0.62),
      at(p + 0.26, 0.651 + k * 0.28, -1.504),
      at(p + 0.188, 0.63 + k * 0.28, -1.504),
    )
  }
  y.pipe(graphite, at(5.31, 0.269, -1.57), at(5.26, 0.191, 0.49), 0.1, 8)
  y.pipe(magnesium, at(5.26, 0.191, 0.488), at(5.26, 0.164, 0.708), 0.065, 8)
  lamps.pipe(red, at(5.26, 0.163, 0.694), at(5.26, 0.16, 0.764), 0.063, 8)
  lamps.pipe(white, at(7.55, 0.798, -1.402), at(7.89, 0.861, -1.618), 0.049)
}

type Rib = [station: number, beam: number, top: number, low: number]
const spine: Rib[] = [
  [-3.49, 0.387, 0.328, 0.081],
  [-1.53, 0.983, 0.904, 0.397],
  [0.67, 0.928, 0.949, 0.48],
  [1.64, 0.688, 0.727, 0.411],
  [2.88, 0.239, 0.329, 0.184],
]
function crown(y: Yard, side: number) {
  // Fit each inspection door and shutter to the curved upper skin.
  function at(u: number, z: number, offset = 0.013): Vec {
    const j = spine.findIndex((r) => r[0] >= z)
    const a = spine[j - 1],
      b = spine[j]
    const t = (z - a[0]) / (b[0] - a[0])
    const mix = (i: number) => a[i] + (b[i] - a[i]) * t
    const top = mix(2),
      low = mix(3)
    const curve = (1 - u ** 2.5) ** 0.4
    return [u * side * mix(1), 0.5 * (top + low + (top - low) * curve) + offset, z]
  }
  function plate(
    color: number,
    start: number,
    stop: number,
    low: number,
    high: number,
    rise: number,
    height = 0.013,
  ) {
    const row = (z: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const t = i / 5
        return at(low + t * (high - low), z + t * rise, height)
      })
    const rows = [row(start), row(stop)]
    y.skin(side === 1 ? rows.reverse() : rows, [color])
  }
  plate(black, -1.24, 0.472, 0.103, 0.782, -0.25)
  for (let i = 0; i < 9; i++) {
    const start = -1.169 + i * 0.182
    plate(ash, start, start + 0.108, 0.146, 0.757, -0.25, 0.021)
    plate(magnesium, start + 0.104, start + 0.127, 0.146, 0.755, -0.25, 0.025)
  }
  plate(graphite, 0.838, 1.509, 0.131, 0.741, -0.139)
  plate(skin, 0.88, 1.469, 0.16, 0.701, -0.139, 0.028)
  plate(soot, 1.271, 1.403, 0.235, 0.637, -0.139, 0.035)
  plate(bone, 1.224, 1.25, 0.237, 0.41, -0.056, 0.034)
  plate(stripe, 0.712, 0.751, 0.123, 0.744, -0.149)
  plate(frame, -1.41, -1.364, 0.17, 0.64, -0.16)
}

export function interceptor(y: Yard, lamps: Yard, distant = false) {
  y.loft(
    ash,
    0,
    [
      [-3.67, 0.42, 0.25, -0.197],
      [-3.27, 0.996, 0.51, -0.433],
      [-2.37, 1.524, 0.624, -0.61],
      [-0.31, 1.71, 0.781, -0.734],
      [0.85, 1.528, 0.77, -0.691],
      [2.26, 0.952, 0.496, -0.44],
      [3.24, 0.533, 0.212, -0.172],
      [3.731, 0.287, 0.097, -0.064],
      [droneNose, 0.14, 0.034, -0.027],
    ],
    distant ? 10 : 24,
    0.632,
  )
  if (!distant)
    y.loft(
      graphite,
      0,
      [
        [-3.39, 0.65, -0.16, -0.46],
        [-2.11, 0.994, -0.33, -0.72],
        [0.74, 1.04, -0.356, -0.912],
        [1.93, 0.752, -0.35, -0.736],
        [2.91, 0.369, -0.216, -0.286],
      ],
      14,
      0.68,
    )
  y.loft(ceramic, 0, spine, distant ? 10 : 24, 0.8)
  for (const side of [-1, 1]) {
    y.loft(
      skin,
      1.169 * side,
      [
        [-3.21, 0.351, 0.36, -0.21],
        [-1.108, 0.672, 0.676, -0.409],
        [0.9, 0.624, 0.612, -0.312],
        [1.604, 0.523, 0.49, -0.179],
        [2.08, 0.261, 0.217, -0.071],
        [2.25, 0.146, 0.142, 0.028],
      ],
      distant ? 8 : 18,
      0.71,
    )
    if (distant) continue
    crown(y, side)
    // Ventral carry-through spar, clear of the compressor throat.
    wing(
      y,
      graphite,
      [
        [1.05, 0.043, 0.53, -3.38, 0.39],
        [1.652, 0.063, 0.179, -3.307, 0.418],
        [2.21, 0.119, 0.012, -3.11, 0.281],
      ],
      side,
      ceramic,
    )
    y.pipe(ash, [1.383 * side, 0.202, -0.22], [2.206 * side, 0.201, -0.66], 0.128, 8)
    for (const z of [-2.53, -1.4, -0.81]) {
      y.pipe(magnesium, [1.345 * side, 0.07, z], [2.087 * side, 0.07, z], 0.093, 8)
      y.pipe(black, [1.4 * side, 0.12, z + 0.13], [2.115 * side, 0.07, z + 0.226], 0.049, 6)
    }
    // Sawtooth dielectric panel on the shoulder.
    const band = (x: number, h: number, z: number): Vec => [x * side, h, z]
    y.facet(
      graphite,
      band(1.621, 0.501, 0.98),
      band(1.31, 0.59, 1.013),
      band(1.033, 0.535, 1.45),
      band(1.56, 0.467, 1.452),
    )
    for (let i = 0; i < 4; i++) {
      const z = 1.11 + i * 0.076
      y.pipe(ash, band(1.482, 0.588 - i * 0.016, z - 0.13), band(1.165, 0.591 - i * 0.016, z), 0.024, 5)
    }
    y.pipe(magnesium, [side * 1.159, 0.073, 2.13], [side * 1.1, 0.081, 2.427], 0.049)
    y.pipe(soot, [side * 1.1, 0.081, 2.425], [side * 1.055, 0.087, 2.586], 0.036)
  }
  const spans = [y.indexCount]
  for (const side of [-1, 1]) {
    outer(y, lamps, side, distant)
    duct(y, lamps, side, distant)
    spans.push(y.indexCount)
  }
  if (distant) return spans
  // Gimballed optical array tucked into the underside of the nose.
  y.loft(
    black,
    0,
    [
      [1.863, 0.671, -0.34, -0.791],
      [2.486, 0.567, -0.223, -0.59],
      [2.715, 0.49, -0.142, -0.511],
      [2.903, 0.416, -0.172, -0.421],
    ],
    12,
    0.62,
  )
  y.loft(
    visor,
    0,
    [
      [2.64, 0.416, -0.242, -0.548],
      [2.947, 0.412, -0.187, -0.422],
      [3.156, 0.301, -0.147, -0.296],
    ],
    12,
    0.54,
  )
  for (const side of [-1, 1])
    lamps.pipe(red, [side * 0.063, 0.077, 3.723], [side * 0.561, 0.176, 3.188], 0.043)
  spans.push(y.indexCount)
  return spans
}
