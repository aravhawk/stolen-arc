import type { LandingSite } from './campaign'
import { sites } from './sites'

// Dominant deep-water components, in carrier coordinates (+Z toward the
// bow). The rendered sea also contains short-period wind chop, which the
// ship's mass filters out. Pitch response falls off faster than roll
// because the hull is much longer than it is wide.
function component(
  x: number,
  z: number,
  length: number,
  amplitude: number,
  offset: number,
  heave: number,
  roll: number,
  pitch: number,
) {
  const n = Math.hypot(x, z)
  const k = (2 * Math.PI) / length
  return { x: x / n, z: z / n, k, amplitude, offset, omega: Math.sqrt(9.81 * k), heave, roll, pitch }
}
export const swells = [
  component(0.25, -1, 323, 1.84, -1.35, 0.59, 0.68, 0.367),
  component(-0.84, -0.27, 137, 1.73, -1.61, 0.47, 0.57, 0.19),
  component(0.46, 0.72, 66, 0.87, -1.71, 0.18, 0.23, 0.074),
]
export function swellPhase(i: number, time: number) {
  const wave = swells[i]
  return wave.offset - wave.omega * time
}
export function deck(t: number, site: LandingSite = 0) {
  const datum = sites[site].datum
  if (site === 1) return { h: datum, dx: 0, dz: 0 }
  let h: number = datum,
    dx = 0,
    dz = 0
  for (let j = 0; j < swells.length; j++) {
    const wave = swells[j],
      phase = swellPhase(j, t)
    h += wave.heave * wave.amplitude * Math.sin(phase)
    const slope = wave.k * wave.amplitude * Math.cos(phase)
    dx += wave.x * wave.roll * slope
    dz += wave.z * wave.pitch * slope
  }
  // A semi-submersible takes less heave than the hull. Its widely
  // spread columns also attenuate roll, but not bow-to-stern pitch.
  if (site === 2) return { h: datum + (h - datum) * 0.35, dx: dx * 0.58, dz: dz * 1.26 }
  return { h, dx, dz }
}

// The spray originates at zero radar clearance. Find the material
// point under the pilot, including the horizontal Gerstner orbit.
// The sum of steepnesses is below .2 so this is a contraction.
export function waterHeight(t: number, x: number, z: number) {
  let h = 0,
    u = x,
    v = z
  for (let i = 0; i < 6; i++) {
    let dx = 0,
      dz = 0
    h = 0
    for (let j = 0; j < swells.length; j++) {
      const wave = swells[j]
      const a = wave.k * (u * wave.x + v * wave.z) + swellPhase(j, t)
      const run = wave.amplitude * Math.cos(a)
      dx += wave.x * run
      dz += wave.z * run
      h += wave.amplitude * Math.sin(a)
    }
    u = x - dx
    v = z - dz
  }
  return h
}
