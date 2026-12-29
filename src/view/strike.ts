import * as T from 'three'
import { G, STEP, clamp, type Flight } from '../sim/flight'
import { delta, type Point } from '../sim/navigation'
import { fragmentsOf } from './breakup'
import type { Pilot } from './pilot'

const vector = (p: Point) => new T.Vector3(p.x, p.h, -p.z)
const y = new T.Vector3(0, 1, 0),
  x = new T.Vector3(1, 0, 0)

export function breach(
  parent: T.Group,
  interceptor: T.Group,
  missile: T.Group,
  line: (a: T.Vector3, b: T.Vector3, r: number, c: number, intensity?: number) => void,
  glow: (p: T.Vector3, size: number, c: number, opacity: number) => void,
) {
  const root = new T.Group()
  root.name = 'impact'
  parent.add(root)
  const groups = {
    drone: fragmentsOf(interceptor, root),
    seeker: fragmentsOf(missile, root),
  }
  const all = [...groups.drone, ...groups.seeker]
  const spark = new T.Vector3(),
    tail = new T.Vector3(),
    v = new T.Vector3()
  return (s: Flight, pilot: Pilot, density: number) => {
    const hit = s.mission?.strike
    root.visible = false
    if (!hit) return
    const age = (s.ticks - hit.tick) * STEP
    const power = clamp(hit.speed / 355, 0.35, 1.15)
    if (hit.debris) {
      const { kind, centre, velocity, facing, bank, time } = hit.debris
      const t = time + age
      const step = -Math.expm1(-2.3 * t) / 2.3
      const k = power * step
      root.visible = true
      root.position.copy(vector(delta(s, centre))).addScaledVector(vector(velocity), step)
      root.position.y -= (G * (t - step)) / 2.3
      root.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(vector(facing), new T.Vector3(), y))
      root.rotateZ(bank)
      for (const piece of all) piece.visible = false
      for (const [i, piece] of groups[kind].entries()) {
        piece.visible = true
        // The intake and the two lifting surfaces break away from
        // the drone's centre section. Fins leave the missile radially.
        if (kind === 'drone') {
          const side = i === 1 ? -1 : i === 2 ? 1 : 0
          if (side) {
            piece.rotation.set(side * 5 * k, -side * 10 * k, side * 8 * k)
            piece.position.set(99 * k * side, (12 - side * 26) * k, 22 * k)
          } else if (i === 0) {
            piece.rotation.set(16 * k, -4 * k, 6 * k)
            piece.position.set(12 * k, -64 * k, -12 * k)
          } else {
            piece.rotation.set(4 * k, -8 * k, 24 * k)
            piece.position.set(-52 * k, -89 * k, -4 * k)
          }
        } else {
          const a = (i - 1) * Math.PI * 0.5
          piece.rotation.set((i + 2) * 7 * k, (i - 1) * 8 * k, 14 * k)
          piece.position.set(i ? Math.cos(a) * 48 * k : -44 * k, i ? Math.sin(a) * 48 * k : 23 * k, 0)
        }
      }
    }
    if (age > 0.19) return
    const axis = vector(hit.axis)
    const start = vector(delta(s, hit.at))
    const joint = pilot.gloves[1].localToWorld(new T.Vector3(0, -0.398, 0))
    const flash = Math.exp(-age * 44) * power
    glow(joint, 1.78, 0xff9438, flash)
    glow(joint, 0.66, 0xfff7ca, flash)
    const side = new T.Vector3().crossVectors(axis, Math.abs(axis.y) > 0.92 ? x : y).normalize()
    const up = new T.Vector3().crossVectors(side, axis)
    const t = age + (hit.debris?.time ?? 0.003)
    const drag = (1 - Math.exp(-11 * t)) / 11
    for (let j = 0; j < 68 * density; j++) {
      const a = 2.39996 * j
      const speed = power * (26 + (64 * ((j * 13) % 31)) / 31)
      const onset = (j % 7) * 0.00084
      const distance = drag - onset
      const fade = 1 - age * (5.2 + (j % 9))
      if (fade <= 0 || distance <= 0) continue
      v.copy(side)
        .multiplyScalar(Math.cos(a) * speed)
        .addScaledVector(up, Math.sin(a) * speed)
        .addScaledVector(axis, hit.speed * (((j * 37) % 29) / 29 - 0.05))
      spark.copy(start).addScaledVector(v, distance)
      tail.copy(spark).addScaledVector(v, -Math.min(distance, 0.00037 + (0.00082 * (j % 5)) / 4) * fade)
      line(spark, tail, (0.0013 + 0.00068 * (j % 5)) * fade, j % 3 ? 0xff8635 : 0xffe6b2, 1 + 1.78 * fade)
    }
  }
}
