import { fairleads, chestEye } from './harness'
import { neckRace } from './neck'
import { core, windings } from './windings'
import * as T from 'three'
import { Finish as F } from './finish'
import { pelvis } from './pelvis'
import { cut, frame, hull, mirror, offset, Panels, pi, sides, type Skin } from './surface'

export const body = hull(
  [
    [-0.388, 0.09, 0.084, -0.008],
    [-0.338, 0.172, 0.124, -0.009],
    [-0.281, 0.181, 0.131, -0.012],
    [-0.223, 0.157, 0.117, -0.013],
    [-0.161, 0.153, 0.108, -0.012],
    [-0.09, 0.156, 0.116, -0.004],
    [-0.01, 0.171, 0.123],
    [0.088, 0.211, 0.139, 0.006],
    [0.168, 0.237, 0.143, 0.009],
    [0.222, 0.241, 0.133, 0.004],
    [0.263, 0.216, 0.122, -0.004],
    [0.289, 0.186, 0.108, -0.008],
    [0.316, 0.125, 0.093, -0.012],
  ],
  2.67,
  (p, a, y) => {
    const rib = Math.exp(-(((y - 0.146) * 10) ** 2))
    const center = Math.cos(a)
    // Form a shallow seat in the rear shell for each launch bank.
    if (center < 0) {
      const inset = ((Math.abs(p.x) - 0.142) * 16.5) ** 4 + ((y - 0.184) * 12) ** 4
      p.z += 0.0097 * Math.exp(-inset) * T.MathUtils.smoothstep(-center, 0, 0.38)
    }
    p.z += rib * (0.017 * Math.max(0, center) ** 2 - 0.008 * Math.exp(-(Math.sin(a) ** 2) * 44))
  },
)
export function underArmor(m: Panels) {
  m.sleeve(body, F.Carbon, -0.385, 0.311, -0.004, 48, 28)
  pelvis(m, body)
  neckRace(m)
  for (const side of sides) {
    const s = mirror(body, side)
    for (let i = 0; i < 7; i++) {
      const y = -0.177 + i * 0.043
      m.panel(
        cut(
          s,
          1.87,
          2.7,
          (u) => y + 0.017 * u,
          (u) => y + 0.03 + 0.017 * u,
        ),
        F.Graphite,
        0.002,
        10,
        3,
      )
    }
  }
}

// A pressed channel takes the recoil from each launch rail into the spine.
// Pocket the upper shell under the stowed magazines.
export function rack(m: Panels) {
  for (const side of sides) {
    const s = mirror(body, side)
    const shield = cut(
      s,
      (v) => 2.18 - 0.257 * v + 0.241 * (1 - v) ** 2,
      (v) => pi - 0.246 - 0.102 * v,
      (u) => -0.12 + 0.045 * (1 - u) ** 2,
      (u) => 0.224 + 0.057 * u,
    )
    m.panel(shield, F.Graphite, 0.001, 16, 18, 0.0018)
    const stay = cut(
      shield,
      (v) => 0.12 + 0.082 * v,
      0.944,
      (u) => 0.047 + 0.127 * (1 - u),
      (u) => 0.993 - 0.034 * u,
    )
    m.panel(stay, F.Shade, 0.0027, 13, 18, 0.0014)
    m.panel(
      cut(
        stay,
        (v) => 0.12 + 0.555 * (1 - v) ** 2,
        0.892,
        0.202,
        (u) => 0.947 - 0.08 * (1 - u) ** 2,
      ),
      F.Graphite,
      0.00369,
      11,
      15,
      0.0007,
    )
    m.panel(
      cut(stay, 0.024, (v) => 0.047 + 0.032 * (1 - v), 0.227, 0.904),
      F.Trim,
      0.00302,
      2,
      11,
      0.00024,
    )
  }
  const base = cut(
    body,
    (v) => pi - 0.263 - 0.055 * v,
    (v) => pi + 0.263 + 0.055 * v,
    0.017,
    0.261,
  )
  m.panel(base, F.Graphite, 0.011, 13, 12, 0.004)
  m.panel(cut(base, 0.12, 0.88, 0.05, 0.937), F.Carbon, 0.014, 12, 11)
  m.panel(cut(base, 0.351, 0.649, 0.101, 0.21), F.Canvas, 0.0147, 4, 3, 0, false, 0)
  for (let i = 0; i < 6; i++) {
    const y = -0.193 + 0.036 * i
    m.panel(cut(body, pi - 0.212, pi + 0.212, y, y + 0.031), F.Graphite, 0.011, 7, 3)
    m.panel(cut(body, pi - 0.116, pi + 0.116, y + 0.003, y + 0.028), F.Exhaust, 0.012, 4, 2, 0.001)
  }

  // Recessed, three-dog bayonet receiver in the upper thoracic frame.
  const port = frame(body(pi, 0.158, 0.016), new T.Vector3(0, 0.029, -1))
  m.socket(
    port,
    [
      [0.061, -0.009, F.Rubber],
      [0.059, 0.002, F.Graphite],
      [0.054, 0.005, F.Steel],
      [0.046, 0.005, F.Graphite],
      [0.043, 0.008, F.Silver],
      [0.039, 0.008, F.Brass],
      [0.034, 0.004, F.Exhaust],
      [0.027, 0.004, F.Rubber],
      [0.023, 0.006, F.Brass],
      [0.02, 0.006, F.Brass],
      [0, 0.006, F.Rubber],
    ],
    32,
  )
  for (let i = 0; i < 3; i++) {
    const a = ((i * 2 + 0.5) * pi) / 3
    m.socket(
      port,
      [
        [0.051, 0.005, F.Steel],
        [0.043, 0.009, F.Steel],
        [0.033, 0.009, F.Exhaust],
      ],
      6,
      a,
      a + 0.47,
    )
  }
}

// The sternum carries the core in a circular swage. Outside that land
// each half rolls down under a pectoral and back into the axilla.
function mantle(m: Panels, s: Skin, side: number) {
  const hem = (u: number) => 0.019 + 0.081 * u + 0.045 * Math.max(0, u - 0.528) * 2.1
  const bearing = cut(
    s,
    0.0008,
    (v) => 0.981 + (0.12 + 0.25 * v) * v,
    hem,
    (u) => 0.289 + 0.022 * Math.sin(pi * u) - 0.042 * u ** 3,
  )
  const shell: Skin = (u, v, h) => {
    const p = bearing(u, v, h)
    const r = Math.hypot(p.x, p.y - core.y)
    const bulge = -0.012 * Math.sin(pi * v) - 0.0021 * Math.sin(pi * u)
    const swage = core.z + 0.102 * (p.y - core.y) - 0.67 * p.x * p.x + h - 0.035
    p.z = T.MathUtils.lerp(swage, p.z + bulge, T.MathUtils.smoothstep(r, 0.061, 0.135))
    return p
  }
  m.foil(shell, F.Shade, F.Graphite, 0.024, 0.018, 38, 24, 0.0021)
  // A hard return under the chest carries the serials at the service edge.
  const heel = cut(shell, 0.164, 0.902, 0.011, (u) => 0.074 + 0.405 * u)
  m.foil(heel, F.Graphite, F.Exhaust, 0.0274, 0.021, 24, 9, 0.0015)
  m.panel(cut(heel, 0.24, 0.46, 0.091, 0.243), F.Steel, 0.02791, 8, 3, 0, false, side < 0 ? 4 : 7)
  const edge = (u: number) => 0.046 + 0.064 * u + 0.201 * Math.max(0, u - 0.337) * 2.4
  const breast = offset(
    cut(shell, 0.004, 0.996, edge, 0.974),
    (u, v) => 0.0039 * Math.sin(pi * v) * Math.sin(pi * u),
  )
  m.foil(breast, F.Paint, F.Shade, 0.0312, 0.023, 36, 22, 0.0026)
  const sweep = cut(
    breast,
    (v) => 0.158 - 0.109 * v,
    0.973,
    0.074,
    (u) => 0.521 + 0.093 * u,
  )
  const crest = offset(sweep, (u, v) => 0.0016 * Math.sin(pi * v) * Math.sin(pi * u))
  m.foil(crest, F.Paint, F.Shade, 0.0354, 0.0309, 32, 12, 0.0018)
  const jaw = cut(crest, 0.105, 0.924, 0.031, (u) => 0.145 - 0.044 * u)
  m.panel(jaw, F.Trim, 0.0358, 26, 3, 0.00055)
  const gill = cut(crest, (v) => 0.729 + 0.144 * v, 0.962, 0.188, 0.791)
  m.panel(gill, F.Shade, 0.0366, 10, 7, 0.00148)
  const claw = offset(cut(gill, 0.029, 0.872, 0.048, 0.922), (u, v) => 0.00162 * v * Math.sin(pi * u))
  m.panel(claw, F.Graphite, 0.0374, 9, 6, 0.001)
  for (let i = 0; i < 3; i++) {
    const y = 0.086 + 0.301 * i
    m.panel(cut(claw, 0.09, 0.88, y, y + 0.103), i ? F.Steel : F.Trim, 0.03782, 8, 2, 0.00019)
  }
  // The upper pressing carries the neck load out towards the deltoid.
  const dorsal = cut(
    breast,
    (v) => 0.187 - 0.178 * v,
    0.951,
    (u) => 0.591 + 0.231 * u,
    0.989,
  )
  m.foil(dorsal, F.Shade, F.Graphite, 0.03348, 0.029, 27, 8, 0.0015)
  const bridge = cut(dorsal, 0.016, 0.986, 0.029, 0.954)
  m.panel(bridge, F.Paint, 0.03532, 27, 8, 0.0014)
  const gold = cut(bridge, 0.074, 0.945, 0.036, (u) => 0.076 + 0.155 * u)
  m.panel(gold, F.Trim, 0.03582, 26, 3, 0.00035)
  m.rivet(bridge, 0.059, 0.212, 0.03554, 0.0026, F.Graphite, F.Brass)
}
export function cuirass(m: Panels) {
  fairleads(m, chestEye)
  m.panel(cut(body, -1.53, 1.53, -0.201, 0.29), F.Rubber, 0.009, 44, 26)
  windings(m)
  for (const side of sides) {
    const s = mirror(body, side)
    mantle(m, s, side)
    for (let i = 0; i < 4; i++) {
      const y = -0.203 + 0.057 * i
      const rib = cut(
        s,
        (v) => 0.075 + 0.042 * v,
        1.5,
        (u) => y + 0.099 * u ** 1.31,
        (u) => y + 0.055 + 0.099 * u ** 1.31,
      )
      m.panel(rib, i === 3 ? F.Shade : F.Graphite, 0.017 + i * 0.001, 21, 6, 0.0022)
      m.panel(
        cut(
          rib,
          (v) => 0.035 + 0.147 * v,
          (v) => 0.537 + 0.248 * v,
          0.057,
          0.956,
        ),
        i % 2 ? F.Shade : F.Paint,
        0.021 + i * 0.001,
        16,
        6,
        0.0018,
      )
      m.panel(cut(rib, 0.63, 0.968, 0.11, 0.862), F.Graphite, 0.018 + i * 0.001, 8, 4, 0.0015)
      m.panel(cut(rib, 0.68, 0.874, 0.705, 0.797), i === 3 ? F.Trim : F.Steel, 0.019 + i * 0.001, 8, 2, 0)
    }
    const flank = cut(s, 1.3, 1.78, -0.14, 0.157)
    m.panel(flank, F.Graphite, 0.014, 12, 11)
    for (let i = 0; i < 6; i++) {
      const y = 0.07 + 0.145 * i
      m.panel(
        cut(
          flank,
          0.17,
          0.91,
          (u) => y + 0.077 * u,
          (u) => y + 0.091 + 0.077 * u,
        ),
        F.Steel,
        0.017,
        9,
        3,
        0.001,
      )
    }
  }
  // Each bridge follows the same pitch and flare as the adjoining ribs.
  // The centre cut continues through the lap of each successive lamella.
  for (let i = 0; i < 3; i++) {
    const y = -0.203 + 0.057 * i
    const height = 0.0215 + i * 0.001
    const bridge = offset(
      cut(
        body,
        (v) => -0.101 - 0.206 * v,
        (v) => 0.101 + 0.206 * v,
        (u) => y + 0.002 + 0.011 * Math.abs(u * 2 - 1),
        (u) => y + 0.047 + 0.015 * Math.abs(u * 2 - 1),
      ),
      (u, v) => 0.004 * (1 - Math.abs(2 * u - 1)) * Math.sin(v * pi),
    )
    m.panel(bridge, F.Graphite, height, 12, 5, 0.002)
    const tongue = cut(bridge, 0.059, 0.941, 0.093, 0.908)
    m.panel(tongue, F.Steel, height + 0.0016, 12, 5, 0.0016)
    m.panel(cut(tongue, 0.054, 0.946, 0.047, 0.891), F.Graphite, height + 0.003, 12, 4, 0.0014)
    m.panel(cut(tongue, 0.143, 0.857, 0.408, 0.587), F.Rubber, height + 0.0037, 10, 2, 0.00035)
  }
}
