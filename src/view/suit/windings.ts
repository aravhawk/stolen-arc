import { powered, STEP, type Flight } from '../../sim/flight'
import * as T from 'three'
import { Finish as F } from './finish'
import { cut, mirror, Panels, pi, sides, type Skin } from './surface'

function commutator(m: Panels, yoke: Skin) {
  m.socket(
    yoke,
    [
      [0.056, -0.018, F.Rubber],
      [0.0558, 0.0027, F.Exhaust],
      [0.055, 0.0059, F.Brass],
      [0.054, 0.0076, F.Silver],
      [0.052, 0.0076, F.Graphite],
      [0.051, 0.006, F.Steel],
      [0.05, 0.002, F.Rubber],
      [0.044, 0.002, F.Exhaust],
      [0.043, 0.006, F.Exhaust],
      [0.042, 0.009, F.Trim],
      [0.0414, 0.009, F.Graphite],
      [0.0378, 0.0085, F.Winding],
      [0.03724, 0.005, F.Exhaust],
      [0.036, 0.002, F.Steel],
      [0.031, 0.002, F.Reflector],
      [0.016, 0.002, F.Reflector],
      [0, 0.002, F.Reflector],
    ],
    80,
  )
  // The contact faces plunge into the outer race at their edges.
  for (let k = 0; k < 32; k++) {
    const a = (k * pi) / 16
    const shoe: Skin = (u, v, h) => {
      const angle = a + 0.012 + 0.172 * u + 0.015 * v
      const r = 0.0499 - 0.00578 * v
      const rim = Math.min(u, v, 1 - u, 1 - v)
      return yoke(
        r * Math.cos(angle),
        r * Math.sin(angle),
        h - 0.00332 * (1 - T.MathUtils.smoothstep(rim, 0, 0.011)),
      )
    }
    m.panel(shoe, F.Trim, 0.006, 4, 3, 0.00072)
    m.panel(cut(shoe, 0.119, 0.84, 0.248, 0.418), F.Brass, 0.00616, 3, 1, 0)
    if (k % 4 === 0) {
      m.socket(
        yoke,
        [
          [0.055, 0.0061, F.Steel],
          [0.0543, 0.0083, F.Exhaust],
          [0.05335, 0.0084, F.Silver],
          [0.0517, 0.0084, F.Steel],
          [0.0511, 0.0079, F.Brass],
          [0.0507, 0.004, F.Graphite],
        ],
        4,
        a - 0.051,
        a + 0.051,
      )
    }
  }
}

// One shallow conical seat spans the two moving breastplates. Each
// machined arc carries its own feeds so a hot filament never has to
// cross the open joint. Angles are measured from the outboard radius.
export const core = { y: 0.133, z: 0.199 }
function project(x: number, y: number, h: number) {
  return core.z + y * 0.102 - 0.67 * x * x + h
}
const seat: Skin = (x, y, h) => new T.Vector3(x, core.y + y, project(x, y, h))

export function contactShoe(out: T.Vector3, side: number) {
  const x = side * 0.054
  return out.set(x, core.y, project(x, 0, 0.00834))
}

export function windings(m: Panels) {
  commutator(m, seat)
  m.socket(
    seat,
    [
      [0.067, -0.042, F.Rubber],
      [0.064, 0.001, F.Shade],
      [0.0621, 0.0051, F.Paint],
      [0.0595, 0.0063, F.Paint],
      [0.0586, 0.00685, F.Edge],
      [0.0571, 0.00685, F.Shade],
      [0.05632, 0.005, F.Graphite],
      [0.056, 0.0019, F.Rubber],
    ],
    80,
  )
  // The centre stays dark. The rising edge of the field reflects in
  // both shoulders of a dished sapphire shutter inside the windings.
  m.socket(
    seat,
    [
      [0.0187, 0.001, F.Graphite],
      [0.0172, 0.0045, F.Exhaust],
      [0.0165, 0.0067, F.Brass],
      [0.0158, 0.007, F.Trim],
      [0.0151, 0.006, F.Exhaust],
      [0.0148, 0.0044, F.Graphite],
      [0.0134, 0.0054, F.Shutter],
      [0.0093, 0.0064, F.Shutter],
      [0, 0.0069, F.Shutter],
    ],
    44,
  )
  for (const side of sides) {
    const port = mirror(seat, side)
    // Shorten the inner arc so both leads fit beside the parting line.
    const arc: Skin = (u, v, h) => {
      const a = (u - 0.5) * (2.93 - 0.24 * v)
      const r = 0.0359 - 0.01691 * v
      return port(r * Math.cos(a), r * Math.sin(a), h + 0.00193 * Math.sin(v * pi))
    }
    m.foil(arc, F.Channel, F.Brass, 0.00415, 0.0011, 40, 6, 0.00065)
    m.panel(cut(arc, 0.011, 0.989, 0.088, 0.916), F.Ion, 0.00479, 40, 7, 0.00065)
    m.panel(cut(arc, 0.03, 0.97, 0.282, 0.532), F.Filament, 0.00536, 40, 4, 0.00038)
    // Radial ceramic dividers index the field winding in the cold state.
    for (let k = 0; k < 16; k++) {
      const a = ((k + 0.5) * pi) / 16 - pi / 2
      m.socket(
        port,
        [
          [0.03594, 0.002, F.Exhaust],
          [0.0355, 0.0045, F.Steel],
          [0.032, 0.0053, F.Graphite],
        ],
        3,
        a - 0.032,
        a + 0.032,
      )
    }
    for (const sign of sides) {
      const lead = cut(port, 0.0006, 0.0056, sign * 0.021, sign * 0.0358)
      m.foil(lead, F.Steel, F.Rubber, 0.0044, 0.00162, 4, 6, 0.00052)
      m.panel(cut(lead, 0.29, 0.66, 0.091, 0.963), F.Channel, 0.00471, 2, 4, 0.00016)
    }
  }
}
/** x = fraction of the bus energized, y = load, z = field time, w = stored charge. */
export function energize(output: T.Vector4, s: Flight, inBay: boolean, time: number) {
  if (!inBay && !powered(s, 3)) return output.set(0, 0, 0, 0)
  const contact = s.parts[3].coupling
  const age = contact && !inBay ? Math.max(0, (s.ticks - contact.at) * STEP - contact.duration) : Infinity
  const m = s.mission
  const charge = (m?.charge ?? 100) / 100
  const drive = m?.beam ? 1.4 : s.thrust || s.boost ? 0.43 : 0
  const load = 0.79 + 0.21 * charge + drive + 1.42 * Math.exp(-age * 21)
  return output.set(Math.min(1, age / 0.117), load, time, charge)
}
