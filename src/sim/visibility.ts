import type { Mission } from './mission'
import { shipFrame } from './gunship'
import { delta, dot, point, type Point } from './navigation'

export const hullRadii = point(10.64, 7.51, 24.5)

// Stable near root of a*t² - 2*b*t + c. Starting inside a shell
// permits an outgoing shot but counts as contact when closing.
export function penetration(a: number, b: number, c: number, inside = 1) {
  if (b <= 0) return 1
  if (c <= 0) return inside
  const d = b * b - a * c
  return d <= 0 ? 1 : Math.min(1, c / (b + Math.sqrt(d)))
}

// Fraction of a line segment visible before its first intersection with
// a unit sphere. A ray originating inside it may escape (a ram pass).
function entry(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
  const c = x * x + y * y + z * z - 1
  const b = x * dx + y * dy + z * dz
  return penetration(dx * dx + dy * dy + dz * dz, b, c)
}

// Lock acquisition, lead marks and directed energy share a sight line.
// The tumbling nacelle uses its ballistic radius. The heavy ship uses
// a shell in body axes, so turning it edge-on exposes different targets.
export function clearFraction(from: Point, to: Point, m: Mission, skipHull = false) {
  const core = skipHull ? undefined : m.targets.find((t) => t.kind === 'core' && t.hp > 0)
  if ((!core || to === core) && !m.hazards.length) return 1
  const v = delta(from, to)
  let f = 1
  for (const h of m.hazards) {
    if (h.spent || h.kind !== 'debris' || h === to) continue
    const k = 1 / h.radius
    f = Math.min(
      f,
      entry((h.x - from.x) * k, (h.h - from.h) * k, (h.z - from.z) * k, v.x * k, v.h * k, v.z * k),
    )
  }
  if (core && core !== to) {
    const { right, up, forward } = shipFrame(m)
    const local = (p: Point) =>
      point(dot(p, right) / hullRadii.x, dot(p, up) / hullRadii.h, dot(p, forward) / hullRadii.z)
    const r = local(delta(from, core)),
      d = local(v)
    f = Math.min(f, entry(r.x, r.h, r.z, d.x, d.h, d.z))
  }
  return f
}
