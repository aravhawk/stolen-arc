import { Finish as F } from './finish'
import { cut, mirror, offset, Panels, pi, sides, type Skin } from './surface'

function guard(m: Panels, body: Skin) {
  // Taper the keel between the hip pivots. Relief on either side
  // leaves room for the thighs when they swing up in a dive.
  const shell = offset(
    cut(
      body,
      (v) => -0.203 - 0.283 * v ** 1.15,
      (v) => 0.203 + 0.283 * v ** 1.15,
      (u) => -0.382 + 0.017 * Math.abs(2 * u - 1) ** 1.5,
      (u) => -0.263 + 0.019 * Math.abs(2 * u - 1),
    ),
    (u, v) => 0.0064 * Math.sin(u * pi) ** 2 * Math.sin(v * pi),
  )
  m.panel(shell, F.Rubber, 0.012, 16, 9, 0.002)
  m.panel(cut(shell, 0.044, 0.956, 0.054, 0.97), F.Graphite, 0.015, 16, 8, 0.002)
  m.panel(cut(shell, 0.072, 0.928, 0.084, 0.94), F.Shade, 0.017, 16, 9, 0.0025)
  const keel = cut(
    shell,
    (v) => 0.21 - 0.17 * v,
    (v) => 0.79 + 0.17 * v,
    (u) => 0.154 + 0.248 * Math.abs(2 * u - 1),
    (u) => 0.78 + 0.18 * Math.abs(2 * u - 1),
  )
  m.panel(keel, F.Graphite, 0.019, 14, 6, 0.002)
  m.panel(
    cut(keel, 0.124, 0.876, (u) => 0.09 + 0.06 * Math.abs(2 * u - 1), 0.878),
    F.Carbon,
    0.0205,
    10,
    5,
    0.0015,
  )
}

function rails(m: Panels, body: Skin) {
  for (const side of sides) {
    const skin = mirror(body, side)
    const rim = offset(
      cut(
        skin,
        (v) => 0.273 + 0.137 * v ** 1.9,
        (v) => 1.979 - 0.093 * v,
        (u) => -0.306 + 0.031 * Math.sin(u * pi * 0.94) + 0.012 * u,
        (u) => -0.222 + 0.041 * Math.sin(u * pi * 0.851) + 0.007 * u,
      ),
      (u, v) => 0.007 * Math.sin(u * pi) * Math.sin(v * pi),
    )
    m.panel(rim, F.Graphite, 0.013, 20, 7, 0.0025)
    m.panel(cut(rim, 0.021, 0.98, 0.063, 0.946), F.Shade, 0.016, 20, 7, 0.0026)
    const crest = cut(
      rim,
      (v) => 0.173 - 0.139 * v,
      (v) => 0.88 + 0.074 * v,
      (u) => 0.168 + 0.13 * Math.sin(pi * u),
      (u) => 0.967 - 0.172 * u,
    )
    m.panel(crest, F.Paint, 0.019, 17, 6, 0.003)
    const rib = cut(
      crest,
      (v) => 0.048 + 0.005 * v,
      (v) => 0.693 + 0.008 * v,
      (u) => 0.193 + 0.421 * u,
      (u) => 0.495 + 0.191 * u,
    )
    m.panel(rib, F.Graphite, 0.0205, 12, 2, 0.001)
    m.panel(cut(rib, 0.094, 0.83, 0.405, 0.724), F.Trim, 0.0214, 10, 2, 0.0005)
    m.panel(cut(crest, 0.662, 0.736, 0.316, 0.618), F.Steel, 0.0201, 4, 3, 0.0008)
    m.rivet(crest, 0.835, 0.49, 0.019, 0.0054, F.Steel, F.Graphite)
  }
}

function lumbar(m: Panels, body: Skin) {
  const plate = cut(
    body,
    pi - 1.07,
    pi + 1.07,
    (u) => -0.329 + 0.051 * Math.abs(2 * u - 1) ** 1.07,
    (u) => -0.2 - 0.024 * Math.abs(2 * u - 1),
  )
  m.panel(plate, F.Graphite, 0.011, 23, 6, 0.003)
  m.panel(cut(plate, 0.024, 0.976, 0.065, 0.906), F.Shade, 0.014, 22, 8, 0.002)
  for (const side of sides) {
    const swept = cut(
      mirror(plate, side),
      (v) => 0.531 + 0.097 * v,
      (v) => 0.937 + 0.059 * v,
      (u) => 0.141 + 0.12 * u,
      (u) => 0.962 - 0.079 * u,
    )
    m.panel(swept, F.Paint, 0.018, 12, 5, 0.0026)
    m.panel(
      cut(
        swept,
        0.057,
        0.82,
        (u) => 0.331 + 0.161 * u,
        (u) => 0.466 + 0.064 * u,
      ),
      F.Graphite,
      0.019,
      9,
      3,
      0.0008,
    )
    m.panel(cut(swept, 0.091, 0.264, 0.472, 0.506), F.Trim, 0.0194, 5, 1, 0)
    const collar = cut(
      mirror(plate, side),
      (v) => 0.948 - 0.042 * v,
      (v) => 1.049 - 0.039 * v,
      0.22,
      0.82,
    )
    m.panel(collar, F.Graphite, 0.018, 7, 4, 0.0019)
    m.panel(cut(collar, 0.203, 0.728, 0.163, 0.857), F.Steel, 0.0195, 4, 3, 0.0012)
    m.rivet(swept, 0.897, 0.457, 0.018, 0.0049, F.Steel, F.Rubber)
  }
  const spine = cut(
    plate,
    (v) => 0.451 - 0.072 * v,
    (v) => 0.549 + 0.072 * v,
    (u) => 0.127 + 0.091 * Math.abs(2 * u - 1),
    0.99,
  )
  m.panel(spine, F.Graphite, 0.016, 8, 7)
  m.panel(cut(spine, 0.048, 0.952, 0.099, 0.96), F.Graphite, 0.019, 9, 6)
  for (let i = 0; i < 4; i++) {
    const y = 0.147 + i * 0.186
    const slit = cut(spine, 0.174, 0.826, y, y + 0.109)
    m.panel(slit, F.Rubber, 0.021, 5, 2, 0.0013)
    m.panel(cut(slit, 0.01, 0.99, 0.705, 0.97), F.Graphite, 0.022, 5, 1, 0)
  }
}

export function pelvis(m: Panels, body: Skin) {
  m.sleeve(
    body,
    F.Rubber,
    (u) => -0.319 - 0.017 * Math.cos(u * 2 * pi),
    (u) => -0.194 - 0.01 * Math.cos(u * 2 * pi),
    0.004,
    48,
    6,
    0.002,
  )
  guard(m, body)
  rails(m, body)
  lumbar(m, body)
  // A single nose returns behind the lowest abdominal leaf. The outboard
  // ends taper away as the hip wings sweep up over the thigh pivots.
  const keel = offset(
    cut(
      body,
      (v) => -0.436 - 0.314 * v,
      (v) => 0.436 + 0.314 * v,
      (u) => -0.308 + 0.056 * Math.abs(2 * u - 1) ** 1.21,
      (u) => -0.214 + 0.047 * Math.abs(2 * u - 1) ** 1.52,
    ),
    (u, v) => 0.006 * (1 - Math.abs(2 * u - 1) ** 1.31) * Math.sin(pi * v),
  )
  m.foil(keel, F.Graphite, F.Rubber, 0.0195, 0.008, 20, 9, 0.0022)
  const point = cut(keel, 0.026, 0.974, 0.049, 0.934)
  m.panel(point, F.Shade, 0.0234, 20, 9, 0.0027)
  const vee = cut(
    point,
    0.056,
    0.944,
    (u) => 0.296 + 0.227 * Math.abs(2 * u - 1),
    (u) => 0.551 + 0.054 * Math.abs(2 * u - 1),
  )
  m.panel(vee, F.Graphite, 0.0241, 20, 4, 0.00073)
  m.panel(cut(vee, 0.21, 0.79, 0.281, 0.541), F.Trim, 0.0246, 18, 3, 0.0003)
}
