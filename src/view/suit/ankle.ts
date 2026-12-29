import * as T from 'three'
import { payOut, tension } from './guide'
import type { Pilot } from '../pilot'

const { smoothstep, lerp } = T.MathUtils
export const shinEye = [0.0627, -0.223, -0.004, 0.0636, -0.223, -0.004]

export const bootPlane = -0.32

// Run each line from the loaded shoe on the shin to the brass stop inside
// the corresponding boot jaw. Work in the knee frame, except for the free
// span around the pilot (hip) and the short run inside the clamp (jaw).
export function bootGuide() {
  const flex = [0.003, 0.006, 0.009, 0, 0, 0, 0.026, 0.006, 0.002]
  const p = Array.from({ length: 17 }, () => new T.Vector3())
  const back = new T.Matrix4(),
    relative = new T.Matrix4(),
    inverse = new T.Matrix4()
  const centre = new T.Vector3(),
    inlet = new T.Vector3(),
    slot = new T.Vector3(),
    exit = new T.Vector3(),
    aim = new T.Vector3()
  const pay = payOut()
  return (pilot: Pilot, id: number, j: number, extension: number, stroke: number, origin?: T.Vector3) => {
    const knee = pilot.bones[id],
      part = pilot.parts[id],
      jaw = part.children[j]
    const sign = j ? 1 : -1,
      side = id === 5 ? 1 : -1
    relative.copy(knee.matrixWorld).invert().multiply(part.matrixWorld)
    inverse.copy(relative).invert()
    centre.setFromMatrixPosition(relative)
    const reach = centre.length()
    jaw.updateMatrix()
    const [x, y, z, u, v, w] = shinEye
    p[1].set(sign * x, y, z)
    p[15]
      .set(sign * u, v, w)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    if (p[1].distanceTo(p[15]) < 0.044) return

    // While the tip is free, let a side approach sweep around the heel.
    // Narrow the sector as the tip seats. The winch and the boot then use
    // the same side of the leg, including when the pilot pitches over.
    const target = aim.copy(centre).applyMatrix4(knee.matrix)
    const z0 = (origin ?? target).z - bootPlane,
      width = 5.6 * (1 - extension) ** 0.8
    const dir = width > 1e-4 ? 2 * smoothstep(z0, -width, width) - 1 : z0 > 0 ? 1 : -1
    const cross = 1 - dir * dir,
      free = smoothstep(1 - extension, 0, 0.05)
    const arc = 1 - smoothstep(stroke, 0.29, 0.628)
    const loose = smoothstep(reach, 0.212, 0.536)
    const wrap = 1 - smoothstep(target.x * side, -0.171, 0.55)
    const press = lerp(-0.22, -0.053, 0.5 + 0.5 * dir) - 0.486 * cross
    p[2].set(sign * 0.078, y, z)
    p[3].set(sign * 0.113, y + press * 0.039, z + dir * 0.018)
    p[4].set(sign * 0.132, y + press * 0.13 * loose, dir * 0.118)
    p[5].set(sign * (0.112 + 0.016 * cross), y + press * 0.33 * loose, dir * 0.203)
    p[6].set(
      sign * (0.104 + 0.089 * cross + 0.027 * free * (1 - cross)),
      y + press * 0.55 * loose,
      dir * 0.31,
    )
    p[7].set(sign * (0.091 + 0.084 * cross), y + press * loose, dir * (0.4 + arc * 0.24))

    // Bow the long span past the shoulder on a high approach.
    p[7].applyMatrix4(knee.matrix)
    const rise = smoothstep(target.y, 0.78, 2.13)
    p[7].z = lerp(p[7].z, dir * (0.615 + 0.14 * wrap + 0.23 * rise), arc)
    p[7].x += side * arc * (0.071 * (1 - cross) + 0.145 * cross * smoothstep(target.y, 1.81, 3.17))
    p[7].y = lerp(p[7].y, knee.position.y - 1.132, arc * cross)
    p[8].lerpVectors(p[7], target, 0.365)
    const over = smoothstep(target.y, 1.85, 2.49) * (1 - smoothstep(Math.abs(target.x), 1.98, 2.72))
    p[8].y = lerp(p[8].y, Math.min(knee.position.y - 1.52, p[8].y) + 2.16 * over, arc * cross)
    const lateral = lerp(side, T.MathUtils.clamp(target.x, -1, 1), smoothstep(Math.abs(target.x), 2.08, 2.94))
    p[8].x += lateral * 2.64 * cross * arc * smoothstep(target.y, -0.3, 1.63)
    p[8].z += dir * arc * (0.39 + 0.27 * wrap + 0.19 * rise) * (1 - smoothstep(Math.abs(target.z), 0.3, 1.84))
    back.copy(knee.matrix).invert()
    p[7].applyMatrix4(back)
    p[8].applyMatrix4(back)

    // Pass through the throat before turning out into the guide bore.
    p[12]
      .set(sign * 0.027, v, w)
      .applyMatrix4(jaw.matrix)
      .applyMatrix4(relative)
    const throat = 1 - smoothstep(reach, 0.234, 0.64)
    slot.set(sign * lerp(0.014, 0.09, throat), v, w)
    exit.copy(p[7]).applyMatrix4(inverse).sub(slot)
    exit.x = 0
    const slip = 1 - smoothstep(exit.length(), 0, 1.362)
    exit.y += 0.57 * slip * arc
    const min = (0.445 + 0.142 * arc) * smoothstep(reach, 0.21, 0.87)
    exit.clampLength(min, 0.592).add(slot).applyMatrix4(relative)
    slot.applyMatrix4(relative)

    p[8].lerp(exit, 0.461 - 0.225 * arc - 0.181 * cross * arc)
    p[9].lerpVectors(p[8], exit, 0.95)
    p[10].lerpVectors(exit, slot, 0.235)
    p[11].lerpVectors(p[10], p[12], 0.5).lerp(slot, 0.84)

    // When the shin enters the slot, take up the slack down the rails.
    const settle = 1 - smoothstep(reach, 0.526, 0.862)
    for (let i = 3; i <= 11; i++) p[i].lerp(inlet.lerpVectors(p[2], slot, (i - 2) / 9), settle)
    const t = 1 - smoothstep(reach, 0.06, 0.639)
    for (let i = 3; i < 12; i++) {
      inlet.lerpVectors(p[2], p[12], (i - 2) / 10)
      inlet.x = lerp(sign * 0.094, inlet.x, 0.16)
      p[i].lerp(inlet, t)
    }
    const tight = 1 - smoothstep(reach, 0.013, 0.203)
    p[12].lerp(p[15], 0.401 * tight)
    p[2].lerp(p[1], 0.291 * tight)
    for (let i = 3; i < 12; i++) p[i].lerp(aim.lerpVectors(p[2], p[12], (i - 2) / 10), tight)

    flex[3] = lerp(0.036, 0.017, free)
    flex[4] = lerp(0.072, 0.015, free)
    flex[5] = lerp(0.082, 0.044, free)
    tension(p, flex, aim)
    // When a free tip swings under the foot, keep the bend on its
    // own side of the heel until it has cleared the sole.
    const bend = p[7]
    if (free > 0) {
      const heel =
        smoothstep(1 - extension, 0, 0.012) *
        smoothstep(-bend.y, 0.283, 0.463) *
        (1 - smoothstep(Math.abs(bend.z), 0.218, 0.51))
      bend.x += sign * heel * Math.max(0, 0.113 - sign * bend.x)
    }
    return pay(p, extension, knee.matrixWorld)
  }
}
