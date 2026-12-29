import { relative, type Flight } from './flight'
import { mapAxes } from './handling'
import type { Controls, Mission } from './mission'
import { point, type Point } from './navigation'
import { pilotReach, type FallingCrew } from './rescue'

export type Cable = {
  hook: FallingCrew
  origin: Point
  state: 'free' | 'held' | 'clipped'
  clippedAt?: number
  releaseSide?: number
}

export const clearOfLine = 7
export const clipLimits = { distance: 1.44, speed: 2 }
export function rigRescue(s: Flight, m: Mission, origin = point(s.x - 6, s.h - 2, s.z + 12)) {
  m.cable = {
    state: 'free', origin,
    hook: { ...origin, v: 0, vx: 0, vz: 0 },
  }
  m.pod = { ...origin, x: origin.x + 13, vx: 0, v: 0, vz: 0, drogue: true }
}

export const pickup = (m: Mission) => m.cable?.state === 'free' ? m.cable.hook : m.pod!

export function withinReach(s: Flight) {
  const r = relative(s, pickup(s.mission!))
  return r.distance <= pilotReach(s) && r.speed <= 8
}

// Neither the hook nor the seat pulls on the rescuer. The loop shuts
// only after the glove carries the hook within reach at matching speed.
export function cableStep(s: Flight, m: Mission, i: Controls) {
  const rig = m.cable!, seat = m.pod!
  const t = m.elapsed
  const swing = Math.sin(t * 0.86)
  rig.hook.x = rig.origin.x + swing * 0.8
  rig.hook.vx = 0.688 * Math.cos(t * 0.86)
  seat.x = rig.origin.x + 13 + swing * 0.42
  seat.vx = 0.3612 * Math.cos(t * 0.86)
  const l = s.lesson
  if (l?.confirmed !== undefined) return false
  const goal = pickup(m)
  const d = mapAxes(m, goal.x - s.x, goal.z - s.z)
  const away = ((i.x || i.z) && i.x * d.x + i.z * d.z <= 0) || (i.lift ?? 0) * (goal.h - s.h) < 0
  if (rig.state === 'free') {
    if (!away && withinReach(s)) rig.state = 'held'
    return false
  }
  if (rig.state === 'held') {
    const r = relative(s, seat)
    if (l?.skill === 'clip' && !away && r.distance <= clipLimits.distance && r.speed <= clipLimits.speed) {
      rig.state = 'clipped'
      rig.clippedAt = s.ticks
      rig.releaseSide = d.x >= 0 ? -1 : 1
      m.cues.push('catch')
    }
    return false
  }
  // Clear the vertical cable horizontally. A change of altitude alone
  // never counts as moving away, even after a long delay.
  if (l?.skill !== 'clear' || Math.abs(d.x) < clearOfLine || i.x * d.x >= 0) return false
  m.rescued++
  s.events.push({ kind: 'say', line: 'Pilot secured' })
  m.pod = undefined
  m.cable = undefined
  return true
}
