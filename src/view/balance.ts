import * as T from 'three'
import { reaching } from '../sim/guidance'
import type { Flight } from '../sim/flight'
import type { Pilot } from './pilot'
import { palmOutlets } from './suit/limbs'

// Reuse the working transforms. The rig rebuilds the extensions from the
// current physics state on every pose, including the first frame after a seek.
const neutral = new T.Quaternion()
const turn = new T.Quaternion()
const force = new T.Vector3()
const aim = new T.Vector3()
const rest = new T.Vector3(0, -1, 0)
const ankleLimit = Math.tan(Math.PI / 10)
const { smoothstep, clamp } = T.MathUtils

// Stop each bearing against its own mechanical limit. Orient the
// wrist in this final frame so that the palm follows one continuous
// arc while the elbow crosses the half-turn.
const reversePose = [1, -1].map((side) => {
  const shoulder = new T.Quaternion()
    .setFromEuler(new T.Euler(-0.389 + 0.1 * side, -0.27 * side, side * (0.59 + 0.18 * side)))
    .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), side * 1.64))
  const elbow = new T.Quaternion().setFromEuler(new T.Euler(-1 - 0.15 * side, side * 1.56, 0))
  return { shoulder, elbow, wrist: shoulder.clone().multiply(elbow) }
})

export function balance(
  pilot: Pilot,
  s: Flight,
  time: number,
  support: number,
  hover: number,
  reverse: number,
) {
  const m = s.mission!
  const { x, h, z } = m.jetTrim
  force.set(x, h, -z)
  aim.copy(force).applyQuaternion(turn.copy(pilot.root.quaternion).invert())
  const shift = aim.x,
    sweep = -aim.z
  const lift = clamp((-s.v * m.axes.up.h + s.vx * m.axes.up.x + s.vz * m.axes.up.z) / 78, -1, 1)
  const transfer = Math.sin(2.86 * time + 0.25 * Math.sin(time * 3.2))
  const flex = Math.sin(1.97 * time - 0.39)
  const move = Math.min(1, Math.abs(shift) + Math.abs(sweep))
  const down = smoothstep(-aim.y, -0.15, 0.5)
  pilot.palmShare =
    m.beam || m.ram || m.dodge || s.boost || m.extension || m.shield || reaching(s)
      ? 0
      : smoothstep(reverse, 0.974, 0.9996) * down
  pilot.head.rotation.x -= 0.208 * reverse
  pilot.head.rotation.y -= 0.144 * reverse
  pilot.head.rotation.y += hover * (-0.17 * shift + 0.062 * transfer)
  pilot.head.rotation.x += hover * (-0.098 * lift + 0.024 * flex)

  // Unload one knee at a time. Move the shin opposite the hip so
  // a lifting leg keeps transmitting the same vertical impulse.
  aim.set(0, 1, 0).applyQuaternion(pilot.root.quaternion)
  force.lerp(aim, down)
  for (let i = 0; i < 2; i++) {
    const side = i ? -1 : 1
    const leg = pilot.legs[i],
      knee = pilot.bones[5 + i]
    const fold = support * (side * (0.074 * transfer + 0.064 * move) - 0.171 * lift)
    leg.rotation.x += support * (0.303 * sweep - 0.061) - fold
    leg.rotation.z += support * (0.31 * shift + side * (0.034 + 0.032 * flex + 0.062 * reverse))
    leg.rotation.x -= reverse * (0.164 + side * 0.172)
    knee.rotation.x += fold + reverse * (0.29 + side * 0.14)
    knee.rotation.z += support * 0.107 * shift
    aim.copy(force).negate().applyQuaternion(knee.getWorldQuaternion(turn).invert())
    const across = Math.hypot(aim.x, aim.z)
    aim.y = -Math.max(0.27, -aim.y, across / ankleLimit)
    turn.setFromUnitVectors(rest, aim.normalize())
    for (const joint of pilot.ankles[i]) joint.quaternion.slerp(turn, support)

    if (!hover) continue
    const arm = pilot.arms[i],
      elbow = pilot.bones[i]
    arm.rotation.x += hover * (0.23 * sweep + 0.086 * side * transfer)
    arm.rotation.z += hover * (side * (0.15 + 0.072 * flex + 0.116 * move) - 0.164 * shift)
    elbow.rotation.x -= hover * (0.113 - 0.087 * transfer * side - 0.119 * lift)
    for (const hand of pilot.wrists[i]) hand.rotateZ(hover * side * 0.167)
    pilot.flex(i, -0.44 * hover - 0.56 * reverse)
    if (!reverse) continue
    // Supinate both forearms before opening the palm valves. Keep the
    // high port guard and steer outward so hot gas clears the shoulders.
    const target = reversePose[i]
    arm.quaternion.slerp(target.shoulder, reverse)
    elbow.quaternion.slerp(target.elbow, reverse)
    aim.set(-side * 0.26 - 0.32 * shift, 1, 0.32 * sweep).normalize()
    aim.applyQuaternion(turn.copy(pilot.torso.quaternion).multiply(target.wrist).invert())
    turn.setFromUnitVectors(palmOutlets[i].normal, aim)
    const arc = turn.angleTo(neutral)
    if (arc > 1.24) turn.slerp(neutral, 1 - 1.24 / arc)
    for (const wrist of pilot.wrists[i]) wrist.quaternion.slerp(turn, reverse)
  }
}
