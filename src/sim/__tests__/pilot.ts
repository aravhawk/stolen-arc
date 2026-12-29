import { onBench } from '../../content/training'
import { bridgeZ, deckH, net, type Choice } from '../chapter'
import { bridgeTargets } from '../harbor'
import type { Point } from '../navigation'
// Test operator. All corrections are explicit controls, never state edits.
// The browser qualification drives real key and pointer events separately.
import { activeMission, neutral, type Flight } from '../flight'
import { ignition, lead, solution } from '../guidance'
import { gateHeight, mapAxes } from '../handling'
import { trackTarget } from '../encounter'
import { delta, dot, norm } from '../navigation'
import type { Controls } from '../mission'
import { rescuing } from '../training'
import { pickup } from '../cable'

const axis = (d: number, tolerance = 0.55) => Math.abs(d) < tolerance ? 0 : Math.sign(d)
export function intercept(s: Flight): Controls {
  const input: Controls = { ...neutral }
  const a = solution(s)
  if (!a) return input
  const { r, part } = a
  const tolerance = s.overrides?.shortReach ? 0.36 : s.run.firstJump ? 1.8 : 1.15
  const sink = s.v - part.v
  input.x = axis(r.x - (s.vx - part.vx) * 0.3, tolerance)
  input.z = axis(r.z - (s.vz - part.vz) * 0.3, tolerance)
  if (r.y > 32 && sink < 15) input.pose = 1
  if ((r.y < 18 && sink > 15) || (r.y < -1 && sink > -7)) input.pose = -1
  return input
}
export function recovery(s: Flight): Controls {
  const m = s.mission!
  const i: Controls = { ...neutral }
  const rescue = rescuing(m)
  const p = rescue ? m.pod! : undefined
  const target = mapAxes(m, (p?.x ?? 0) - s.x, (p?.z ?? 0) - s.z)
  const v = mapAxes(m, s.vx - (p?.vx ?? 0), s.vz - (p?.vz ?? 0))
  const brake = (speed: number) => speed / 4.9 + Math.sign(speed) * Math.max(0, Math.abs(speed) - 46) ** 2 / 440
  const x = target.x - brake(v.x), z = target.z - brake(v.z)
  const high = p ? s.h - p.h - (s.v - p.v) / 5 : gateHeight(s) - 180
  const fast = m.fuel > (s.boost ? 0.01 : 0.6)
  const far = Math.hypot(x, z) > 180
  i.x = axis(x, rescue ? 0.5 : 1.1)
  i.z = axis(z, rescue ? 0.5 : 1.1)
  if (p) {
    i.boost = fast && (Math.hypot(x, z) > 38 || Math.abs(high) > 40)
    i.lift = -axis(high, i.boost ? 20 : 0.55)
  } else {
    i.boost = fast && (far || high > 330)
    if (i.boost && !far) i.x = i.z = 0
    if (high > (i.boost ? 230 : 85)) i.lift = -1
    else if (high < -15) i.lift = 1
    else if (Math.hypot(target.x, target.z) < 1.85) i.lift = -1
  }
  return i
}
export function land(s: Flight): Controls {
  const m = s.mission!
  const d = mapAxes(m, -s.x - s.vx / 6, -s.z - s.vz / 6)
  return { ...neutral, x: axis(d.x, 1), z: axis(d.z, 1), burn: s.thrust || ignition(s).available < 4.8 }
}
function align(s: Flight, p: Point, rate = 2.35) {
  const d = delta(s, p), f = s.mission!.axes.forward
  const h = Math.atan2(d.x, d.z) - Math.atan2(f.x, f.z)
  const yaw = Math.atan2(Math.sin(h), Math.cos(h))
  const pitch = Math.atan2(d.h, Math.hypot(d.x, d.z)) - Math.asin(f.h)
  const error = Math.hypot(yaw, pitch)
  const gain = error < 0.003 ? 0 : Math.min(12, rate / error)
  return { yaw: gain * yaw, pitch: gain * pitch, ready: error < 0.018 }
}

export function student(s: Flight, route: Choice = 'recording'): Controls {
  const l = s.lesson
  const m = activeMission(s)
  if (l?.confirmed !== undefined || l?.pause) return neutral
  if (!m) {
    if (l?.skill === 'steer') return { ...neutral, x: s.x + s.vx * 0.3 > -12 ? -1 : 0 }
    if (l?.skill === 'dive') return { ...neutral, pose: 1 }
    if (l?.skill === 'slow') return { ...neutral, pose: -1 }
    return intercept(s)
  }
  const skill = l?.skill
  if (onBench(skill)) return { ...neutral, use: !s.chapter?.used }
  if (skill === 'approachPost' || skill === 'sideBoost')
    return { ...neutral, boost: true, x: skill === 'sideBoost' ? 1 : 0 }
  if (skill === 'thrust' || skill === 'open') return { ...neutral, throttle: 1 }
  if (skill === 'reverse') return { ...neutral, throttle: -1 }
  if (skill === 'cross') return { ...neutral, x: 1 }
  if (skill === 'evade' || skill === 'shoot') {
    const a = s.chapter!.attack!
    if (a.mode === 'warning' || a.mode === 'burst')
      return { ...neutral, x: Math.abs(s.x - a.lane.x) < 14 ? a.lane.x > 0 ? -1 : 1 : 0 }
    const t = m.targets[0]
    const p = t ? lead(s,t,t.velocity) ?? t : a.drone
    const { yaw, pitch, ready } = align(s, p)
    return { ...neutral, yaw, pitch, fire: !!t && ready && !s.hot }
  }
  if (skill === 'net') {
    const a = s.chapter!.attack!
    const desired = a.drone.x + (a.drone.x - net.x) * (a.drone.z - s.z) / Math.max(12, net.z - a.drone.z)
    const x = axis(desired - s.x - s.vx * 0.25, 5)
    const { yaw, pitch, ready } = align(s, a.drone)
    return { ...neutral, yaw, pitch, x, throttle: !x && ready ? 1 : 0 }
  }
  if (skill === 'motor') {
    const t = m.targets.find(t => t.weakPoint === 'motor')
    if (!t) return neutral
    const { yaw, pitch, ready } = align(s, lead(s,t,t.velocity) ?? t)
    return { ...neutral, yaw, pitch, fire: ready && !s.hot }
  }
  if (m.cable) {
    if (skill === 'clear') return { ...neutral, x: m.cable.releaseSide! }
    const goal = pickup(m)
    const { yaw, pitch } = align(s, { ...s, z: s.z + 30 })
    const x = axis(goal.x - s.x - s.vx * 0.14, 0.34)
    const throttle = axis(goal.z - s.z - s.vz * 0.14, 0.38)
    return { ...neutral, yaw, pitch, x, z: throttle, throttle,
      lift: axis(goal.h - s.h + s.v * 0.1, 0.45) }
  }
  if (skill === 'bridge') {
    const c = s.chapter!
    const target = m.targets.find(t => t.weakPoint === route)
    const at = target && c.deadline ? lead(s, target, target.velocity) ?? target : { ...bridgeTargets[route], h: 55 }
    const { yaw, pitch, ready } = align(s, at)
    return { ...neutral, yaw, pitch, throttle: ready && bridgeZ - s.z > 340 ? 1 : 0,
      fire: ready && !!c.deadline && bridgeZ - s.z < 550 && !s.hot }
  }
  if (skill === 'turn' || skill === 'return') {
    const { yaw, pitch, ready } = align(s, deckH)
    if (skill === 'turn') return { ...neutral, yaw, pitch }
    const distance = Math.hypot(s.x, s.z)
    const stop = s.vz * s.vz / 420 + Math.abs(s.vz) * 0.05
    const reverse = distance <= stop + 12 && s.vz < 0
    return { ...neutral, yaw: distance > 90 ? yaw : 0, pitch: distance > 90 ? pitch : 0,
      throttle: reverse || distance < 18 ? -1 : ready || distance < 91 ? 1 : 0 }
  }
  if (m.phase === 'deck') return land(s)
  if (m.phase === 'return' || rescuing(m)) return recovery(s)
  if (skill === 'boost') return { ...neutral, boost: true }
  const t = m.targets[0]
  if (!t) return neutral
  const d = delta(s, lead(s, t, t.velocity) ?? t)
  const f = dot(d, m.axes.forward)
  const yaw = Math.atan2(dot(d, m.axes.right), f)
  const pitch = Math.atan2(dot(d, m.axes.up), f)
  return { ...neutral, yaw: axis(yaw, 0.015) * 0.4, pitch: axis(pitch, 0.015) * 0.4,
    fire: l?.skill !== 'aim' && Math.hypot(yaw, pitch) < 0.045 }
}

// Player inputs for the existing campaign qualification. Choose a contact,
// aim at its visible lead marker, hold Lock and release after a paint.
// The simulation never imports this module.
export function sortieControls(s: Flight): Controls {
  const m = activeMission(s)
  if (!m) return s.mission ? neutral : intercept(s)
  if (m.phase === 'deck') return land(s)
  if (m.phase === 'return') return recovery(s)
  const i: Controls = rescuing(m) ? recovery(s) : { ...neutral }
  i.shield = !!m.flak && m.nextFlak - m.elapsed < 0.24 ||
    m.hazards.some((h) => h.kind === 'lightning' && h.impact > h.age && h.impact - h.age < 0.24) ||
    m.targets.some((t) => t.kind === 'seeker' && norm(delta(s, t)) < 44)
  if (i.shield && m.guard && !m.shield && !m.evasion && !rescuing(m)) i.left = true
  const target = trackTarget(s, m)
  if (!target) return i
  const d = delta(s, lead(s, target, target.velocity) ?? target)
  const heading = Math.atan2(d.x, d.z) - Math.atan2(m.axes.forward.x, m.axes.forward.z)
  const yaw = Math.atan2(Math.sin(heading), Math.cos(heading))
  const pitch = Math.atan2(d.h, Math.hypot(d.x, d.z)) - Math.asin(m.axes.forward.h)
  const error = Math.hypot(yaw, pitch)
  const turn = Math.min(22, 2.3 / (error || 1))
  i.yaw = yaw * turn
  i.pitch = pitch * turn
  i.paint = m.elapsed % 1.4 < 1.06
  i.fire = error < 0.06 && !s.hot
  i.beam = (target.kind === 'core' || target.kind === 'turbine') && m.charge === 100 && error < 0.035
  i.boost = norm(d) > 700 && error < 0.15 && m.fuel > (s.boost ? 0.01 : 0.6)
  return i
}
