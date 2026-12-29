import { inboard, nozzle } from './nozzle'
import { mainplane } from './airfoil'
import { dorsal } from './fuselage'
import { flightBridge, chine, intake } from './forebody'
import { barrel, stations } from './layout'
import { bone, black, graphite, soot, skin, visor, hot, white, red, magnesium, wing } from './airframe'
import { Yard, circle, type Vec } from './yard'

const coal = 0x11171b,
  slate = 0x414f59,
  silver = 0x89959c,
  line = 0x9e381a,
  ochre = 0xb16927
const sides = [-1, 1]

function fuselage(y: Yard, lamp: Yard) {
  // Vertical pressure hull, low-observable overwing spine and a
  // narrower ventral keel. The three lofts have independent chines.
  y.loft(
    slate,
    0,
    [
      [-30.6, 1.13, 2.68, 1.25],
      [-25, 3.97, 4.31, -0.66],
      [-15, 7.62, 5.41, -2.11],
      [-6, 9.84, 6.93, -4.5],
      [3, 9.26, 6.45, -5.8],
      [9, 8.11, 5.9, -6.15],
      [15, 6.95, 4.87, -5.68],
      [20, 5.4, 3.27, -4.6],
      [22, 3.92, 2.41, -3.2],
      [23.42, 1.91, 0.83, -1.84],
      [23.69, 0.44, 0.07, -0.77],
    ],
    32,
    0.73,
  )
  dorsal(y, lamp)
  y.loft(
    graphite,
    0,
    [
      [-22, 1.14, 0.5, -2.11],
      [-9, 4.47, -1.14, -5.17],
      [2, 5.4, -3, -7.35],
      [10, 5.55, -3.9, -7.61],
      [15, 4.59, -3.62, -6.9],
      [19, 3.51, -2.66, -5.31],
      [21, 2.31, -1.5, -3.8],
    ],
    24,
    0.57,
  )
  flightBridge(y, lamp)
  for (const side of sides) {
    const f = (x: number, h: number, z: number): Vec => [side * x, h, z]
    chine(y, lamp, side)
    // Pitot booms and a quartet of chin antennae, different lengths.
    y.pipe(graphite, f(4.81, -1.97, 20.24), f(4.88, -2.09, 23.47), 0.133)
    y.pipe(bone, f(4.88, -2.09, 23.47), f(4.93, -2.17, 25.64), 0.052)
    y.pipe(skin, f(2.91, -5.68, 15.1), f(3.22, -8.94, 13.36), 0.129)
    y.pipe(coal, f(3.73, -5.53, 14.46), f(3.9, -7.94, 13.05), 0.073)
  }
}

function receiver(y: Yard, lamp: Yard) {
  // The collar stands proud of a recessed drive ring. Its forward
  // lip defines the first contact with an approaching shield.
  y.turn(
    0,
    -0.68,
    [
      [1.81, 22.41, coal],
      [1.87, 23.37, graphite],
      [1.72, 24.17, skin],
      [1.645, 24.307, magnesium],
      [1.6, 24.34, silver],
      [1.545, 24.34, slate],
      [1.51, 24.24, graphite],
      [1.295, 24.24, black],
      [1.272, 24.293, slate],
      [1.244, 24.311, silver],
      [1.204, 24.311, skin],
      [1.18, 24.234, graphite],
      [1.1, 24.157, soot],
      [1.046, 24.153, coal],
      [1.031, 24.195, ochre],
      [0.991, 24.209, slate],
      [0.971, 24.177, magnesium],
      [0.93, 23.834, graphite],
      [0.0, 23.779, black],
    ],
    52,
  )
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8
    if (i % 4 !== 0) {
      y.turn(
        0,
        -0.68,
        [
          [1.507, 24.25, soot],
          [1.48, 24.282, slate],
          [1.336, 24.282, i % 4 === 2 ? skin : graphite],
          [1.3, 24.243, coal],
        ],
        4,
        a - 0.166,
        a + 0.166,
      )
    }
    if (i % 2 === 0) {
      const h = i % 4 === 0 ? 24.24 : 24.282
      y.turn(
        1.402 * Math.cos(a),
        -0.68 + 1.402 * Math.sin(a),
        [
          [0.071, h - 0.008, black],
          [0.063, h + 0.013, graphite],
          [0.046, h + 0.024, magnesium],
          [0.019, h + 0.024, slate],
          [0, h + 0.001, black],
        ],
        6,
      )
    }
  }
  // Swept shutter blades surround the emitter. Each leaf has a
  // polished leading edge and a slot for the outer light guide.
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const at = (angle: number, r: number, z: number): Vec => [
      Math.cos(a + angle) * r,
      -0.68 + Math.sin(a + angle) * r,
      z,
    ]
    const p = at(0, 0.924, 23.974),
      q = at(0.515, 0.924, 23.974),
      r = at(0.803, 0.527, 24.045),
      s = at(0.284, 0.527, 24.045)
    y.facet(i % 2 ? graphite : soot, p, q, r, s)
    y.facet(magnesium, p, at(0.051, 0.924, 23.977), at(0.334, 0.527, 24.048), s)
    lamp.turn(
      0,
      -0.68,
      [
        [0.903, 24.018, line],
        [0.844, 24.03, 0xce3411, 0x562008],
        [0.828, 24.03, 0xfa8627, 0xce3411],
        [0.801, 24.03, 0x8e310d, 0xfa8627],
      ],
      5,
      a + 0.038,
      a + 0.486,
    )
  }
  y.turn(
    0,
    -0.68,
    [
      [0.565, 24.026, soot],
      [0.548, 24.076, silver],
      [0.475, 24.076, black],
      [0.414, 24.013, slate],
      [0, 23.956, visor],
    ],
    40,
  )
  // The aperture fades continuously through the glass, from its
  // copper rim to the focused emission at the centre.
  lamp.turn(
    0,
    -0.68,
    [
      [0.472, 24.087, red],
      [0.446, 24.114, 0x7b1e12, 0xe8370e],
      [0.393, 24.134, 0x6e180b, 0x421015],
      [0.373, 24.145, 0x8a2914, 0x74230b],
      [0.352, 24.153, 0x811c0a, 0x6d160b],
      [0.282, 24.176, 0x9e230a, 0x821d0a],
      [0.24, 24.187, 0xff4c0b, 0x9e230a],
      [0.189, 24.197, 0xff8516, 0xff4c0b],
      [0.14, 24.202, 0xffc741, 0xff8516],
      [0.092, 24.218, 0xfff4ae, 0xffc741],
      [0, 24.223, 0xfff7e4, 0xfff4ae],
    ],
    36,
  )
}

// The bridge sits above a separately powered targeting array. A curved
// shroud covers the optics without obscuring the two parallax sensors.
function nose(y: Yard, lamp: Yard) {
  y.loft(
    coal,
    0,
    [
      [16, 4.92, 1.46, -3.4],
      [20, 4.49, 2.41, -3.51],
      [22.8, 3.93, 1.77, -2.99],
      [23.65, 3.47, 1.25, -2.51],
    ],
    22,
    0.51,
  )
  y.loft(
    skin,
    0,
    [
      [17.12, 5.68, 3.29, 1.44],
      [20, 5.39, 2.98, 1.2],
      [22.43, 4.27, 2.07, 0.68],
      [23.88, 3.55, 1.48, 0.68],
    ],
    22,
    0.68,
  )
  y.loft(
    soot,
    0,
    [
      [16, 4.23, -2.87, -5.04],
      [19.66, 4.3, -2.23, -4.21],
      [22.28, 3.79, -1.83, -3.5],
      [23.68, 2.95, -1.98, -2.79],
    ],
    20,
    0.64,
  )
  receiver(y, lamp)
  for (const side of sides) {
    for (let j = 0; j < 2; j++) {
      const x = side * (2.27 + 0.63 * j)
      y.turn(
        x,
        -0.52,
        [
          [0.36, 23.37, graphite],
          [0.327, 23.72, soot],
          [0.301, 23.776, coal],
          [0.299, 23.841, magnesium],
          [0.274, 23.893, silver],
          [0.238, 23.917, slate],
          [0.22, 23.94, black],
          [0.206, 23.912, graphite],
          [0.17, 23.822, visor],
          [0.147, 23.841, magnesium],
          [0, 23.805, black],
        ],
        16,
      )
      const tint = j === 0 ? 0x88b8db : 0xdf3617
      lamp.turn(
        x,
        -0.52,
        [
          [0.13, 23.95, tint],
          [0, 23.97, j === 0 ? hot : 0xff963a, j === 0 ? 0x714127 : 0xbc1814],
        ],
        10,
      )
    }
    lamp.pipe(line, [2.01 * side, 0.38, 23.86], [3.19 * side, 0.35, 23.81], 0.051)
    const x = side * 3.79
    y.pipe(graphite, [x, -2.42, 22.38], [x, -1.91, 23.46], 0.11)
    for (let i = 0; i < 6; i++) {
      const z = 8.4 + i * 1.07,
        h = -7.44 + Math.max(0, z - 10) * 0.093
      y.pipe(black, [0.08 * side, h, z], [3.1 * side, h + 0.31, z - 0.8], 0.097)
      y.pipe(i === 3 ? ochre : skin, [0.08 * side, h - 0.14, z], [3.1 * side, h + 0.12, z - 0.8], 0.075)
    }
  }
}

function propulsion(y: Yard, lamp: Yard, side: number) {
  const x = inboard.x * side
  const f = (r: number, h: number, z: number): Vec => [r * side, h, z]
  intake(y, side)
  y.turn(x, 1.06, [
    [3.26, -18, black],
    [3.17, -21, slate],
    [2.84, -23, graphite],
    [2.76, -23.21, magnesium],
    [2.49, -23.16, soot],
  ])
  nozzle(y, lamp, false, side)
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8
    y.turn(
      x,
      1.06,
      [
        [3.28, -19.9, coal],
        [3.21, -21, soot],
        [2.92, -22.86, i % 2 ? slate : skin],
      ],
      3,
      a,
      a + 0.355,
    )
  }
  // Twin canted rudders with a moving-edge hinge, anti-collision beacon and two band insignia.
  wing(
    y,
    slate,
    [
      [8.93, 4.72, -6.84, -21.72, 1.03],
      [12.89, 13.53, -17.19, -25.17, 0.69],
      [14.33, 16.73, -19.08, -25.83, 0.19],
    ],
    side,
    skin,
  )
  wing(
    y,
    soot,
    [
      [9.29, 5.06, -18.77, -22.29, 0.64],
      [13.93, 15.52, -22.81, -26.62, 0.37],
    ],
    side,
    graphite,
  )
  for (const [a, c] of [
    [0.71, line],
    [1.54, bone],
  ]) {
    y.facet(
      c,
      f(13.17, 13.61, -18 - a),
      f(14.67, 16.31, -19.41 - a),
      f(14.67, 16.31, -20.04 - a),
      f(13.17, 13.61, -18.63 - a),
    )
  }
  lamp.pipe(red, f(14.3, 16.73, -19.29), f(14.28, 16.73, -20.65), 0.11)
}

function spar(y: Yard, lamp: Yard, side: number) {
  const f = (r: number, h: number, z: number): Vec => [r * side, h, z]
  // The load path passes behind the inducted air. The fan and its
  // projectile collision volume stay clear of the leading edge.
  const engine = stations.turbine
  const root = engine.x * side
  wing(
    y,
    graphite,
    [
      [20, 0.55, -2.96, -9.32, 1.69],
      [28, 0.31, -3.21, -9.22, 1.31],
      [37, 0.19, -3.94, -9.04, 0.87],
    ],
    side,
    soot,
  )
  for (const z of [-4.82, -7.88]) {
    y.pipe(soot, f(22, 1.31, z), f(36, 0.03, z), 0.68, 10)
    y.pipe(magnesium, f(22, 1.44, z + 0.62), f(36, 0.19, z + 0.62), 0.123, 6)
    y.pipe(graphite, f(23.25, -0.32, z), f(34.58, -1.24, z), 0.34, 8)
    for (let j = 0; j < 6; j++) {
      const k = 23 + j * 1.87
      y.pipe(skin, f(k, 0.99 - j * 0.18, z), f(k + 1.59, -0.26 - j * 0.18, z), 0.23, 6)
    }
  }
  y.turn(
    root,
    engine.h,
    [
      [4.63, -7.91, black],
      [5.43, -7.03, soot],
      [5.58, -6.47, magnesium],
      [5.6, -4.81, slate],
      [5.3, -4.36, skin],
      [4.79, -4.43, graphite],
      [4.46, -4.91, coal],
      [4.51, -7.68, black],
    ],
    30,
  )
  mainplane(y, side)
  wing(
    y,
    slate,
    [
      [31.49, 0.33, 0.72, -10.36, 1.32],
      [37.71, -0.42, -2.41, -14.63, 1.12],
      [45.6, 0.66, -8.44, -15.48, 0.53],
      [49.81, 3.41, -12.29, -15.24, 0.27],
    ],
    side,
    silver,
  )
  wing(
    y,
    skin,
    [
      [32, 0.87, 1.59, -8.11, 1.28],
      [41, 1.1, -5.37, -11.44, 0.53],
      [46, 1.49, -8.91, -12.45, 0.22],
    ],
    side,
  )
  wing(
    y,
    graphite,
    [
      [33.8, -0.81, -9.81, -13.62, 0.46],
      [41.3, -0.77, -12.43, -16.67, 0.39],
      [44.81, 0.04, -13.74, -16.26, 0.14],
    ],
    side,
  )
  wing(
    y,
    soot,
    [
      [44.3, 0.39, -8.61, -14.37, 0.31],
      [48.8, 5.77, -14.69, -17.12, 0.14],
    ],
    side,
    bone,
  )
  y.pipe(ochre, f(46.54, 3.04, -11.28), f(48.51, 5.57, -14.43), 0.146)
  lamp.pipe(white, f(49.29, 3.16, -12), f(49.89, 3.44, -12.51), 0.143)
  lamp.pipe(red, f(48.69, 5.65, -14.52), f(48.89, 5.81, -15.41), 0.18)
  for (const x of [37.41, 40.8]) {
    y.loft(
      soot,
      x * side,
      [
        [-13.46, 0.21, 0.71, -1.46],
        [-11.86, 0.49, 1.28, -2.71],
        [-4, 0.72, 0.59, -2.62],
        [-1, 0.51, -0.11, -1.9],
        [0.21, 0.19, -0.34, -1.14],
      ],
      14,
      0.82,
    )
    y.turn(
      x * side,
      -1.33,
      [
        [0.61, -3, graphite],
        [0.43, 0.42, bone],
        [0.37, 0.58, soot],
        [0.26, 0.68, black],
        [0, 0.68, visor],
      ],
      12,
    )
  }
  // A retained socket and hydraulic links are visible behind each
  // launcher, including after it is shot away.
  const x = side * stations.turret.x
  for (let i = 0; i < 4; i++) {
    const h = -4.64 + i * 0.83
    y.section(
      i === 1 ? black : slate,
      h,
      h + 0.81,
      circle(x, 0, 2.13 + i * 0.15, 18),
      circle(x, 0, 2.24 + i * 0.172, 18),
    )
  }
  for (const z of [-1, 1]) {
    y.pipe(graphite, [x, -3.39, 1.9 * z], [x, -1.06, 6.7 * z], 0.49, 9)
    y.pipe(magnesium, [x, -3.74, 1.84 * z], [x, -2.47, 4.03 * z], 0.29, 9)
  }
}

export function gunship(y: Yard, lamp: Yard) {
  const spans: number[] = []
  fuselage(y, lamp)
  spans.push(y.indexCount)
  nose(y, lamp)
  spans.push(y.indexCount)
  for (const side of sides) {
    propulsion(y, lamp, side)
    spans.push(y.indexCount)
    spar(y, lamp, side)
    spans.push(y.indexCount)
  }
  return spans
}

// A trunnion and recoil jacket surround the trainable twin launcher.
export function turret(y: Yard, lamp: Yard) {
  y.loft(
    graphite,
    0,
    [
      [-4.24, 0.79, 1.24, -1.24],
      [-3.25, 2.04, 2.14, -1.91],
      [-1.7, 2.79, 2.51, -2.38],
      [0, 3.04, 2.53, -2.56],
      [2.03, 2.54, 2.14, -2.06],
      [3.52, 2.04, 1.24, -1.29],
    ],
    22,
    0.85,
  )
  y.loft(
    skin,
    0,
    [
      [-3.69, 1.44, 1.64, 0.67],
      [-1.06, 2.86, 2.64, 1.19],
      [1.17, 2.93, 2.58, 0.97],
      [3.44, 2.64, 1.78, 1.06],
      [4.48, 2.11, 1.21, 0.72],
    ],
    20,
    0.58,
  )
  for (const side of sides) {
    const x = side * 1.31
    y.loft(
      soot,
      side * 2.38,
      [
        [-1.98, 0.54, 1.01, -0.99],
        [-0.79, 0.96, 1.71, -1.5],
        [1.21, 1.02, 1.51, -1.57],
        [2.78, 0.49, 1.03, -1.12],
      ],
      14,
    )
    y.turn(
      x,
      0,
      [
        [1.16, 1.49, coal],
        [1.11, 3.37, skin],
        [0.94, 3.93, black],
        [0.84, 4.49, silver],
        [0.71, 5.9, slate],
        [0.8, 6.24, magnesium],
        [0.8, 6.57, black],
        [0.94, 6.65, skin],
        [0.94, 7.67, soot],
        [0.78, 8.08, silver],
        [0.63, barrel, graphite],
        [0.57, 7.93, black],
        [0, 7.74, coal],
      ],
      20,
    )
    for (let j = 0; j < 4; j++) {
      const z = 4.6 + j * 0.33
      y.turn(
        x,
        0,
        [
          [0.76, z, coal],
          [0.93, z + 0.09, j === 2 ? line : skin],
          [0.91, z + 0.196, slate],
          [0.71, z + 0.24, graphite],
        ],
        16,
      )
    }
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4
      y.turn(
        x,
        0,
        [
          [0.954, 6.92, black],
          [0.955, 7.56, coal],
        ],
        3,
        a,
        a + 0.38,
      )
    }
    lamp.turn(
      x,
      0,
      [
        [0.54, 7.98, red],
        [0.38, 7.99, red],
        [0.31, 7.97, line],
        [0, 7.95, ochre],
      ],
      16,
    )
  }
  y.turn(
    0,
    1.46,
    [
      [0.67, 2.62, graphite],
      [0.59, 3.77, silver],
      [0.42, 3.93, black],
      [0, 3.83, visor],
    ],
    16,
  )
  lamp.turn(
    0,
    1.46,
    [
      [0.28, 3.93, red],
      [0.11, 3.94, red],
      [0, 3.96, hot],
    ],
    12,
  )
}
