import { fairleads, rackEye } from './harness'
import * as T from 'three'
import { Finish as F } from './finish'
import { cut, mirror, mix, offset, Panels, pi, sides, type Skin } from './surface'

const { smoothstep } = T.MathUtils

// One pressed skin runs from the median line round to each armpit.
// Leave a tall straight section behind each upward firing cassette.
const back: Skin = (u, v, h) => {
  const y = mix(-0.184 + 0.091 * u, 0.304 - 0.057 * u - 0.103 * u ** 9, v)
  const waist = smoothstep(y, -0.177, 0.107)
  const w = 0.155 + 0.096 * waist
  const shoulder = smoothstep(y, 0.249, 0.319) * (1 - smoothstep(u, 0.096, 0.31))
  const x = w * u
  const z = 0.152 + 0.058 * waist - 0.332 * x * x - 0.045 * shoulder
  const turn = u ** 21
  return new T.Vector3(x + h * turn, y, -z + 0.157 * turn - h * (1 - turn))
}

function scapula(m: Panels, s: Skin) {
  const blade = offset(
    cut(
      s,
      (v) => 0.092 + 0.204 * v,
      (v) => 0.86 + 0.13 * v,
      (u) => 0.262 + 0.245 * u,
      (u) => 0.968 - 0.114 * u ** 4,
    ),
    (u, v) => 0.0061 * Math.sin(pi * v) * Math.sin(pi * u),
  )
  m.foil(blade, F.Graphite, F.Exhaust, 0.006, 0.0003, 26, 14, 0.0023)
  const shield = cut(blade, 0.018, 0.986, 0.025, 0.979)
  m.foil(shield, F.Paint, F.Shade, 0.011, 0.0053, 26, 15, 0.0023)
  const ridge = offset(
    cut(
      shield,
      (v) => 0.068 + 0.19 * v,
      (v) => 0.968 - 0.043 * v,
      (u) => 0.532 + 0.132 * u,
      0.986,
    ),
    (u, v) => 0.0023 * Math.sin(pi * u) * Math.sin(pi * v),
  )
  m.foil(ridge, F.Paint, F.Shade, 0.0151, 0.0108, 23, 10, 0.00185)
  const rail = cut(ridge, 0.043, 0.944, 0.032, (u) => 0.058 + 0.087 * u)
  m.panel(rail, F.Trim, 0.01548, 18, 3, 0.00033)
  const edge = cut(shield, 0.017, 0.88, 0.039, (u) => 0.161 + 0.131 * u)
  m.panel(edge, F.Shade, 0.01173, 19, 5, 0.00072)
  m.panel(cut(edge, 0.041, 0.726, 0.091, 0.256), F.Trim, 0.01236, 17, 2, 0.00037)
  const inside: Skin = (u, v, h) => s(u, v, -0.0062 - h)
  m.panel(cut(inside, 0.36, 0.568, 0.348, 0.375), F.Steel, 0.00029, 8, 2, 0, false, 1)
  for (const t of [0.12, 0.867]) m.rivet(ridge, t, 0.784, 0.01558, 0.0031, F.Brass, F.Graphite)
}

// A return folded out of the exposed sidewall stiffens each well.
// Three rows of interlocked leaves follow the taper into the waist.
function lumbar(m: Panels, s: Skin) {
  for (let i = 0; i < 3; i++) {
    const y = 0.022 + 0.089 * i
    const sweep = (u: number) => 0.078 * u + 0.047 * Math.sin(pi * u)
    const rib = cut(
      s,
      0.041 + i * 0.014,
      (v) => 0.922 + 0.046 * v,
      (u) => y + sweep(u),
      (u) => y + 0.084 + sweep(u) + 0.029 * u,
    )
    m.foil(rib, F.Graphite, F.Exhaust, 0.005, 0.0006, 28, 4, 0.0012)
    const plate = cut(rib, (v) => 0.031 + 0.076 * v, 0.956, 0.048, 0.948)
    m.foil(plate, i === 1 ? F.Shade : F.Paint, F.Graphite, 0.009, 0.0046, 24, 4, 0.00151)
    const edge = cut(plate, (v) => 0.368 - 0.118 * v, 0.744, 0.234, 0.713)
    m.panel(edge, F.Shade, 0.00953, 14, 3, 0.0006)
    m.panel(cut(edge, 0.023, 0.886, 0.145, 0.43), i === 2 ? F.Trim : F.Graphite, 0.00976, 12, 1, 0)
  }
  // Cut across parallel contours before tapering. Tapering the u and
  // v extents simultaneously would reverse the winding at the acute corner.
  const contour = cut(
    s,
    0.334,
    0.978,
    (u) => 0.31 + 0.076 * u,
    (u) => 0.423 + 0.192 * u,
  )
  const bearer = cut(contour, (v) => 0.46 * v, 1, 0.015, 0.965)
  m.panel(bearer, F.Graphite, 0.00438, 19, 8, 0.0014)
  const latch = cut(bearer, 0.271, 0.927, 0.076, 0.881)
  m.panel(latch, F.Exhaust, 0.00561, 16, 7, 0.0018)
  for (let i = 0; i < 4; i++) {
    const y = 0.087 + i * 0.209
    const finger = cut(
      latch,
      0.052,
      0.802,
      (u) => y + 0.08 * u,
      (u) => y + 0.116 + 0.078 * u,
    )
    m.panel(finger, F.Steel, 0.00681, 10, 2, 0.00045)
  }
}

const full: Skin = (u, v, h) => {
  const p = back(Math.abs(2 * u - 1), v, h)
  if (u < 0.5) p.x *= -1
  return p
}

function spine(m: Panels) {
  m.foil(full, F.Shade, F.Graphite, 0.001, -0.006, 64, 28, 0.0022)
  const stem = offset(
    cut(
      full,
      (v) => 0.458 - 0.127 * v,
      (v) => 0.542 + 0.127 * v,
      0.061,
      0.978,
    ),
    (_, v) => 0.0035 * Math.sin(pi * v),
  )
  m.foil(stem, F.Graphite, F.Exhaust, 0.008, 0.0003, 16, 17, 0.0022)
  const keep = cut(
    stem,
    (v) => 0.085 - 0.031 * v,
    (v) => 0.915 + 0.031 * v,
    0.027,
    0.959,
  )
  m.panel(keep, F.Shade, 0.011, 16, 18, 0.0016)
  const crest = cut(
    keep,
    (v) => 0.152 - 0.131 * v,
    (v) => 0.848 + 0.131 * v,
    (u) => 0.522 + 0.114 * Math.abs(2 * u - 1),
    0.999,
  )
  m.foil(crest, F.Paint, F.Shade, 0.0166, 0.01, 17, 10, 0.0025)
  const mark = cut(crest, 0.087, 0.913, 0.28, (u) => 0.341 + 0.065 * Math.abs(2 * u - 1))
  m.panel(mark, F.Rubber, 0.01729, 18, 3, 0.00041)
  m.panel(cut(mark, 0.044, 0.956, 0.239, 0.82), F.Optic, 0.01771, 18, 3, 0.00038)
  for (let i = 0; i < 6; i++) {
    const y = 0.024 + i * 0.087
    const rib = cut(
      keep,
      (v) => 0.141 - 0.077 * v,
      (v) => 0.859 + 0.077 * v,
      (u) => y + 0.061 * Math.abs(2 * u - 1),
      (u) => y + 0.081 + 0.061 * Math.abs(2 * u - 1),
    )
    m.panel(rib, F.Steel, 0.0136, 12, 4, 0.0014)
    m.panel(cut(rib, 0.069, 0.931, 0.058, 0.844), F.Graphite, 0.0147, 12, 4, 0.00131)
  }
  for (const side of sides) {
    const track = cut(mirror(stem, side), 0.895, 0.947, 0.246, 0.868)
    m.panel(track, F.Brass, 0.01156, 3, 14, 0.0006)
  }
}

// Pivot sockets sit on the inside of the shell. Keep the space above
// the magazine clear, including at maximum elevation of both wrists.
export function pack(m: Panels) {
  fairleads(m, rackEye)
  spine(m)
  for (const side of sides) {
    const s = mirror(back, side)
    scapula(m, s)
    lumbar(m, s)
  }
}
