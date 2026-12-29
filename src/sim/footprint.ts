import type { LandingSite } from './campaign'
import { STEP, type Flight } from './flight'
import { deck } from './swell'

// Flight deck stations in metres, measured starboard and aft from
// the recovery mark. The same outline is triangulated for rendering.
export const plan: [number, number][] = [
  [-14, -247],
  [-28, -216],
  [-28, -156],
  [-39, -112],
  [-39, -78],
  [-32, -68],
  [-32, 36],
  [-25, 63],
  [-19, 70],
  [17, 70],
  [25, 63],
  [30, 37],
  [30, -30],
  [35, -41],
  [35, -120],
  [29, -138],
  [29, -219],
  [14, -247],
]

export const roofPlan: [number, number][] = [
  [-20, -27],
  [-24, -23],
  [-24, 23],
  [-20, 27],
  [20, 27],
  [24, 23],
  [24, -23],
  [20, -27],
]
export const rigPlan: [number, number][] = [
  [-7, -17],
  [-17, -7],
  [-17, 7],
  [-7, 17],
  [7, 17],
  [17, 7],
  [17, -7],
  [7, -17],
]
export const footprints = [plan, roofPlan, rigPlan] as const

export type Station = { x: number; aft: number }

// Drop a vertical line through the pilot onto the inclined surface,
// then undo the shortest rotation between vertical and the deck normal.
// Positive flight Z points toward the bow.
export function station(x: number, z: number, { dx, dz }: ReturnType<typeof deck>): Station {
  const k = (x * dx + z * dz) / (1 + Math.sqrt(1 + dx * dx + dz * dz))
  return { x: x + dx * k, aft: -z - dz * k }
}

export function contact(s: Flight) {
  return station(s.x, s.z, deck(s.ticks * STEP + s.phaseOffset, s.run.site))
}
export function offsetFromCenter(s: Flight) {
  const p = contact(s)
  return Math.hypot(p.x, p.aft)
}

export function aboard({ x, aft }: Station, site: LandingSite = 0) {
  const plan = footprints[site]
  // Each side is monotone along the keel. An exact edge touch counts.
  for (let i = 0; i < plan.length; i++) {
    const [a, u] = plan[i],
      [b, v] = plan[(i + 1) % plan.length]
    if (u === v || x * a < 0 || aft < Math.min(u, v) || aft > Math.max(u, v)) continue
    return Math.abs(x) <= Math.abs(a + ((b - a) * (aft - u)) / (v - u))
  }
  return false
}
