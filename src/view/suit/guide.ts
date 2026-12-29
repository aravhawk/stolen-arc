import * as T from 'three'
import { bearingY, bearingZ } from './helmet'

export const helmetEye = [0.0855, bearingY, -0.024, 0.104, bearingY, bearingZ]
const [temple, , depth, cap] = helmetEye
const { lerp, smoothstep } = T.MathUtils

// Aft of this plane a forward pull would take the two halves
// through the pilot. Decide once when the catch takes the load.
export function overhead(origin: T.Vector3) {
  return origin.z < -0.98
}

// The two helmet leaders leave opposite sides of the inner mask.
// In head space the free span must pass in front of the collar and the
// nearest glove. In shell space it must enter between the moving halves
// and run outwards into the back of the pin, even on a side approach.
export function visorGuide() {
  const pay = payOut()
  // Section 1 sits at the liner, 12 enters the bore and 15 seats on
  // the moving pin. The two end caps are hidden inside the hardware.
  const p = Array.from({ length: 17 }, () => new T.Vector3())
  const relative = new T.Matrix4(),
    inverse = new T.Matrix4()
  const centre = new T.Vector3(),
    port = new T.Vector3(),
    fair = new T.Vector3(),
    exit = new T.Vector3(),
    slot = new T.Vector3()
  function round(i: number, anchor: T.Vector3, factor: number) {
    p[i].lerpVectors(p[i - 1], p[i + 1], 0.5).lerp(anchor, 1 - factor)
  }
  return (head: T.Object3D, part: T.Object3D, index: number, extension: number, over?: boolean) => {
    const jaw = part.children[index]
    const side = index ? 1 : -1
    relative.copy(head.matrixWorld).invert().multiply(part.matrixWorld)
    inverse.copy(relative).invert()
    centre.setFromMatrixPosition(relative)
    const reach = centre.length()
    const cross = smoothstep(Math.abs(centre.x), 0.39, 1.25)
    p[1].set(side * temple, bearingY, depth)
    const exitDistance = smoothstep(reach, 0.27, 0.58)
    port.set(side * lerp(0.135, 0.14, exitDistance), bearingY, depth)
    // On a rear approach, follow the shell around the crown and
    // bring both lines forward as the shell levels with the visor.
    let aft = 0,
      clearance = 0
    const z = Math.min(0.235, reach * 0.72)
    fair.set(side * lerp(0.126, 0.143, exitDistance), 0.035, z)
    if (over ?? overhead(centre)) {
      const angle = Math.atan2(centre.z, centre.y)
      aft = 1 - smoothstep(angle, 0.27, 1.28)
      const heading = lerp(1.37, Math.max(-1.48, angle), aft)
      const rear = 1 - smoothstep(heading, -1.52, -0.11)
      const radius = lerp(z, Math.min(Math.hypot(centre.z, centre.y) * 0.52, lerp(0.32, 0.56, rear)), aft)
      fair.y = lerp(0.035, Math.cos(heading) * radius, aft)
      fair.z = lerp(z, Math.sin(heading) * radius, aft)
      clearance = rear * 1.75 * smoothstep(-centre.y, 0.3, 1.9)
    }
    // In shell space, the tip must clear the visor before pulling
    // sideways. Project its last span into the slot between the jaws.
    slot.set(side * Math.max(0.01, Math.abs(jaw.position.x) - 0.032), bearingY, bearingZ)
    exit.copy(fair).applyMatrix4(inverse).sub(slot)
    exit.x = 0
    exit
      .clampLength(0.28 * cross, 0.28)
      .add(slot)
      .applyMatrix4(relative)
    slot.applyMatrix4(relative)
    jaw.updateMatrix()
    p[12]
      .set(0.082 * side, bearingY, bearingZ)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    p[15]
      .set(cap * side, bearingY, bearingZ)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    p[2].lerpVectors(p[1], port, 0.53)
    const lift =
      (1 - aft) *
      cross *
      (1 - smoothstep(centre.z, 0.14, 0.75)) *
      smoothstep(-centre.y, 0.06, 0.54) *
      (0.67 + Math.max(0, -centre.z) * 0.43)
    // Bow the free length around the glove. Keep the last span
    // tangent to the throat during the roll.
    function bow(out: T.Vector3, u: number) {
      out.lerpVectors(fair, exit, u)
      out.z -= clearance * 4 * u * (1 - u) ** 1.45
      out.z += lift * 4 * u * (1 - u) ** 1.9
    }
    p[4].lerpVectors(port, fair, 0.52)
    round(3, port, 0.43)
    bow(p[6], Math.min(0.1, 0.23 / Math.max(0.00001, fair.distanceTo(exit))))
    round(5, fair, 0.46)
    bow(p[7], 0.25)
    bow(p[8], 0.56)
    p[10].lerpVectors(exit, slot, 0.32)
    bow(port, 0.94)
    p[9].lerpVectors(port, p[10], 0.5).lerp(exit, 0.69)
    round(11, slot, 0.17)
    // The jaws are still open as the shell reaches the head. Take up
    // the remaining distance between the pins, even at zero centre gap.
    if (reach < 0.231) {
      const t = 1 - smoothstep(reach, 0.11, 0.231)
      const stroke = p[1].distanceTo(p[15])
      if (stroke < 0.044) return
      if (stroke < 0.097) p[12].lerpVectors(p[1], p[15], 1 - 0.037 / 0.097)
      for (let j = 2; j < 12; j++) {
        port.lerpVectors(p[1], p[12], (j - 1) / 11)
        p[j].lerp(port, t)
      }
    }
    return pay(p, extension, head.matrixWorld)
  }
}

// Between the fixed end fittings, relax the cable in both directions.
// Limit the motion at each ring so a pull in the free span can't flatten
// the bends around a jaw or strip the ferrule out of its socket.
export function tension(p: T.Vector3[], allowance: number[], scratch: T.Vector3) {
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 3; k <= 11; k++) {
      const i = pass % 2 ? k : 14 - k
      const a = p[i].distanceTo(p[i - 1]),
        b = p[i].distanceTo(p[i + 1])
      scratch.lerpVectors(p[i - 1], p[i + 1], a / Math.max(1e-6, a + b)).sub(p[i])
      const gain = allowance[i - 3]
      p[i].addScaledVector(scratch, Math.min(0.8, gain / Math.max(1e-6, scratch.length())))
    }
  }
}

// Pay out from the flying jaw. Keep the ferrule at the moving tip,
// and fold any unused rings back onto the same cross section.
export function payOut() {
  const lengths = new Float64Array(17)
  const port = new T.Vector3()
  function along(p: T.Vector3[], out: T.Vector3, d: number) {
    for (let i = 14; i >= 1; i--) {
      if (lengths[i] >= d) {
        out.lerpVectors(p[i + 1], p[i], (d - lengths[i + 1]) / Math.max(1e-8, lengths[i] - lengths[i + 1]))
        return
      }
    }
  }
  return (p: T.Vector3[], extension: number, matrix: T.Matrix4) => {
    const bore = Math.max(1e-6, p[12].distanceTo(p[15]))
    p[13].lerpVectors(p[15], p[12], Math.min(0.9, 0.016 / bore))
    p[14].lerpVectors(p[15], p[12], Math.min(0.4, 0.008 / bore))
    if (extension < 1) {
      for (let i = 14; i >= 1; i--) lengths[i] = lengths[i + 1] + p[i + 1].distanceTo(p[i])
      const distance = lengths[1] * extension
      if (distance < 0.044) return
      along(p, port, distance)
      along(p, p[2], distance - 0.018)
      p[1].copy(port)
      for (let i = 3; i < 13 && lengths[i] > distance - 0.018; i++) p[i].copy(p[2])
    }
    p[0].lerpVectors(p[1], p[2], -0.52)
    p[16].lerpVectors(p[15], p[14], -0.8)
    for (const point of p) point.applyMatrix4(matrix)
    return p
  }
}
