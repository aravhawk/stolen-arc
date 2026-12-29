import type { Matrix4, PerspectiveCamera } from 'three'
import { clamp, type Body } from '../sim/flight'
import { phosphor, type Instruments } from './instruments'
import type { markerLayout } from './markers'
import type { Keepout } from './sight'

type Motion = Pick<Body, 'vx' | 'v' | 'vz'>
export type Lens = Pick<PerspectiveCamera, 'matrixWorld' | 'projectionMatrix'> & {
  readonly helmet?: boolean
  readonly ship?: Matrix4
}
const degree = Math.PI / 180

// Ground tracks use the rotation of the eye, never its offset behind
// the pilot. A positive sink and a forward velocity are both negative
// in render space. Use the live lens to include camera lag and zoom.
export function inertial(lens: Lens, motion: Motion, h: number) {
  const m = lens.matrixWorld.elements
  const f = h * 0.5 * lens.projectionMatrix.elements[5]
  const up = Math.hypot(m[1], m[5])
  const pitch = Math.atan2(-m[9], up)
  const axis = (i: number) => m[i] * motion.vx - m[i + 1] * motion.v - m[i + 2] * motion.vz
  const z = -axis(8)
  const velocity = z > 0 ? { x: (f * axis(0)) / z, y: (-f * axis(4)) / z } : undefined
  const speed = Math.hypot(motion.vx, motion.v, motion.vz)
  return { f, pitch, speed, cos: up ? m[5] / up : 1, sin: up ? m[1] / up : 0, velocity }
}

type Frame = ReturnType<typeof inertial>
// The two ends of a pitch bar lie on a cone of constant elevation.
// Project the rays on that cone so they bow and foreshorten in a climb.
// Using a rotated flat ruler would drift off the horizon in a hard bank.
export function elevation(frame: Frame, level: number, bearing: number) {
  const { f, pitch, cos, sin } = frame
  const away = Math.cos(level) * Math.cos(bearing)
  const lift = Math.sin(level)
  const depth = Math.cos(pitch) * away + Math.sin(pitch) * lift
  const side = (f * Math.cos(level) * Math.sin(bearing)) / depth
  const down = (f * (Math.sin(pitch) * away - Math.cos(pitch) * lift)) / depth
  return { x: cos * side - sin * down, y: sin * side + cos * down }
}

export function flightBars(
  hud: Instruments,
  frame: Frame,
  w: number,
  h: number,
  blocked: Keepout[],
  markers: ReturnType<typeof markerLayout>,
  tracking = false,
) {
  const { c, text } = hud
  const { f, pitch, cos, sin, velocity } = frame
  const origin = hud.center(w, h)
  function room(x: number, y: number, half: number, rise: number) {
    let gap = Math.min(
      x - half - 178,
      w - 178 - x - half,
      y - rise - 124,
      h - 142 - y - rise,
      markers.margin(x, y, half + 6, rise + 6),
    )
    for (const box of blocked)
      gap = Math.min(gap, Math.max(Math.abs(x - box.x) - half - box.w, Math.abs(y - box.y) - rise - box.h))
    return gap
  }
  function stroke(width: number) {
    c.strokeStyle = 'rgba(3,18,28,.62)'
    c.lineWidth = width + 1.35
    c.stroke()
    c.strokeStyle = phosphor
    c.lineWidth = width
    c.stroke()
  }
  const alpha = c.globalAlpha
  if (velocity) {
    const x = origin.x + velocity.x,
      y = origin.y + velocity.y
    const visible = clamp((room(x, y, 8, 8) - 2) / 10, 0, 1) * clamp((frame.speed - 6) / 12, 0, 1)
    if (visible > 0) {
      c.globalAlpha = alpha * visible
      c.beginPath()
      c.arc(x, y, 6.4, 0, Math.PI * 2)
      // Trim only the wing approaching a gun gate. The track centre must
      // stay on the velocity vector until it coincides with the sight.
      c.moveTo(x, y - 6.4)
      c.lineTo(x, y - 6.4 - clamp(room(x, y - 7, 2, 1) - 3, 0, 7.6))
      for (const sign of [-1, 1]) {
        const wing = clamp(room(x + sign * 14, y + 1, 7, 4) + 10, 0, 14.6)
        c.moveTo(x + 6.4 * sign, y)
        c.lineTo(x + (6.4 + wing * 0.58) * sign, y)
        c.lineTo(x + (6.4 + wing) * sign, y + wing * 0.24)
      }
      stroke(1.9)
      blocked.push({ x, y, w: 22, h: 15 })
    }
  }
  const latitude = clamp((81 - Math.abs(pitch / degree)) / 10, 0, 1)
  const middle = Math.round(pitch / (10 * degree)) * 10
  for (let n = middle - 20; n <= middle + 20; n += 10) {
    // Leave the horizon and velocity vector in the sight during a lock.
    if (tracking && n !== 0) continue
    const level = n * degree
    const d = f * Math.tan(pitch - level)
    const weight = latitude * clamp((161 - Math.abs(d)) / 56, 0, 1)
    if (!weight || Math.abs(n) > 70) continue
    const horizon = n === 0
    const scale = 1 / (f * Math.cos(level))
    for (const sign of [-1, 1]) {
      const point = (x: number) => {
        const p = elevation(frame, level, Math.atan(x * scale) * sign)
        return { x: origin.x + p.x, y: origin.y + p.y }
      }
      const a = point(horizon ? 104 : 136),
        b = point(178),
        mark = point(200)
      const x = (a.x + mark.x) * 0.5,
        y = (a.y + mark.y) * 0.5
      const width = Math.abs(mark.x - a.x) * 0.5 + 13,
        height = Math.abs(mark.y - a.y) * 0.5 + 9
      const strength = weight * clamp((room(x, y, width, height) - 3) / 17, 0, 1)
      if (!strength) continue
      c.globalAlpha = alpha * strength * (horizon ? 1 : 0.9)
      c.beginPath()
      if (n < 0) c.setLineDash([8, 4])
      c.moveTo(a.x, a.y)
      c.lineTo(b.x, b.y)
      stroke(horizon ? 1.85 : 1.4)
      if (n < 0) c.setLineDash([])
      const tick = n < 0 ? -7 : 7
      c.beginPath()
      c.moveTo(b.x, b.y)
      c.lineTo(b.x - tick * sin, b.y + tick * cos)
      stroke(1.4)
      text(horizon ? '00' : String(n), mark.x, mark.y, 13, phosphor)
    }
  }
  c.globalAlpha = alpha
}
