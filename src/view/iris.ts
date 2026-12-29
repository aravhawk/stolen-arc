import { clamp, handoff, has, STEP, type Flight } from '../sim/flight'

// Switch the optics and the instrumentation on the same frame.
export function tacticalView(s: Flight) {
  return handoff(s) >= 0.43
}

// Age is measured from the instant the seal bears load. A helmet on
// a taut line is still open to airflow, even if its catch has engaged.
export function sealAge(s: Flight) {
  if (!has(s, 4)) return -Infinity
  const c = s.parts[4].coupling
  return c ? (s.ticks - c.at) * STEP - c.duration : Infinity
}

export function projection(age: number) {
  return clamp((age - 2 * STEP) / 0.161, 0, 1)
}

export function aperture(age: number, side: -1 | 1 = 1) {
  if (age < 0) {
    // Keep the crown in sight until the helmet halves reach the pressure ring.
    const stroke = clamp(1 + age / 0.098, 0, 1)
    if (side < 0) return (1 - stroke ** 11) ** 2
    // The chin guard reaches its first stop before the two halves
    // meet. Reserve the remaining travel for gasket compression.
    const lead = clamp(1.25 * stroke, 0, 1)
    return 0.52 * (1 - lead * lead * (3 - 2 * lead)) + 0.48 * (1 - stroke ** 20) ** 2
  }
  // The projector holds for two simulation ticks before optical handoff.
  return 1 - (1 - projection(age)) ** 2
}
