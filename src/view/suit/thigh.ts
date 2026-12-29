import type { Vector3 } from 'three'
import { Finish as F } from './finish'
import { clamshell } from './clamshell'
import { cut, hull, mirror, offset, Panels, pi, section, type Skin } from './surface'

const femur = hull(
  [
    [-0.45, 0.062, 0.064, -0.01],
    [-0.394, 0.071, 0.073, -0.01],
    [-0.315, 0.078, 0.092, -0.011, 0.003],
    [-0.234, 0.089, 0.111, -0.005, 0.006],
    [-0.148, 0.098, 0.122, -0.008, 0.007],
    [-0.081, 0.101, 0.123, -0.015, 0.008],
    [-0.024, 0.099, 0.118, -0.019, 0.008],
    [0.013, 0.081, 0.098, -0.021, 0.006],
    [0.048, 0.058, 0.062, -0.012],
  ],
  2.21,
  (p, a, y) => {
    const front = Math.max(0, Math.cos(a))
    const x = Math.sin(a)
    const adductor = Math.exp(-(((y + 0.293) * 11) ** 2) - 10 * (x + 0.41) ** 2)
    const crown = Math.exp(-(((y + 0.16) * 7.1) ** 2) - 7 * (x - 0.32) ** 2)
    p.z += front * (0.008 * adductor + 0.011 * crown)
    p.z -= Math.max(0, -Math.cos(a)) ** 3 * 0.008 * Math.exp(-(((y + 0.092) * 9) ** 2))
  },
)

// One curved race supplies the shoe, its cable end and the contact spark.
// The first eye faces aft, the second forward, like the sliding shells.
function thighForm(side: number) {
  const s = mirror(femur, side)
  // The socket rises over the greater trochanter on the outside.
  // The inboard scallop clears the opposite hip at full flexion.
  const guard = cut(
    s,
    (v) => -0.86 - 0.176 * v + 0.094 * Math.cos(v * pi * 2),
    (v) => 2.535 + 0.334 * v,
    (u) =>
      -0.367 +
      0.035 * (1 - u) ** 21 +
      0.052 * Math.sin(pi * u * 0.932) +
      0.016 * u -
      0.026 * Math.sin(pi * u) ** 3,
    (u) => -0.126 + 0.092 * Math.sin(pi * u * 0.83) + 0.008 * u,
  )
  const ham = offset(
    cut(
      s,
      (v) => 2.665 - 0.342 * v + 0.22 * v * v,
      (v) => 3.866 + 0.47 * v - 0.111 * v * v,
      (u) => -0.364 + 0.04 * Math.abs(2 * u - 1),
      (u) => -0.06 - 0.077 * u ** 2.16,
    ),
    (u, v) => 0.0065 * Math.sin(u * pi) ** 2 * Math.sin(v * pi),
  )
  const slides = [cut(ham, 0.184, 0.781, 0.193, 0.733), cut(guard, 0.166, 0.374, 0.195, 0.718)]
  const eyes = slides.map(
    (track, j): Skin =>
      (x, y, h) =>
        track(0.5 + x / (j ? 0.071 : 0.086), 0.471 + y / (j ? 0.116 : 0.121), (j ? 0.0089 : 0.0129) + h),
  )
  return { s, guard, ham, slides, eyes }
}
const raceDepth = 0.0125
const forms = [thighForm(1), thighForm(-1)]
const stops = forms.map((form) => form.eyes.map((eye) => eye(0, 0, 0.0029 - raceDepth)))
export function thighEye(id: number, j: number, point: Vector3) {
  return point.copy(stops[id - 5][j])
}
export function thigh(m: Panels, side: number) {
  const { s, guard, ham, slides, eyes } = forms[side > 0 ? 0 : 1]
  for (const [j, face] of [ham, guard].entries()) {
    const front = face === guard,
      lift = (front ? 0.004 : 0.008) - raceDepth
    const base = cut(face, front ? 0.023 : 0.048, front ? 0.967 : 0.955, 0.056, 0.944)
    const panel = cut(
      base,
      (v) => 0.025 + 0.064 * Math.abs(v * 2 - 1) ** 3,
      (v) => 0.947 - 0.125 * Math.abs(v * 2 - 1) ** 3,
      (u) => (front ? 0.029 : 0.119) + 0.114 * Math.abs(u * 2 - 1) ** 1.3,
      (u) => 0.981 - 0.047 * Math.abs(u * 2 - 1) ** 3,
    )
    m.panel(panel, front ? F.Paint : F.Shade, lift + 0.0018, front ? 22 : 15, 14, 0.001)
    const track = slides[j]
    // Form the chamfer across the web before turning in the ends.
    // Interpolating all four tapers at once folds the narrow corner.
    const web = cut(
      track,
      (v) => 0.157 * Math.abs(2 * v - 1) ** 4,
      (v) => 1 - 0.221 * Math.abs(2 * v - 1) ** 5,
      0,
      1,
    )
    const rail = cut(
      web,
      0,
      1,
      (u) => 0.099 * Math.abs(u * 2 - 1) ** 2,
      (u) => 0.98 - 0.145 * u * u,
    )
    m.panel(rail, F.Rubber, lift + 0.0027, 7, 9, 0.00065)
    m.panel(cut(rail, 0.073, 0.924, 0.026, 0.952), F.Steel, lift + 0.0033, 7, 8, 0.0006)
    m.panel(cut(rail, 0.14, 0.876, 0.064, 0.932), F.Graphite, lift + 0.004, 6, 8, 0.00053)
    for (const k of [0.226, 0.69]) {
      const spur = cut(rail, k, k + 0.074, 0.13, 0.825)
      m.panel(spur, F.Rubber, lift + 0.0045, 2, 6, 0.00032)
      m.panel(cut(spur, 0.07, 0.933, 0.192, 0.94), F.Brass, lift + 0.0047, 2, 5, 0.0002)
    }
    const seat: Skin = (x, y, h) => eyes[j](x, y, h - raceDepth)
    m.socket(
      seat,
      [
        [0.021, 0, F.Graphite],
        [0.019, 0.001, F.Rubber],
        [0.016, 0.002, F.Steel],
        [0.014, 0.003, F.Brass],
        [0.012, 0.0015, F.Rubber],
        [0.01, 0.0025, F.Exhaust],
        [0.007, 0.0027, F.Steel],
        [0, 0.0029, F.Rubber],
      ],
      16,
    )
    m.rivet(rail, 0.5, 0.812, lift + 0.0043, 0.003, F.Silver, F.Rubber)
    m.panel(cut(rail, 0.342, 0.678, 0.138, 0.213), F.Rescue, lift + 0.0051, 3, 1, 0.00023)
    const latch = cut(
      panel,
      0.046,
      0.94,
      (u) => 0.822 - 0.133 * u + 0.055 * Math.sin(u * pi),
      (u) => 0.864 - 0.133 * u + 0.055 * Math.sin(u * pi),
    )
    m.panel(latch, F.Graphite, lift + 0.00292, front ? 28 : 18, 2, 0.00047)
    if (front) {
      const runner = cut(
        base,
        (v) => 0.601 + 0.088 * v,
        (v) => 0.764 + 0.096 * v,
        0.119,
        0.839,
      )
      m.panel(runner, F.Graphite, lift + 0.0027, 6, 9, 0.00087)
      m.panel(cut(runner, 0.19, 0.833, 0.115, 0.887), F.Trim, lift + 0.0036, 4, 7, 0.0006)
      m.panel(cut(runner, 0.42, 0.74, 0.138, 0.831), F.Rubber, lift + 0.0043, 3, 7, 0.00035)
    }
  }
  const fitting = m.end
  // Cut the seat into the inner layer. A full-diameter sleeve
  // would put both the hooks and the toe of the return inside the leg.
  const wrap: Skin = (a, y, h) => {
    const range = Math.min(1, Math.max(0, (y + 0.44) / 0.07), Math.max(0, (0.036 - y) / 0.088))
    const inside = Math.min(1, Math.max(0, (1 + Math.sin(a)) / 0.34))
    const depth = inside * inside * (3 - 2 * inside) * 0.0135 * range * range * (3 - 2 * range)
    return s(a, y, h - depth)
  }

  m.sleeve(wrap, F.Carbon, -0.444, 0.041, 0, 32, 17)
  // Sliding return lips follow the edge of the hip cup.
  for (let j = 0; j < 3; j++) {
    const seam = (u: number) => {
      const a = pi * (2 * u - 1)
      return -0.083 + 0.042 * Math.sin(a) - 0.009 * Math.cos(a) - 0.005 * Math.cos(2 * a) + j * 0.021
    }
    m.sleeve(wrap, j === 1 ? F.Carbon : F.Rubber, seam, (u) => seam(u) + 0.015, 0.004, 34, 2, 0.0017)
  }
  for (let j = 0; j < 4; j++) {
    const y = -0.42 + j * 0.018
    m.panel(cut(wrap, 1.15, 4.37, y, y + 0.012), F.Graphite, 0.004, 19, 2, 0.001)
  }
  // A sprung tongue follows the quadriceps over the top of the
  // kneecap. The lower lip can pass beneath it in extension.
  const tongue = cut(
    wrap,
    (v) => -1.121 + 0.169 * v,
    (v) => 1.459 - 0.171 * v,
    (u) => -0.43 + 0.024 * Math.abs(2 * u - 1) ** 1.35,
    (u) => -0.353 - 0.013 * Math.sin(pi * u),
  )
  m.panel(tongue, F.Rubber, 0.0021, 15, 6, 0.0013)
  for (let i = 0; i < 3; i++) {
    const f = (u: number) => 0.102 + i * 0.246 + 0.12 * Math.abs(2 * u - 0.93) ** 1.16
    const bar = cut(tongue, 0.064, 0.952, f, (u) => f(u) + 0.19)
    m.panel(bar, F.Graphite, 0.0048, 12, 2, 0.0015)
    m.panel(cut(bar, 0.055, 0.936, 0.681, 0.877), F.Steel, 0.0051, 10, 1, 0.00029)
  }
  for (const x of [0.122, 0.742]) {
    const tie = cut(tongue, x, x + 0.106, 0.238, 0.984)
    m.panel(tie, F.Rubber, 0.0061, 4, 5, 0.0011)
    m.panel(cut(tie, 0.214, 0.769, 0.23, 0.801), F.Graphite, 0.0068, 3, 4, 0.00053)
  }
  const split = m.end
  m.panel(guard, F.Graphite, 0.004, 27, 15, 0.0025)
  m.panel(ham, F.Graphite, 0.008, 15, 12, 0.002)
  m.panel(cut(guard, 0.039, 0.959, 0.042, 0.966), F.Shade, 0.007, 25, 12)
  // Two offset crowns model the teardrop of the inner quadriceps
  // and the long ridge that runs into the lateral joint.
  const quad = offset(
    cut(
      guard,
      (v) => 0.027 + 0.081 * v ** 1.32,
      (v) => 0.654 - 0.176 * v + 0.072 * Math.sin(pi * v),
      (u) => 0.012 + 0.163 * Math.abs(2 * u - 1.04) ** 1.31,
      (u) => 0.963 - 0.048 * Math.abs(2 * u - 1.13) ** 1.44,
    ),
    (u, v) =>
      0.008 * Math.sin(pi * u) ** 2 * Math.sin(pi * v) +
      0.006 * Math.sin(pi * u) * Math.sin(pi * v) ** 2 * Math.cos(3.4 * pi * u + v * 1.67),
  )
  m.panel(quad, F.Trim, 0.011, 28, 21, 0.00256)
  const blade = cut(
    quad,
    (v) => 0.608 + 0.083 * v + 0.068 * v * v,
    (v) => 0.93 + 0.053 * v,
    (u) => 0.114 + 0.151 * u,
    (u) => 0.846 - 0.03 * Math.sin(pi * u),
  )
  m.panel(blade, F.Paint, 0.013, 10, 14, 0.0018)
  m.panel(
    cut(
      blade,
      (v) => 0.739 - 0.37 * v,
      0.852,
      0.094,
      (u) => 0.939 - 0.163 * u,
    ),
    F.Graphite,
    0.014,
    4,
    11,
    0.0008,
  )
  m.panel(
    cut(
      blade,
      (v) => 0.754 - 0.266 * v,
      0.796,
      0.155,
      (u) => 0.849 - 0.211 * u,
    ),
    F.Trim,
    0.0153,
    3,
    11,
    0.0006,
  )

  // The front spar terminates in a recessed, slanted two-pin clevis.
  const latch = cut(
    quad,
    (v) => 0.068 + 0.038 * v,
    (v) => 0.707 + 0.017 * v,
    (u) => 0.748 + 0.066 * u + 0.038 * Math.sin(u * pi),
    (u) => 0.923 + 0.01 * u,
  )
  m.panel(latch, F.Graphite, 0.014, 15, 6, 0.0018)
  const lip = cut(
    latch,
    0.049,
    0.958,
    (u) => 0.133 + 0.057 * u,
    (u) => 0.904 - 0.03 * u,
  )
  m.panel(lip, F.Shade, 0.016, 12, 5, 0.0015)
  m.panel(
    cut(
      lip,
      (v) => 0.193 + 0.01 * v,
      (v) => 0.769 + 0.023 * v,
      (u) => 0.379 + 0.091 * u,
      (u) => 0.664 - 0.043 * u,
    ),
    F.Rubber,
    0.017,
    9,
    2,
    0.00055,
  )
  for (const u of [0.112, 0.872]) m.rivet(lip, u, 0.461, 0.016, 0.0038, F.Steel, F.Rubber)
  m.rivet(quad, 0.153, 0.172, 0.011, 0.0035, F.Steel, F.Graphite)

  // Keep the distal bevel parallel to the patella as the leg bends.
  const collar = cut(
    s,
    (v) => -0.846 + 0.117 * v,
    (v) => 1.646 + 0.284 * v,
    (u) => -0.383 + 0.052 * Math.abs(2 * u - 0.82) ** 1.12,
    (u) => -0.329 + 0.048 * Math.abs(2 * u - 0.79),
  )
  m.panel(collar, F.Graphite, 0.008, 18, 5, 0.0025)
  m.panel(cut(collar, 0.043, 0.944, 0.118, 0.794), F.Shade, 0.011, 17, 5, 0.002)
  m.panel(
    cut(
      collar,
      (v) => 0.614 + 0.13 * v,
      0.925,
      (u) => 0.216 + 0.131 * u,
      0.54,
    ),
    F.Trim,
    0.013,
    6,
    3,
    0.001,
  )

  const strut = cut(
    guard,
    (v) => 0.695 - 0.176 * v + 0.069 * Math.sin(pi * v),
    (v) => 0.846 - 0.053 * v,
    (u) => 0.241 - 0.125 * u,
    (u) => 0.893 + 0.056 * Math.sin(pi * u),
  )
  m.panel(strut, F.Steel, 0.009, 9, 12)
  m.panel(
    cut(strut, 0.061, 0.949, (u) => 0.088 - 0.063 * u, 0.913),
    F.Graphite,
    0.011,
    9,
    9,
    0.002,
  )
  m.panel(
    cut(
      strut,
      (v) => 0.154 + 0.059 * v,
      (v) => 0.884 - 0.423 * v,
      0.126,
      (u) => 0.8 + 0.064 * u,
    ),
    F.Trim,
    0.013,
    7,
    11,
    0.0018,
  )
  m.rivet(strut, 0.721, 0.814, 0.011, 0.006, F.Steel, F.Graphite)

  m.panel(cut(ham, 0.055, 0.936, 0.051, 0.948), F.Shade, 0.011, 15, 12, 0.0023)
  const tendon = cut(
    ham,
    (v) => 0.24 - 0.188 * v + 0.058 * v * v,
    (v) => 0.704 + 0.279 * v - 0.197 * v * v,
    (u) => 0.099 + 0.075 * u,
    (u) => 0.817 + 0.143 * u - 0.256 * u * u,
  )
  m.panel(tendon, F.Graphite, 0.014, 11, 10, 0.0023)
  m.panel(
    cut(
      tendon,
      (v) => 0.107 + 0.036 * v,
      (v) => 0.764 - 0.246 * v,
      0.092,
      0.939,
    ),
    F.Steel,
    0.0156,
    6,
    10,
    0.0014,
  )
  m.panel(
    cut(
      tendon,
      (v) => 0.593 - 0.209 * v,
      (v) => 0.808 - 0.207 * v,
      0.175,
      0.841,
    ),
    F.Rubber,
    0.0158,
    3,
    7,
    0.0011,
  )
  m.rivet(ham, 0.838, 0.812, 0.011, 0.0046, F.Steel, F.Rubber)
  // Interior shoes face the receiver. Skip the returns once both pins
  // bear on their stops. The uncut outer index covers them in flight.
  const end = m.end
  for (const [j, face] of [ham, guard].entries()) {
    const lift = j ? 0.0055 : 0.0094
    const bed: Skin = (u, v, h) => face(u, v, lift - h)
    const lining = cut(bed, 0.064, 0.932, 0.075, 0.92)
    m.panel(lining, F.Carbon, 0.0007, j ? 18 : 11, 7, 0.0004)
    const rib: Skin = (u, v, h) => slides[j](u, v, lift - h)
    m.panel(rib, F.Steel, 0.0016, 5, 8, 0.00053)
    m.panel(cut(rib, 0.096, 0.929, 0.051, 0.947), F.Rubber, 0.0022, 4, 6, 0.00038)
    for (const u of [0.186, 0.704]) {
      m.panel(cut(rib, u, u + 0.113, 0.096, 0.929), F.Brass, 0.0029, 2, 5, 0.00034)
    }
    const socket: Skin = (x, y, h) => eyes[j](x, y, -0.0057 - h)
    m.socket(
      socket,
      [
        [0.022, 0, F.Rubber],
        [0.02, 0.0025, F.Steel],
        [0.016, 0.0032, F.Brass],
        [0.012, 0.003, F.Graphite],
        [0.008, 0.0021, F.Rubber],
        [0, 0.0021, F.Exhaust],
      ],
      14,
    )
  }
  return { fitting, split, end }
}

// Assemble the thigh on the original continuous index. The two covers
// occupy the last part of that same skin, split fore and aft for travel.
export function thighArmor(side: number) {
  const panels = new Panels()
  const start = panels.end
  const { fitting, split, end } = thigh(panels, side)
  const joined = panels.mesh()
  const halves = clamshell(joined, 2, -0.012, split)
  for (const [name, attr] of Object.entries(halves[0].attributes)) joined.setAttribute(name, attr)
  joined.setDrawRange(fitting.indices, end.indices - fitting.indices)
  const open = section(joined, start, split)
  return { joined, open, halves }
}
