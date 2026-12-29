import * as T from 'three'
import { Finish as F } from './finish'
import { cut, hull, mirror, offset, Panels, pi, type Skin } from './surface'

// A hand-to-hand load bends each finger around the pads of the
// opposite glove. Both gloves close around the same four points.
export const pullLength = 0.398
export const hookGrip = 2
export const releaseGrip = 3

// Knuckle position, working length, pad radius, resting curl and relief. The
// cascade runs towards the scaphoid, with a shorter, tighter little finger.
const digits = [
  [0.012, -0.347, 0.041, 0.092, 0.0125, 0.94, 0.0084],
  [0.013, -0.352, 0.013, 0.098, 0.0127, 1.22, 0.0054],
  [0.01, -0.35, -0.014, 0.093, 0.012, 1.36, 0],
  [0.005, -0.34, -0.038, 0.08, 0.0104, 1.53, 0.00248],
]

function finger(m: Panels, side: number, i: number, liner: boolean, grip: number) {
  const [x, y, z, length, radius, curl, relief] = digits[i]
  const open = grip < 0
  const pull = grip === hookGrip
  const pullRadius = i === 3 ? 0.01636 : 0.0145
  // A straight proximal segment tangent to a half turn of radius r.
  // The diameter is normal to this segment. Solve the right triangle
  // backwards from the cap at the centre of the opposing fingertip.
  const drop = pullLength + y,
    rise = x
  const run = Math.hypot(drop, rise)
  const lead = pull
    ? Math.atan2(rise, drop) - Math.asin((2 * pullRadius) / run)
    : open
      ? -0.061 + i * 0.019
      : 0.044 + i * 0.061 + grip * 0.124
  const capHeight = 0.0008
  // The two bearings share a bending radius. A straight link joins
  // them and the distal cap follows the final tangent. Under load the
  // cams close the gap to make a half-turn around the opposing pads.
  const turn = open ? 0.201 + i * 0.041 : curl + grip * 1.2
  const travel = pull ? pi * pullRadius : length * (0.364 + 0.14 * Math.max(0, grip))
  const arc = pull ? pullRadius : travel / turn
  const first = pull ? travel : 0.62 * travel
  const start = pull
    ? Math.sqrt(run * run - 4 * pullRadius * pullRadius) + capHeight
    : length * 0.44 - first * 0.5
  const bridge = pull ? 0 : 0.274 * length - 0.5 * travel
  const middle = lead + first / arc
  const spread = open ? 0.149 * (1.5 - i) : 0
  const reach = pull ? start + travel : length
  const offsetZ = pull ? (1.5 - i) * 0.026 - z : 0.003 + i * 0.0021
  const leadSin = Math.sin(lead),
    leadCos = Math.cos(lead)
  const middleSin = Math.sin(middle),
    middleCos = Math.cos(middle)
  const spreadSin = Math.sin(spread),
    spreadCos = Math.cos(spread)
  const sweep: Skin = (a, t, h) => {
    // The pad turns with the tangent. Keeping its thickness perpendicular
    // to the arc preserves the volume of a fingertip even on a tight curl.
    const d = reach * t
    const s = Math.max(0, d - start)
    const link = T.MathUtils.clamp(s - first, 0, bridge)
    const end = Math.max(0, s - travel - bridge)
    const theta = lead + (s - link - end) / arc
    const axis = Math.min(start, d)
    const sine = Math.sin(theta),
      cosine = Math.cos(theta)
    const cx = x - axis * leadSin + arc * (cosine - leadCos) - link * middleSin - end * sine
    const cy = -axis * leadCos - arc * (sine - leadSin) - link * middleCos - end * cosine
    const cap = Math.sqrt(1 - Math.max(0, (t - 0.853) / 0.147) ** 2 * 0.894)
    const girth = radius * (1 - 0.158 * t + 0.045 * Math.cos(4 * pi * t)) * cap + h
    const radial = girth * Math.sin(a)
    const along = cy - sine * radial
    // Flatten the proximal sides where the steel guards run abreast.
    const width = 0.914 + 0.086 * T.MathUtils.smoothstep(t, 0.21, 0.5)
    const across = girth * Math.cos(a) * width + t * offsetZ
    // Run the roots under the knuckle shield and bring the plates
    // back to full depth by the first bearing.
    const recess = relief * (1 - T.MathUtils.smoothstep(t, 0, 0.515))
    return new T.Vector3(
      side * (cx + cosine * radial - recess),
      y + along * spreadCos + across * spreadSin,
      z + across * spreadCos - along * spreadSin,
    )
  }
  // Devote the last quarter of the rings to the end pad. The
  // contact and the rim remain coincident for all the load poses.
  m.sleeve((a, t, h) => sweep(a, 1 - 1.09 * (1 - t) * (1 - t), h), F.Rubber, 0, 1, 0, 14, 22, 0)
  const tip = sweep(0, 1, 0).lerp(sweep(pi, 1, 0), 0.5)
  const axis = tip
    .clone()
    .sub(sweep(0, 0.92, 0).lerp(sweep(pi, 0.92, 0), 0.5))
    .normalize()
  m.cap(
    (u) => sweep(pi * 2 * u, 1, 0),
    pull ? tip.set(0, -pullLength, (1.5 - i) * 0.026) : tip.addScaledVector(axis, capHeight),
    axis,
    F.Rubber,
    14,
  )
  const plate = (begin: number, end: number, metal: F) => {
    const arc = cut(
      sweep,
      0.32,
      pi - 0.32,
      (u) => begin + 0.037 * (u * 2 - 1) ** 2,
      (u) => end - 0.049 * (u * 2 - 1) ** 2,
    )
    m.panel(arc, metal, 0.0017, 6, begin > 0.6 ? 5 : 3, liner ? 0.00085 : 0.00128)
    return arc
  }
  if (liner) {
    plate(0.092, 0.438, F.Graphite)
    plate(0.665, 0.948, i === 0 ? F.Canvas : F.Carbon)
  } else {
    const band = (a: number, b: number) =>
      cut(
        sweep,
        (v) => 0.154 + 0.28 * v,
        (v) => pi - 0.154 - 0.28 * v,
        (u) => a + 0.037 * (u * 2 - 1) ** 2,
        (u) => b - 0.031 * Math.abs(u * 2 - 1),
      )
    const base = band(0.014, 0.43)
    m.panel(base, F.Steel, 0.0016, 7, 4, 0.00122)
    m.panel(
      cut(base, 0.074, 0.926, 0.017, (u) => 0.863 - 0.124 * (2 * u - 1) ** 2),
      F.Paint,
      0.00265,
      6,
      4,
      0.00089,
    )
    const ring = plate(0.45, 0.693, F.Trim)
    for (const u of [0.15, 0.85]) m.rivet(ring, u, 0.472, 0.00157, 0.00198, F.Steel, F.Graphite)
    const guard = cut(
      sweep,
      (v) => 0.126 + 0.452 * v,
      (v) => pi - 0.126 - 0.452 * v,
      (u) => 0.705 + 0.058 * Math.abs(2 * u - 1),
      (u) => 0.989 - 0.049 * (2 * u - 1) ** 2,
    )
    m.panel(guard, F.Steel, 0.00178, 8, 7, 0.00123)
    m.panel(
      cut(guard, 0.106, 0.894, 0.073, (u) => 0.806 - 0.116 * (2 * u - 1) ** 2),
      F.Paint,
      0.00262,
      6,
      4,
      0.000766,
    )
    const pad = cut(
      sweep,
      -pi + 0.43,
      -0.43,
      (u) => 0.681 + 0.078 * (2 * u - 1) ** 2,
      (u) => 0.94 - 0.061 * (2 * u - 1) ** 2,
    )
    m.panel(pad, F.Carbon, 0.00082, 6, 4, 0.00045)
  }
}
function thumb(m: Panels, side: number, liner: boolean, grip: number) {
  const surface = mirror(
    hull(
      [
        [-0.385, 0.004, 0.005, 0.053, -0.047],
        [-0.383, 0.0088, 0.0096, 0.054, -0.0468],
        [-0.379, 0.012, 0.014, 0.056, -0.046],
        [-0.362, 0.015, 0.015, 0.062, -0.041],
        [-0.342, 0.016, 0.017, 0.062, -0.035],
        [-0.319, 0.02, 0.02, 0.0588, -0.024],
        [-0.296, 0.016, 0.017, 0.053, -0.017],
        [-0.285, 0.008, 0.009, 0.041, -0.014],
        [-0.278, 0.0038, 0.005, 0.035, -0.008],
      ],
      2.31,
    ),
    side,
  )
  const shell: Skin =
    grip === releaseGrip
      ? (a, y, h) => {
          const p = surface(a, y, h)
          const t = T.MathUtils.smoothstep(-y, 0.32, 0.385)
          p.x -= side * 0.012 * t
          p.y += 0.009 * t
          p.z += 0.041 * t
          return p
        }
      : grip === hookGrip
        ? (a, y, h) => {
            const t = T.MathUtils.smoothstep(-y, 0.32, 0.385)
            const p = surface(a, y, h)
            const knuckle = T.MathUtils.smoothstep(-y, 0.351 - 0.013, 0.351 + 0.014)
            const a1 = 0.75 * knuckle,
              a2 = 0.61 * knuckle
            const x = p.x * side + 0.041,
              v = y + 0.351,
              w = p.z - 0.062
            const tangent = v * Math.cos(a1) - w * Math.sin(a1)
            p.x = side * (x * Math.cos(a2) - tangent * Math.sin(a2) - 0.041 - (liner ? 0.0183 : 0.0167) * t)
            p.y = x * Math.sin(a2) + tangent * Math.cos(a2) - 0.351 - 0.034 * t
            p.z = v * Math.sin(a1) + w * Math.cos(a1) + 0.062
            return p
          }
        : (a, y, h) => {
            const p = surface(a, y, h)
            if (grip === 0 || y >= -0.32) return p
            // Roll the root out of the index finger's way first. The final
            // link folds across its pad for a fist, or opens for a palm jet.
            const fist = grip > 0
            const s = (fist ? -0.151 : 0.286) * T.MathUtils.smoothstep(-y, 0.32, 0.35)
            const x = side * p.x + 0.026,
              v = y + 0.318
            p.x = side * (x * Math.cos(s) - v * Math.sin(s) - 0.026)
            const hinge = fist ? 0.347 : 0.323
            const u = x * Math.sin(s) + v * Math.cos(s) - 0.318 + hinge
            const w = p.z - 0.062
            const q = fist
              ? 0.833 * T.MathUtils.smoothstep(-y, 0.34, 0.369)
              : -0.66 * T.MathUtils.smoothstep(-y, 0.32, 0.353)
            p.y = u * Math.cos(q) - w * Math.sin(q) - hinge
            p.z = u * Math.sin(q) + w * Math.cos(q) + 0.062
            return p
          }
  m.sleeve((a, t, h) => shell(a, -0.385 + 0.107 * t * t, h), F.Rubber, 0, 1, 0, 12, 18, 0)
  const tip = shell(0, -0.385, 0).lerp(shell(pi, -0.385, 0), 0.5)
  const axis = tip
    .clone()
    .sub(shell(0, -0.379, 0).lerp(shell(pi, -0.379, 0), 0.5))
    .normalize()
  m.cap((u) => shell(2 * pi * u, -0.385, 0), tip.addScaledVector(axis, 0.0007), axis, F.Rubber, 12)
  const mount = cut(
    shell,
    -1.18,
    1.4,
    (u) => -0.354 + 0.009 * (u * 2 - 1) ** 2,
    (u) => -0.3208 - 0.006 * (u * 2 - 1) ** 2,
  )
  m.panel(mount, F.Graphite, 0.003, 8, 5, 0.0013)
  if (!liner) {
    m.panel(cut(mount, 0.135, 0.9, 0.089, 0.85), F.Paint, 0.0042, 8, 4, 0.001)
    m.panel(cut(mount, 0.12, 0.91, 0.146, 0.28), F.Trim, 0.00552, 8, 2, 0.00085)
  }
  // The cuff stays with the palm. Leave a rubber seam for the
  // moving saddle to roll about the base of the thumb.
  const cuff = cut(
    surface,
    -1.3,
    1.59,
    (u) => -0.3188 + 0.005 * (2 * u - 1) ** 2,
    (u) => -0.302 - 0.005 * (2 * u - 1) ** 2,
  )
  m.panel(cuff, F.Graphite, 0.00274, 8, 3, 0.00088)
  if (!liner) m.panel(cut(cuff, 0.08, 0.92, 0.063, 0.74), F.Paint, 0.0038, 8, 3, 0.00075)
  const thumbcap = cut(
    shell,
    -1.19,
    1.456,
    (u) => -0.383 + 0.005 * (2 * u - 1) ** 2,
    (u) => -0.357 - 0.003 * (2 * u - 1) ** 2,
  )
  m.panel(thumbcap, liner ? F.Graphite : F.Steel, 0.0021, 8, 6, 0.001)
  if (!liner)
    m.panel(
      cut(thumbcap, 0.09, 0.91, (u) => 0.176 + 0.071 * (2 * u - 1) ** 2, 0.925),
      F.Paint,
      0.0031,
      7,
      4,
      0.00091,
    )
}
function palmFrame(side: number) {
  const palm = mirror(
    hull(
      [
        [-0.365, 0.018, 0.043, 0.011, 0.006],
        [-0.348, 0.027, 0.052, 0.004, 0.004],
        [-0.33, 0.03, 0.055, 0.002, 0.002],
        [-0.307, 0.032, 0.053, 0.003],
        [-0.279, 0.036, 0.046, 0.003],
        [-0.251, 0.036, 0.042, 0.002],
        [-0.239, 0.032, 0.037, 0.002],
      ],
      2.48,
    ),
    side,
  )
  const brace = offset(
    cut(
      palm,
      (v) => 0.22 + 0.33 * v,
      (v) => 2.92 - 0.33 * v,
      (u) => -0.358 + 0.014 * (u * 2 - 1) ** 2 + 0.007 * u,
      (u) => -0.273 - 0.019 * (u * 2 - 1) ** 2,
    ),
    (u, v) => 0.003 * Math.sin(u * pi) * Math.sin(v * pi),
  )
  const hand = cut(
    brace,
    (v) => 0.047 + 0.052 * v,
    (v) => 0.953 - 0.052 * v,
    (u) => 0.12 + 0.099 * (2 * u - 1) ** 2,
    (u) => 0.956 - 0.036 * Math.abs(u * 2 - 1),
  )

  return { palm, brace, hand }
}

function knuckle(brace: Skin, i: number) {
  const k = 0.016 + 0.245 * i
  return offset(
    cut(
      brace,
      (v) => k + 0.047 * v,
      (v) => k + 0.231 - 0.045 * v,
      (u) => -0.13 + 0.061 * (u * 2 - 1) ** 2,
      (u) => 0.367 - 0.087 * (2 * u - 1) ** 2,
    ),
    (u, v) => 0.0057 * Math.sin(u * pi) * (1 - v),
  )
}

// The two sliding tongues bridge the wrist bearing while the jaws
// travel. One carries the palm nozzle, the other supports the shield.
export function gripRail(m: Panels, side: number, face: -1 | 1) {
  const { palm } = palmFrame(side)
  const mid = face * pi * 0.5
  const heel = offset(
    cut(
      palm,
      (v) => mid - 0.61 + 0.27 * v,
      (v) => mid + 0.61 - 0.27 * v,
      (u) => (face === 1 ? -0.305 : -0.286) - 0.004 * (2 * u - 1) ** 2,
      -0.242,
    ),
    (_, v) => 0.0084 * T.MathUtils.smoothstep(v, 0.19, 0.81),
  )
  m.foil(heel, F.Graphite, F.Steel, 0.0041, -0.002, 8, 6)
  for (const u of [0.18, 0.65]) m.panel(cut(heel, u, u + 0.17, 0.084, 0.94), F.Steel, 0.0057, 3, 5, 0.001)
}

export function knuckles(m: Panels, side: number) {
  const { brace, hand } = palmFrame(side)
  gripRail(m, side, 1)
  m.foil(brace, F.Graphite, F.Carbon, 0.0049, 0, 13, 6)
  m.panel(hand, F.Shade, 0.007, 13, 7, 0.0018)
  const plate = offset(
    cut(hand, 0.044, 0.956, (u) => 0.143 + 0.073 * Math.abs(u * 2 - 1), 0.93),
    (u, v) => 0.0021 * Math.sin(u * pi) * Math.sin(v * pi),
  )
  m.panel(plate, F.Paint, 0.0087, 16, 8, 0.0013)
  const arch = (u: number) => 0.296 + 0.052 * Math.abs(2 * u - 1)
  const notch = cut(
    plate,
    (v) => 0.19 + 0.053 * v,
    (v) => 0.81 - 0.053 * v,
    arch,
    (u) => arch(u) + 0.139,
  )
  m.panel(notch, F.Brass, 0.00986, 14, 2, 0.00092)
  m.panel(cut(notch, 0.048, 0.952, 0.169, 0.872), F.Rubber, 0.0108, 12, 2, 0.0007)
  m.panel(cut(notch, 0.064, 0.936, 0.144, 0.679), F.Trim, 0.01135, 12, 1, 0.00055)
  for (const u of [0.16, 0.84]) m.rivet(plate, u, 0.703, 0.0089, 0.00235, F.Steel, F.Graphite)
  for (let i = 0; i < 4; i++) {
    const cap = knuckle(brace, i)
    m.foil(cap, F.Graphite, F.Rubber, 0.0103, 0.0029, 5, 4)
    const bridge = offset(
      cut(
        cap,
        (v) => 0.082 + 0.089 * v,
        (v) => 0.919 - 0.089 * v,
        0.062,
        0.946,
      ),
      (u, v) => 0.0021 * Math.sin(u * pi) * Math.sin(v * pi),
    )
    m.panel(bridge, F.Paint, 0.0116, 6, 4, 0.0012)
    const latch = cut(
      bridge,
      (v) => 0.04 + 0.102 * v,
      (v) => 0.96 - 0.102 * v,
      (u) => 0.07 + 0.067 * (2 * u - 1) ** 2,
      (u) => 0.46 - 0.106 * (2 * u - 1) ** 2,
    )
    m.panel(latch, F.Steel, 0.0129, 5, 2, 0.00086)
    m.panel(cut(latch, 0.204, 0.796, 0.266, 0.478), F.Graphite, 0.01375, 6, 1, 0)
  }
}

export function glove(m: Panels, side: number, liner = false, grip = 0) {
  const { palm, brace, hand } = palmFrame(side)
  // Turn the pressure seal across the roots of the fingers. Share the
  // exact rim of the sleeve so there is no slit between the digits.
  const edge = (u: number) => -0.344 + 0.006 * Math.cos(2 * pi * u)
  m.sleeve(palm, F.Carbon, edge, -0.241, 0, 22, 9, 0)
  m.panel(
    (u, v, h) => {
      const a = 0.5 * pi * v
      const p = palm((2 * u - 1) * pi, edge(u), h)
      const r = Math.cos(a)
      p.x = 0.008 * side * (1 - r) + p.x * r
      p.z = 0.004 * (1 - r) + p.z * r
      p.y += (-0.36 - p.y - h) * Math.sin(a)
      return p
    },
    F.Rubber,
    0,
    22,
    5,
    0,
    'pole',
  )
  m.sleeve(palm, F.Rubber, -0.291, -0.25, 0.001, 18, 3)
  if (!liner)
    for (let j = 0; j < 3; j++) {
      const y = -0.287 + 0.01 * j
      m.sleeve(palm, F.Graphite, y, y + 0.007, 0.0027, 16, 1, 0.0012)
    }

  if (liner) {
    m.panel(brace, F.Graphite, 0.0049, 13, 6, 0.002)
    m.panel(hand, F.Graphite, 0.007, 13, 6, 0.0018)
    m.panel(cut(hand, 0.096, 0.906, 0.639, 0.806), F.Rescue, 0.008, 9, 1, 0.0007)
  } else {
    m.panel(brace, F.Rubber, 0.0023, 11, 5, 0.0013)
    m.panel(hand, F.Carbon, 0.0031, 11, 5, 0.0011)
  }
  for (let i = 0; i < 4; i++) {
    m.panel(knuckle(brace, i), liner ? F.Graphite : F.Rubber, liner ? 0.0089 : 0.0032, 4, 3, 0.0011)
    finger(m, side, i, liner, grip === releaseGrip ? hookGrip : grip)
  }
  thumb(m, side, liner, grip)
}

function shape(grip: number) {
  const m = new Panels()
  glove(m, 1, false, grip)
  return m.mesh()
}

// Mesh views share the base vertex streams and indices. Keep a tight
// resting volume for the docking camera, and bound the full stroke in
// each active view so fingertips stay visible at the visor edge.
export function handSurfaces() {
  const rest = shape(0)
  function view() {
    const g = new T.BufferGeometry()
    for (const [name, attr] of Object.entries(rest.attributes)) g.setAttribute(name, attr)
    g.setIndex(rest.index)
    g.boundingBox = rest.boundingBox!.clone()
    g.boundingSphere = rest.boundingSphere!.clone()
    return g
  }
  const flex = view()
  for (const grip of [1, -1]) addPose(flex, shape(grip))
  const hold = view()
  addPose(hold, shape(hookGrip))
  addPose(hold, shape(releaseGrip))
  return { rest, flex, hold }
}

function addPose(skin: T.BufferGeometry, target: T.BufferGeometry) {
  for (const field of ['position', 'normal'] as const)
    (skin.morphAttributes[field] ??= []).push(target.getAttribute(field))
  skin.boundingBox!.union(target.boundingBox!)
  skin.boundingSphere!.union(target.boundingSphere!)
}

export function hook(skin: T.BufferGeometry, make: (m: Panels) => void) {
  const jig = new Panels()
  make(jig)
  addPose(skin, jig.mesh())
}
