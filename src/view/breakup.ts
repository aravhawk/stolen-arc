import * as T from 'three'
import type { Breakup } from '../sim/gunship'
import { G } from '../sim/flight'
import type { Fire } from './combustion'
import { ruptureAge } from './alloy'
import { fragments } from './fragments'

const travel = (seconds: number, drag: number) => -Math.expm1(-drag * seconds) / drag

// Coordinates and impulses are in the local frame of the pressure hull.
// The outboard spars have the largest exposed areas and lose speed first.
function section(pivot: number[], kick: number[], spin: number[], drag: number, delay: number, fire = 0) {
  const axis = new T.Vector3().fromArray(spin)
  return {
    pivot: new T.Vector3().fromArray(pivot),
    kick: new T.Vector3().fromArray(kick),
    rate: axis.length(),
    axis: axis.normalize(),
    drag,
    delay,
    fire,
  }
}
const stages = [
  section([0, 0, -3], [0.7, -6, -7], [-0.61, 0.13, -0.31], 0.143, 0.092, 1.38),
  section([0, 0, 19.4], [-6.8, 9.3, 21], [0.94, -0.53, 1.33], 0.34, 0.035),
  section([-9, 1, -6], [-22, -8, 8], [1.06, -0.51, 1.49], 0.27, 0.061, 0.92),
  section([-27, 1, -8], [-40, 13, -11], [-0.32, -0.59, -2.41], 0.44, 0.025),
  section([9, 1, -6], [20, 12, 4], [-1.48, 0.39, -1.26], 0.27, 0.078, 0.85),
  section([27, 1, -8], [39, -11, -14], [0.97, 0.68, 1.97], 0.44, 0.018),
]

// Each fragment draws a disjoint range of the intact vehicle. Only
// the gunship needs a separate set of thermal exposure coefficients.
export function fragmentsOf(
  model: T.Group,
  parent: T.Group,
  state?: T.BufferAttribute | T.InterleavedBufferAttribute,
) {
  const hull = model.children[0] as T.Mesh<T.BufferGeometry, T.Material>
  const source = hull.geometry
  const spans: number[] = model.userData.spans
  return spans.map((end, i) => {
    const g = new T.BufferGeometry()
    for (const [k, a] of Object.entries(source.attributes)) g.setAttribute(k, a)
    if (state) g.setAttribute('state', state)
    g.setIndex(source.index)
    const start = spans[i - 1] ?? 0
    g.setDrawRange(start, end - start)
    const piece = new T.Mesh(g, hull.material)
    parent.add(piece)
    return piece
  })
}

export function breakup(parent: T.Group, ship: T.Group) {
  const hull = ship.children[0] as T.Mesh<T.BufferGeometry, T.Material>
  const source = hull.geometry
  const root = new T.Group()
  root.name = 'fracture'
  root.visible = false
  parent.add(root)
  const skin = new T.Group()
  skin.name = 'sections'
  root.add(skin)
  // Every triangle belongs to one section. Reuse the original buffers,
  // including the index, and override only the thermal exposure attribute.
  const char = source.getAttribute('state').clone()
  const p = source.getAttribute('position')
  for (let i = 0; i < char.count; i++) {
    const x = Math.abs(p.getX(i)),
      z = p.getZ(i)
    // The opened fuel trunks run between the auxiliary engines and
    // the keel. The tips of the wings retain their original paint.
    const distance = Math.hypot(x - 7.9, 0.38 * (z - 4))
    const heat = 0.92 * Math.exp(-distance * 0.082) + 0.23 * Math.exp(-Math.abs(z - 18) * 0.31)
    char.setY(i, -Math.min(1, heat))
  }
  const chunks = fragmentsOf(ship, skin, char)
  const rotated = new T.Vector3(),
    velocity = new T.Vector3(),
    gravity = new T.Vector3()
  const inverse = new T.Quaternion()
  const scatter = fragments(root, velocity, gravity)

  return (wreck?: Breakup, at?: T.Vector3, orientation?: T.Quaternion, fires?: Fire[], density = 1) => {
    root.visible = !!wreck
    if (!wreck || !at || !orientation) return
    const { age: t, velocity: v } = wreck
    ruptureAge.value = t
    root.position.copy(at)
    root.quaternion.copy(orientation)
    inverse.copy(orientation).invert()
    velocity.set(v.x, v.h, -v.z).applyQuaternion(inverse)
    gravity.set(0, -G, 0).applyQuaternion(inverse)
    scatter(t, density)
    // Solve dv/dt = g - k v with a delayed, local rupture impulse.
    // The closed form also works on a random-access replay frame.
    for (let i = 0; i < chunks.length; i++) {
      const piece = chunks[i]
      const { pivot, kick, axis, rate, drag, delay, fire } = stages[i]
      const age = Math.max(0, t - delay)
      piece.quaternion.setFromAxisAngle(axis, rate * travel(age, 0.49))
      const step = travel(t, drag)
      piece.position
        .copy(pivot)
        .sub(rotated.copy(pivot).applyQuaternion(piece.quaternion))
        .addScaledVector(velocity, step)
        .addScaledVector(kick, travel(age, drag))
        .addScaledVector(gravity, (t - step) / drag)
      if (!fires || !fire || age <= 0 || age >= 3.34) continue
      const scale = fire * (1 - T.MathUtils.smoothstep(age, 1.27, 3.34))
      if (scale < 0.05) continue
      const port = new T.Vector3(pivot.x * 0.73, pivot.y + 3.4, pivot.z + 7)
        .applyQuaternion(piece.quaternion)
        .add(piece.position)
        .applyQuaternion(orientation)
        .add(at)
      const drift = velocity
        .clone()
        .multiplyScalar(Math.exp(-drag * t))
        .addScaledVector(kick, Math.exp(-drag * age))
        .addScaledVector(gravity, step)
        .applyQuaternion(orientation)
      fires.push({ at: port, scale, velocity: drift, age })
    }
  }
}
