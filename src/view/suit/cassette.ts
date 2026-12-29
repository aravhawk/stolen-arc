import { launcher, outlet, carriageTip } from '../../sim/rails'
import * as T from 'three'
import { Finish as F } from './finish'
import { cut, hull, frame, Panels, pi, sides, section } from './surface'

const V = T.Vector3
const up = new V(0, 1, 0)
const fairing = hull(
  [
    [-0.084, 0.041, 0.023, 0],
    [-0.074, 0.051, 0.0239, 0],
    [-0.025, 0.053, 0.026, 0],
    [0.014, 0.052, 0.0279, 0],
    [0.048, 0.047, 0.0329, 0],
    [0.053, 0.046, 0.0339, 0],
  ],
  3.38,
)
function casing(m: Panels) {
  m.sleeve(fairing, F.Graphite, -0.084, 0.053, 0, 24, 7, 0.001)
  const ring = hull(
    [
      [-0.086, 0.04, 0.022],
      [-0.081, 0.046, 0.023],
      [-0.074, 0.052, 0.024],
      [-0.067, 0.052, 0.0243],
    ],
    3.38,
  )
  m.sleeve(ring, F.Steel, -0.085, -0.067, 0.001, 24, 4, 0.0009)
  m.sleeve(ring, F.Trim, -0.079, -0.074, 0.0015, 24, 2, 0.0006)
  m.cap((u) => fairing(2 * pi * u, -0.084, 0), new V(0, -0.084, 0), new V(0, -1, 0), F.Rubber, 24)
  m.cap((u) => fairing(2 * pi * u, 0.053, 0), new V(0, 0.053, 0), up, F.Exhaust, 24)
  for (const i of sides) {
    const bevel = cut(
      fairing,
      (v) => i * (0.091 + 0.37 * v * v),
      (v) => i * (pi - 0.09 - 0.55 * (1 - v) ** 3),
      (u) => -0.067 + 0.008 * u,
      (u) => 0.046 - 0.026 * u ** 4,
    )
    m.panel(bevel, F.Paint, 0.0035, 14, 7, 0.0017)
    m.panel(cut(bevel, 0.63, 0.94, 0.096, 0.917), F.Shade, 0.0039, 7, 6, 0.0012)
    m.panel(cut(bevel, 0.79, 0.926, 0.145, 0.844), F.Exhaust, 0.0042, 4, 3, 0.0007)
    for (let j = 0; j < 3; j++)
      m.panel(cut(bevel, 0.787, 0.928, 0.24 + 0.21 * j, 0.31 + 0.21 * j), F.Edge, 0.0047, 3, 1, 0)
    m.rivet(bevel, 0.56, 0.74, 0.0038, 0.003, F.Silver, F.Exhaust)
  }
}
function ports(m: Panels, count: number) {
  for (let j = 0; j < count; j++) {
    const { x, z } = outlet(j, count)
    const cell = new V(x, 0, z)
    const r = count === 6 ? 0.0106 : count === 5 ? 0.0126 : 0.0157
    m.socket(
      frame(cell, up),
      [
        [r, 0.053, F.Exhaust],
        [r * 0.939, 0.056, F.Steel],
        [r * 0.83, 0.056, F.Silver],
        [r * 0.76, 0.0534, F.Exhaust],
        [r * 0.58, 0.0534, F.Rubber],
        [r * 0.38, 0.056, F.Steel],
        [0, carriageTip, F.Graphite],
      ],
      12,
    )
  }
}
function vent(m: Panels) {
  // Vented return behind each bank. Taper the aft port into the fairing.
  const grille = (u: number, v: number, h: number) =>
    new V((u - 0.5) * (0.069 - 0.021 * (v - 0.5) ** 2), -0.084 - h, (v - 0.5) * 0.0386)
  m.panel(grille, F.Steel, 0.0014, 7, 6, 0.001)
  m.panel(cut(grille, 0.035, 0.965, 0.04, 0.96), F.Rubber, 0.0019, 7, 5, 0.0007)
  for (let j = 0; j < 3; j++) {
    const slat = cut(grille, 0.073, 0.927, 0.13 + j * 0.27, 0.31 + j * 0.27)
    m.panel(slat, j === 1 ? F.Red : F.Graphite, 0.0026, 8, 2, 0.0006)
    m.panel(cut(slat, 0.024, 0.976, 0.6, 0.91), F.Silver, 0.0033, 7, 1, 0)
  }
}
// Both sides can be on different upgrades. Keep a single set of
// vertices and three index ranges so a capacity change allocates no
// geometry when the first salvo opens the rails.
function cassettes() {
  const panels = new Panels()
  casing(panels)
  const body = panels.end.indices
  const faces = [4, 5, 6].map((n) => {
    const start = panels.end.indices
    ports(panels, n)
    return { start, end: panels.end.indices }
  })
  const aft = panels.end.indices
  vent(panels)
  const geometry = panels.mesh()
  const source = geometry.index!.array
  const common = body + source.length - aft
  const index = new Uint16Array(source.length + (faces.length - 1) * common)
  geometry.setIndex(new T.BufferAttribute(index, 1))
  let at = 0
  return faces.map(({ start, end }) => {
    const first = at
    for (const part of [source.subarray(0, body), source.subarray(start, end), source.subarray(aft)]) {
      index.set(part, at)
      at += part.length
    }
    return section(geometry, { indices: first, vertices: 0 }, { indices: at, vertices: panels.end.vertices })
  })
}
let banks: T.BufferGeometry[] | undefined
export function cassette(count: number) {
  banks ??= cassettes()
  return banks[count - 4]
}

// The shell carries the fixed end of a telescoping track. The wider
// return lip stays on the inboard section as the silver slide extends.
const stroke = 0.15
export function carriage(m: Panels) {
  const track = hull(
    [
      [-0.008, 0.021, 0.019],
      [0.012, 0.024, 0.02],
      [0.027, 0.022, 0.018],
      [stroke - 0.024, 0.019, 0.016],
      [stroke - 0.009, 0.019, 0.016],
      [stroke, 0.017, 0.015],
    ],
    3.38,
  )
  m.sleeve(track, F.Graphite, -0.008, stroke, 0, 16, 10, 0.001)
  for (const i of sides) {
    m.panel(cut(track, i * 1.48, i * 2.91, 0.009, stroke - 0.015), F.Paint, 0.002, 7, 6, 0.0011)
    m.panel(cut(track, i * 2.32, i * 2.68, 0.023, stroke - 0.028), F.Trim, 0.0028, 3, 4, 0.0006)
  }
  m.sleeve(track, F.Steel, stroke - 0.015, stroke - 0.01, 0.001, 16, 2, 0.0006)
  m.sleeve(track, F.Brass, stroke - 0.007, stroke - 0.001, 0.0012, 16, 2, 0.0006)
  m.panel(cut(track, pi - 0.18, pi + 0.18, 0.009, stroke - 0.018), F.Exhaust, 0.0018, 3, 3, 0.00065)
}

export function slide(m: Panels, side: number) {
  m.socket(
    frame(new V(), up),
    [
      [0.013, -stroke, F.Steel],
      [0.013, -0.043, F.Silver],
      [0.015, -0.041, F.Brass],
      [0.017, -0.036, F.Graphite],
      [0.017, -0.022, F.Steel],
      [0.02, -0.016, F.Graphite],
      [0.015, 0, F.Graphite],
    ],
    14,
  )
  m.socket(
    frame(new V(), new V(side, 0, 0)),
    [
      [0.021, -0.014, F.Graphite],
      [0.021, 0.014, F.Steel],
      [0.018, 0.017, F.Graphite],
      [0.014, 0.017, F.Silver],
      [0, 0.017, F.Exhaust],
    ],
    14,
  )
}

const direction = new V()
const inverse = new T.Quaternion()
export type Rail = { side: number; pivot: T.Group; pod: T.Mesh; track: T.Mesh; slider: T.Mesh }

export function deployRail(
  { pivot, pod, track, slider, side }: Rail,
  travel = 0,
  dive = 0,
  elapsed = 1,
  load = 0,
) {
  const p = launcher(travel, dive, elapsed, side, load)
  track.visible = slider.visible = travel > 0
  pivot.position.set(p.x, p.y, p.z)
  pivot.rotation.z = p.turn
  pod.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
  pod.rotateX(p.aim)
  pod.rotateZ(p.slew)
  pod.position.set(0, -p.kick, 0).applyQuaternion(pod.quaternion)
  if (!travel) return

  // Solve the rear socket in the rotating carriage frame. Both stages
  // nest below the lip until the shuttle clears the top of its well.
  track.position
    .set(0.064 * side, 0.257, -0.155)
    .sub(pivot.position)
    .applyQuaternion(inverse.copy(pivot.quaternion).invert())
  slider.position
    .set(-0.055 * side, -0.036, 0)
    .applyQuaternion(pod.quaternion)
    .add(pod.position)
  direction.subVectors(slider.position, track.position)
  const reach = direction.length()
  track.quaternion.setFromUnitVectors(up, direction.normalize())
  slider.quaternion.copy(track.quaternion)
  track.scale.y = slider.scale.y = Math.min(1, reach / stroke)
}
