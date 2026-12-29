import * as T from 'three'
import { wristEye } from './limbs'
import { payOut, tension } from './guide'
import { shoulderEye } from './shoulder'
import type { Pilot } from '../pilot'

const { smoothstep, lerp } = T.MathUtils

// Each leader runs along the back of the glove, around the pilot,
// then back through the slot between the two moving jaws. Work in
// elbow space so the route follows a bank without a frame of lag.
const allowance = [0.009, 0.009, 0.009, 0.013, 0.055, 0.055, 0.055, 0.006, 0.0013]
export function wristGuide() {
  const pay = payOut()
  const p = Array.from({ length: 17 }, () => new T.Vector3())
  const relative = new T.Matrix4(),
    inverse = new T.Matrix4(),
    parent = new T.Matrix4(),
    torso = new T.Matrix4()
  const centre = new T.Vector3(),
    fair = new T.Vector3(),
    slot = new T.Vector3(),
    exit = new T.Vector3(),
    arm = new T.Vector3(),
    scratch = new T.Vector3()
  return (pilot: Pilot, id: number, j: number, extension: number, stroke: number, origin?: T.Vector3) => {
    const elbow = pilot.bones[id],
      part = pilot.parts[id],
      jaw = part.children[j]
    const sign = j ? 1 : -1,
      side = id ? -1 : 1
    relative.copy(elbow.matrixWorld).invert().multiply(part.matrixWorld)
    inverse.copy(relative).invert()
    parent.copy(pilot.torso.matrixWorld).invert().multiply(elbow.matrixWorld)
    torso.copy(parent).invert()
    centre.setFromMatrixPosition(relative)
    const reach = centre.length()
    jaw.updateMatrix()
    wristEye(id, j, p[1])
    p[15].copy(p[1]).applyMatrix4(jaw.matrix).applyMatrix4(relative)
    if (p[1].distanceTo(p[15]) < 0.044) return
    p[12]
      .set(sign * 0.018, -0.105, -0.036)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    const sweep = 1 - smoothstep(stroke, 0.258, 0.56)
    const travel = 1 - smoothstep(stroke, 0.43, 0.573)
    const near = 1 - smoothstep(stroke, 0.405, 0.646)
    arm.set(sign * 0.088, -0.153, -0.114)
    fair.set(sign * lerp(0.069, 0.089, near), -0.272 - 0.276 * near, -0.096 - 0.019 * near)
    p[2].set(sign * 0.06, -0.112, -0.074)
    p[3].lerpVectors(p[2], arm, 0.55)
    p[4].lerpVectors(arm, fair, 0.18)
    p[5].lerpVectors(arm, fair, 0.82)
    p[6].copy(fair)
    p[6].y -= 0.065 * near

    // The free span passes on the same side of the torso as the
    // approaching module, even when it starts behind the opposite hip.
    const incoming = scratch.copy(centre).applyMatrix4(parent)
    const front = (origin ?? incoming).z < 0 ? -1 : 1
    const crossing = 1 - smoothstep(incoming.x * side, 0.19, 1.24)
    const through = 1 - smoothstep(Math.abs(incoming.z), 0.4, 2.72)
    const clearance = sweep * (0.18 + 0.68 * crossing) * through
    p[7].copy(fair).applyMatrix4(parent)
    p[7].x += side * travel * (0.22 + crossing * Math.max(0, 0.77 - side * p[7].x))
    p[7].z = lerp(p[7].z, front * 0.712, travel * (0.23 + 0.77 * crossing))
    p[8].lerpVectors(p[7], incoming, 0.326)
    p[8].z += front * clearance * smoothstep(reach, 1.436, 2.698)
    p[7].applyMatrix4(torso)
    p[8].applyMatrix4(torso)

    // Enter between the halves in the plane of the jaw. The shoulder
    // rides here first, then the knuckle guard needs more room than
    // the short lip at the elbow.
    const dx = Math.abs(jaw.position.x)
    slot.set(sign * (dx - 0.032), -0.105, -0.059)
    exit.copy(p[8]).applyMatrix4(inverse).sub(slot)
    exit.x = 0
    const d = exit.length()
    const below = smoothstep(-exit.y / Math.max(d, 1e-6), -0.38, 0.48)
    const min =
      lerp(0.65, 0.211 + 0.212 * below, smoothstep(stroke, 0.34, 0.479)) * smoothstep(reach, 0.09, 0.499)
    exit.clampLength(min, 0.66).add(slot)
    slot.applyMatrix4(relative)
    exit.applyMatrix4(relative)
    p[7].lerpVectors(fair, p[7], travel)
    p[7].lerp(exit, 0.064)
    p[6].y -= 0.18 * smoothstep(p[7].y - fair.y, 0.18, 0.82)
    p[8].lerp(exit, 0.38 - 0.304 * smoothstep(reach, 1.93, 3.26))
    p[9].lerpVectors(p[8], exit, 0.94)
    p[10].lerpVectors(exit, slot, 0.24)
    p[11].lerpVectors(p[10], p[12], 0.5).lerp(slot, 0.84)

    // Straighten between the two ferrules as the jaws meet.
    // The two short ends must keep their bearing into the bores.
    const short = 1 - smoothstep(reach, 0.018, 0.287)
    p[12].lerp(p[15], 0.477 * short)
    p[2].lerp(p[1], 0.328 * short)
    for (let i = 3; i <= 11; i++) {
      scratch.lerpVectors(p[2], p[12], (i - 2) / 10)
      p[i].lerp(scratch, short)
    }

    tension(p, allowance, scratch)
    return pay(p, extension, elbow.matrixWorld)
  }
}
// The socket in the moving plate faces inward. Launch its pin across
// the last gap once the plate has rotated clear of the open jaws.
export function shoulderGuide() {
  const p = Array.from({ length: 17 }, () => new T.Vector3())
  const pay = payOut()
  const q = new T.Vector3(),
    r = new T.Vector3()
  const curve = new T.CubicBezierCurve3(p[1], q, r, p[15])
  return (pilot: Pilot, id: number, extension: number) => {
    const shoulder = pilot.arms[id],
      pad = pilot.shoulders[id]
    const side = id ? -1 : 1
    shoulderEye(id, p[1])
    pad.updateMatrix()
    p[15].copy(p[1]).applyMatrix4(pad.matrix)
    const distance = p[1].distanceTo(p[15])
    if (distance < 0.044) return
    const take = Math.min(0.264, distance * 0.316)
    q.copy(p[1])
    q.x += side * take
    r.copy(p[1])
    r.x -= side * Math.min(0.505, distance * 0.34)
    r.applyMatrix4(pad.matrix)
    for (let i = 2; i <= 12; i++) curve.getPoint((i - 1) / 12, p[i])
    p[2].lerpVectors(p[1], p[2], Math.min(0.016 / Math.max(p[1].distanceTo(p[2]), 1e-6), 1))
    return pay(p, extension, shoulder.matrixWorld)
  }
}
