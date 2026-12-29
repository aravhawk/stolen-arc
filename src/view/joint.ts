import * as T from 'three'
import { clamp } from '../sim/flight'

// Analytic two-link solve. Local -Y follows the long bones. Account for
// the joint's anatomical offset along -Z before rotating the hinge.
export function aim(
  parent: T.Object3D,
  hinge: T.Object3D,
  target: T.Vector3,
  lower: number,
  weight: number,
  leg = false,
  direction?: T.Vector3,
  arc?: T.Quaternion,
) {
  const d = parent.parent!.worldToLocal(target.clone()).sub(parent.position)
  const side = Math.sign(parent.position.x)
  const upper = hinge.position.length()
  const offset = Math.atan2(-hinge.position.z, -hinge.position.y)
  const distance = clamp(d.length(), Math.abs(lower - upper) + 0.015, upper + lower - 0.0001)
  if (d.lengthSq() < 1e-10) d.set(0, -1, 0)
  else d.normalize()
  const pole =
    direction?.clone() ?? (leg ? new T.Vector3(side * 0.19, 0, 1) : new T.Vector3(side * 0.68, -0.63, -0.42))
  pole.addScaledVector(d, -pole.dot(d))
  if (pole.lengthSq() < 0.001) pole.set(0, 1, 0).cross(d)
  pole.normalize()
  const reach = (distance * distance + upper * upper - lower * lower) / (2 * distance)
  const y = d
    .clone()
    .multiplyScalar(-reach)
    .addScaledVector(pole, -Math.sqrt(Math.max(0, upper * upper - reach * reach)))
    .normalize()
  const x = new T.Vector3().crossVectors(y, d).normalize()
  if (leg) x.negate()
  const z = new T.Vector3().crossVectors(x, y)
  const goal = new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(x, y, z).multiply(new T.Matrix4().makeRotationX(-offset)),
  )
  if (arc && weight < 1) {
    // Keep the selected arc as the limb passes a half turn. Taking
    // the shortest arc again every frame would jump to the far side.
    const delta = parent.quaternion.clone().invert().multiply(goal)
    if (arc.dot(delta) < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w)
    arc.copy(delta)
    const sine = Math.hypot(delta.x, delta.y, delta.z)
    if (sine > 1e-9) {
      const angle = weight * Math.atan2(sine, delta.w)
      const k = Math.sin(angle) / sine
      parent.quaternion.multiply(delta.set(k * delta.x, k * delta.y, k * delta.z, Math.cos(angle)))
    }
  } else parent.quaternion.slerp(goal, weight)
  const bend =
    offset +
    (leg ? 1 : -1) *
      Math.acos(clamp((distance * distance - upper * upper - lower * lower) / (2 * upper * lower), -1, 1))
  hinge.rotation.set(
    hinge.rotation.x + (bend - hinge.rotation.x) * weight,
    hinge.rotation.y * (1 - weight),
    hinge.rotation.z * (1 - weight),
  )
}
