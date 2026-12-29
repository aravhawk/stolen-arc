import { Yard, type Plan, type Vec } from './yard'

// The wet deck owns the only visible top face. A second lid even 4 cm
// below it can quantize to the same depth on approach. Keep the collision
// surface at its original height, including for strikes outside landing mode.
export function padBase(
  steel: Yard,
  base: Plan,
  rim: Plan,
  bottom: number,
  joint: number,
  top: number,
  body: number,
  trim: number,
) {
  steel.section(body, bottom, joint, base, rim, false)
  steel.section(trim, joint, top, rim, rim, false)
  const collision = new Yard()
  const at = (plan: Plan, i: number, y: number): Vec => [plan[i][0], y, plan[i][1]]
  for (let i = 1; i < rim.length - 1; i++) {
    steel.facet(body, at(base, 0, bottom), at(base, i + 1, bottom), at(base, i, bottom))
    collision.facet(trim, at(rim, 0, top), at(rim, i, top), at(rim, i + 1, top))
  }
  return collision.geometry()
}

// Store optical stations alongside the steel. Importing a ghost and
// rendering the site use the same geometry, in either order.
export type Beacon = [
  x: number,
  y: number,
  z: number,
  diameter: number,
  color: number,
  strength: number,
  group?: 0 | 1 | 2 | 3,
]
export type Lens = (...light: Beacon) => void

export function locationModel<T>(make: (lens: Lens) => T) {
  let model: { parts: T; beacons: Beacon[] } | undefined
  return () => {
    if (model) return model
    const beacons: Beacon[] = []
    const parts = make((...point) => beacons.push(point))
    return (model = { parts, beacons })
  }
}
