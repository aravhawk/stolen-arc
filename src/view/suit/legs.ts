import { Vector3 } from 'three'
import { Finish as F } from './finish'
import { bearing } from './bearing'
import { shinLength } from './sole'
import { cut, hull, mirror, offset, Panels, pi, section, sides, type Skin } from './surface'

const tibia = hull(
  [
    [-0.455, 0.053, 0.072, 0.011],
    [-0.391, 0.052, 0.061],
    [-0.306, 0.053, 0.063, -0.006],
    [-0.21, 0.061, 0.077, -0.013],
    [-0.134, 0.072, 0.088, -0.019],
    [-0.082, 0.073, 0.078, -0.012],
    [-0.027, 0.066, 0.071],
    [0.024, 0.065, 0.07],
    [0.052, 0.042, 0.047],
  ],
  2.31,
)
const shoes = [-0.367, -0.301, -0.235, -0.169]
// Radial section around the rolling knee. A short return on the lower
// lip keeps the guard over the slide when the leg is straight.
const patella: Skin = (a, y, h) => {
  const angle = 7.68 * y + 0.095
  const ca = Math.cos(a),
    sa = Math.sin(a)
  const radius =
    (0.089 + 0.021 * Math.max(0, -y / 0.115) ** 2) * (0.253 + 0.747 * ca ** 0.722) +
    0.003 * ca ** 17 +
    h * (0.39 + 0.61 * ca)
  return new Vector3(
    (0.078 + 0.76 * h) * Math.sign(sa) * Math.abs(sa) ** 0.842,
    radius * Math.sin(angle),
    radius * Math.cos(angle),
  )
}

export function greave() {
  const m = new Panels()
  const start = m.end
  const split = leg(m, 1)
  const seated = m.mesh()
  const open = section(seated, start, m.end)
  seated.setDrawRange(0, split.indices)
  return { open, seated }
}

export function kneeShield(m: Panels, side: number) {
  bearing(m, side, 0.068, 0, 0)
  // A pair of return arms bear against the rim of the hub on the outside
  // and ride the inner slide on the opposite cheek.
  for (const dir of sides) {
    const cheek: Skin = (u, v, h) => {
      const angle = (v - 0.53) * (0.729 + 0.119 * u)
      const radius = 0.029 + 0.035 * u
      return new Vector3(
        (0.071 + 0.0045 * u * u + h) * side * dir,
        radius * Math.sin(angle),
        radius * Math.cos(angle),
      )
    }
    m.foil(cheek, F.Graphite, F.Exhaust, 0.002, -0.002, 7, 6, 0.0012)
    m.panel(cut(cheek, 0.202, 0.884, 0.223, 0.777), F.Steel, 0.0027, 6, 5, 0.00069)
    m.panel(cut(cheek, 0.32, 0.81, 0.383, 0.617), F.Exhaust, 0.0031, 4, 2, 0.00038)
  }
  // Taper the lower lip to follow the moving slide.
  const knee = cut(
    mirror(patella, side),
    (v) => -1.09 - 0.259 * Math.sin(v * pi) ** 2,
    (v) => 1.09 + 0.259 * Math.sin(v * pi) ** 2,
    (u) => -0.115 + 0.062 * Math.abs(u * 2 - 1),
    (u) => 0.043 - 0.022 * (u * 2 - 1) ** 2,
  )
  m.foil(knee, F.Graphite, F.Exhaust, 0.003, -0.00738, 26, 14, 0.00174)
  m.panel(cut(knee, 0.035, 0.965, 0.033, 0.939), F.Steel, 0.005, 22, 11)
  m.panel(cut(knee, 0.051, 0.949, 0.067, 0.9), F.Shade, 0.007, 22, 10)
  const cap = cut(
    knee,
    (v) => 0.119 - 0.038 * v,
    (v) => 0.881 + 0.038 * v,
    (u) => 0.114 + 0.156 * Math.abs(u * 2 - 1),
    (u) => 0.909 - 0.08 * Math.abs(u * 2 - 1),
  )
  m.panel(cap, F.Paint, 0.011, 18, 9, 0.0034)
  m.panel(cut(cap, 0.114, 0.886, 0.026, 0.095), F.Brass, 0.0118, 14, 2, 0.0006)
  for (const dir of sides) {
    const start = dir < 0 ? 0.067 : 0.933
    m.rivet(knee, start, 0.544, 0.007, 0.0044, F.Silver, F.Rubber)
  }
}

export function leg(m: Panels, side: number) {
  const s = mirror(tibia, side)
  m.sleeve(s, F.Carbon, -0.432, 0.05, -0.002, 26, 14)
  // At full compression the ends of the thigh and shin diverge. A
  // concentric shroud closes the interior behind the moving shield.
  const shroud: Skin = (u, v, h) => {
    const a = 2.929 * v - 0.421
    const w = 2 * u - 1
    const r = 0.063 - 0.011 * w ** 4 + h
    return new Vector3(0.063 * w, r * Math.sin(a), r * Math.cos(a))
  }
  m.foil(shroud, F.Graphite, F.Carbon, 0, -0.004, 14, 22, 0.0014)
  for (const x of [0.109, 0.862]) {
    m.panel(cut(shroud, x, x + 0.029, 0.052, 0.964), F.Steel, 0.00091, 2, 21, 0.00054)
  }
  // The slide under the rolling cap carries three overlapping lips.
  const slide = cut(
    s,
    (v) => -0.862 - 0.068 * v,
    (v) => 0.862 + 0.068 * v,
    (u) => -0.113 + 0.036 * Math.abs(2 * u - 1),
    (u) => -0.018 - 0.012 * Math.abs(2 * u - 1),
  )
  m.panel(slide, F.Graphite, 0.0042, 16, 8, 0.00145)
  for (let j = 0; j < 3; j++) {
    const edge = (u: number) => 0.062 + j * 0.266 + 0.154 * Math.abs(2 * u - 1)
    const leaf = cut(slide, 0.038, 0.962, edge, (u) => edge(u) + 0.231)
    m.panel(leaf, F.Shade, 0.0058, 16, 4, 0.00121)
    m.panel(cut(leaf, 0.146, 0.854, 0.633, 0.827), F.Steel, 0.00612, 13, 2, 0.00029)
  }
  // The boot covers the contact bed but leaves the joint exposed.
  const split = m.end
  shinBed(m, s)
  return split
}

function shinBed(m: Panels, s: Skin) {
  m.sleeve(s, F.Carbon, -0.391, -0.084, 0, 30, 17, 0)
  for (const a of [0, pi]) {
    const arc = (v: number) => (a === 0 ? 0.733 - 0.18 * v : 0.627 - 0.268 * v)
    const shield = cut(
      s,
      (v) => a - arc(v),
      (v) => a + arc(v),
      (u) => -0.363 + 0.034 * (2 * u - 1) ** 2,
      (u) => -0.124 - 0.029 * (2 * u - 1) ** 2,
    )
    m.panel(shield, F.Graphite, 0.00146, 14, 13, 0.00112)
    const blade = cut(
      shield,
      (v) => 0.047 + 0.112 * (1 - v) ** 2,
      (v) => 0.953 - 0.112 * (1 - v) ** 2,
      0.041,
      0.968,
    )
    m.panel(blade, F.Shade, 0.0024, 14, 13, 0.00088)
    m.panel(cut(blade, 0.453, 0.547, 0.096, 0.921), F.Steel, 0.00265, 3, 12, 0.00024)
  }
  for (const side of sides) {
    const shank = mirror(s, side)
    const brace = cut(
      shank,
      (v) => 0.982 - 0.42 * v,
      (v) => 2.317 + 0.28 * v,
      -0.378,
      -0.126,
    )
    m.panel(brace, F.Graphite, 0.00128, 11, 11, 0.00157)
    m.panel(cut(brace, 0.079, 0.929, 0.019, 0.98), F.Rubber, 0.00184, 9, 11, 0)
    m.panel(cut(brace, 0.769, 0.861, 0.024, 0.984), F.Shade, 0.00221, 2, 11, 0)
    for (const y of shoes) {
      const pad = cut(
        shank,
        (v) => 1.037 + 0.156 * (1 - v),
        (v) => 2.201 - 0.136 * (1 - v),
        (u) => y - 0.004 - 0.004 * u,
        (u) => y + 0.026 - 0.004 * u,
      )
      m.panel(pad, F.Graphite, 0.00265, 6, 2, 0.00059)
      m.panel(cut(pad, 0.099, 0.67, 0.126, 0.862), F.Steel, 0.00309, 5, 2, 0)
      m.panel(cut(pad, 0.12, 0.558, 0.21, 0.75), F.Exhaust, 0.00339, 4, 2, 0)
      m.panel(cut(pad, 0.711, 0.86, 0.474, 0.725), F.Brass, 0.00394, 2, 1, 0)
    }
  }
}

// Spring contacts sit on the inside of each open jaw. The brass stops
// register against the rubber shoes just before the boot seats.
export function shoeRails(m: Panels) {
  for (const side of sides) contacts(m, side)
  // Insulating race across the inside heel, open at the jaw split.
  const rail: Skin = (a, y, h) => tibia(a, y, 0.0064 - h)
  const jumper = cut(rail, pi - 0.428, pi + 0.428, -0.294, -0.269)
  m.foil(jumper, F.Exhaust, F.Graphite, 0.00174, 0.00034, 14, 4, 0.00068)
  m.panel(cut(jumper, 0.054, 0.946, 0.247, 0.761), F.Brass, 0.00221, 13, 3, 0.00055)
  m.panel(cut(jumper, 0.204, 0.796, 0.382, 0.614), F.Amber, 0.00245, 9, 2, 0.00031)
}
function contacts(m: Panels, side: number) {
  const shell = mirror(tibia, side)
  const inner: Skin = (a, y, h) => shell(a, y, 0.00644 - h)
  const slot = cut(inner, 0.451, 2.67, -0.383, -0.102)
  m.panel(slot, F.Rubber, 0.00093, 16, 8, 0.00055)
  for (const start of [0.116, 0.721]) {
    const rail = cut(slot, start, start + 0.147, 0.025, 0.98)
    m.panel(rail, F.Steel, 0.00163, 4, 9, 0.00047)
    m.panel(cut(rail, 0.205, 0.796, 0.027, 0.964), F.Graphite, 0.00187, 3, 6, 0.0002)
    m.panel(cut(rail, 0.377, 0.602, 0.054, 0.939), F.Brass, 0.00212, 2, 6, 0.00019)
  }
  for (const y of shoes) {
    const dog = cut(inner, 1.07, 2.189, y - 0.001, y + 0.025)
    m.panel(dog, F.Steel, 0.00181, 12, 2, 0.0006)
    m.panel(cut(dog, 0.076, 0.924, 0.119, 0.85), F.Brass, 0.00234, 11, 2, 0.00042)
    m.panel(cut(dog, 0.389, 0.892, 0.269, 0.662), F.Rubber, 0.0027, 7, 2, 0.00029)
  }
}

export function boot(m: Panels, side: number) {
  const s = mirror(tibia, side)
  // Leave the skirt short of the kneecap as it rolls over the slide.
  m.sleeve(s, F.Graphite, -0.41, -0.097, 0.00735, 32, 16)
  for (let i = 0; i < 3; i++) {
    const y = -0.4 + i * 0.015
    m.sleeve(s, i === 2 ? F.Steel : F.Rubber, y, y + 0.012, 0.008, 24, 2, 0.001)
  }
  const high = (u: number) =>
    -0.086 - 0.031 * Math.cos(2 * pi * (u - 0.5)) + 0.016 * Math.sin(2 * pi * u) ** 2
  const low = (u: number) => -0.351 - 0.028 * Math.sin(2 * pi * u) ** 2
  m.sleeve(s, F.Shade, low, high, 0.01, 36, 17, 0.002)
  const wrap = cut(
    s,
    (v) => -0.89 - 0.33 * v,
    (v) => 0.89 + 0.33 * v,
    (u) => -0.349 - 0.024 * Math.abs(u * 2 - 1),
    (u) => -0.122 + 0.068 * Math.abs(u * 2 - 1),
  )
  m.panel(wrap, F.Graphite, 0.012, 22, 16)
  const shin = offset(
    cut(wrap, 0.045, 0.955, 0.039, 0.971),
    (u, v) => 0.007 * (1 - Math.abs(2 * u - 1)) ** 4 * (0.5 + 0.5 * v),
  )
  m.panel(shin, F.Paint, 0.015, 22, 14, 0.0025)
  for (const dir of sides) {
    const skirt = cut(
      mirror(s, dir),
      (v) => 0.726 + 0.31 * v,
      (v) => 1.887 + 0.25 * v,
      (u) => -0.358 - 0.036 * Math.sin(pi * u),
      (u) => -0.094 + 0.027 * Math.sin(u * pi),
    )
    m.panel(skirt, F.Graphite, 0.015, 14, 14)
    m.panel(cut(skirt, 0.024, 0.962, 0.031, 0.976), F.Shade, 0.017, 14, 12)
    const rail = cut(
      skirt,
      (v) => 0.053 + 0.12 * v,
      (v) => 0.413 + 0.06 * v,
      (u) => 0.073 + 0.14 * u,
      (u) => 0.9 + 0.068 * u,
    )
    m.panel(rail, F.Trim, 0.019, 6, 11)
    const duct = cut(skirt, (v) => 0.496 + 0.047 * v, 0.891, 0.246, 0.896)
    m.panel(duct, F.Rubber, 0.0183, 6, 11, 0.0008)
    for (let i = 0; i < 5; i++) {
      const y = 0.43 + i * 0.116
      m.panel(
        cut(
          duct,
          0.05,
          0.953,
          (u) => y + 0.063 * u,
          (u) => y + 0.049 + 0.063 * u,
        ),
        i === 0 ? F.Brass : F.Steel,
        0.0204,
        6,
        2,
        0.001,
      )
    }
    m.panel(cut(skirt, 0.552, 0.819, 0.098, 0.189), F.Graphite, 0.0186, 5, 4, 0.0007)
    m.rivet(skirt, 0.684, 0.142, 0.0186, 0.0047, F.Silver, F.Rubber)
    const strake = cut(
      mirror(shin, dir),
      (v) => 0.578 + 0.103 * v,
      (v) => 0.675 + 0.21 * v,
      (u) => 0.044 + 0.193 * u,
      (u) => 0.841 + 0.113 * u,
    )
    m.panel(strake, F.Trim, 0.0165, 5, 11, 0.0012)
  }
  const ankle = cut(
    s,
    -0.983,
    0.983,
    (u) => -0.401 + 0.027 * Math.abs(u * 2 - 1),
    (u) => -0.326 - 0.022 * Math.abs(u * 2 - 1),
  )
  m.panel(ankle, F.Graphite, 0.013, 16, 6)
  m.panel(cut(ankle, 0.041, 0.959, 0.161, 0.926), F.Shade, 0.016, 16, 5)
  m.panel(cut(ankle, 0.126, 0.874, 0.734, 0.81), F.Trim, 0.017, 13, 2, 0.0005)
  // The stem ends in the outer shoe race, clear of the moving ankle.
  bearing(m, side, 0.049, -shinLength, 0, 0.075, 0.019)
  const spine = cut(
    s,
    (v) => 2.27 - 0.236 * v,
    (v) => 4.013 + 0.236 * v,
    (u) => -0.39 + 0.022 * Math.abs(u * 2 - 1),
    (u) => -0.212 - 0.023 * Math.abs(u * 2 - 1),
  )
  m.panel(spine, F.Graphite, 0.012, 16, 9)
  const brace = cut(
    spine,
    (v) => 0.105 - 0.042 * v,
    (v) => 0.895 + 0.042 * v,
    (u) => 0.051 + 0.037 * Math.abs(u * 2 - 1),
    (u) => 0.446 + 0.39 * Math.abs(u * 2 - 1),
  )
  m.panel(brace, F.Paint, 0.015, 16, 8, 0.002)
  const plate = cut(
    brace,
    (v) => 0.271 + 0.11 * v,
    (v) => 0.729 - 0.11 * v,
    0.122,
    0.741,
  )
  m.panel(plate, F.Graphite, 0.0162, 8, 4, 0.001)
  m.panel(cut(plate, 0.211, 0.789, 0.313, 0.842), F.Steel, 0.0172, 6, 4, 0.001)
  for (const dir of sides) m.rivet(brace, dir < 0 ? 0.133 : 0.867, 0.75, 0.015, 0.0043, F.Steel, F.Rubber)
  // A fixed slip cover carries calf loads into the heel instead of
  // exposing the moving runner where the lower leg narrows.
  const calf = cut(
    s,
    (v) => pi - 0.35 - 0.479 * v,
    (v) => pi + 0.35 + 0.479 * v,
    (u) => -0.301 + 0.027 * Math.abs(2 * u - 1),
    (u) => -0.092 - 0.024 * Math.abs(2 * u - 1),
  )
  m.foil(calf, F.Graphite, F.Exhaust, 0.014, 0.0081, 20, 13, 0.0022)
  for (const dir of sides) {
    const side = mirror(calf, dir)
    const muscle = cut(
      side,
      0.019,
      (v) => 0.337 + 0.152 * v,
      (u) => 0.128 - 0.072 * u,
      (u) => 0.936 + 0.047 * u,
    )
    m.foil(muscle, F.Paint, F.Shade, 0.0178, 0.0131, 10, 11, 0.0021)
    const rail = cut(
      muscle,
      (v) => 0.379 + 0.124 * v,
      (v) => 0.424 + 0.427 * v,
      0.139,
      0.934,
    )
    m.panel(rail, F.Trim, 0.01834, 5, 13, 0.00052)
  }
}
