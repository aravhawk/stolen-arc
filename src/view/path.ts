import * as T from 'three'
import { frameAt, playback, type RecordRun } from '../sim/ghost'
import { releaseStation, roll, STEP, type Flight } from '../sim/flight'
import { Pilot } from './pilot'
import { trace } from './trace'

export function replay(scene: T.Scene) {
  const ghost = new Pilot()
  ghost.ghost()
  ghost.root.visible = false
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(32 * 3), 3)
  const stamp = new T.BufferAttribute(new Float32Array(32 * 2), 2)
  geometry.setAttribute('position', position)
  geometry.setAttribute('stamp', stamp)
  const trail = new T.Line(geometry, trace(false))
  trail.frustumCulled = false
  scene.add(trail, ghost.root)
  const up = new T.Vector3(),
    forward = new T.Vector3(),
    right = new T.Vector3(),
    matrix = new T.Matrix4()
  return (s: Flight, best?: RecordRun) => {
    const elapsed = s.ticks * STEP
    const a = best && playback(best.samples, elapsed)
    trail.visible = !!a
    ghost.root.visible = false
    if (!a || !best) return
    const [x, h, z, pose, bank, yaw, mask, landing, spin] = a
    // Nine-field tracks and early campaign records used a drop-local
    // origin. Keep those assembly splits beside the new release corridor.
    const origin =
      !s.mission?.quick && best.samples[0][2] === 0 && mask !== 127 ? releaseStation(s.run.site) : 0
    ghost.root.position.set(x - s.x, h - s.h, s.z - z - origin)
    const distance = ghost.root.position.length()
    ghost.root.visible = distance > 1.18 && distance < 431
    if (ghost.root.visible) {
      ghost.pose(pose, bank, yaw, landing, elapsed)
      ghost.fitHelmet()
      ghost.root.rotation.set(0, 0, roll(spin))
      if (a.length === 17) {
        forward.set(-a[11], -a[12], a[13]).normalize()
        up.set(a[14], a[15], -a[16])
        right.crossVectors(up, forward).normalize()
        up.crossVectors(forward, right)
        ghost.root.quaternion.setFromRotationMatrix(matrix.makeBasis(right, up, forward))
      }
      ghost.parts.forEach((g, i) => {
        g.visible = !!(mask & (1 << i))
        if (i < 2) ghost.seatShoulder(i, g.visible)
      })
    }
    // Reuse adjacent recorded points, with one interpolated pose for the pilot.
    const index = frameAt(best.samples, elapsed)
    let count = 0
    for (let i = Math.max(0, index - 12); i < Math.min(best.samples.length, index + 20); i++) {
      const b = best.samples[i]
      const t = (b[9] ?? i * 12) * STEP
      const weight = 1 - T.MathUtils.smoothstep(Math.abs(elapsed - t), 0.15, t < elapsed ? 1.18 : 1.72)
      stamp.setXY(count, weight, t * 10)
      position.setXYZ(count++, b[0] - s.x, b[1] - s.h, s.z - b[2] - origin)
    }
    geometry.setDrawRange(0, count)
    position.needsUpdate = stamp.needsUpdate = true
  }
}
