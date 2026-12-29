import { salvoSpeed, type Round, type Target } from '../sim/encounter'
import { delta, norm } from '../sim/navigation'
import { clamp } from '../sim/flight'
import { amber, rule, type Instruments } from './instruments'
import { pipper } from './closure'
import type { markerLayout } from './markers'

type Point = { x: number; y: number }
// The two chevrons show actual fly-out. They converge as the remaining
// leg shrinks and open out if a hard turn carries the missile away.
export function flightFraction(round: Round, contact: Target) {
  const distance = norm(delta(round, contact))
  return distance / Math.max(0.001, distance + round.age * salvoSpeed)
}
export function onCourse(
  hud: Instruments,
  { x, y }: Point,
  r: number,
  left: number,
  center?: Point,
  focus?: Aim,
) {
  const c = hud.c
  const offset = r + (focus ? 6 : 0) + left * Math.min(13, 4 + r * 0.165)
  const h = Math.min(7.5, 3.4 + r * 0.129)
  c.beginPath()
  for (const side of [-1, 1]) {
    const u = x + side * offset
    // Leave the exact aim point readable as a contact crosses the nose.
    if (
      [center, focus?.lead].some(
        (p) => p && Math.abs(p.x - u - side * h * 0.3) < 9 && Math.abs(p.y - y) < 7 + h,
      )
    )
      continue
    c.moveTo(u + side * h * 0.61, y - h)
    c.lineTo(u, y)
    c.lineTo(u + side * h * 0.61, y + h)
  }
  c.strokeStyle = 'rgba(3,10,17,.78)'
  c.lineWidth = 3.4
  c.stroke()
  c.strokeStyle = amber
  c.lineWidth = 1.57
  c.stroke()
  return offset + h * 0.61
}

// Four canted jaws identify the gun target among square missile
// brackets. Leave the exact axis and lead visible through a crossing.
export function trackingGate(
  hud: Instruments,
  x: number,
  y: number,
  r: number,
  color: string,
  width = 1.45,
  center?: Point,
  lead?: Point,
) {
  const { c } = hud
  const cut = Math.min(9, r * 0.51)
  const gap = Math.max(6, r - cut - 5)
  let clipped = false
  for (const p of [center, lead]) {
    if (!p) continue
    const u = Math.abs(p.x - x),
      v = Math.abs(p.y - y)
    const gapRadius = p === lead ? 8 : 6
    if (
      Math.min(u, v) < gap - gapRadius ||
      Math.max(u, v) > r + gapRadius ||
      u + v < 2 * r - cut - 2 * gapRadius
    )
      continue
    if (!clipped) c.save()
    clipped = true
    c.beginPath()
    c.rect(x - r - 6, y - r - 6, 2 * r + 12, 2 * r + 12)
    c.moveTo(p.x + gapRadius, p.y)
    c.arc(p.x, p.y, gapRadius, 0, Math.PI * 2)
    c.clip('evenodd')
  }
  c.beginPath()
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      c.moveTo(x + i * gap, y + j * r)
      c.lineTo(x + i * (r - cut), y + j * r)
      c.lineTo(x + i * r, y + j * (r - cut))
      c.lineTo(x + i * r, y + j * gap)
    }
  c.strokeStyle = 'rgba(3,10,17,.62)'
  c.lineWidth = width + 1.85
  c.stroke()
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
  if (clipped) c.restore()
}
export type Aim = Point & {
  locked: boolean
  radius: number
  color: string
  label: string
  health?: number
  lead?: Point
}
export type Keepout = Point & { w: number; h: number }

// Lay out the sight before any labels, even though the exact aiming
// marks draw last. Include the side ticks and the line to the lead dot.
export function reserveSight(blocked: Keepout[], center?: Point, track?: Aim) {
  if (center) blocked.push({ ...center, w: 26, h: 12 })
  if (!track) return
  const { x, y, radius, lead } = track
  blocked.push({ x, y, w: radius, h: radius })
  if (lead)
    blocked.push({
      x: (x + lead.x) / 2,
      y: (y + lead.y) / 2,
      w: Math.abs(lead.x - x) / 2 + 7,
      h: Math.abs(lead.y - y) / 2 + 7,
    })
}

// Fit the identifier on a short elbow clear of the line of fire. The
// preferred shoulder stays the same even as the aircraft crosses centre.
export function identify(
  track: Aim,
  w: number,
  h: number,
  blocked: Keepout[],
  markers: ReturnType<typeof markerLayout>,
  size = 12,
) {
  const { x, y, radius: r } = track
  // Plex Mono advances by 0.6 em. Compact visors increase the minimum
  // type size and move both gauges away from the thumb controls.
  const length = track.label.length * size * 0.6
  const half = length / 2
  const rows = track.health === undefined ? 8 : 12
  for (const up of [-1, 1, -2, 2]) {
    for (const side of [1, -1]) {
      const a = x + side * (r + 31)
      const b = y + Math.sign(up) * (r + 14) + (Math.abs(up) - 1) * Math.sign(up) * 26
      const cx = a + side * half
      if (b < 131 || b > h - 135 || Math.min(cx, w - cx) < half + 74) continue
      if (Math.min(cx, w - cx) < half + 174 && Math.abs(markers.gaugeY - b) < 127) continue
      if (markers.covered(cx, b, half + 7, rows + 5)) continue
      if (blocked.some((o) => Math.abs(o.x - cx) < o.w + half + 5 && Math.abs(o.y - b) < o.h + rows + 4))
        continue
      return { a, b, side, length }
    }
  }
}

// Draw the unobstructed boresight while no weapon is tracking. As the
// predicted strike point reaches the sight, the outer arms give way to
// the tracking gate. Keep an exact dot on the aircraft axis.
export function gunsight(
  hud: Instruments,
  center: Point | undefined,
  track: Aim | undefined,
  w: number,
  h: number,
  blocked: Keepout[],
  markers: ReturnType<typeof markerLayout>,
) {
  const { line, c, text } = hud
  if (track)
    trackingGate(
      hud,
      track.x,
      track.y,
      track.radius,
      track.color,
      track.locked ? 1.9 : 1.45,
      center,
      track.lead,
    )
  let open = 1
  if (center) {
    if (track) {
      const gap = Math.max(Math.abs(track.x - center.x), Math.abs(track.y - center.y)) - track.radius
      const lead = track.lead ? Math.hypot(track.lead.x - center.x, track.lead.y - center.y) - 6 : Infinity
      open = clamp((Math.min(gap, lead) - 8) / 20, 0, 1)
    }
    pipper(hud, center.x, center.y, open)
  }
  if (!track) return
  const { x, y, radius: r, lead, color, health } = track
  if (lead) {
    const dx = lead.x - x,
      dy = lead.y - y,
      d = Math.hypot(dx, dy)
    if (d > 6) {
      const k = 6 / d
      if (d > 15) {
        const long = d > 40
        if (long) c.setLineDash([6, 4])
        line(x + dx * k, y + dy * k, lead.x - dx * k, lead.y - dy * k, 'rgba(7,14,20,.58)', 2.2)
        line(x + dx * k, y + dy * k, lead.x - dx * k, lead.y - dy * k, '#ffcc8e', 1)
        if (long) c.setLineDash([])
      }
      c.beginPath()
      c.arc(lead.x, lead.y, 4.6, 0, Math.PI * 2)
      c.strokeStyle = 'rgba(3,10,17,.78)'
      c.lineWidth = 3
      c.stroke()
      c.strokeStyle = amber
      c.lineWidth = 1.55
      c.stroke()
    }
  }
  const at = identify(track, w, h, blocked, markers, hud.fontSize(12))
  if (!at) return
  const { a, b, side, length } = at
  blocked.push({ x: a + side * length * 0.5, y: b + 3, w: length * 0.5 + 9, h: 14 })
  const sign = Math.sign(b - y)
  const elbow = a - side * 17
  line(x + side * (r + 3.5), y + sign * (r + 0.5), elbow, b, color, 1)
  line(elbow, b, a - side * 6, b, color, 1.25)
  text(track.label, a, b, 12, color, side > 0 ? 'left' : 'right')
  if (health !== undefined) {
    line(a, b + 11, a + side * length, b + 11, rule, 2)
    line(a, b + 11, a + side * length * health, b + 11, color, 2)
  }
}
