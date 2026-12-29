import { clamp, STEP } from './flight'
import type { Controls } from './mission'
import { frame, orient, type Frame } from './navigation'

export const dropPitch = -1.33
export const lookLimit = Math.PI * 0.75
export const reducedLimit = Math.PI * 0.4
export const pitchLimit = 1.38

export function angles(f: Frame) {
  return {
    yaw: Math.atan2(f.forward.x, f.forward.z),
    pitch: Math.asin(clamp(f.forward.h, -1, 1)),
  }
}

// Bound the command itself. The camera never has to keep turning after
// the player stops aiming. Roll affects the airframe only.
export function limitLook(i: Controls, reduced: boolean) {
  const rate = Math.hypot(i.yaw || 0, i.pitch || 0)
  const limit = reduced ? reducedLimit : lookLimit
  if (rate > limit) {
    i.yaw = (i.yaw || 0) * limit / rate
    i.pitch = (i.pitch || 0) * limit / rate
  }
}

export function turn(f: Frame, i: Controls, agility: number) {
  if (!i.yaw && !i.pitch && !i.roll) return
  const { yaw, pitch } = angles(f)
  const roll = Math.atan2(-f.right.h, f.up.h)
  const scale = STEP / Math.max(1, Math.hypot(i.yaw || 0, i.pitch || 0) / lookLimit)
  const next = frame()
  orient(next, yaw + (i.yaw || 0) * scale,
    clamp(pitch + (i.pitch || 0) * scale, -pitchLimit, pitchLimit),
    roll + (i.roll || 0) * STEP * agility)
  Object.assign(f, next)
}
