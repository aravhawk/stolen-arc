import { environment } from './campaign'
import type { Flight } from './flight'

// Depth below release and thickness in metres, peak wind in m/s. Re-entry
// crosses a deeper layer at higher speed. Leave the first catches in clear
// air on the introductory route, then bend the corridor in two axes.
const fronts = [
  [
    [705, 574, 3.7, -1.2],
    [1320, 613, -2.8, 3.6],
  ],
  [
    [1350, 1230, -7.4, 3.7],
    [2720, 785, 5.6, -2.1],
    [3580, 626, 1.9, 5.8],
  ],
  [
    [495, 481, 1.7, -4.3],
    [992, 545, -5.3, 2.7],
    [1575, 461, 4.1, 4.8],
  ],
  [
    [391, 453, -4.8, -2.7],
    [882, 505, 5.4, -4.1],
    [1425, 510, -5.9, 5.5],
  ],
] as const

const rate = 0.9
// A smooth reversal, normalized to unit peak. Both velocity and its
// derivative vanish at the layer boundaries. A full pass at constant
// sink speed has zero net advection.
const peak = 25 * Math.sqrt(5)
function integral(u: number) {
  if (u <= 0 || u >= 1) return 0
  const q = u * (1 - u)
  return (peak / 3) * q * q * q
}

export function windAt(s: Flight, height: number, time: number) {
  if (s.run.firstJump) return { x: 0, z: 0 }
  let x = s.wind * Math.sin(time * rate)
  let z = 0
  const depth = s.drop - height
  for (const [start, thickness, dx, dz] of fronts[environment(s.run)]) {
    if (depth <= start) break
    if (depth >= start + thickness) continue
    const u = (depth - start) / thickness
    const q = u * (1 - u)
    const k = peak * q * q * (1 - 2 * u)
    x += dx * k
    z += dz * k
    break
  }
  return { x, z }
}

// The background wind is common to both bodies. Only the difference
// between their paths through the shear layers moves the capture eye.
export function advection(s: Flight, height: number, sink: number, seconds: number) {
  if (s.run.firstJump) return { x: 0, z: 0 }
  if (Math.abs(sink * seconds) < 1e-5) {
    const local = windAt(s, height - (sink * seconds) / 2, 0)
    return { x: local.x * seconds, z: local.z * seconds }
  }
  const depth = s.drop - height
  const end = depth + sink * seconds
  const from = Math.min(depth, end)
  const to = Math.max(depth, end)
  let x = 0,
    z = 0
  for (const [start, thickness, dx, dz] of fronts[environment(s.run)]) {
    if (to <= start) break
    if (from >= start + thickness) continue
    const k =
      ((integral((end - start) / thickness) - integral((depth - start) / thickness)) * thickness) / sink
    x += dx * k
    z += dz * k
  }
  return { x, z }
}
