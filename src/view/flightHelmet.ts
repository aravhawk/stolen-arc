import * as T from 'three'
import { Finish as F } from './suit/finish'
import { cut, hull, mirror, offset, Panels, pi, sides, type Skin } from './suit/surface'
import { regulator } from './lifeSupport'

// The helmet is a single molded shell. Sample the crown in latitude,
// preserving the round silhouette right up to the crown of the liner.
const belt = 0.024
const radius = 0.136
const lower = hull([
  [-0.116, 0.074, 0.071, -0.016],
  [-0.09, 0.103, 0.109, -0.011],
  [-0.049, 0.121, 0.135, -0.006],
  [belt, 0.128, 0.146, -0.004],
])
const crown: Skin = (a, b, h) => {
  const r = Math.cos(b)
  return new T.Vector3(
    (0.128 + h) * r * Math.sin(a),
    belt + (radius + h) * Math.sin(b),
    (0.146 + h) * r * Math.cos(a) - 0.004 - 0.015 * (1 - r),
  )
}
const shell: Skin = (a, y, h) => (y < belt ? lower(a, y, h) : crown(a, Math.asin((y - belt) / radius), h))

export function flightHelmet(m: Panels) {
  m.sleeve(lower, F.Ink, -0.103, belt, 0, 40, 8, 0)
  m.sleeve(crown, F.Ink, 0, 1.557, 0, 40, 15, 0)
  m.cap((u) => crown(2 * pi * u, 1.557, 0), crown(0, pi / 2, 0), new T.Vector3(0, 1, 0), F.Ink, 40)
  m.sleeve(lower, F.Rubber, -0.116, -0.092, 0.008, 28, 3, 0.002)
  m.sleeve(lower, F.Graphite, -0.098, -0.09, 0.011, 26, 2, 0.001)
  // Wrap the dark eye shield past the temples and push the optical
  // surface forward at its centre, leaving a notch for the mask.
  const glass = offset(
    cut(
      shell,
      (v) => -1.04 - v * 0.208,
      (v) => 1.04 + v * 0.208,
      (u) => -0.071 + 0.043 * Math.abs(2 * u - 1) ** 2 + 0.049 * Math.exp(-42 * (u - 0.5) ** 2),
      (u) => 0.088 - 0.047 * (2 * u - 1) ** 2,
    ),
    (u, v) => 0.009 + 0.023 * Math.sin(u * pi) * (0.52 + 0.48 * Math.sin(pi * v)),
  )
  m.panel(glass, F.Rubber, 0.005, 28, 10, 0.004)
  m.panel(cut(glass, 0.022, 0.978, 0.054, 0.93), F.Glass, 0.008, 30, 12, 0.002)
  m.panel(cut(glass, 0.016, 0.984, 0.902, 1.017), F.Carbon, 0.01, 30, 3, 0.002)
  const cover = offset(
    cut(
      shell,
      -1.32,
      1.32,
      (u) => 0.084 - 0.055 * (2 * u - 1) ** 2,
      (u) => 0.129 - 0.054 * (2 * u - 1) ** 2,
    ),
    (u, v) => (0.008 + 0.019 * Math.sin(u * pi)) * (1 - v * 0.74),
  )
  m.panel(cover, F.Ink, 0.003, 24, 7, 0.004)
  const clamp = cut(cover, 0.447, 0.553, -0.042, 0.82)
  m.panel(clamp, F.Carbon, 0.006, 5, 5, 0.002)
  m.panel(cut(clamp, 0.12, 0.88, 0.15, 0.91), F.Steel, 0.009, 5, 3, 0.001)
  m.panel(cut(clamp, 0.21, 0.79, 0.22, 0.44), F.Rubber, 0.011, 4, 1, 0.0007)

  const mask = hull(
    [
      [-0.129, 0.03, 0.031, 0.09],
      [-0.103, 0.059, 0.048, 0.114],
      [-0.074, 0.065, 0.055, 0.125],
      [-0.049, 0.053, 0.038, 0.149],
      [-0.018, 0.035, 0.025, 0.162],
      [0.003, 0.012, 0.013, 0.154],
    ],
    2.73,
  )
  m.sleeve(mask, F.Rubber, -0.124, 0.001, 0, 24, 12)
  m.panel(
    cut(mask, -1.344, 1.344, -0.116, (u) => -0.009 - 0.037 * (2 * u - 1) ** 2),
    F.Graphite,
    0.004,
    18,
    7,
    0.0024,
  )
  for (const side of sides) {
    const ear = mirror(shell, side)
    const pad = offset(
      cut(
        ear,
        (v) => 1.027 - 0.093 * v + 0.14 * (v - 0.63) ** 2,
        (v) => 2.114 - 0.17 * v - 0.21 * (v - 0.55) ** 2,
        (u) => -0.107 + 0.053 * (2 * u - 1) ** 2,
        (u) => 0.046 - 0.017 * u - 0.024 * u ** 5,
      ),
      (u, v) => 0.0043 * Math.sin(u * pi) * Math.sin(v * pi),
    )
    m.panel(pad, F.Rubber, 0.009, 12, 8, 0.004)
    m.panel(cut(pad, 0.055, 0.962, 0.03, 0.911), F.Ink, 0.014, 12, 8, 0.004)
    const hinge = cut(
      ear,
      (v) => 1.035 + 0.044 * v,
      (v) => 1.466 - 0.278 * (v - 0.39) ** 2,
      (u) => -0.021 + 0.018 * (u - 0.64) ** 2,
      (u) => 0.06 - 0.026 * u - 0.024 * (u - 0.34) ** 2,
    )
    m.panel(hinge, F.Carbon, 0.021, 7, 5, 0.002)
    m.panel(cut(hinge, 0.187, 0.93, 0.162, 0.921), F.Graphite, 0.023, 6, 4, 0.001)
    m.rivet(ear, 1.283, 0.016, 0.024, 0.014, F.Steel, F.Rubber)
    m.rivet(ear, 1.283, 0.016, 0.028, 0.006, F.Primer, F.Graphite)
    m.panel(cut(pad, 0.457, 0.833, 0.602, 0.795), F.Graphite, 0.0149, 9, 4, 0, false, 0)
    // Retroreflective tape terminates at the edge of the nape guard.
    const band = cut(
      ear,
      (v) => 1.39 - 0.173 * v,
      2.99,
      (u) => 0.06 - 0.104 * u * u,
      (u) => 0.084 - 0.1 * u * u,
    )
    m.panel(band, F.Rescue, 0.002, 16, 3, 0.0006)
    m.panel(cut(band, 0.011, 0.98, 0.14, 0.24), F.Ink, 0.0026, 16, 1, 0)
    const latch = cut(
      ear,
      (v) => 0.972 + 0.055 * v,
      (v) => 1.813 - 0.083 * (v - 0.5) ** 2,
      (u) => -0.094 + 0.037 * u + 0.011 * u ** 7,
      (u) => -0.059 + 0.043 * u - 0.012 * u ** 7,
    )
    m.panel(latch, F.Carbon, 0.022, 10, 4, 0.003)
    m.panel(cut(latch, 0.076, 0.964, 0.135, 0.894), F.Steel, 0.024, 9, 3, 0.001)
    m.rivet(latch, 0.86, 0.52, 0.025, 0.009, F.Graphite, F.Primer)
    const cheek = mirror(mask, side)
    // The two straps terminate on the mask and the same bayonet.
    // Bow the webbing around the lower rim of the visor.
    for (const upper of [false, true]) {
      const ribbon: Skin = (u, v, h) => {
        const first = cheek(1.005, (upper ? -0.063 : -0.099) + 0.016 * v, 0.008 + h)
        const last = latch(0.215, (upper ? 0.57 : 0.09) + 0.336 * v, 0.027 + h)
        const p = first.lerp(last, u)
        const bulge = 4 * u * (1 - u)
        p.x += 0.015 * bulge * side
        p.y -= 0.005 * bulge
        p.z += 0.015 * bulge
        return p
      }
      m.panel(ribbon, F.Webbing, 0, 12, 3, 0.001)
      m.panel(cut(ribbon, 0.08, 0.95, 0.18, 0.28), F.Graphite, 0.00055, 9, 1, 0)
      m.panel(cut(ribbon, 0.019, 0.169, -0.16, 1.16), F.Rubber, 0.0023, 3, 3, 0.001)
    }
    m.panel(cut(latch, 0.124, 0.293, 0.032, 0.97), F.Graphite, 0.029, 3, 4, 0.0017)
    m.panel(cut(latch, 0.184, 0.231, 0.086, 0.887), F.Primer, 0.03, 2, 3, 0.0005)
    m.rivet(ear, 2.211, -0.05, 0.002, 0.007, F.Steel, F.Rubber)
  }
  const rear = cut(shell, 2.72, 3.563, -0.094, -0.039)
  m.panel(rear, F.Graphite, 0.012, 9, 5, 0.003)
  m.panel(cut(rear, 0.069, 0.931, 0.132, 0.788), F.Webbing, 0.015, 9, 3, 0.002)
  for (const side of sides) {
    const cheek = mirror(mask, side)
    m.panel(cut(cheek, 0.664, 1.42, -0.097, -0.039), F.Webbing, 0.006, 6, 5, 0.002)
    for (const y of [-0.087, -0.073, -0.059])
      m.panel(cut(cheek, 0.82, 1.334, y, y + 0.006), F.Rubber, 0.007, 5, 1, 0.0006)
  }
  regulator(m)
}
