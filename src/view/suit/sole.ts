import * as T from 'three'
import { Finish as F } from './finish'
import { cut, frame, hull, mirror, offset, Panels, pi, sides, type Skin } from './surface'

// Metres. The shin is built around the knee, but exhaust, touchdown and
// deck spray all follow the same frame at the ankle bearing.
export const shinLength = 0.407
export const treadDrop = 0.122
export const nozzleOffset = [0, -0.114, 0.012] as const

// Width and sweep follow the instep. The heel is compact, the toe
// spreads over the metatarsals and the sole has a recessed waist.
const shoe = hull(
  [
    [-0.53, 0.057, 0.124, 0.064],
    [-0.519, 0.068, 0.145, 0.065],
    [-0.503, 0.073, 0.15, 0.065],
    [-0.484, 0.074, 0.15, 0.065],
    [-0.47, 0.074, 0.15, 0.064],
    [-0.46, 0.074, 0.145, 0.059],
    [-0.449, 0.072, 0.122, 0.042],
    [-0.427, 0.068, 0.096, 0.021],
    [-0.396, 0.062, 0.074, 0.003],
    [-0.356, 0.053, 0.061, 0.002],
  ],
  3.24,
  (p, a, y) => {
    const fore = Math.cos(a)
    p.x *= 0.964 + 0.033 * fore + 0.052 * Math.sin(3.2 * fore) - 0.044 * Math.max(0, fore) ** 3
    p.x -= Math.max(0, fore) * 0.0042
    p.z -= 0.043 * Math.max(0, Math.abs(Math.sin(a)) - 0.284) * Math.max(0, fore)
    p.y += Math.max(0, fore) ** 4 * Math.max(0, 1 - Math.abs(y + 0.458) * 33) * 0.0053
  },
)

// Roll the outer edge of the moulded tread into its backing, keeping
// the upper chamfer narrow. The plate under the pad is already closed.
function lug(skin: Skin, depth: number) {
  return offset(skin, (u, v) => -depth * (1 - T.MathUtils.smoothstep(Math.min(u, 1 - u, v, 1 - v), 0, 0.002)))
}

export function linerSole(m: Panels, side: number) {
  // Make room for the bearing at the quarters, and carry the roof
  // of the toe box under the return on the moving jaw.
  const profile = mirror(shoe, side)
  const sole: Skin = (a, y, h) => {
    const p = profile(a, y, h),
      cuff = T.MathUtils.smoothstep(y, -0.469, -0.412)
    p.x *= 0.92 - 0.167 * cuff
    p.z = (0.053 + (p.z - 0.053) * 0.944) * (1 - 0.3 * cuff)
    p.y -= 0.012 * T.MathUtils.smoothstep(p.z, 0.083, 0.146) * T.MathUtils.smoothstep(y, -0.493, -0.46)
    return p
  }
  m.sleeve(sole, F.Carbon, -0.494, -0.36, -0.006, 36, 14)
  m.sleeve(sole, F.Rubber, -0.495, -0.473, -0.004, 36, 4)
  m.sleeve(sole, F.Graphite, -0.485, -0.477, -0.001, 36, 2)
  const heel = cut(sole, 1.996, 2 * pi - 1.996, -0.473, (u) => -0.402 - 0.05 * Math.abs(2 * u - 1))
  m.panel(heel, F.Graphite, -0.001, 16, 6)
  m.panel(cut(heel, 0.312, 0.688, 0.326, 0.872), F.Steel, 0.001, 7, 4, 0.001)
  m.panel(cut(heel, 0.374, 0.626, 0.43, 0.758), F.Rubber, 0.002, 6, 3, 0.001)
  const toe = cut(sole, -1.35, 1.35, -0.477, (u) => -0.45 - 0.013 * Math.abs(2 * u - 1))
  m.panel(toe, F.Rubber, -0.0019, 24, 6, 0.0019)
  const toeCap = cut(toe, 0.071, 0.929, 0.23, (u) => 0.59 + 0.378 * Math.sin(pi * u))
  m.panel(toeCap, F.Shade, -0.0008, 19, 4, 0.0011)
  m.panel(cut(toeCap, 0.077, 0.923, 0.221, 0.428), F.Graphite, 0, 16, 2, 0)
  // Overlapping instep leaves. Keep the highest point clear of the
  // front jaw while the heel rotates through the last part of the lock.
  for (let i = 0; i < 3; i++) {
    const edge = (u: number) => -0.448 + 0.028 * i - 0.018 * (2 * u - 1) ** 2
    const half = (v: number) => 1.728 - 0.213 * (v + i)
    const instep = cut(
      sole,
      (v) => -half(v),
      half,
      edge,
      (u) => edge(u) + 0.026,
    )
    m.panel(instep, F.Graphite, -0.0025, 21, 5, 0.00112)
    m.panel(cut(instep, 0.037, 0.963, 0.116, 0.901), i === 2 ? F.Graphite : F.Shade, -0.0013, 18, 5, 0.001)
  }
  // A continuous rubber outsole, with opposing banks of tread around
  // the recessed guide key. The inboard arch narrows towards the heel.
  // The hot face sits 510 mm below the knee. Leave 7.6 mm behind
  // it for the thermal barrier, even at the tips of the rubber lugs.
  const center = new T.Vector3(0, -0.495, 0.065)
  const down = new T.Vector3(0, -1, 0)
  const treadBed = frame(center, down)
  const bed: Skin = (x, z, h) => treadBed(0.9 * x, 0.921 * z, h)
  m.cap((u) => sole(u * pi * 2, center.y, -0.004), center, down, F.Rubber, 36)
  const tread = [0.036, 0.049, 0.055, 0.056, 0.056, 0.052, 0.048, 0.034]
  for (const dir of sides) {
    for (const [i, width] of tread.entries()) {
      const forefoot = i < 4
      const y = -0.123 + i * 0.031 + (forefoot ? 0 : 0.02)
      const pad: Skin = (u, v, h) => {
        const x = (0.005 + width * u) * dir + (forefoot ? side * 0.005 : 0)
        return bed(x, y + 0.023 * v + (forefoot ? -1 : 1) * (0.011 * u - 0.016 * u ** 3), h)
      }
      m.panel(lug(pad, 0.0031), i === 4 ? F.Exhaust : F.Graphite, 0.006, 6, 2, 0.002)
      m.panel(cut(pad, 0.057, 0.739, 0.13, 0.87), F.Rubber, 0.0074, 4, 2, 0.00096)
    }
  }
  m.panel(cut(bed, -0.047, 0.047, -0.007, 0.017), F.Steel, 0.0035, 6, 2)
  m.panel(cut(bed, -0.037, 0.037, -0.003, 0.013), F.Rubber, 0.0046, 5, 2, 0.001)
  m.panel(cut(bed, -0.016, 0.016, -0.002, 0.012), F.Rescue, 0.0052, 3, 2, 0.0008)
}
export function poweredSole(m: Panels, side: number) {
  const heel = mirror(shoe, side)
  // Sweep the cuff aft to clear the heel contacts.
  const collar = offset(
    heel,
    (a, y) => 0.0058 * T.MathUtils.smoothstep(y, -0.421, -0.375) * T.MathUtils.smoothstep(-Math.cos(a), 0, 1),
  )
  m.sleeve(heel, F.Exhaust, -0.525, -0.439, -0.001, 32, 6, 0)
  m.sleeve(heel, F.Graphite, -0.52, -0.49, 0.002, 30, 3)
  m.sleeve(heel, F.Steel, -0.508, -0.503, 0.003, 32, 2, 0)
  m.sleeve(heel, F.Graphite, -0.5, -0.388, 0.004, 32, 13, 0.002)
  m.sleeve(collar, F.Rubber, -0.414, -0.374, 0.004, 24, 5, 0)
  m.sleeve(collar, F.Graphite, -0.375, -0.368, 0.0055, 28, 3, 0.00071)
  for (let j = 0; j < 2; j++) {
    const y = -0.397 + j * 0.011
    m.sleeve(collar, F.Graphite, y, y + 0.006, 0.006, 22, 2, 0)
  }

  // The toe shield turns up around the front of the foot. Variable lift
  // along the crown produces a flat strike face between the two shoulders.
  const toe = cut(
    heel,
    (v) => -1.47 + 0.468 * v,
    (v) => 1.47 - 0.468 * v,
    (u) => -0.502 + 0.006 * Math.abs(2 * u - 1),
    (u) => -0.449 - 0.014 * Math.abs(2 * u - 1) ** 3,
  )
  m.panel(toe, F.Graphite, 0.009, 21, 8, 0)
  m.panel(cut(toe, 0.023, 0.977, 0.05, 0.944), F.Shade, 0.012, 26, 10, 0.0027)
  const lip = cut(
    toe,
    0.17,
    0.83,
    (u) => 0.016 + 0.088 * Math.abs(u * 2 - 1),
    (u) => 0.446 - 0.113 * Math.abs(u * 2 - 1),
  )
  m.panel(lip, F.Rubber, 0.014, 18, 3, 0.0012)
  m.panel(cut(lip, 0.035, 0.965, 0.152, 0.497), F.Steel, 0.0152, 18, 2, 0.00066)
  const ridge = cut(
    toe,
    (v) => 0.219 + 0.049 * v,
    (v) => 0.781 - 0.049 * v,
    (u) => 0.466 - 0.086 * Math.abs(u * 2 - 1),
    (u) => 0.97 - 0.043 * Math.abs(u * 2 - 1),
  )
  m.panel(ridge, F.Paint, 0.015, 16, 5, 0.0024)
  for (const d of sides) {
    const strip = cut(
      toe,
      (v) => 0.5 + d * (0.282 - 0.038 * v),
      (v) => 0.5 + d * (0.341 + 0.021 * v),
      (u) => 0.368 + 0.078 * u,
      (u) => 0.941 - 0.094 * u,
    )
    m.panel(strip, F.Brass, 0.014, 6, 6, 0.001)
    m.rivet(strip, 0.603, 0.44, 0.014, 0.003, F.Steel, F.Graphite)
  }
  // A raised keel carries the impact over the instep. The stepped upper
  // flange can tuck under the shin as the thrust bearing pivots.
  const arch = offset(
    cut(
      heel,
      (v) => -0.934 - 0.23 * v,
      (v) => 0.934 + 0.23 * v,
      (u) => -0.457 + 0.012 * Math.abs(2 * u - 1) ** 1.22,
      (u) => -0.379 - 0.031 * Math.abs(2 * u - 1) ** 1.7,
    ),
    (u, v) => 0.008 * (1 - Math.abs(u * 2 - 1)) ** 2 * (0.21 + 0.79 * Math.sin(pi * v)),
  )
  m.panel(arch, F.Rubber, 0.008, 18, 9, 0)
  const plate = cut(
    arch,
    (v) => 0.15 - 0.106 * v,
    (v) => 0.85 + 0.106 * v,
    (u) => 0.082 + 0.11 * Math.abs(2 * u - 1),
    (u) => 0.826 - 0.162 * Math.abs(2 * u - 1),
  )
  m.panel(plate, F.Exhaust, 0.011, 18, 8, 0)
  m.panel(cut(plate, 0.032, 0.968, 0.083, 0.93), F.Paint, 0.015, 20, 9, 0.003)
  const guard = cut(
    arch,
    0.088,
    0.912,
    (u) => 0.844 - 0.163 * Math.abs(2 * u - 1),
    (u) => 0.994 - 0.087 * Math.abs(2 * u - 1),
  )
  m.panel(guard, F.Shade, 0.0145, 16, 4, 0.0015)
  m.panel(cut(guard, 0.266, 0.734, 0.113, 0.245), F.Trim, 0.0156, 10, 2, 0)
  for (const d of sides) {
    const sidewall = mirror(heel, d)
    const cheek = cut(
      sidewall,
      (v) => 0.844 + 0.25 * v,
      (v) => 2.5 - 0.111 * v,
      (u) => -0.5 + 0.009 * Math.sin(u * pi),
      (u) => -0.476 + 0.057 * Math.sin(0.6 * pi * u) + 0.012 * u,
    )
    m.panel(cheek, F.Exhaust, 0.0075, 15, 7, 0)
    m.panel(cut(cheek, 0.04, 0.961, 0.054, 0.949), F.Shade, 0.011, 16, 8, 0.002)
    const relief = cut(
      cheek,
      0.187,
      0.86,
      (u) => 0.208 - 0.044 * u,
      (u) => 0.726 - 0.163 * u,
    )
    m.panel(relief, F.Rubber, 0.012, 11, 5, 0)
    for (let j = 0; j < 3; j++) {
      const u = 0.142 + j * 0.26
      m.panel(
        cut(
          relief,
          (v) => u + 0.013 * v,
          (v) => u + 0.073 + 0.013 * v,
          0.105,
          0.877,
        ),
        F.Exhaust,
        0.0137,
        2,
        2,
        0,
      )
    }
    const arm = cut(
      sidewall,
      (v) => 0.696 + 0.649 * v,
      (v) => 1.511 + 0.624 * v,
      (u) => -0.463 + 0.022 * u,
      (u) => -0.416 + 0.024 * u,
    )
    m.panel(arm, F.Graphite, 0.013, 9, 7, 0)
    m.panel(cut(arm, 0.067, 0.923, 0.105, 0.906), F.Shade, 0.015, 10, 6, 0.0014)
    m.rivet(arm, 0.415, 0.61, 0.015, 0.003, F.Silver, F.Exhaust)
    m.rivet(plate, d < 0 ? 0.128 : 0.872, 0.512, 0.015, 0.0037, F.Steel, F.Rubber)
    m.rivet(cheek, 0.913, 0.328, 0.011, 0.0037, F.Silver, F.Rubber)
    // A forged link carries the bearing down to the nozzle surround. Its
    // inboard face turns back under the shoe, including at full ankle pitch.
    const strut: Skin = (u, v, h) => {
      const span = 0.026 + 0.007 * Math.cos(v * pi)
      const z = 0.026 * (1 - v) + (u * 2 - 1) * span
      const y = -0.515 + 0.101 * v + 0.007 * Math.abs(u * 2 - 1) * (1 - v)
      return new T.Vector3(d * side * (0.077 + 0.006 * Math.sin(pi * v) - 0.009 * v + h), y, z)
    }
    m.foil(strut, F.Graphite, F.Exhaust, 0.009, -0.009, 6, 6)
    const sleeve = cut(
      strut,
      (v) => 0.136 - 0.027 * v,
      (v) => 0.864 + 0.027 * v,
      (u) => 0.066 + 0.072 * Math.abs(2 * u - 1),
      0.72,
    )
    m.panel(sleeve, F.Steel, 0.0103, 6, 6, 0.0014)
    m.panel(cut(sleeve, 0.11, 0.89, 0.142, 0.918), F.Shade, 0.0114, 5, 4, 0.0009)
    m.rivet(sleeve, 0.5, 0.417, 0.0114, 0.0055, F.Steel, F.Rubber)
  }
  const counter = cut(heel, 2.17, 4.113, -0.499, (u) => -0.411 - 0.034 * Math.abs(2 * u - 1))
  m.panel(counter, F.Exhaust, 0.009, 16, 8, 0)
  m.panel(cut(counter, 0.04, 0.96, 0.057, 0.96), F.Edge, 0.011, 16, 8, 0.0016)
  m.panel(cut(counter, 0.31, 0.69, 0.178, 0.94), F.Graphite, 0.014, 7, 4)
  const heelVent = cut(counter, 0.364, 0.636, 0.272, 0.872)
  m.panel(heelVent, F.Rubber, 0.015, 7, 5, 0.001)
  for (let i = 0; i < 3; i++) {
    const y = 0.167 + 0.287 * i
    m.panel(cut(heelVent, 0.041, 0.959, y, y + 0.106), i === 2 ? F.Trim : F.Exhaust, 0.0167, 7, 2, 0)
  }
  for (const d of sides) m.rivet(counter, d < 0 ? 0.231 : 0.769, 0.52, 0.011, 0.004, F.Silver, F.Graphite)
  tread(m, heel)
}
function tread(m: Panels, heel: Skin) {
  const rubber = 0.012
  const sole = frame(
    new T.Vector3(0, -shinLength - treadDrop + rubber, nozzleOffset[2]),
    new T.Vector3(0, -1, 0),
  )
  // Follow the footprint back to the circular throat. Do not cap the
  // exhaust with a plane through its centre.
  m.panel(
    (u, v, h) => {
      const p = heel(u * pi * 2, -0.519, -0.001)
      p.z -= nozzleOffset[2]
      const length = Math.hypot(p.x, p.z)
      const f = v + ((1 - v) * 0.056) / length
      return p.set(p.x * f, nozzleOffset[1] - shinLength - h, p.z * f + nozzleOffset[2])
    },
    F.Exhaust,
    0,
    44,
    4,
    0,
    true,
  )
  for (let i = 0; i < 4; i++) {
    const z = -0.169 + i * 0.032
    const width = i === 0 ? 0.091 : 0.118
    const span = i === 3 ? 0.0143 : 0.023
    m.panel(
      lug((u, v, h) => sole((u - 0.5) * width, z + span * v + 0.01 * Math.abs(2 * u - 1), h), 0.0054),
      F.Rubber,
      rubber,
      9,
      3,
      0.0018,
    )
  }
  m.panel(
    lug((u, v, h) => sole((u - 0.5) * 0.086, 0.063 + v * 0.018 - 0.008 * Math.abs(2 * u - 1), h), 0.0054),
    F.Rubber,
    rubber,
    8,
    3,
    0.0018,
  )
  m.socket(
    sole,
    [
      [0.064, -0.006, F.Graphite],
      [0.06, 0.005, F.Exhaust],
      [0.057, 0.009, F.Steel],
      [0.054, 0.009, F.Graphite],
      [0.051, 0.004, F.Brass],
      [0.046, 0.004, F.Exhaust],
      [0.043, -0.005, F.Graphite],
      [0.041, -0.004, F.Exhaust],
      [0.039, -0.002, F.Silver],
      [0.037, -0.002, F.Steel],
      [0.034, -0.007, F.Brass],
      [0, -0.007, F.White],
    ],
    40,
  )
  for (let i = 0; i < 16; i++) {
    const a = (i * pi) / 8
    m.socket(
      sole,
      [
        [0.056, 0.009, F.Graphite],
        [0.051, 0.008, F.Steel],
        [0.045, 0.002, F.Exhaust],
      ],
      3,
      a,
      a + 0.326,
    )
  }
}
