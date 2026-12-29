import * as T from 'three'
import { Finish as F } from './finish'
import { cut, hull, mirror, offset, Panels, pi, sides, type Skin } from './surface'

const neck = hull([
  [0.248, 0.141, 0.11],
  [0.301, 0.111, 0.094],
  [0.314, 0.094, 0.079],
  [0.34, 0.077, 0.07],
  [0.386, 0.076, 0.074],
  [0.417, 0.065, 0.065],
])

// Leave the throat low under the chin, with a taller seat under
// each ear. The soft inner seal stays on the pilot during a release.
const dip = (a: number) => 0.024 * Math.max(0, Math.cos(a)) ** 2.25 + 0.032 * Math.max(0, -Math.cos(a)) ** 2
const seal: Skin = (a, y, h) => {
  const p = neck(a, y, h)
  p.y -= dip(a) * (1 - T.MathUtils.smoothstep(y, 0.333, 0.409))
  return p
}

export function neckRace(m: Panels) {
  m.sleeve(seal, F.Rubber, 0.282, 0.417, 0, 38, 12)
  m.sleeve(seal, F.Brass, 0.312, 0.333, 0.0086, 40, 4, 0.0012)
  m.sleeve(seal, F.Graphite, 0.325, 0.336, 0.0091, 42, 3, 0.00075)
  for (const side of sides) {
    const s = mirror(seal, side)
    for (let i = 0; i < 3; i++) {
      const y = 0.334 + i * 0.021
      const lamella = cut(
        s,
        0.016,
        pi - 0.015,
        (u) => y - 0.005 + 0.012 * Math.sin(u * pi),
        (u) => y + 0.013 + 0.013 * Math.sin(u * pi),
      )
      m.panel(lamella, F.Graphite, 0.0049, 22, 4, 0.0012)
    }
    // Slotted slides carry the lateral load into the metal race.
    const guard = offset(
      cut(
        s,
        (v) => 1.093 + 0.38 * v,
        (v) => 1.872 + 0.44 * v,
        0.341,
        (u) => 0.382 + 0.014 * u,
      ),
      (u) => 0.006 * Math.sin(pi * u),
    )
    m.panel(guard, F.Rubber, 0.0096, 10, 6, 0.0013)
    const web = cut(guard, 0.084, 0.921, 0.044, 0.949)
    m.panel(web, F.Steel, 0.0106, 9, 5, 0.00091)
    const guide = cut(web, 0.19, 0.838, 0.06, 0.973)
    m.panel(guide, F.Graphite, 0.0114, 6, 5, 0.00063)
    m.panel(cut(guide, 0.33, 0.72, 0.041, 0.937), F.Brass, 0.0123, 4, 5, 0.00062)
  }
}

const flange = hull(
  [
    [0.249, 0.165, 0.127, -0.007],
    [0.281, 0.157, 0.114, -0.008],
    [0.298, 0.151, 0.106, -0.009],
    [0.312, 0.138, 0.101, -0.006],
    [0.321, 0.119, 0.095, -0.004],
    [0.325, 0.113, 0.094, -0.004],
    [0.335, 0.108, 0.093, -0.002],
    [0.339, 0.099, 0.087, -0.002],
    [0.34, 0.079, 0.069, -0.002],
  ],
  2.36,
  (p, a, y) => {
    p.y -= dip(a) * T.MathUtils.smoothstep(y, 0.238, 0.312)
  },
)

// The rigid ring stays on the neck race as the cuirass closes. Its lip
// closes the gap over the rubber seal even when viewed from above.
export function collar(m: Panels) {
  m.sleeve(flange, F.Graphite, 0.253, 0.319, 0, 48, 10, 0.0016)
  m.sleeve(flange, F.Steel, 0.313, 0.325, 0.0006, 48, 5, 0.00079)
  m.sleeve(flange, F.Shade, 0.321, 0.336, 0.0009, 52, 5, 0.001)
  // Lift along the axis on the horizontal shoulder of the bearing.
  const land: Skin = (a, y, h) => {
    const edge = T.MathUtils.smoothstep(y, 0.335, 0.338)
    const p = flange(a, y, (1 - edge) * h)
    p.y += edge * h
    return p
  }
  m.sleeve(land, F.Graphite, 0.335, 0.34, 0.0015, 56, 7, 0.00057)
  for (const side of sides) {
    const cap = mirror(flange, side)
    const cover = cut(cap, 0.004, pi - 0.016, 0.276, (u) => 0.327 + 0.008 * Math.sin(pi * u))
    m.foil(cover, F.Shade, F.Graphite, 0.0036, 0.0009, 34, 8, 0.00112)
    const jaw = cut(cover, 0.019, 0.971, (u) => 0.044 + 0.304 * u, 0.953)
    m.panel(jaw, F.Paint, 0.00522, 30, 7, 0.00137)
    const track = cut(jaw, 0.342, 0.887, 0.665, 0.839)
    m.panel(track, F.Graphite, 0.00568, 21, 3, 0.00046)
    m.panel(cut(track, 0.034, 0.869, 0.268, 0.543), F.Trim, 0.00594, 16, 1, 0)
    // Each side of the neck rolls into a hollow, load-bearing collarbone.
    // Its lower flange slips under the two halves of the chest.
    const yoke: Skin = (u, v, h) => {
      const t = (v - 0.5) * 2.74
      const w = Math.cos(t)
      const x = 0.086 + u * 0.152 - 0.021 * w * w * (1 - u)
      const y = 0.281 + 0.056 * w - 0.025 * u * u - 0.021 * (1 - w)
      const z = -0.011 + (0.105 - 0.027 * u) * Math.sin(t)
      return new T.Vector3(x * side, y + h * w, z + h * Math.sin(t))
    }
    m.foil(yoke, F.Graphite, F.Exhaust, 0.001, -0.023, 17, 19, 0.002)
    const cape = cut(
      yoke,
      (v) => 0.048 + 0.142 * Math.abs(2 * v - 1),
      (v) => 0.891 - 0.181 * (2 * v - 1) ** 2,
      0.062,
      0.927,
    )
    m.foil(cape, F.Paint, F.Shade, 0.006, 0.00049, 18, 19, 0.0022)
    const span = cut(
      cape,
      (v) => 0.109 + 0.038 * v,
      (v) => 0.241 + 0.034 * v,
      0.113,
      0.98,
    )
    m.panel(span, F.Shade, 0.00674, 4, 18, 0.00075)
    m.panel(cut(span, 0.07, 0.307, 0.119, 0.965), F.Trim, 0.0071, 2, 15, 0)
  }
}
