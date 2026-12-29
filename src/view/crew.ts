import { rescueSkin } from './rescueRange'
import { flightHelmet } from './flightHelmet'
import { connect, feed, hose } from './lifeSupport'
import * as T from 'three'
import { glove, hook, hookGrip, releaseGrip } from './suit/glove'
import { cut, hull, mirror, offset, Panels, pi, sides, type Station } from './suit/surface'
import { coatings, Finish as F } from './suit/finish'
import { canopy, tension } from './canopy'
import { catchSpeed, clearanceTime, handover, reefing, type Grip } from '../sim/rescue'
import { reachCrew } from './grip'
import type { Pilot } from './pilot'

// Flight crew wear orange immersion suits with an ejection harness,
// flotation collar and two reinforced risers running up to the canopy.
function wrinkled(rows: Station[]) {
  return hull(rows, 2.42, (p, a, y) => {
    const fold = y * 103 + 2.41 * Math.sin(2 * a + y * 8) + 0.79 * Math.cos(5 * a - y * 13)
    const ridge = Math.sin(fold) * 0.5 + 0.5
    const k = 1 + 0.044 * ridge * ridge - 0.071 * (1 - ridge) ** 4 + 0.017 * Math.sin(y * 174 - a * 4)
    p.x *= k
    p.z *= k
  })
}
// A soft container cinched at two heights. The back is closed by
// overlapping side flaps, with the reserve lanyard under a raised cover.
function pack(m: Panels) {
  const shell = hull(
    [
      [-0.172, 0.089, 0.038, -0.107],
      [-0.139, 0.139, 0.076, -0.133],
      [-0.095, 0.156, 0.086, -0.136],
      [-0.012, 0.163, 0.093, -0.142],
      [0.108, 0.171, 0.081, -0.159],
      [0.171, 0.164, 0.079, -0.167],
      [0.244, 0.147, 0.067, -0.151],
      [0.279, 0.106, 0.049, -0.136],
      [0.291, 0.062, 0.032, -0.107],
    ],
    3.13,
    (p, a, y) => {
      const k = 0.016 * Math.cos(97 * y + 2.6 * Math.sin(3 * a)) + 0.011 * Math.sin(31 * a + 17 * y)
      p.x *= 1 + k
      p.z += 0.003 * Math.sin(58 * y + 2.8 * Math.cos(5 * a))
    },
  )
  m.sleeve(shell, F.Webbing, -0.172, 0.289, 0, 26, 20)
  for (const d of sides) {
    const side = mirror(shell, d)
    const lid = offset(
      cut(
        side,
        (v) => 1.97 + 0.16 * v,
        (v) => pi - 0.068 - 0.155 * Math.abs(v - 0.56),
        (u) => -0.134 + 0.069 * u,
        (u) => 0.247 - 0.076 * u,
      ),
      (u, v) => 0.014 * Math.sin(pi * u) * Math.sin(v * pi),
    )
    m.panel(lid, F.Webbing, 0.009, 12, 10, 0.005)
    m.panel(cut(lid, 0.878, 1, 0.016, 0.97), F.Rubber, 0.012, 3, 7, 0.001)
    m.panel(cut(lid, 0.926, 0.965, 0.068, 0.938), F.Webbing, 0.013, 2, 7, 0.0004)
    const compression = cut(side, 1.12, 2.408, -0.107, 0.204)
    for (const v of [0.02, 0.77]) {
      const belt = cut(compression, 0, 1, v, v + 0.118)
      m.panel(belt, F.Rubber, 0.019, 10, 3, 0.002)
      m.panel(cut(belt, 0.397, 0.637, -0.17, 1.17), F.Steel, 0.023, 5, 4, 0.002)
      m.panel(cut(belt, 0.442, 0.591, -0.015, 1.015), F.Rubber, 0.025, 4, 3, 0.001)
    }
    const riser = cut(
      side,
      (v) => 1.997 + 0.113 * v,
      (v) => 2.234 + 0.188 * v,
      (u) => -0.102 + 0.027 * u,
      (u) => 0.213 + 0.014 * u,
    )
    m.panel(riser, F.Rubber, 0.023, 5, 16, 0.003)
    m.panel(cut(riser, 0.143, 0.802, 0.065, 0.96), F.Webbing, 0.025, 5, 14, 0.0016)
    m.panel(cut(riser, -0.129, 1.163, 0.647, 0.752), F.Graphite, 0.027, 4, 3, 0.001)
    m.panel(cut(riser, 0.113, 0.854, 0.666, 0.738), F.Rescue, 0.029, 3, 2, 0.001)
    m.panel(cut(lid, 0.363, 0.764, 0.153, 0.221), F.Canvas, 0.012, 6, 2, 0.001)
  }
  const yoke = offset(
    cut(
      shell,
      2.398,
      2 * pi - 2.398,
      (u) => 0.134 - 0.082 * Math.sin(pi * u),
      (u) => 0.245 + 0.017 * Math.sin(pi * u),
    ),
    (u, v) => 0.009 * Math.sin(pi * u) * Math.sin(pi * v),
  )
  m.panel(yoke, F.Rubber, 0.016, 18, 9, 0.003)
  m.panel(cut(yoke, 0.029, 0.971, 0.082, 0.963), F.Webbing, 0.0195, 18, 9, 0.003)
  const label = cut(shell, 2.701, 2 * pi - 2.701, 0.151, 0.202)
  m.panel(label, F.Canvas, 0.033, 10, 4, 0.002)
  m.panel(cut(label, 0.118, 0.88, 0.176, 0.824), F.Graphite, 0.034, 10, 3, 0, false, 4)
  const strap = cut(shell, 3.031, 2 * pi - 3.031, -0.029, 0.124)
  m.panel(strap, F.Carbon, 0.029, 6, 7, 0.002)
  m.panel(cut(strap, 0.17, 0.83, 0.134, 0.71), F.Rescue, 0.032, 5, 4, 0.002)
  m.rivet(strap, 0.5, 0.84, 0.033, 0.009, F.Silver, F.Rubber)
}

function jacket(m: Panels) {
  const suit = wrinkled([
    [-0.31, 0.128, 0.105],
    [-0.26, 0.16, 0.123],
    [-0.13, 0.152, 0.108],
    [-0.019, 0.16, 0.119],
    [0.164, 0.204, 0.133],
    [0.226, 0.21, 0.117],
    [0.264, 0.176, 0.1],
    [0.296, 0.063, 0.066],
    [0.34, 0.059, 0.063],
  ])
  m.sleeve(suit, F.Rescue, -0.3, 0.336, 0, 32, 36)
  m.sleeve(suit, F.Graphite, -0.178, -0.121, 0.009, 30, 4)
  const vest = hull(
    [
      [-0.1, 0.142, 0.097],
      [-0.06, 0.173, 0.136],
      [0.111, 0.212, 0.158],
      [0.222, 0.222, 0.148],
      [0.264, 0.17, 0.132],
      [0.283, 0.104, 0.118],
    ],
    2.45,
  )
  m.sleeve(vest, F.Webbing, -0.097, 0.282, 0, 28, 10)
  m.sleeve(vest, F.Rubber, 0.131, 0.171, 0.006, 26, 3)
  for (const side of sides) {
    const s = mirror(vest, side)
    const belt = cut(
      s,
      (v) => 0.23 + 0.4 * v,
      (v) => 0.49 + 0.44 * v,
      -0.084,
      0.27,
    )
    m.panel(belt, F.Graphite, 0.009, 6, 16)
    m.panel(cut(belt, 0.126, 0.243, 0.05, 0.991), F.Canvas, 0.0095, 2, 13, 0)
    m.panel(cut(belt, -0.17, 1.16, 0.031, 0.212), F.Steel, 0.014, 6, 3)
    m.panel(cut(belt, 0.017, 0.957, 0.084, 0.169), F.Rubber, 0.016, 6, 2)
    // The folded bladder bulges between its taped edges and crosses
    // the shoulder just inside the two webbing risers.
    const buoy = offset(
      cut(
        s,
        (v) => 0.046 + 0.485 * v - 0.121 * Math.sin(pi * v),
        (v) => 0.438 + 0.853 * v,
        (u) => 0.048 + 0.064 * u * u,
        (u) => 0.284 - 0.017 * Math.abs(2 * u - 1),
      ),
      (u, v) =>
        0.004 +
        0.031 * Math.sin(pi * u) * Math.sin(pi * (0.086 + 0.887 * v)) +
        0.0017 * Math.sin(51 * v + u * 7),
    )
    m.panel(buoy, F.Rubber, 0.014, 14, 14, 0.004)
    m.panel(cut(buoy, 0.048, 0.919, 0.031, 0.987), F.Rescue, 0.016, 18, 18, 0.004)
    m.panel(cut(buoy, 0.109, 0.84, 0.584, 0.753), F.Canvas, 0.018, 13, 3, 0.001)
    m.panel(cut(buoy, 0.102, 0.873, 0.147, 0.252), F.Carbon, 0.018, 11, 3, 0.001)
    m.panel(cut(buoy, 0.269, 0.493, 0.052, 0.291), F.Webbing, 0.021, 4, 6, 0.001)
    m.rivet(buoy, 0.404, 0.213, 0.023, 0.007, F.Steel, F.Graphite)
    const back = cut(s, 0.923, 1.99, (u) => -0.074 + 0.018 * (2 * u - 1) ** 2, 0.115)
    m.panel(back, F.Webbing, 0.023, 12, 10, 0.006)
    m.panel(cut(back, -0.037, 1, 0.655, 0.871), F.Rubber, 0.027, 12, 3, 0.002)
    const legLoop = cut(
      mirror(suit, side),
      (v) => 0.64 + 0.252 * v,
      (v) => 0.948 + 0.222 * v,
      -0.248,
      -0.103,
    )
    m.panel(legLoop, F.Rubber, 0.012, 6, 11, 0.001)
    m.panel(cut(legLoop, 0.141, 0.86, 0.11, 0.96), F.Webbing, 0.014, 4, 8, 0.001)
  }
  m.panel(cut(suit, -0.39, 0.39, -0.18, -0.12), F.Steel, 0.014, 9, 5, 0.003)
  m.panel(cut(suit, -0.27, 0.27, -0.163, -0.141), F.Rubber, 0.016, 8, 2, 0.001)
  m.panel(cut(vest, -0.24, 0.063, 0.015, 0.095), F.Graphite, 0.014, 6, 3)
  m.panel(cut(vest, -0.2, 0.041, 0.054, 0.082), F.Amber, 0.016, 6, 3)
  pack(m)
  for (const side of sides) {
    const s = mirror(vest, side)
    const pouch = offset(
      cut(
        s,
        0.562,
        1.48,
        (u) => -0.084 + 0.012 * (2 * u - 1) ** 4,
        (u) => 0.086 - 0.009 * (2 * u - 1) ** 4,
      ),
      (u, v) => 0.02 * Math.sin(pi * u) * Math.sin(pi * v) + 0.0017 * Math.cos(26 * u + 9 * v),
    )
    m.panel(pouch, F.Rubber, 0.031, 13, 8, 0.005)
    m.panel(cut(pouch, 0.027, 0.971, 0.037, 0.973), F.Webbing, 0.034, 14, 11, 0.004)
    const flap = cut(pouch, 0.043, 0.96, (u) => 0.507 - 0.119 * Math.sin(pi * u), 0.971)
    m.panel(flap, F.Carbon, 0.039, 14, 7, 0.003)
    m.panel(cut(flap, 0.053, 0.95, 0.097, 0.98), F.Webbing, 0.041, 12, 6, 0.002)
    const tab = cut(pouch, 0.364, 0.65, 0.16, 0.905)
    m.panel(tab, F.Rubber, 0.045, 5, 8, 0.002)
    m.panel(cut(tab, -0.15, 1.15, 0.36, 0.653), F.Steel, 0.048, 4, 3, 0.002)
    m.panel(cut(tab, 0.047, 0.95, 0.404, 0.59), F.Webbing, 0.051, 4, 2, 0.001)
    m.panel(cut(tab, 0.07, 0.93, 0.042, 0.188), F.Rescue, 0.047, 5, 2, 0.001)
    const strap = cut(
      s,
      (v) => 0.81 + v * 0.25,
      (v) => 0.93 + v * 0.25,
      0.077,
      0.244,
    )
    m.panel(strap, F.Graphite, 0.029, 4, 8, 0.001)
    m.panel(cut(strap, -0.62, 1.62, 0.22, 0.39), F.Steel, 0.032, 5, 4, 0.002)
    m.panel(cut(strap, -0.24, 1.24, 0.262, 0.356), F.Rubber, 0.035, 4, 2, 0.001)
  }
  const collar = hull(
    [
      [0.217, 0.191, 0.109],
      [0.26, 0.183, 0.121],
      [0.293, 0.146, 0.103],
      [0.305, 0.102, 0.088],
    ],
    2.55,
  )
  m.sleeve(collar, F.Webbing, 0.217, 0.305, 0.011, 26, 8, 0.004)
  m.sleeve(collar, F.Rubber, 0.274, 0.291, 0.015, 26, 2, 0.002)
  feed(m)
}

function limb(m: Panels, arm: boolean, lower: boolean, side: number, grip = 0) {
  const span = arm ? (lower ? 0.269 : 0.314) : lower ? 0.435 : 0.403
  const r = arm ? (lower ? 0.071 : 0.075) : lower ? 0.091 : 0.102
  const flesh = mirror(
    wrinkled([
      [-span - 0.04, r * 0.55, r * 0.68],
      [-span * 0.92, r * 0.79, r * 0.83],
      [-span * 0.65, r * 0.84, r * 0.92],
      [-span * 0.42, r * 0.95, r * 1.05, lower ? -0.017 : 0],
      [-span * 0.21, r, r * 1.06, lower ? -0.004 : 0],
      [0, r * 0.902, r * 0.94],
      [r * 0.81, r * 0.23, r * 0.22],
    ]),
    side,
  )
  m.sleeve(flesh, F.Rescue, -span - 0.028, r * 0.804, 0, 28, arm ? 32 : 40)
  m.panel(cut(flesh, 1.76, 1.802, -span * 0.82, -span * 0.012), F.Webbing, 0.002, 3, 30, 0.0007)
  m.sleeve(flesh, F.Webbing, -span * 0.79, -span * 0.701, 0.004, 18, 3)
  if (!lower) {
    if (!arm) {
      const sling = (u: number) => -0.095 - 0.041 * Math.sin(2 * pi * u)
      m.sleeve(flesh, F.Rubber, sling, (u) => sling(u) + 0.04, 0.008, 24, 4, 0.002)
      m.sleeve(
        flesh,
        F.Webbing,
        (u) => sling(u) + 0.005,
        (u) => sling(u) + 0.035,
        0.009,
        24,
        3,
        0.001,
      )
    }
    const pocket = cut(flesh, 0.44, 2.41, -span * 0.686, -span * (arm ? 0.121 : 0.193))
    m.panel(pocket, arm ? F.Graphite : F.Webbing, 0.008, 10, 8, 0.004)
    m.panel(cut(pocket, 0.059, 0.952, 0.62, 0.946), F.Carbon, 0.011, 11, 4, 0.004)
    m.panel(cut(pocket, 0.073, 0.924, 0.703, 0.811), F.Canvas, 0.013, 9, 3, 0.001)
    m.panel(cut(pocket, 0.106, 0.845, 0.11, 0.548), F.Webbing, 0.014, 9, 5, 0.003)
    m.panel(cut(pocket, 0.149, 0.798, 0.402, 0.45), F.Rubber, 0.017, 7, 3, 0.001)
    m.panel(cut(pocket, 0.203, 0.29, 0.228, 0.458), F.Steel, 0.019, 3, 3, 0.001)
    for (const u of [0.17, 0.83]) m.rivet(pocket, u, 0.65, 0.012, 0.005, F.Steel, F.Graphite)
    m.sleeve(flesh, F.Graphite, -span * 0.935, -span * 0.84, 0.006, 20, 3)
    if (arm) m.sleeve(flesh, F.Rescue, -span * 0.902, -span * 0.893, 0.007, 20, 1, 0)
  } else if (arm) {
    glove(m, side, true, grip)
    const elbow = cut(flesh, 2.04, 4.23, -0.119, 0.014)
    m.panel(elbow, F.Webbing, 0.009, 13, 8, 0.006)
    m.panel(cut(elbow, 0.16, 0.82, 0.12, 0.87), F.Rubber, 0.014, 10, 6, 0.004)
    m.panel(cut(flesh, 0.42, 1.69, -0.202, -0.081), F.Webbing, 0.009, 9, 7, 0.004)
    m.sleeve(flesh, F.Rubber, -0.274, -0.209, 0.007, 20, 6)
    m.sleeve(flesh, F.Canvas, -0.253, -0.238, 0.008, 20, 2)
  } else {
    const knee = cut(
      flesh,
      -0.94,
      0.94,
      (u) => -0.133 + 0.038 * (2 * u - 1) ** 2,
      (u) => 0.019 - 0.042 * (2 * u - 1) ** 2,
    )
    m.panel(knee, F.Webbing, 0.008, 16, 10, 0.006)
    m.panel(cut(knee, 0.103, 0.897, 0.069, 0.976), F.Rubber, 0.013, 15, 9, 0.006)
    for (let j = 0; j < 4; j++) {
      const v = 0.17 + j * 0.179
      m.panel(cut(knee, 0.18, 0.82, v, v + 0.148), F.Graphite, 0.016, 12, 4, 0.002)
    }
    m.sleeve(flesh, F.Graphite, -0.16, -0.139, 0.005, 22, 3)
    m.sleeve(flesh, F.Canvas, -0.266, -0.247, 0.003, 22, 3)
    const shoe = hull(
      [
        [-0.501, 0.061, 0.129, 0.064],
        [-0.476, 0.063, 0.134, 0.067],
        [-0.45, 0.061, 0.124, 0.059],
        [-0.428, 0.06, 0.096, 0.035],
        [-0.4, 0.055, 0.073, 0.015],
        [-0.339, 0.055, 0.065, 0.005],
        [-0.279, 0.065, 0.074],
      ],
      2.93,
    )
    m.sleeve(shoe, F.Graphite, -0.492, -0.287, 0.009, 22, 12)
    m.panel(cut(shoe, -0.91, 0.91, -0.49, -0.439), F.Rubber, 0.012, 13, 7, 0.003)
    m.sleeve(shoe, F.Rubber, -0.327, -0.294, 0.016, 22, 3)
    for (let j = 0; j < 5; j++) {
      const v = -0.423 + j * 0.02
      m.panel(
        cut(
          shoe,
          -0.45,
          0.45,
          (u) => v + u * 0.009,
          (u) => v + 0.016 - u * 0.003,
        ),
        F.Webbing,
        0.014,
        10,
        3,
        0.001,
      )
    }
    for (let j = 0; j < 7; j++) {
      const v = -0.039 + j * 0.035
      m.panel(
        (u, w, h) => new T.Vector3((u - 0.5) * 0.119, -0.51 - h, v + 0.022 * w + 0.009 * Math.abs(u - 0.5)),
        F.Webbing,
        0.002,
        4,
        2,
        0.001,
      )
    }
    m.sleeve(shoe, F.Rubber, -0.506, -0.479, 0.014, 20, 3)
    m.panel((u, v, h) => shoe(u * 2 * pi, -0.502 - h, 0.015 - v * 0.091), F.Rubber, 0, 20, 4, 0)
  }
}

let crew: T.Group | undefined
export function crewMember() {
  if (crew) return crew.clone()
  const root = new T.Group(),
    finish = coatings()
  function skin(parent: T.Object3D, x: number, y: number, build: (m: Panels) => void) {
    const skin = new Panels()
    build(skin)
    const mesh = new T.Mesh(rescueSkin(skin), finish.material)
    mesh.position.set(x, y, 0)
    parent.add(mesh)
    return mesh
  }
  const body = skin(root, 0, 0, jacket)
  const head = skin(body, 0, 0.403, flightHelmet)
  for (const arm of [true, false])
    for (const side of sides) {
      const member = skin(body, (arm ? 0.227 : 0.09) * side, arm ? 0.212 : -0.251, (m) =>
        limb(m, arm, false, side),
      )
      const end = skin(member, 0, arm ? -0.309 : -0.401, (m) => limb(m, arm, true, side))
      if (arm) {
        for (const shape of [hookGrip, releaseGrip])
          hook(end.geometry, (m) => limb(m, arm, true, side, shape))
        end.updateMorphTargets()
      }
    }
  const line = skin(body, 0, 0, hose)
  line.name = 'oxygen hose'
  connect(line, head)
  canopy(root)
  crew = root
  return crew.clone()
}

export function poseCrew(root: T.Group, t: number, age = -1, grip?: Grip, pilot?: Pilot, speed = 0) {
  const [body, chute] = root.children
  const deployed = reefing(age)
  const opening = 1 - (1 - deployed) ** 3
  const float = Math.sin(t * 3.1)
  const shock = age < 0 ? 0 : Math.sin(9.2 * age) * Math.exp(-age * 4.97)
  body.rotation.set(
    (-0.27 + 0.17 * float - 0.18 * shock) * (1 - opening) + opening * 0.12,
    0.19 * (1 - opening),
    0.23 * Math.sin(t * 2) * (1 - opening),
  )
  // On an upward intercept the pilot has to fold toward the catch.
  // Trail the boots downwind rather than letting the forward stride
  // cross the incoming gauntlet. Solve before tensioning the risers.
  const { x, y, z } = root.position
  const elevation = Math.atan2(y, Math.hypot(x, z))
  const distance = root.position.length()
  // Brace for a fast pass before the intercept window opens. Scale the
  // lead distance with relative speed so the pilot has time to react.
  const shelter =
    T.MathUtils.smoothstep(speed, 1.1 * catchSpeed, 1.81 * catchSpeed) *
    (1 - T.MathUtils.smoothstep(distance, 0.038 * speed + 0.4, 0.22 * speed + 1.9))
  const brace = grip
    ? (1 - shelter) *
      (1 - T.MathUtils.smoothstep(distance, 1.75, 5.3)) *
      (1 - T.MathUtils.smoothstep(age, handover, clearanceTime))
    : 0
  const tuck = brace * T.MathUtils.smoothstep(elevation, 0.035, 0.66)
  body.rotation.x += (Math.min(elevation + 0.1, 1.36) - body.rotation.x) * tuck
  // Spread the knees as the harness lifts from above. This keeps
  // the far shin out from behind the pack on an overhead catch.
  const flare = brace * T.MathUtils.smoothstep(-elevation, 0.6, 1.23)
  body.rotation.x += 0.45 * flare
  body.rotation.y += ((grip?.sleeve === 2 ? -0.28 : 0.28) - body.rotation.y) * brace
  body.children[0].rotation.set(0.105 - 0.08 * float, 0.17 * Math.sin(t * 2.62), 0.041 * float)
  for (const [i, side] of sides.entries()) {
    const arm = body.children[i + 1],
      leg = body.children[i + 3]
    const drift = Math.sin(t * 3.51 + side * 0.96)
    arm.rotation.set(-0.52 + 0.29 * drift, 0.08 * side, side * (1.54 + 0.38 * float * side + opening * 0.93))
    const forearm = arm.children[0] as T.Mesh
    forearm.morphTargetInfluences!.fill(0)
    forearm.rotation.set(-0.78 + 0.29 * drift, 0, 0)
    // Bring the free arm forward to steady a steep catch.
    if (grip && i + 1 !== grip.sleeve) {
      arm.rotation.z += (side * 1.56 - arm.rotation.z) * tuck
      arm.rotation.y -= side * tuck * 0.82
      arm.rotation.x += tuck * 0.41
    }
    if (shelter) {
      arm.rotation.x += (-0.32 - arm.rotation.x) * shelter
      arm.rotation.y += (-0.44 * side - arm.rotation.y) * shelter
      arm.rotation.z += (0.47 * side - arm.rotation.z) * shelter
      forearm.rotation.x += (-2.05 - forearm.rotation.x) * shelter
    }
    const stride = (0.54 + 0.14 * drift) * (1 - opening)
    // The loaded side has to clear the forearm even in an inverted roll.
    const trail =
      grip?.sleeve === i + 1
        ? 0.71 * brace * T.MathUtils.smoothstep(elevation, -0.56, 0.16) - 0.28 * tuck
        : 0.43 * brace * T.MathUtils.smoothstep(elevation, -0.06, 0.21)
    leg.rotation.set(
      -0.34 - stride * side - 0.16 * shock - opening * 0.22 + trail,
      0.154 * side,
      side * (0.261 + 0.09 * float * side + 0.16 * flare),
    )
    leg.children[0].rotation.x = 0.89 + 0.17 * side + 0.23 * drift + 0.24 * shock - 0.23 * opening
  }
  const contact = pilot && reachCrew(pilot, root, age, grip, speed, t)
  connect(body.children[5], body.children[0])
  chute.visible = opening > 0
  if (chute.visible) tension(chute, body, age, deployed, opening, grip?.overhead)
  return contact
}
