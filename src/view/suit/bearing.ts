import * as T from 'three'
import { frame, type Panels } from './surface'
import { Finish as F } from './finish'

export function bearing(m: Panels, side: number, r: number, y = 0, z = -0.009, lateral = r, depth = 0.035) {
  const pivot = frame(new T.Vector3(side * lateral, y, z), new T.Vector3(side, 0, 0))
  m.socket(
    pivot,
    [
      [0.8 * r, -depth, F.Rubber],
      [0.8 * r, 0.003, F.Exhaust],
      [0.75 * r, 0.007, F.Steel],
      [0.62 * r, 0.007, F.Graphite],
      [0.602 * r, 0.006, F.Rubber],
      [0.57 * r, 0.005, F.Rubber],
      [0.556 * r, 0.008, F.Steel],
      [0.517 * r, 0.009, F.Brass],
      [0.475 * r, 0.007, F.Exhaust],
      [0.45 * r, 0.007, F.Graphite],
      [0.43 * r, 0.009, F.Steel],
      [0, 0.009, F.Graphite],
    ],
    24,
  )
  // Six flutes interrupt the machined lip. The spindle has a recessed
  // hexagonal drive rather than a second unbroken polished disc.
  for (let i = 0; i < 6; i++) {
    const angle = ((i + 0.5) * Math.PI) / 3
    m.socket(
      pivot,
      [
        [0.713 * r, 0.0072, F.Rubber],
        [0.645 * r, 0.0074, F.Rubber],
      ],
      2,
      angle - 0.192,
      angle + 0.192,
    )
  }
  m.socket(
    pivot,
    [
      [0.302 * r, 0.0089, F.Graphite],
      [0.246 * r, 0.012, F.Steel],
      [0.164 * r, 0.012, F.Exhaust],
      [0.135 * r, 0.01, F.Graphite],
      [0, 0.01, F.Rubber],
    ],
    6,
  )
}
