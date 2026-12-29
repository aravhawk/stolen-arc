import { black, graphite, soot, skin, magnesium, bone, red } from './airframe'
import type { Yard } from './yard'
import { patch, type Surface } from './plating'

// Length runs aft from the cockpit. Each removable access panel follows
// the same longitudinal crown as the pressurised fairing beneath it.
export function dorsal(y: Yard, lamp: Yard) {
  const shell: Surface = (u, v, h) => {
    const half = 3.22 + 5.06 * Math.sin(u * Math.PI) ** 0.87 - 1.86 * u
    const peak = 7.94 - 3.62 * (1 - u) ** 4 - 5.13 * u ** 3.88
    const roll = (0.81 + 0.57 * u) * v * v + 2.52 * v ** 6
    return [v * (half + 0.5 * h), peak - roll + h, 16.4 - 44.75 * u - (1.87 - 0.63 * u) * v * v]
  }
  patch(y, shell, soot, 0, 1, -1, 1, 0, 38, 28)
  for (const side of [-1, 1]) {
    const panel: Surface = (u, v, h) =>
      shell(0.092 + 0.876 * u + 0.067 * (1 - u) * v, side * (v - 0.017 * v * Math.sin(u * Math.PI * 2)), h)
    // Wing-root longerons and the spine cover.
    patch(y, panel, skin, 0, 1, 0.694, 0.996, 0.046, 36, 9)
    patch(y, panel, graphite, 0, 1, 0.672, 0.697, 0.054, 36, 1)
    patch(y, panel, magnesium, 0, 0.881, 0.661, 0.672, 0.061, 36, 1)
    for (const [a, b] of [
      [0, 0.3],
      [0.305, 0.565],
      [0.57, 0.806],
      [0.81, 1],
    ]) {
      patch(y, panel, skin, a, b, 0.118, 0.662, 0.059, 12, 9)
    }
    patch(y, panel, graphite, 0, 0.994, 0.068, 0.115, 0.061, 36, 2)
    patch(y, panel, magnesium, 0.08, 0.868, 0.068, 0.081, 0.082, 33, 1)
    patch(y, panel, skin, 0, 1, 0, 0.068, 0.115, 36, 2)
    // Staggered exhaust vanes below an inset shield.
    const vent: Surface = (u, v, h) => {
      const r = Math.abs(v - 0.5)
      const bevel = 0.044 * Math.max(0, (r - 0.3) * 5)
      return panel(0.343 + 0.24 * (u + (1 - 2 * u) * bevel) + v * 0.033, 0.205 + v * 0.366, h)
    }
    patch(y, vent, soot, 0, 1, 0, 1, 0.105, 14, 8)
    y.finish(0.38, () => patch(y, vent, black, 0.108, 0.894, 0.057, 0.946, 0.129, 10, 6))
    for (let j = 0; j < 9; j++) {
      const i = 0.101 + j * 0.087
      const vane: Surface = (u, v, h) => vent(i + 0.056 * u, v, h + 0.17 * u)
      patch(y, vane, j === 0 ? skin : soot, 0, 1, 0.061, 0.94, 0.125, 2, 5)
      patch(y, vane, j === 0 ? bone : magnesium, 0.86, 1, 0.061, 0.94, 0.142, 1, 5)
    }
    for (let j = 0; j < 11; j++) {
      const k = 0.23 + j * 0.052
      patch(y, panel, graphite, k, k + 0.006, 0.601, 0.618, 0.088, 1, 1)
    }
    patch(y, panel, 0x693622, 0.725, 0.816, 0.212, 0.465, 0.099, 6, 4)
    patch(y, panel, magnesium, 0.739, 0.747, 0.212, 0.465, 0.118, 1, 4)
    patch(y, panel, skin, 0.768, 0.773, 0.206, 0.478, 0.115, 1, 4)
  }
  // Raised spine and the recessed collision strobe on the centreline.
  y.loft(
    soot,
    0,
    [
      [-23, 0.28, 4.69, 3.65],
      [-15, 0.59, 7.19, 5.77],
      [-8, 0.91, 8.43, 6.79],
      [-1, 1.17, 8.62, 7.13],
      [4, 0.91, 8.02, 6.87],
      [9, 0.26, 6.98, 5.85],
    ],
    18,
    0.83,
  )
  y.loft(
    skin,
    0,
    [
      [-13, 0.26, 7.47, 6.48],
      [-7, 0.67, 8.67, 7.59],
      [-3, 0.82, 8.95, 7.89],
      [2, 0.79, 8.65, 7.35],
      [7, 0.21, 7.78, 6.41],
    ],
    18,
    0.91,
  )
  y.loft(
    graphite,
    0,
    [
      [-6.16, 0.159, 8.8, 8.23],
      [-4.14, 0.384, 9.115, 8.53],
      [-2.87, 0.31, 9.09, 8.34],
      [-2.39, 0.14, 8.95, 8.32],
    ],
    14,
  )
  lamp.loft(
    red,
    0,
    [
      [-4.84, 0.102, 9.105, 8.91],
      [-4.05, 0.226, 9.23, 8.91],
      [-3.36, 0.142, 9.13, 8.9],
    ],
    12,
  )
}
