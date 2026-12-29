import { black, graphite, soot, skin, magnesium, visor } from './airframe'
import type { Yard, Vec } from './yard'

import { patch, type Surface } from './plating'

// The canopy wraps down the full width of the nose. Keep the sill,
// recessed glass and compression strips on the same compound curvature.
export function flightBridge(y: Yard, lamp: Yard) {
  for (const side of [-1, 1]) {
    const glass: Surface = (u, v, lift) => {
      const a = 1.59 * u
      const c = Math.cos(a),
        s = Math.sin(a)
      const k = Math.min(1, v),
        aft = Math.max(0, v - 1)
      const curve = Math.sin(k * Math.PI)
      const width = 5.42 - 1.03 * k + 0.63 * curve - 1.36 * aft
      const top = 2.48 + 4.675 * k + 0.427 * curve + aft * (2.5 - aft * 6.41)
      const z = 21.85 - 5.55 * k - 0.875 * k * k - 10.5 * aft
      const drop = (0.18 + 0.73 * k) * u ** 1.9
      return [
        side * s * (width + lift),
        top - drop + lift * 0.744,
        z - (7.16 - 1.13 * k) * (1 - c) + c * lift,
      ]
    }
    patch(y, glass, soot, 0, 1.27, -0.21, 1, 0, 38, 16)
    patch(y, glass, skin, 0, 1.27, 1, 1.68, 0, 38, 8)
    const surround: Surface = (u, v, h) =>
      glass(
        u + 0.022 * Math.sin(u * 3.1) * v,
        0.094 - 0.122 * Math.sin(u * 1.85) + v * (0.856 + 0.154 * Math.sin(u * 2.9)),
        h,
      )
    patch(y, surround, graphite, 0, 1.048, 0.155, 0.872, 0.034, 36, 9)
    patch(y, surround, black, 0, 1.012, 0.185, 0.85, 0.051, 32, 10)
    patch(y, surround, magnesium, 0, 1.02, 0.126, 0.154, 0.055, 34, 1)
    patch(y, surround, black, 0, 1.048, 0.151, 0.18, 0.064, 34, 1)
    patch(y, surround, skin, 0, 1.1, 0.868, 0.962, 0.068, 32, 2)
    patch(y, surround, magnesium, 0, 1.1, 0.868, 0.886, 0.087, 32, 1)
    const struts = [0, 0.298, 0.539, 0.724, 0.878, 1.012]
    for (let i = 0; i < 5; i++) {
      const lo = struts[i],
        hi = struts[i + 1]
      const pane: Surface = (u, v, h) => {
        const edge = 0.116 * Math.max(0, Math.abs(v - 0.5) * 2 - 0.75) ** 1.48
        const a = lo + 0.014 + (hi - lo - 0.028) * (edge + u * (1 - 2 * edge))
        return surround(a, 0.226 + v * 0.593, h + 0.026 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI))
      }
      y.finish(-1, () => patch(y, pane, visor, 0, 1, 0, 1, 0.071, 9, 6))
      patch(y, surround, soot, Math.max(0, lo - 0.006), lo + 0.006, 0.166, 0.87, 0.106, 1, 8)
      patch(y, surround, magnesium, lo + 0.006, lo + 0.009, 0.17, 0.87, 0.095, 1, 8)
      if (i !== 1 && i !== 3) {
        const tone = i === 4 ? 0xcc2a04 : 0x995823
        patch(lamp, surround, tone, lo + 0.026, lo + 0.092, 0.19, 0.205, 0.087, 3, 1)
      }
    }
    for (let i = 0; i < 15; i++) {
      const k = 0.032 + i * 0.065
      patch(y, surround, graphite, k, k + 0.007, 0.13, 0.152, 0.069, 1, 1)
    }
  }
}
// Sweep the antenna blister into the bridge instead of running straight
// vanes through a curved hull. v wraps over both the upper and lower chine.
export function chine(y: Yard, lamp: Yard, side: number) {
  const shell: Surface = (u, v, h) => {
    const r = 1 - Math.exp(-2.07 * u),
      w = 2 * v - 1
    const q = w * w
    const depth = 23.58 - 4.83 * u - 8.1 * u * u
    const shoulder = 3.03 + 5.04 * r - 0.33 * Math.sin(u * Math.PI)
    const span = 1.72 + 2.81 * r
    const roll = (0.29 * q + 0.71 * q * q * q) * (1.31 + 1.8 * r)
    return [
      side * (shoulder - roll + h),
      -0.57 - 0.748 * r + w * (span + 0.41 * h) - 0.65 * r * q,
      depth - 0.71 * q + (0.348 + 0.808 * u) * w + h * (0.89 - 0.71 * r),
    ]
  }
  patch(y, shell, soot, 0, 1, 0, 1, 0, 26, 22)
  // Longitudinal spray lip above and a recoil housing below.
  patch(y, shell, graphite, 0.026, 0.912, 0.689, 0.75, 0.032, 22, 4)
  patch(y, shell, skin, 0.014, 0.98, 0.704, 0.857, 0.076, 22, 6)
  patch(y, shell, magnesium, 0.038, 0.89, 0.701, 0.714, 0.09, 23, 1)
  patch(y, shell, graphite, 0.068, 0.934, 0.13, 0.311, 0.034, 21, 5)
  patch(y, shell, black, 0.039, 0.915, 0.315, 0.698, 0.019, 21, 10)
  const face: Surface = (u, v, h) => shell(0.031 + 0.406 * u + 0.133 * v, 0.323 + 0.37 * v, h)
  patch(y, face, soot, 0, 1, 0, 1, 0.073, 15, 10)
  // Two-step coaming with cropped corners. Both the recess and the
  // cover use one outline so the return is visible from below.
  const door: Surface = (u, v, h) => {
    const clip = Math.max(0, 0.077 - 0.508 * Math.min(v, 1 - v))
    return face(0.085 + 0.856 * u + (1 - 2 * u) * clip, 0.055 + 0.904 * v, h)
  }
  patch(y, door, black, 0, 1, 0, 1, 0.096, 18, 10)
  const rebate: Surface = (u, v, h) => door(0.021 + 0.958 * u, 0.035 + 0.93 * v, h)
  patch(y, rebate, 0x47545a, 0, 1, 0, 1, 0.123, 18, 10)
  patch(y, rebate, 0x272e33, 0.029, 0.984, 0.148, 0.169, 0.131, 16, 1)
  patch(y, rebate, magnesium, 0.067, 0.947, 0.153, 0.16, 0.136, 14, 1)
  for (const k of [0.08, 0.92]) {
    for (const j of [0.079, 0.915]) {
      const p = rebate(k, j, 0.134),
        q = rebate(k, j, 0.148)
      y.pipe(black, p, q, 0.079, 9)
      y.pipe(magnesium, q, rebate(k, j, 0.159), 0.047, 8)
      y.pipe(graphite, rebate(k, j, 0.159), rebate(k, j, 0.162), 0.03, 6)
    }
  }
  const stripe: Surface = (u, v, h) => rebate(0.63 + u * 0.111 + 0.061 * v, 0.195 + 0.543 * v, h)
  patch(y, stripe, 0x863b24, 0.014, 0.56, 0, 1, 0.132, 3, 6)
  patch(y, stripe, 0x953d24, 0.725, 0.941, 0, 1, 0.132, 2, 6)
  for (const k of [0.181, 0.426]) {
    patch(y, rebate, black, k, k + 0.124, 0.648, 0.715, 0.139, 3, 2)
    patch(y, rebate, magnesium, k + 0.013, k + 0.117, 0.691, 0.715, 0.149, 3, 1)
    patch(y, rebate, soot, k + 0.036, k + 0.117, 0.656, 0.689, 0.146, 3, 1)
  }
  const vent: Surface = (u, v, h) => shell(0.452 + 0.283 * u + 0.135 * v, 0.329 + 0.356 * v, h)
  patch(y, vent, graphite, 0, 1, 0, 1, 0.065, 15, 9)
  patch(y, vent, black, 0.018, 0.98, 0.041, 0.96, 0.078, 14, 9)
  for (let j = 0; j < 6; j++) {
    const gill: Surface = (u, v, h) =>
      vent(
        0.036 + 0.157 * j + 0.106 * u,
        0.081 + 0.838 * v,
        h + 0.135 * (1 - u) * (0.49 + 0.51 * Math.sin(v * Math.PI)),
      )
    patch(y, gill, 0x242b31, 0, 1, 0, 1, 0.085, 2, 9)
    patch(y, gill, 0x68747a, 0.024, 0.166, 0.04, 0.957, 0.093, 1, 9)
    patch(y, gill, soot, 0.185, 0.24, 0.04, 0.957, 0.093, 1, 9)
  }
  const inlet: Surface = (u, v, h) => shell(0.747 + 0.157 * u + 0.135 * v, 0.331 + 0.354 * v, h)
  patch(y, inlet, soot, 0, 1, 0, 1, 0.079, 8, 8)
  patch(y, inlet, graphite, 0.093, 0.142, 0.188, 0.794, 0.106, 2, 5)
  patch(lamp, inlet, 0xc62c10, 0.239, 0.485, 0.703, 0.749, 0.103, 2, 1)
}

// Fair the inlet into the auxiliary jet at the wing root. The outer
// skins roll over the lip before tapering back to the shadowed fan.
export function intake(y: Yard, side: number) {
  type Ring = [z: number, width: number, height: number, lift: number, sweep: number]
  const axis = 9.37
  const profile: Ring[] = [
    [7.14, 3.862, 4.49, 1.447, 0],
    [9.57, 3.516, 4.033, 1.183, 0.1],
    [11.36, 3.18, 3.54, 0.991, 0.45],
    [13.48, 2.91, 3.04, 0.751, 0.75],
    [14.52, 2.842, 2.748, 0.655, 0.91],
    [15.32, 2.732, 2.53, 0.64, 0.976],
    [15.526, 2.67, 2.465, 0.633, 1],
    [15.74, 2.56, 2.342, 0.63, 1],
    [15.88, 2.44, 2.208, 0.63, 1],
    [15.91, 2.35, 2.109, 0.63, 1],
    [15.872, 2.26, 2.032, 0.63, 1],
    [15.749, 2.16, 1.953, 0.63, 1],
    [15.46, 2.066, 1.827, 0.63, 0.96],
    [14.79, 1.96, 1.718, 0.63, 0.74],
    [13.33, 1.733, 1.569, 0.63, 0.35],
    [11.38, 1.46, 1.423, 0.63, 0],
  ]
  const profileAt = ([z, w, h, b, s]: Ring, a: number, offset = 0): Vec => {
    const wave = (x: number) => Math.sign(x) * Math.abs(x) ** (0.675 - 0.143 * s)
    const u = wave(Math.cos(a)),
      v = wave(Math.sin(a))
    return [
      side * (axis + u * (w + offset) - s * v * 0.573 - 0.25 * (1 - s)),
      b + v * (h + offset),
      z - s * (0.823 * u - 0.56 * v),
    ]
  }
  const aft: Ring[] = [
    [-22, 2.31, 2.55, 1.16, 0],
    [-19.1, 3.18, 3.614, 1.17, 0],
    [-15, 3.74, 4.018, 1.32, 0],
    [-7, 4.27, 4.923, 1.652, 0],
    [-1, 4.315, 5.035, 1.61, 0],
    [3.36, 4.18, 4.875, 1.54, 0],
  ]
  const rings = aft
    .concat(profile)
    .map((station) => Array.from({ length: 41 }, (_, i) => profileAt(station, (i * Math.PI) / 20)))
  y.skin(
    rings.slice(0, 17),
    [
      graphite,
      soot,
      soot,
      0x4e5961,
      skin,
      skin,
      skin,
      skin,
      skin,
      soot,
      soot,
      graphite,
      0x626e72,
      0x8f999d,
      magnesium,
      soot,
    ],
    true,
  )
  y.finish(0.39, () => y.skin(rings.slice(16, 19), [graphite, black], true))
  y.finish(0.095, () => y.skin(rings.slice(18), [0x141d24, graphite, black], true))
  const x = axis * side
  y.finish(0.128, () => {
    y.turn(
      x,
      0.63,
      [
        [0, 11.29, black],
        [1.56, 11.29, black],
        [1.652, 11.4, soot],
      ],
      24,
    )
    for (let i = 0; i < 21; i++) {
      const a = (i * 2 * Math.PI) / 21
      const p = (r: number, t: number, z: number): Vec => [
        x + Math.sin(a + t) * r,
        0.63 + Math.cos(a + t) * r,
        z,
      ]
      y.facet(0x242d31, p(0.29, 0, 11.8), p(0.33, 0.247, 11.57), p(1.61, 0.53, 11.38), p(1.61, 0.261, 11.61))
    }
    y.turn(
      x,
      0.63,
      [
        [0.437, 11.47, soot],
        [0.391, 11.934, soot],
        [0.316, 12.11, graphite],
        [0, 12.373, black],
      ],
      16,
    )
  })
}
