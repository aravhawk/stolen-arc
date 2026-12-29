import { black, graphite, soot, skin, magnesium, bone } from './airframe'
import type { Yard } from './yard'
import { patch, bevel, type Surface } from './plating'

// u follows the spars from root to tip. Squaring the chord coordinate
// wraps the pressure and suction surfaces through one rounded nose.
export function mainplane(y: Yard, side: number) {
  const foil: Surface = (u, v, h) => {
    const chord = v * v
    const x = 7.88 + 16.53 * u
    const nose = 10.45 - 11.71 * u - 2.12 * u * (1 - u)
    const tail = -21.63 + 10.51 * u + 3.36 * u * (1 - u)
    const z = nose + (tail - nose) * chord
    const camber = 1.422 - 0.686 * u - 0.964 * chord + 0.648 * Math.sin(Math.PI * chord)
    const crown = (1.475 + 3.26 * (1 - u) ** 1.44) * 2.597 * v * (1 - chord)
    return [x * side, camber + crown + h * 2 * v, z + h * (1 - 2.67 * chord)]
  }
  patch(y, foil, skin, 0, 1, -1, 1, 0, 22, 48)
  // Scuff caps, bleed slots and the two identification bands.
  patch(y, foil, soot, 0.121, 0.968, -0.353, 0.287, 0.046, 19, 18)
  patch(y, foil, graphite, 0.186, 0.973, -0.29, 0.244, 0.073, 20, 14)
  patch(y, foil, magnesium, 0.212, 0.933, -0.148, 0.143, 0.104, 19, 10)
  patch(y, foil, 0x604b40, 0.315, 0.883, -0.023, 0.012, 0.137, 14, 3)
  for (const u of [0.341, 0.526, 0.696]) {
    patch(y, foil, soot, u, u + 0.008, -0.31, 0.328, 0.136, 1, 12)
  }
  for (const u of [0.493, 0.542]) {
    patch(y, foil, bone, u, u + 0.029, -0.29, 0.521, 0.162, 2, 32)
    patch(y, foil, 0x633521, u + 0.022, u + 0.029, -0.284, 0.512, 0.188, 1, 32)
  }
  // Split spoiler leaves and recessed linkage slots.
  for (const [start, end] of [
    [0.269, 0.476],
    [0.586, 0.877],
  ]) {
    const leaf = bevel(foil, start, end, 0.567, 0.897, 0.089)
    patch(y, leaf, graphite, 0, 1, 0, 1, 0.056, 9, 11)
    patch(y, leaf, 0x404b53, 0.012, 0.985, 0.036, 0.974, 0.076, 9, 11)
    patch(y, leaf, skin, 0.015, 0.983, 0.074, 0.828, 0.092, 9, 8)
    patch(y, leaf, magnesium, 0.02, 0.976, 0.792, 0.83, 0.115, 8, 1)
    for (const u of [0.124, 0.648]) {
      const slot = bevel(leaf, u, u + 0.202, 0.14, 0.728)
      patch(y, slot, soot, 0, 1, 0, 1, 0.145, 3, 6)
      y.finish(0.49, () => patch(y, slot, black, 0.128, 0.868, 0.08, 0.95, 0.159, 3, 6))
      patch(y, slot, magnesium, 0.32, 0.61, 0.43, 0.95, 0.171, 1, 4)
      patch(y, slot, soot, 0.184, 0.84, 0.08, 0.426, 0.176, 2, 3)
    }
    const door = bevel(foil, start, end, 0.336, 0.549)
    patch(y, door, soot, 0, 1, 0, 1, 0.047, 10, 8)
    patch(y, door, skin, 0.022, 0.978, 0.06, 0.92, 0.075, 10, 8)
    for (let i = 0; i < 6; i++) {
      const a = 0.174 + i * 0.116
      const port = bevel(door, a, a + 0.069, 0.306, 0.822)
      y.finish(0.46, () => patch(y, port, black, 0, 1, 0, 1, 0.117, 1, 4))
      patch(y, port, magnesium, 0.875, 1, 0.01, 1, 0.139, 1, 4)
    }
    const belly = bevel(foil, start, end, -0.927, -0.372, 0.062)
    patch(y, belly, graphite, 0, 1, 0, 1, 0.052, 8, 13)
    patch(y, belly, soot, 0.018, 0.981, 0.013, 0.978, 0.073, 8, 13)
    patch(y, belly, skin, 0.018, 0.981, 0.19, 0.963, 0.099, 8, 12)
    patch(y, belly, magnesium, 0.07, 0.926, 0.241, 0.26, 0.143, 8, 1)
  }
}
