import * as T from 'three'
import { Finish as F } from './finish'
import { cappedHull, cut, rounded, mirror, offset, Panels, pi, type Skin } from './surface'

const shoulder = cappedHull(
  [
    [-0.162, 0.082, 0.091, -0.002, 0.002],
    [-0.124, 0.086, 0.095, -0.004, 0.003],
    [-0.066, 0.089, 0.103, -0.009, 0.001],
    [-0.012, 0.093, 0.103, -0.011, 0.001],
    [0.034, 0.089, 0.096, -0.012, -0.005],
    [0.073, 0.075, 0.084, -0.014, -0.014],
    [0.096, 0.058, 0.056, -0.014, -0.019],
    [0.106, 0.026, 0.027, -0.012, -0.015],
    [0.108, 0, 0, -0.012, -0.016],
  ],
  0.073,
  2.85,
)

const rim = (u: number) => -0.027 - 0.112 * Math.sin(u * pi) ** 2
const seat = (u: number) => -0.007 + 0.047 * Math.sin(pi * u)
const front = 0.35 / pi,
  rear = 1 - 0.632 / pi
const slice = (u: number) => front + u * (rear - front)
const root = (u: number) => rim(slice(u))
const crest = (u: number) => seat(slice(u))
const outer = (s: Skin) => cut(s, front * pi, rear * pi, root, crest)
// Two keyed rails and a captive collet on matching curved surfaces.
// The centre of the collet is also the moving end of the third line.
export function coupler(m: Panels, side: number, returning: boolean) {
  const shell = outer(mirror(shoulder, side))
  const s: Skin = returning ? (u, v, h) => shell(u, v, 0.0039 - h) : offset(shell, 0.0011)
  const t = returning ? F.Trim : F.Steel
  const mat = cut(s, 0.033, 0.97, 0.071, 0.925)
  m.panel(mat, F.Carbon, 0.00031, 21, 9, 0.00026)
  for (const u of [0.119, 0.739]) {
    const rail = cut(mat, u, u + 0.141, 0.06, 0.933)
    m.panel(rail, t, 0.0007, 5, 6, 0.00043)
    m.panel(cut(rail, 0.131, 0.868, 0.065, 0.932), F.Rubber, 0.00097, 4, 5, 0.00025)
    m.panel(cut(rail, 0.215, 0.785, 0.093, 0.884), F.Steel, 0.0011, 3, 4, 0.00014)
    m.panel(cut(rail, 0.16, 0.84, 0.512, 0.775), F.Rescue, 0.00126, 3, 2, 0.00025)
  }
  const ring: Skin = (x, y, h) => s(0.541 + x / 0.247, 0.521 + y / 0.137, h)
  m.socket(
    ring,
    [
      [0.036, 0.00016, F.Graphite],
      [0.034, 0.00064, F.Silver],
      [0.03, 0.00066, F.Exhaust],
      [0.025, 0.00116, F.Brass],
      [0.018, 0.00123, F.Trim],
      [0.016, 0.00078, F.Graphite],
      [0.012, 0.00078, F.Rubber],
      [0, 0.00092, returning ? F.Rescue : F.Exhaust],
    ],
    16,
  )
}

const eye = outer(shoulder)(0.541, 0.521, 0.0025)

export function shoulderEye(i: number, target: T.Vector3) {
  target.copy(eye)
  if (i) target.x = -target.x
  return target
}

export function shoulderCuff(m: Panels, side: number) {
  const cap = mirror(shoulder, side)
  // Retain the crown on the pilot. It slides under the chest lip
  // as the arm rises, leaving the outboard rails in the clear.
  const lip = (u: number) => (u >= 0.5 ? rim(2 * u - 1) : -0.027 + 0.028 * Math.sin(2 * u * pi))
  m.panel(rounded(cut(cap, -pi, pi, (u) => lip(u) - 0.014, 0.108)), F.Graphite, 0.001, 48, 19, 0.0016, 'pole')
  // Blend the inside hem into the two ends of the moving plate's
  // seat. The whole upper fairing can then be formed in one piece.
  const inner = (u: number) => lip(u * 0.5) + 0.02 * (2 * u - 1) ** 4
  const hem = (u: number) => (u < 0.5 ? inner(2 * u) : seat(2 * u - 1) + 0.002)
  m.panel(
    cut(
      cap,
      -pi,
      0.014,
      (u) => inner(u) - 0.007,
      (u) => inner(u) + 0.006,
    ),
    F.Trim,
    0.004,
    26,
    3,
    0.0014,
  )
  m.panel(rounded(cut(cap, -pi, pi, hem, 0.108)), F.Paint, 0.0075, 60, 19, 0.0018, 'pole')
  for (const sign of [-1, 1]) {
    const start = sign < 0 ? 0 : rear + 0.004
    const end = sign < 0 ? front - 0.004 : 1
    const t = (u: number) => start + (end - start) * u
    m.panel(
      cut(
        cap,
        start * pi,
        end * pi,
        (u) => rim(t(u)),
        (u) => seat(t(u)),
      ),
      F.Paint,
      0.0075,
      6,
      8,
      0.0015,
    )
  }
  // The straight shoulder break runs downhill from the clavicle to
  // the rear socket. A recessed seam takes the lower plate on arrival.
  const breakLine = cut(
    cap,
    0.036,
    pi - 0.054,
    (u) => seat(0.036 / pi + u * (1 - 0.09 / pi)) + 0.006,
    (u) => seat(0.036 / pi + u * (1 - 0.09 / pi)) + 0.0097,
  )
  m.panel(breakLine, F.Shade, 0.00773, 31, 2, 0.00032)
  const flare = cut(
    cap,
    (v) => 0.15 + 0.72 * v,
    (v) => 2.938 - 0.37 * v,
    (u) => seat(0.15 / pi + u * (2.788 / pi)) + 0.013,
    (u) => 0.084 + 0.007 * Math.sin(pi * u),
  )
  const lipPlate = offset(flare, (u, v) => 0.002 * (1 - v) * Math.sin(pi * u))
  m.foil(lipPlate, F.Paint, F.Shade, 0.01041, 0.00688, 28, 10, 0.00155)
  m.panel(cut(lipPlate, 0.189, 0.719, 0.078, 0.116), F.Trim, 0.01066, 17, 1, 0)
}

// The lower deltoid rides the outer jaw of the gauntlet. Scarf the
// two edges of the floating pressing into the fixed shoulder cap.
export function pauldron(m: Panels, side: number) {
  const cap = mirror(shoulder, side)
  const shell = outer(cap)
  m.foil(shell, F.Paint, F.Steel, 0.0075, 0.0039, 29, 14, 0.00164)
  const plate = cut(
    shell,
    (v) => 0.026 + 0.109 * v,
    (v) => 0.957 - 0.042 * v,
    (u) => 0.048 + 0.086 * Math.abs(u - 0.52),
    0.967,
  )
  m.foil(plate, F.Shade, F.Graphite, 0.0091, 0.0071, 28, 12, 0.00081)
  const armor = offset(
    cut(plate, 0.013, 0.986, 0.024, 0.982),
    (u, v) => 0.0026 * Math.sin(u * pi) * Math.sin(v * pi),
  )
  m.foil(armor, F.Paint, F.Shade, 0.0124, 0.00881, 29, 11, 0.0015)
  const pod = cut(
    armor,
    (v) => 0.069 + 0.177 * v,
    0.951,
    (u) => 0.063 + 0.122 * u,
    (u) => 0.282 + 0.571 * u,
  )
  m.foil(pod, F.Shade, F.Graphite, 0.0141, 0.0116, 24, 9, 0.0012)
  const plateLip = cut(pod, 0.054, 0.974, 0.166, 0.921)
  m.panel(plateLip, F.Paint, 0.01572, 21, 7, 0.00142)
  const spar = cut(plateLip, 0.016, 0.968, 0.046, (u) => 0.15 + 0.183 * u)
  m.panel(spar, F.Trim, 0.01607, 22, 3, 0.00028)
  const slot = cut(plateLip, (v) => 0.381 + 0.318 * v, 0.898, 0.467, 0.823)
  m.panel(slot, F.Shade, 0.01618, 15, 4, 0.00027)
  m.panel(cut(slot, 0.046, 0.889, 0.299, 0.521), F.Brass, 0.01645, 11, 2, 0.00022)
  m.panel(cut(armor, 0.73, 0.839, 0.659, 0.739), F.Steel, 0.01277, 5, 3, 0, false, 0)
  m.rivet(armor, 0.07, 0.817, 0.01255, 0.0026, F.Graphite, F.Brass)
  m.rivet(armor, 0.885, 0.764, 0.01255, 0.0026, F.Graphite, F.Brass)
}
