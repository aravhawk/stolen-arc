import { chestEye } from './harness'
import * as T from 'three'
import { Finish as F } from './finish'
import { cut, frame, mirror, offset, Panels, pi, sides } from './surface'
import { body } from './torso'

// The axis of each lead is also the centre of its machined ferrule.
// Coordinates are in the pilot's rotating thoracic frame, in metres.
export const powerEye = [chestEye[0], chestEye[1], 0.165] as const

export function receiver(m: Panels) {
  // Insulated saddle. The two high-current contacts run parallel to the
  // sternum, inside a continuous raised rim and a sacrificial rubber seal.
  const taper = (v: number) => 0.285 + 0.099 * Math.sin(pi * v) + 0.039 * v
  const saddle = cut(body, (v) => -taper(v), taper, 0.02, 0.236)
  m.panel(saddle, F.Rubber, 0.007, 18, 14, 0.003)
  m.panel(cut(saddle, 0.032, 0.968, 0.033, 0.984), F.Steel, 0.011, 16, 13, 0.002)
  m.panel(cut(saddle, 0.055, 0.945, 0.061, 0.963), F.Graphite, 0.0135, 16, 12, 0.002)
  m.panel(cut(saddle, 0.259, 0.741, 0.849, 0.926), F.Primer, 0.0146, 9, 2, 0, false, 4)
  m.panel(cut(saddle, 0.267, 0.733, 0.061, 0.124), F.Primer, 0.01475, 9, 2, 0, false, 6)
  for (const side of sides) {
    const flank = mirror(body, side)
    const rail = cut(mirror(saddle, side), 0.541, 0.873, 0.13, 0.81)
    m.panel(rail, F.Steel, 0.016, 7, 10)
    m.panel(cut(rail, 0.092, 0.91, 0.046, 0.956), F.Rubber, 0.0166, 7, 11, 0.001)
    for (let j = 0; j < 6; j++) {
      const v = 0.082 + j * 0.142
      const pad = offset(cut(rail, 0.171, 0.84, v, v + 0.1), (_u, v) => 0.0012 * Math.sin(v * pi))
      m.panel(pad, F.Brass, 0.018, 4, 3, 0.0007)
      m.panel(cut(pad, 0.164, 0.836, 0.266, 0.691), F.Exhaust, 0.0184, 4, 3, 0)
    }
    for (const v of [0.094, 0.896])
      m.rivet(mirror(saddle, side), 0.853, v, 0.0135, 0.0047, F.Silver, F.Rubber)
    const yoke = cut(
      flank,
      (v) => 0.14 + 0.273 * v,
      (v) => 0.48 + 0.45 * v,
      0.142,
      (u) => 0.282 - 0.017 * u,
    )
    m.panel(yoke, F.Graphite, 0.0034, 8, 8, 0.0016)
    m.panel(cut(yoke, 0.127, 0.76, 0.159, 0.92), F.Carbon, 0.0056, 7, 7)
    m.panel(cut(yoke, 0.773, 0.837, 0.334, 0.788), F.Trim, 0.0059, 1, 7, 0)
    const [x, y, z] = powerEye
    const socket = frame(new T.Vector3(side * x, y, z), new T.Vector3(side * 0.281, -0.184, 1))
    m.socket(
      socket,
      [
        [0.031, -0.023, F.Rubber],
        [0.029, -0.005, F.Graphite],
        [0.026, -0.003, F.Steel],
        [0.023, -0.003, F.Exhaust],
        [0.021, 0.001, F.Silver],
        [0.016, 0.001, F.Brass],
        [0.014, -0.002, F.Graphite],
        [0.009, -0.002, F.Rubber],
        [0, -0.004, F.Exhaust],
      ],
      24,
    )
    for (let j = 0; j < 3; j++) {
      const a = pi * (0.44 + (2 * j) / 3)
      m.socket(
        socket,
        [
          [0.026, -0.004, F.Graphite],
          [0.023, 0.002, F.Steel],
          [0.016, 0.002, F.Rescue],
        ],
        4,
        a,
        a + 0.37,
      )
    }
    const wing = offset(
      cut(
        flank,
        (v) => 0.514 - 0.155 * v,
        (v) => 1.451 - 0.338 * v,
        (u) => 0.026 + 0.1 * u ** 1.44,
        (u) => 0.175 + 0.112 * u - 0.033 * u * u,
      ),
      (u, v) => 0.0024 * Math.sin(pi * u) * Math.sin(pi * v),
    )
    m.panel(wing, F.Graphite, 0.0058, 14, 11, 0.0019)
    const crown = cut(
      wing,
      (v) => 0.031 + 0.115 * v ** 2,
      0.952,
      (u) => 0.072 + 0.04 * u,
      0.907,
    )
    m.panel(crown, F.Shade, 0.0086, 14, 10, 0.0017)
    m.panel(
      cut(
        crown,
        0.146,
        0.944,
        (u) => 0.18 + 0.201 * u,
        (u) => 0.26 + 0.129 * u,
      ),
      F.Trim,
      0.0092,
      13,
      3,
      0.00048,
    )
    for (let j = 0; j < 4; j++) {
      const h = -0.181 + 0.055 * j
      const rib = cut(
        flank,
        (v) => 0.649 - 0.098 * (j + v),
        1.45,
        (u) => h + 0.038 * u,
        (u) => h + 0.048 + 0.038 * u,
      )
      m.panel(
        offset(rib, (u, v) => 0.0022 * Math.sin(pi * v) * Math.sin(pi * u)),
        F.Graphite,
        0.0019,
        9,
        4,
        0.001,
      )
    }
  }
  // The three light abdominal leaves nest inside the powered shell.
  for (let i = 0; i < 3; i++) {
    const width = (v: number) => 0.573 + 0.098 * v - 0.088 * i
    const edge = (u: number) => -0.212 + i * 0.071 + 0.033 * Math.abs(2 * u - 1) ** 1.53
    const leaf = offset(
      cut(
        body,
        (v) => -width(v),
        width,
        edge,
        (u) => edge(u) + 0.067,
      ),
      (u, v) => 0.0038 * Math.sin(pi * u) ** 2 * Math.sin(pi * v),
    )
    m.panel(leaf, F.Graphite, 0.0066, 18, 6, 0.0016)
    m.panel(cut(leaf, 0.048, 0.952, 0.114, 0.946), F.Shade, 0.0089, 17, 6, 0.0016)
  }
}
