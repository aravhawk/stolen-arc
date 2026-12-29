import { environment } from './campaign'
import { STEP, clamp, type Flight } from './flight'
import { point, type Point } from './navigation'
import type { Target } from './encounter'
import type { Mission } from './mission'

export const pressureAt = (s: Flight, m: Mission) =>
  s.run.mode === 'endless' ? Math.min(12, m.wave - 1) : environment(s.run)

// Use the same clock in the collision forecast and the live step.
export function droneRate(s: Flight, m: Mission) {
  return !environment(s.run) && m.wave === 1 ? 0.52 : 1
}

export const cruiseLimit = (pressure: number) => 115 + pressure * 35
export const orbitStart = 2

export function droneStep(
  t: Pick<Target, 'id' | 'origin'>,
  current: Point,
  s: Point,
  time: number,
  pressure: number,
  dt = STEP,
) {
  const side = t.id % 2 ? 1 : -1
  const angle = time * (0.21 + pressure * 0.045) * side + t.id * 0.45
  const flank = clamp((time - orbitStart) / (7 / (1 + pressure * 0.45)), 0, 1)
  // Avoid intermediate vectors in the 120 Hz intercept forecast.
  const x = t.origin.x + 22 * Math.sin(angle * 3)
  const y = t.origin.h + 14 * Math.cos(time + t.id)
  const z = t.origin.z + 18 * Math.sin(time * 0.8)
  const dx = x + (s.x + 105 * Math.sin(angle) - x) * flank - current.x
  const dy = y + (s.h + 36 * Math.cos(2 * angle) - y) * flank - current.h
  const dz = z + (s.z + 110 * Math.cos(angle) - z) * flank - current.z
  const k = dt * Math.min(2, cruiseLimit(pressure) / (Math.hypot(dx, dy, dz) || 1))
  return point(current.x + dx * k, current.h + dy * k, current.z + dz * k)
}
