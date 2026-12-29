import * as T from 'three'
import { Finish as F } from './suit/finish'
import { frame, Panels, pi, type Skin } from './suit/surface'

const valve = new T.Vector3(0, -0.067, 0.177)
const normal = new T.Vector3(0, -0.44, 1).normalize()
const outlet = valve.clone().addScaledVector(normal, 0.024)
const inlet = new T.Vector3(-0.039, 0.014, 0.204)
const run = 0.314
const up = new T.Vector3(0, 1, 0)
const span = new T.Vector3()

export function regulator(m: Panels) {
  m.socket(
    frame(valve, normal),
    [
      [0.034, -0.018, F.Rubber],
      [0.033, 0.002, F.Carbon],
      [0.029, 0.009, F.Steel],
      [0.025, 0.009, F.Rubber],
      [0.024, 0.02, F.Webbing],
      [0.022, 0.032, F.Graphite],
      [0.018, 0.035, F.Steel],
      [0.014, 0.034, F.Carbon],
      [0, 0.034, F.Rubber],
    ],
    20,
  )
}

export function feed(m: Panels) {
  m.socket(
    frame(inlet, new T.Vector3(0, 0, 1)),
    [
      [0.03, -0.057, F.Graphite],
      [0.031, -0.026, F.Graphite],
      [0.026, -0.023, F.Silver],
      [0.025, -0.016, F.Carbon],
      [0.023, 0.005, F.Graphite],
      [0.018, 0.012, F.Webbing],
      [0.016, 0.013, F.Steel],
      [0, 0.013, F.Rubber],
    ],
    16,
  )
}

// Seat the two swivel fittings in body space. The ribs compress along
// the line between the valves while the hose bows clear of the collar.
export function connect(hose: T.Object3D, head: T.Object3D) {
  span.copy(outlet).applyQuaternion(head.quaternion).add(head.position).sub(inlet)
  hose.position.copy(inlet)
  hose.scale.y = span.length() / run
  hose.quaternion.setFromUnitVectors(up, span.normalize())
}

export function hose(m: Panels) {
  const tube: Skin = (a, y, h) => {
    const phase = (pi * y) / run
    const bow = Math.sin(phase)
    const r = 0.0174 + 0.0015 * Math.cos(phase * 46) + h
    const tip = Math.atan(((0.071 * pi) / run) * Math.cos(phase))
    return new T.Vector3(
      r * Math.sin(a) - 0.028 * bow * bow,
      y - r * Math.cos(a) * Math.sin(tip),
      r * Math.cos(a) * Math.cos(tip) + 0.071 * bow,
    )
  }
  m.sleeve(tube, F.Rubber, 0, run, 0, 12, 92, 0)
  for (const y of [0.002, run - 0.034]) {
    m.sleeve(tube, F.Graphite, y, y + 0.032, 0.003, 14, 5, 0.001)
    m.sleeve(tube, F.Steel, y + 0.009, y + 0.015, 0.004, 14, 1, 0.001)
  }
}
