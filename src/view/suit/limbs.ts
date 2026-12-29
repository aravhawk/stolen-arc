import { shoulderCuff } from './shoulder'
import * as T from 'three'
import { Finish as F } from './finish'
import { bearing } from './bearing'
import { cut, frame, hull, mirror, offset, Panels, pi, type Skin } from './surface'

const sleeve = hull(
  [
    [-0.339, 0.047, 0.049, -0.014],
    [-0.31, 0.061, 0.065, -0.017],
    [-0.259, 0.063, 0.069, -0.003],
    [-0.194, 0.076, 0.083, 0.004],
    [-0.113, 0.079, 0.087, -0.003],
    [-0.055, 0.079, 0.088, -0.005],
    [0.02, 0.084, 0.088],
    [0.062, 0.064, 0.067],
    [0.079, 0.016, 0.027],
  ],
  2.23,
)
const forearm = hull(
  [
    [-0.269, 0.042, 0.048, 0.003],
    [-0.238, 0.046, 0.052, 0.002],
    [-0.174, 0.052, 0.062],
    [-0.093, 0.066, 0.076, 0, 0.003],
    [-0.058, 0.068, 0.073, -0.003, 0.004],
    [-0.024, 0.063, 0.061, -0.009],
    [0.017, 0.058, 0.055, -0.01],
    [0.042, 0.041, 0.042, -0.01],
  ],
  2.32,
)

export function upperArm(m: Panels, side: number) {
  const arm = mirror(sleeve, side)
  m.sleeve(arm, F.Carbon, -0.331, 0.077, 0, 28, 16)
  const bicep = cut(
    arm,
    (v) => -0.43 - 0.34 * v,
    (v) => 2.79 + 0.3 * v,
    (u) => -0.276 + 0.035 * Math.cos(pi * u),
    -0.072,
  )
  m.panel(bicep, F.Graphite, 0.006, 24, 11)
  const plate = offset(
    cut(
      bicep,
      (v) => 0.057 + 0.021 * v,
      (v) => 0.705 - 0.034 * v,
      (u) => 0.034 + 0.044 * Math.sin(pi * u),
      0.971,
    ),
    (u, v) => 0.006 * Math.sin(pi * u) ** 3 * Math.sin(pi * v),
  )
  m.panel(plate, F.Shade, 0.01, 25, 17, 0.0025)
  // A tapered recess in the gold pressing houses the transfer rod.
  // The cover kicks out over the boss at the lower end of the rod.
  const guard = offset(
    cut(
      plate,
      (v) => 0.068 + 0.054 * Math.sin(pi * v),
      (v) => 0.987 - 0.127 * v * v,
      (u) => 0.042 + 0.13 * u ** 2,
      (u) => 0.877 + 0.078 * Math.sin(u * pi),
    ),
    (u, v) =>
      0.005 * Math.sin(pi * v) ** 2 * Math.sin(pi * u) +
      0.0028 * Math.sin(pi * v) * Math.cos(u * pi * 2.78 + v * 1.24),
  )
  m.panel(guard, F.Trim, 0.0121, 29, 16, 0.00195)
  const seam = cut(
    guard,
    (v) => 0.05 + 0.049 * v + 0.035 * v * v,
    (v) => 0.13 + 0.19 * v,
    (u) => 0.076 + 0.046 * Math.sin(pi * u),
    (u) => 0.96 - 0.19 * u ** 1.6,
  )
  m.panel(seam, F.Brass, 0.0129, 5, 12, 0.00082)
  const slide = cut(seam, 0.086, 0.89, 0.069, 0.951)
  m.panel(slide, F.Graphite, 0.01335, 5, 12, 0.00055)
  const pin = offset(cut(slide, 0.211, 0.749, 0.142, 0.829), (u) => 0.0025 * Math.sin(pi * u))
  m.panel(pin, F.Steel, 0.01391, 6, 8, 0.00059)
  m.panel(cut(pin, 0.059, 0.948, 0.53, 0.981), F.Exhaust, 0.01446, 6, 5, 0.0005)
  m.panel(cut(pin, 0.018, 0.979, 0.526, 0.58), F.Silver, 0.0152, 6, 2, 0.0003)
  m.rivet(slide, 0.527, 0.079, 0.01379, 0.0033, F.Silver, F.Graphite)
  for (const v of [0.137, 0.892]) m.rivet(guard, 0.576, v, 0.0126, 0.003, F.Silver, F.Graphite)
  const actuator = cut(
    bicep,
    (v) => 0.704 + 0.042 * v,
    (v) => 0.941 - 0.027 * v,
    0.102,
    0.947,
  )
  m.panel(actuator, F.Exhaust, 0.009, 8, 9)
  m.panel(cut(actuator, 0.169, 0.814, 0.031, 0.961), F.Steel, 0.012, 7, 10, 0.002)
  m.panel(cut(actuator, 0.331, 0.727, 0.442, 0.859), F.Graphite, 0.014, 5, 6, 0.001)
  // Narrow hot side conducts into the triceps. The broad field of
  // enamel carries a pair of flush joints either side of the gold.
  const stroke = cut(
    guard,
    (v) => 0.668 + 0.212 * v,
    (v) => 0.967 - 0.032 * v,
    0.133,
    0.927,
  )
  m.foil(stroke, F.Shade, F.Brass, 0.01477, 0.01179, 9, 14, 0.0011)
  m.panel(cut(stroke, 0.106, 0.948, 0.054, 0.921), F.Paint, 0.01529, 8, 12, 0.00072)
  const joint = cut(
    arm,
    (v) => 0.435 + 0.164 * v,
    (v) => 2.634 - 0.443 * v,
    (u) => -0.327 + 0.034 * Math.abs(2 * u - 1),
    (u) => -0.244 + 0.008 * Math.cos(u * pi),
  )
  m.foil(joint, F.Graphite, F.Exhaust, 0.009, 0.0049, 21, 10, 0.00166)
  m.panel(cut(joint, 0.039, 0.843, 0.072, 0.894), F.Shade, 0.01014, 17, 9, 0.0013)
  m.panel(cut(joint, 0.109, 0.586, 0.127, 0.614), F.Paint, 0.01198, 11, 6, 0.0011)
  m.panel(cut(joint, 0.166, 0.478, 0.166, 0.255), F.Trim, 0.0123, 9, 1, 0)
  // Four tapered leaves slide into each other at the bend. Roll their
  // ends behind the yoke so a straight arm shows a continuous bellows.
  for (let i = 0; i < 4; i++) {
    const y = -0.316 + 0.0192 * i
    const flex = cut(
      arm,
      -2.293,
      0.472,
      (u) => y - 0.0145 * Math.sin(pi * u),
      (u) => y + 0.0166 - 0.015 * Math.sin(pi * u),
    )
    m.panel(flex, F.Graphite, 0.0046 + i * 0.00087, 21, 4, 0.00139)
    m.panel(
      cut(flex, 0.122, 0.951, 0.073, 0.242),
      i === 3 ? F.Brass : F.Steel,
      0.005 + i * 0.00087,
      16,
      2,
      0.00051,
    )
    m.panel(cut(flex, 0.574, 0.851, 0.392, 0.863), F.Exhaust, 0.0054 + i * 0.00087, 7, 2, 0.00056)
  }
  const triceps = cut(
    arm,
    (v) => 2.997 + 0.191 * v,
    (v) => 4.227 - 0.224 * v,
    (u) => -0.266 + 0.044 * u,
    (u) => -0.066 - 0.029 * u,
  )
  m.panel(triceps, F.Graphite, 0.005, 9, 11)
  m.panel(cut(triceps, 0.102, 0.881, 0.063, 0.914), F.Trim, 0.007, 9, 9)
  m.panel(cut(triceps, 0.223, 0.369, 0.212, 0.788), F.Steel, 0.008, 3, 8, 0.0009)
  m.panel(cut(triceps, 0.518, 0.829, 0.227, 0.865), F.Carbon, 0.009, 6, 7, 0.001)
  shoulderCuff(m, side)
}

// A pair of recessed anchor plates faces the inside of the two jaws.
// Keep the pressure sleeve and the cable ends on the same curved seat.
function forearmSocket(side: number, jaw: number, inner: boolean): Skin {
  const angle = (jaw ? 1 : -1) * side * 2.404
  const s = mirror(forearm, side)
  return (u, v, h) => s(angle + u / 0.074, -0.105 + v, inner ? 0.0065 - h : 0.0028 + h)
}
const eyePoints = [1, -1].map((side) => [0, 1].map((jaw) => forearmSocket(side, jaw, false)(0, 0, 0.00174)))
export const wristEye = (id: number, jaw: number, target: T.Vector3) => target.copy(eyePoints[id][jaw])
function pickups(m: Panels, side: number, inner: boolean) {
  for (const j of [0, 1])
    m.socket(
      forearmSocket(side, j, inner),
      [
        [0.019, -0.0041, F.Graphite],
        [0.0192, 0.00014, F.Graphite],
        [0.017, 0.00107, F.Silver],
        [0.0152, 0.00112, F.Rubber],
        [0.0118, 0.00158, inner ? F.Trim : F.Brass],
        [0.0098, 0.00157, F.Steel],
        [0.0092, 0.00089, F.Rubber],
        [0, 0.00095, inner ? F.Rescue : F.Exhaust],
      ],
      14,
    )
}

export function arm(m: Panels, side: number) {
  const s = mirror(forearm, side)
  m.sleeve(s, F.Carbon, -0.269, 0.041, -0.004, 24, 12)
  pickups(m, side, false)
  bearing(m, side, 0.058)
  m.sleeve(s, F.Graphite, -0.26, -0.222, 0.002, 24, 4)
  m.sleeve(s, F.Steel, -0.243, -0.237, 0.003, 24, 1, 0.0007)
  m.sleeve(s, F.Exhaust, -0.123, -0.081, -0.0008, 26, 3)
  // The forearm rotates on the same spindle as the exposed ring.
  // Fingers on its front skirt pass inside the humeral pressing.
  const box = cut(
    s,
    -1.389,
    0.839,
    (u) => -0.094 - 0.008 * Math.sin(u * pi),
    (u) => 0.016 - 0.016 * Math.sin(u * pi),
  )
  m.panel(box, F.Graphite, 0.0019, 18, 9, 0.0013)
  for (let i = 0; i < 3; i++) {
    const y = 0.236 + 0.245 * i
    const tooth = cut(
      box,
      0.061,
      0.953,
      (u) => y + 0.083 * u,
      (u) => y + 0.196 + 0.085 * u,
    )
    m.panel(tooth, i === 2 ? F.Exhaust : F.Graphite, 0.0034, 18, 4, 0.0013)
    m.panel(cut(tooth, 0.13, 0.905, 0.148, 0.32), i === 1 ? F.Trim : F.Steel, 0.00386, 16, 1, 0)
  }
  const socket = cut(
    s,
    (v) => 1.078 - 0.204 * v,
    (v) => 2.122 + 0.221 * v,
    (u) => -0.066 + 0.004 * Math.abs(u * 2 - 1),
    (u) => 0.035 - 0.019 * Math.abs(u * 2 - 1),
  )
  m.panel(socket, F.Shade, 0.0039, 12, 8, 0.00164)
  m.panel(cut(socket, 0.018, 0.963, 0.061, 0.931), F.Paint, 0.0047, 11, 8, 0.00117)

  const guide = cut(
    s,
    (v) => 1.866 + 0.315 * v,
    (v) => 3.209 + 0.23 * v,
    -0.219,
    -0.054,
  )
  m.panel(guide, F.Graphite, 0.001, 12, 9)
  m.panel(cut(guide, 0.148, 0.892, 0.045, 0.956), F.Carbon, 0.0022, 9, 9, 0.001)
  m.panel(cut(guide, 0.233, 0.357, 0.093, 0.906), F.Steel, 0.0034, 3, 8, 0.0007)
  m.panel(cut(guide, 0.521, 0.961, 0.661, 0.832), F.Rescue, 0.0035, 4, 3, 0.001)
}
// The same mounting plane locates the throat and the gas volume.
// The cant clears the knuckles at full brake and at full shield extension.
export function steeringPort(side: number) {
  const angle = 0.279 * side
  const center = new T.Vector3(0.082 * side, -0.245, -0.036)
  const normal = new T.Vector3(Math.sin(angle), -Math.cos(angle), 0)
  return { angle, center, normal }
}
function nacelle(m: Panels, side: number) {
  const { center, normal, angle } = steeringPort(side)
  const jet = frame(center, normal)
  // Curve the intake back along the sleeve. Its thrust axis belongs
  // to the throat only, extending it through the housing hits the arm.
  // A single teardrop forging fairs the attitude jet into the ulna.
  // Its innermost lip turns around the throat without covering it.
  const casing = hull(
    [
      [0.007, 0.0235, 0.0235],
      [0.023, 0.0246, 0.0268, 0.002, 0.0006],
      [0.058, 0.022, 0.037, 0.007, 0.005],
      [0.094, 0.018, 0.049, 0.014, 0.0101],
      [0.136, 0.015, 0.046, 0.017, 0.019],
      [0.161, 0.009, 0.035, 0.021, 0.023],
      [0.188, 0.003, 0.016, 0.023, 0.026],
    ],
    2.57,
  )
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const shell: Skin = (a, y, h) => {
    const p = casing(a, y, h),
      x = side * p.x
    return p.set(center.x + c * x - s * y, center.y + c * y + s * x, p.z + center.z)
  }
  m.sleeve(shell, F.Graphite, 0.007, 0.187, 0, 26, 14)
  const fairing = cut(
    shell,
    -0.121,
    3.458,
    (u) => 0.012 + 0.032 * (2 * u - 1) ** 2,
    (u) => 0.112 + 0.069 * Math.sin(pi * u),
  )
  m.foil(fairing, F.Paint, F.Shade, 0.0029, -0.00186, 22, 16, 0.0019)
  const spine = cut(
    fairing,
    (v) => 0.36 - 0.13 * v,
    (v) => 0.737 - 0.048 * v,
    (u) => 0.031 + 0.054 * Math.abs(2 * u - 1),
    (u) => 0.896 - 0.114 * u,
  )
  m.foil(spine, F.Shade, F.Graphite, 0.00476, 0.0024, 11, 11, 0.0011)
  m.panel(cut(spine, 0.091, 0.384, 0.103, 0.838), F.Trim, 0.00528, 7, 9, 0.00071)
  m.panel(cut(spine, 0.48, 0.909, 0.11, 0.964), F.Paint, 0.00581, 6, 8, 0.00088)
  m.rivet(fairing, 0.279, 0.218, 0.00312, 0.0027, F.Steel, F.Rubber)
  m.rivet(fairing, 0.824, 0.19, 0.00312, 0.0027, F.Steel, F.Rubber)
  m.socket(
    jet,
    [
      [0.0256, -0.018, F.Graphite],
      [0.0256, -0.015, F.Exhaust],
      [0.0252, -0.014, F.Steel],
      [0.0252, -0.008, F.Graphite],
      [0.0254, -0.007, F.Brass],
      [0.0256, -0.004, F.Trim],
      [0.0256, 0.001, F.Graphite],
      [0.0242, 0.003, F.Steel],
      [0.022, 0.003, F.Silver],
      [0.02085, 0.001, F.Exhaust],
      [0.01935, -0.005, F.Brass],
      [0, -0.005, F.Steering],
    ],
    26,
  )
}
export function gauntlet(m: Panels, side: number) {
  const s = mirror(forearm, side)
  // The inner rim sweeps away from the biceps as the elbow folds.
  const hollow = (u: number) => 0.035 * Math.max(0, -Math.cos(2 * pi * u)) ** 0.92
  m.sleeve(s, F.Graphite, -0.264, (u) => -0.037 - hollow(u), 0.0062, 30, 12)
  const wrist = (u: number) => -0.235 - 0.012 * Math.cos(2 * pi * (u - 0.5)) + 0.007 * Math.sin(pi * 4 * u)
  m.sleeve(
    s,
    F.Shade,
    (u) => wrist(u) - 0.014,
    (u) => wrist(u) + 0.031,
    0.007,
    30,
    4,
    0.001,
  )
  m.sleeve(
    s,
    F.Trim,
    (u) => wrist(u) - 0.008,
    (u) => wrist(u) + 0.005,
    0.0095,
    30,
    3,
    0.0012,
  )
  m.sleeve(s, F.Paint, wrist, (u) => -0.043 - hollow(u) - 0.018 * Math.sin(2 * pi * u), 0.011, 36, 13)
  const face = cut(
    s,
    (v) => -0.82 - 0.297 * v,
    (v) => 0.956 + 0.215 * v,
    (u) => -0.237 + 0.034 * Math.abs(2 * u - 1),
    (u) => -0.095 + 0.015 * Math.sin(pi * u),
  )
  m.panel(face, F.Shade, 0.0132, 17, 10)
  const shield = offset(
    cut(face, 0.037, 0.952, 0.051, 0.958),
    (u, v) => 0.004 * (1 - Math.abs(u * 2 - 1)) ** 2 * Math.sin(pi * v),
  )
  m.foil(shield, F.Trim, F.Brass, 0.0151, 0.01262, 21, 13, 0.00109)
  m.panel(
    cut(
      shield,
      0.113,
      0.899,
      (u) => 0.071 + 0.074 * Math.abs(u * 2 - 1),
      (u) => 0.106 + 0.074 * Math.abs(u * 2 - 1),
    ),
    F.Graphite,
    0.016,
    13,
    2,
    0.0006,
  )
  const blade = cut(
    s,
    (v) => 0.661 + 0.082 * v,
    (v) => 1.71 + 0.632 * v,
    (u) => -0.199 + 0.057 * u,
    (u) => -0.018 - 0.024 * (u * 2 - 1) ** 2 - 0.0263 * (1 - u) ** 3,
  )
  m.panel(blade, F.Graphite, 0.0166, 14, 10, 0.0021)
  const vane = cut(blade, 0.042, 0.952, 0.064, 0.958)
  m.panel(vane, F.Paint, 0.019, 14, 9)
  const wedge = cut(
    vane,
    (v) => 0.052 + 0.059 * v,
    (v) => 0.821 - 0.064 * v,
    (u) => 0.427 + 0.204 * u,
    (u) => 0.944 - 0.017 * u,
  )
  m.panel(wedge, F.Shade, 0.0206, 11, 6, 0.0011)
  const rail = cut(wedge, 0.066, 0.931, 0.063, 0.874)
  m.panel(rail, F.Graphite, 0.021, 11, 5, 0.00069)
  m.panel(cut(rail, 0.047, 0.197, 0.21, 0.846), F.Optic, 0.0214, 4, 4, 0.00046)
  for (let j = 0; j < 3; j++) {
    const t = 0.286 + 0.219 * j
    const tooth = cut(
      rail,
      (v) => t - 0.084 * v,
      (v) => t + 0.142 - 0.109 * v,
      0.142,
      0.843,
    )
    m.panel(tooth, F.Exhaust, 0.02176, 3, 4, 0.00043)
    m.panel(cut(tooth, 0.093, 0.366, 0.037, 0.891), F.Steel, 0.0221, 2, 5, 0.00024)
  }
  const cuff = cut(
    s,
    (v) => 2.279 + 0.006 * v,
    (v) => 3.828 + 0.223 * v,
    (u) => -0.213 + 0.017 * (2 * u - 1) ** 2,
    (u) => -0.039 - 0.027 * (u * 2 - 1) ** 2,
  )
  m.panel(cuff, F.Graphite, 0.015, 14, 9)
  m.panel(cut(cuff, 0.058, 0.959, 0.059, 0.919), F.Paint, 0.018, 13, 8)
  m.panel(cut(cuff, 0.161, 0.843, 0.307, 0.399), F.Steel, 0.0189, 14, 3, 0, false, side > 0 ? 2 : 5)
  for (const u of [0.196, 0.823]) m.rivet(cuff, u, 0.713, 0.018, 0.0037, F.Silver, F.Rubber)
  pickups(m, side, true)
  nacelle(m, side)
}

export const wristLength = 0.252
export function palmPort(side: number) {
  const normal = new T.Vector3(-side, -0.18, 0).normalize()
  const center = new T.Vector3(-0.029 * side, -0.312, 0.002)
  return { normal, center }
}
// Wrist-space exits at the 6 mm face of the shared optical / gas port.
export const palmOutlets = [1, -1].map((side) => {
  const { center, normal } = palmPort(side)
  const aperture = center.addScaledVector(normal, 0.006)
  aperture.y += wristLength
  return { aperture, normal }
})
export const palmRadiusRatio = 0.46

export function emitter(m: Panels, side: number) {
  const { center, normal } = palmPort(side)
  const port = frame(center, normal)
  const back = frame(center, normal.clone().negate())
  m.socket(
    back,
    [
      [0.034, 0.013, F.Graphite],
      [0.031, 0.017, F.Exhaust],
      [0.018, 0.017, F.Steel],
      [0.015, 0.016, F.Graphite],
      [0, 0.016, F.Carbon],
    ],
    32,
  )
  m.socket(
    port,
    [
      [0.034, -0.013, F.Graphite],
      [0.035, -0.011, F.Steel],
      [0.035, -0.008, F.Graphite],
      [0.036, -0.006, F.Steel],
      [0.036, 0.001, F.Shade],
      [0.033, 0.004, F.Paint],
      [0.031, 0.006, F.Silver],
      [0.027, 0.006, F.Graphite],
      [0.025, 0.007, F.Trim],
      [0.0235, 0.007, F.Brass],
      [0.0216, 0.0028, F.Exhaust],
      [0.0208, 0.0031, F.Silver],
      [0.02, 0.0032, F.Graphite],
      [0.0189, 0.0033, F.Injector],
      [0.018, 0.0034, F.Steel],
      [0.0168, 0.0041, F.Exhaust],
      [0.0163, 0.0022, F.Graphite],
      [0.0108, 0.0022, F.Injector],
      [0.0104, 0.0041, F.Graphite],
      [0.0095, 0.0052, F.Brass],
      [0.0086, 0.0054, F.Silver],
      [0.0081, 0.0046, F.Exhaust],
      [0.007, 0.00515, F.Injector],
      [0.004, 0.0059, F.Throat],
      [0, 0.006, F.Throat],
    ],
    36,
  )
  // Mirrored swirl vanes guide thrust around the central optical path.
  for (let i = 0; i < 16; i++) {
    const a = (i * pi) / 8
    const guide: Skin = (u, v, h) => {
      const theta = a + side * (0.208 * u + 0.218 * v)
      const r = 0.01682 - 0.00637 * v
      return port(Math.cos(theta) * r, Math.sin(theta) * r, 0.00214 + 0.0018 * u + 0.00021 * v + h)
    }
    m.panel((u, v, h) => guide(0.77 * u, v, h), i % 4 ? F.Steel : F.Brass, 0, 2, 2, 0)
    m.panel((u, v, h) => guide(0.77 + 0.23 * u, v, h - 0.00038 * u), F.Silver, 0, 1, 2, 0)
    m.panel((u, v, h) => guide(1 + h, v, -0.00038 - 0.0017 * u), F.Graphite, 0, 1, 2, 0)
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * pi) / 4
    m.socket(
      port,
      [
        [0.0304, 0.0063, F.Graphite],
        [0.0276, 0.0063, F.Steel],
      ],
      3,
      a + 0.052,
      a + 0.531,
    )
  }
}
