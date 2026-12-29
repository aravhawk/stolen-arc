import * as T from 'three'
import { Finish as F } from './finish'
import { cappedHull, cut, frame, mirror, mix, offset, Panels, pi, rounded, sides, type Skin } from './surface'

const { smoothstep } = T.MathUtils
const { sin, cos, abs, max, min, exp } = Math
export const bearingY = 0.022
export const bearingZ = -0.032
export const guideCam = { seated: 0.9, travel: 0.31, lift: 0.155 }
export const guideContact = guideCam.seated - guideCam.travel * guideCam.lift * 0.5
const apex = 0.162

// Broad temples fall into a narrow, forward-set jaw. Turn the lower edge
// up behind the cheek so the head can look up without losing the jawline.
const shell = cappedHull(
  [
    [-0.107, 0.051, 0.044, 0.044],
    [-0.1, 0.062, 0.065, 0.042],
    [-0.085, 0.075, 0.081, 0.035],
    [-0.052, 0.085, 0.1, 0.023],
    [-0.016, 0.093, 0.117, 0.008],
    [0.025, 0.1, 0.129, -0.003],
    [0.063, 0.101, 0.129, -0.009],
    [0.092, 0.096, 0.123, -0.011],
    [0.12, 0.083, 0.106, -0.015],
    [0.143, 0.064, 0.081, -0.019],
    [0.155, 0.04, 0.052, -0.021],
    [0.16, 0.022, 0.029, -0.022],
    [apex, 0, 0, -0.0225],
  ],
  0.092,
  2.2,
  (p, a, y) => {
    const f = max(0, cos(a))
    p.y += max(0, 0.006 - y) * 0.32 * (1 - f)
    // A shallow central keel holds one clean moving highlight between
    // the two concave cheek planes.
    p.z += f ** 7 * (0.003 + 0.003 * exp(-((y + 0.007) ** 2) * 200)) * (1 - smoothstep(y, 0.057, 0.138))
    p.z -= max(0, 1 - abs(abs(a) - 0.63) * 2.3) ** 2 * 0.011 * exp(-((y + 0.032) ** 2) * 1730)
  },
)

// A dark flexible second skin is visible between the incoming plates.
// Its own conductive trace goes out when the outer optic takes over.
export function liner(m: Panels) {
  m.panel(rounded(cut(shell, -pi, pi, -0.104, apex)), F.Carbon, -0.0083, 60, 32, 0.001, 'pole')
  const mask = cut(
    shell,
    -1.36,
    1.36,
    (u) => -0.099 + 0.054 * (2 * u - 1) ** 2,
    (u) => 0.098 - 0.039 * (2 * u - 1) ** 2,
  )
  m.panel(mask, F.Graphite, -0.0064, 50, 16, 0.00125)
  const belt = cut(
    mask,
    0.031,
    0.969,
    (u) => 0.481 + 0.236 * abs(2 * u - 1),
    (u) => 0.555 + 0.284 * abs(2 * u - 1),
  )
  m.panel(belt, F.Rubber, -0.0054, 44, 3, 0.0008)
  m.panel(cut(belt, 0.104, 0.896, 0.39, 0.68), F.Optic, -0.0048, 38, 1, 0.00031)
  for (const side of sides) {
    const s = mirror(shell, side)
    const blade = cut(
      s,
      (v) => 0.169 + 1.46 * v,
      (v) => 0.432 + 1.66 * v,
      -0.095,
      0.04,
    )
    m.panel(blade, F.Steel, -0.005, 13, 16, 0.0014)
    m.panel(cut(blade, 0.054, 0.94, 0.027, 0.978), F.Shade, -0.0041, 12, 15, 0.00079)
    const fin = cut(
      s,
      (v) => 1.57 + 0.82 * v,
      (v) => 1.745 + 0.7 * v,
      0.045,
      0.139,
    )
    m.panel(fin, F.Steel, -0.0067, 4, 13, 0.001)
    const inlet: Skin = (x, y, h) => s(1.796 + x / 0.128, bearingY + y, h)
    m.socket(
      inlet,
      [
        [0.012, -0.008, F.Rubber],
        [0.011, -0.003, F.Steel],
        [0.008, -0.002, F.Graphite],
        [0.006, -0.002, F.Brass],
        [0, -0.002, F.Rubber],
      ],
      14,
    )
  }
}

// A continuous red backing carries the crown. The face slides ahead
// of it, leaving the same border all the way from the chin to the crest.
export function helmet(m: Panels) {
  const cap = rounded(cut(shell, -pi, pi, -0.105, apex))
  m.panel(cap, F.Rubber, 0, 72, 39, 0.001, 'pole')
  const pocket = offset(cap, (u, v) => {
    const edge = abs(2 * u - 1),
      open = 1 - smoothstep(edge, 0.05, 0.24)
    const y = mix(-0.105, apex, v + v * v * (1 - v))
    return (
      open *
      (-0.0028 * (1 - smoothstep(y, 0.126, 0.134)) +
        0.00294 * smoothstep(y, 0.131, 0.14) * (1 - smoothstep(y, 0.143, 0.161)))
    )
  })
  m.panel(pocket, F.Paint, 0.005, 84, 52, 0.0018, 'pole')
  innerLens(m)
  const cowl = cut(
    shell,
    1.72,
    2 * pi - 1.72,
    (u) => -0.103 + 0.022 * abs(2 * u - 1),
    (u) => 0.013 + 0.057 * abs(2 * u - 1),
  )
  m.panel(cowl, F.Graphite, 0.0061, 46, 10, 0.0011)
  m.panel(cut(cowl, 0.013, 0.987, 0.041, 0.841), F.Shade, 0.0073, 46, 7, 0.0012)
  m.panel(cut(cowl, 0.186, 0.814, 0.782, 0.813), F.Edge, 0.0078, 28, 1, 0)
  m.panel(cut(cowl, 0.27, 0.73, 0.584, 0.65), F.Trim, 0.008, 28, 1, 0.00053)
  const dorsal = cut(
    shell,
    (v) => pi - 0.963 + 0.77 * v,
    (v) => pi + 0.963 - 0.77 * v,
    (u) => 0.021 + 0.061 * abs(2 * u - 1),
    0.152,
  )
  m.panel(dorsal, F.Shade, 0.0057, 30, 18, 0.0009)
  m.panel(cut(dorsal, 0.025, 0.975, 0.024, 0.982), F.Paint, 0.0067, 30, 18, 0.0011)
  const v = cut(
    dorsal,
    (v) => 0.193 - 0.043 * v,
    (v) => 0.807 + 0.043 * v,
    0.039,
    0.107,
  )
  m.panel(v, F.Graphite, 0.0071, 24, 2, 0.0007)
  m.panel(cut(v, 0.073, 0.927, 0.28, 0.62), F.Red, 0.00745, 20, 1, 0)

  for (const side of sides) {
    const s = mirror(shell, side)

    const jaw = cut(
      s,
      (v) => 1.25 + 0.016 * v,
      (v) => 1.85 + 0.791 * v,
      (u) => -0.094 + 0.019 * u,
      (u) => 0.003 + 0.058 * u,
    )
    m.panel(jaw, F.Graphite, 0.0067, 25, 17, 0.0016)
    m.panel(cut(jaw, 0.037, 0.976, 0.039, 0.954), F.Shade, 0.0082, 22, 14, 0.0019)
    m.panel(
      cut(
        jaw,
        (v) => 0.084 + 0.025 * v,
        (v) => 0.796 - 0.551 * v,
        0.067,
        0.929,
      ),
      F.Paint,
      0.0092,
      17,
      12,
      0.0013,
    )
    m.panel(
      cut(
        jaw,
        (v) => 0.757 - 0.34 * v,
        (v) => 0.878 - 0.307 * v,
        0.096,
        0.944,
      ),
      F.Trim,
      0.0092,
      4,
      13,
      0.0011,
    )
    const ridge = cut(
      s,
      (v) => 1.29 + 0.48 * v,
      (v) => 2.491 - 0.184 * v,
      (u) => 0.026 + 0.05 * u,
      (u) => 0.137 - 0.012 * u,
    )
    m.panel(ridge, F.Shade, 0.0063, 25, 14, 0.0014)
    m.panel(cut(ridge, 0.018, 0.981, 0.028, 0.969), F.Paint, 0.0071, 24, 14, 0.0016)
    const line = cut(
      ridge,
      (v) => 0.137 + 0.016 * v,
      (v) => 0.936 - 0.061 * v,
      0.156,
      0.174,
    )
    m.panel(line, F.Trim, 0.00763, 18, 1, 0)
  }
}

// One unbroken, luminous V beneath the brow. Register the top, optical
// channel and jaw to the same curve so the two leaves meet perfectly.
const wing = 1.222
const brow = (t: number) => 0.011 + 0.056 * t - 0.023 * t * t
const lower = (t: number) => -0.092 + 0.101 * max(t - 0.25, 0) ** 1.6 + 0.017 * t * t
const upper = (t: number) => 0.13 + 0.037 * t * t - 0.082 * t ** 2.24
const width = (t: number) => 0.014 + 0.015 * sin(t * pi) - 0.008 * t
const span = (a: number) => abs(2 * a - 1)
const plate: Skin = (u, v, h) => {
  const x = abs(u)
  const y = v >= 0 ? mix(brow(x), upper(x), v) : mix(brow(x), lower(x), -v)
  const angle = u * wing * (1 - 0.002 * max(0, -v) ** 2 - 0.087 * max(0, v) ** 1.28)
  const p = shell(angle, y, h)
  p.z += max(0, cos(angle)) ** 3 * (0.003 - 0.003 * min(1, abs(v)))
  return p
}

// The conductive stud sits flush in the gold, above the light strip.
// The telescoping ram bears on the reverse of the same stamping.
export const studEnd = plate(0.819, 0.316, 0.01266)
export const studAxis = plate(0.819, 0.316, 0.01366).sub(studEnd).normalize()
export const pistonEnd = plate(0.819, 0.316, 0.0073)
export const pistonSeat = plate(0.819, 0.316, 0.005)

function innerLens(m: Panels) {
  // Keep an uninterrupted sight through the two detents. The inner
  // light pipe follows the outer one, recessed into the red shell.
  const hood = cut(
    plate,
    -0.804,
    0.804,
    (u) => -0.228 + 0.079 * span(u),
    (u) => 0.237 - 0.105 * span(u),
  )
  m.panel(hood, F.Graphite, 0.0041, 40, 10, 0.00081)
  const optic = cut(
    hood,
    0.048,
    0.952,
    (u) => 0.12 + 0.017 * span(u),
    (u) => 0.861 + 0.029 * span(u),
  )
  m.panel(optic, F.Rubber, 0.00474, 36, 7, 0.00051)
  m.panel(cut(optic, 0.03, 0.97, 0.172, 0.856), F.Glass, 0.00517, 36, 6, 0.00037)
  m.panel(cut(optic, 0.088, 0.912, 0.391, 0.591), F.Optic, 0.00544, 36, 3, 0.00021)
  for (const side of sides) {
    const jaw = cut(
      mirror(plate, side),
      (v) => 0.102 + 0.357 * v,
      (v) => 0.186 + 0.562 * v,
      -0.866,
      -0.212,
    )
    m.panel(jaw, F.Graphite, 0.00466, 6, 12, 0.00052)
    m.panel(cut(jaw, 0.173, 0.452, 0.136, 0.822), F.Steel, 0.00504, 2, 11, 0.0003)
  }
}

function sunLine(m: Panels) {
  const groove: Skin = (u, v, h) => {
    const x = abs(u * 2 - 1)
    const a = brow(x),
      rise = (v - 0.5) * width(x)
    return plate(2 * u - 1, rise / (rise < 0 ? a - lower(x) : upper(x) - a), h)
  }
  m.panel(groove, F.Steel, 0.0109, 64, 4, 0.001)
  m.panel(cut(groove, 0.008, 0.992, 0.047, 0.954), F.Rubber, 0.01164, 60, 5, 0.00085)
  m.panel(cut(groove, 0.024, 0.976, 0.198, 0.81), F.Glass, 0.01194, 60, 5, 0.00047)
  const light = cut(
    groove,
    0.069,
    0.931,
    (u) => 0.312 + 0.116 * exp(-(span(u) ** 2) * 32) + 0.135 * span(u) ** 3,
    (u) => 0.685 - 0.139 * exp(-(span(u) ** 2) * 38) - 0.136 * span(u) ** 3,
  )
  m.panel(
    offset(light, (_, v) => 0.00071 * sin(v * pi)),
    F.Projector,
    0.01248,
    66,
    6,
    0.00039,
  )
  for (const side of sides) {
    const s = mirror(groove, side)
    for (let i = 0; i < 3; i++) {
      const a = 0.943 + 0.0125 * i
      m.panel(
        cut(
          s,
          (v) => a + 0.007 * v,
          (v) => a + 0.007 * v + 0.0065,
          0.25,
          0.696,
        ),
        F.Trim,
        0.0128,
        2,
        2,
        0.00022,
      )
    }
  }
}
export function visor(m: Panels) {
  m.foil(cut(plate, -1, 1, -1, 1), F.Graphite, F.Rubber, 0.0097, 0.0073, 64, 36, 0.00115)
  const cap = cut(
    plate,
    -0.988,
    0.988,
    (u) => (0.47 * width(span(u))) / (upper(span(u)) - brow(span(u))),
    0.983,
  )
  const cheeks = cut(
    plate,
    -0.98,
    0.98,
    -0.978,
    (u) => (-0.47 * width(span(u))) / (brow(span(u)) - lower(span(u))),
  )
  m.panel(cap, F.Trim, 0.0118, 66, 28, 0.00192)
  m.panel(cheeks, F.Trim, 0.0116, 66, 25, 0.00189)
  const crest = cut(
    cap,
    (v) => 0.488 - 0.146 * v ** 1.76,
    (v) => 0.512 + 0.146 * v ** 1.76,
    0.066,
    1.002,
  )
  m.panel(crest, F.Shade, 0.01241, 16, 14, 0.001)
  m.panel(cut(crest, 0.047, 0.953, 0.044, 1.004), F.Paint, 0.01307, 16, 14, 0.00122)
  const blade = cut(
    crest,
    (v) => 0.418 - 0.187 * sin(v * pi),
    (v) => 0.582 + 0.187 * sin(v * pi),
    0.132,
    0.613,
  )
  m.panel(blade, F.Shade, 0.01384, 4, 8, 0.00075)
  m.panel(cut(blade, 0.391, 0.609, 0.135, 0.511), F.Edge, 0.01414, 2, 6, 0)
  // The dark taper splits into two trailing edges below the cheekbone.
  for (const side of sides) {
    const skin = mirror(cheeks, side)
    const channel = cut(
      skin,
      (v) => 0.719 + 0.176 * v - 0.011 * sin(2 * pi * v),
      (v) => 0.959 + 0.042 * v,
      0.014,
      0.923,
    )
    m.panel(channel, F.Graphite, 0.01232, 13, 15, 0.0012)
    m.panel(cut(channel, 0.044, 0.984, 0.032, 0.932), F.Paint, 0.01317, 12, 14, 0.00114)
    m.panel(cut(channel, 0.321, 0.382, 0.147, 0.789), F.Edge, 0.01357, 2, 13, 0)
    const edge = cut(
      skin,
      (v) => 0.55 + 0.119 * v,
      (v) => 0.75 + 0.03 * v,
      0.018,
      0.289,
    )
    m.panel(edge, F.Graphite, 0.01241, 8, 6, 0.00076)
    m.panel(cut(edge, 0.012, 0.954, 0.045, 0.929), F.Shade, 0.01305, 8, 5, 0.00075)
    const rise = (u: number) => 0.165 + 0.644 * u + 0.02 * sin(2 * pi * u)
    const bevel = cut(skin, 0.651, 0.924, rise, (u) => rise(u) + 0.057 - 0.032 * u)
    m.panel(bevel, F.Brass, 0.01224, 19, 3, 0.00065)
    m.panel(cut(bevel, 0.004, 0.92, 0.3, 0.72), F.Graphite, 0.01268, 19, 1, 0.00035)
    const flare = cut(
      skin,
      (v) => 0.602 + 0.177 * v,
      (v) => 0.669 + 0.185 * v,
      0.229,
      0.972,
    )
    m.panel(
      offset(flare, (u, v) => 0.00243 * sin(u * pi) * sin(v * pi)),
      F.Trim,
      0.01225,
      5,
      12,
      0.00072,
    )
  }
  sunLine(m)
}

// Short rigid guides telescope into the temples during transfer.
export const stayLength = 0.16
export function stay(m: Panels) {
  const rail: Skin = (a, y, h) => new T.Vector3((0.004 + h) * cos(a), (0.004 + h) * sin(a), y)
  m.sleeve(rail, F.Graphite, 0, stayLength, 0, 10, 1, 0)
  m.sleeve(rail, F.Steel, 0.03, stayLength, 0.0006, 10, 1, 0.0004)
  m.sleeve(rail, F.Brass, 0.138, stayLength, 0.0012, 10, 1, 0.0004)
}
export const ramLength = 0.106
export function ram(m: Panels) {
  const die: Skin = (a, y, h) => new T.Vector3((0.003 + h) * cos(a), (0.003 + h) * sin(a), y * ramLength)
  m.sleeve(die, F.Steel, 0, 1, 0, 10, 1, 0)
  m.sleeve(die, F.Graphite, 0, 0.528, 0.00145, 12, 1, 0.00058)
  m.sleeve(die, F.Brass, 0.472, 0.541, 0.0019, 12, 1, 0.00031)
  m.sleeve(die, F.Trim, 0.676, 0.973, 0.00056, 10, 1, 0.0004)
}

export function pin(m: Panels) {
  m.socket(
    frame(new T.Vector3(), new T.Vector3(0, 0, 1)),
    [
      [0.0036, 0.00135, F.Graphite],
      [0.0036, 0.00331, F.Trim],
      [0.00316, 0.00364, F.Brass],
      [0.0026, 0.00369, F.Graphite],
      [0.00216, 0.00382, F.Trim],
      [0, 0.004, F.Trim],
    ],
    16,
  )
}
