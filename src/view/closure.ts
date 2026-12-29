import { clamp, CONE } from '../sim/flight'
import { amber, mint, white, type Instruments } from './instruments'

const { PI, sin, cos } = Math
export const sweep = 1.24
export const captureScale = 9,
  burnScale = 36
// The two jaws meet at the fixed index at *zero distance remaining*.
// Compress long ranges, but preserve nearly linear travel through the
// last few metres. A changing sink rate must never move a graduation.
export function opening(metres: number, scale: number) {
  return ((sweep * 2) / PI) * Math.atan(Math.max(0, metres) / scale)
}

export function jaws(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  metres: number,
  color: string,
  captureAngle?: number,
  burnWindow?: number,
) {
  const capture = captureAngle !== undefined
  const scale = capture ? captureScale : burnScale
  const gap = opening(metres, scale)
  const unit = clamp(radius / 66, 0.56, 1.18)
  c.save()
  c.translate(x, y)
  c.lineJoin = 'miter'
  c.lineCap = 'butt'
  const edge = 'rgba(4,12,19,.65)'
  function stroke(ink: string, width: number) {
    c.strokeStyle = edge
    c.lineWidth = width + 1.8
    c.stroke()
    c.strokeStyle = ink
    c.lineWidth = width
    c.stroke()
  }
  function index(ink: string, size: number) {
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(-size, -size)
    c.lineTo(size, -size)
    c.closePath()
    c.fillStyle = ink
    c.strokeStyle = edge
    c.lineWidth = 1.6
    c.stroke()
    c.fill()
  }
  const top = -PI / 2
  c.beginPath()
  c.arc(0, 0, radius, top - sweep, top + sweep)
  for (let i = 0; i < 3; i++) {
    const level = opening((capture ? 3 : 12) * 2 ** i, scale)
    const len = (i === 1 ? 8 : 5) * unit
    for (let side = -1; side <= 1; side += 2) {
      const dx = side * sin(level),
        dy = -cos(level)
      c.moveTo(dx * radius, dy * radius)
      c.lineTo(dx * (radius + len), dy * (radius + len))
    }
  }
  stroke('#c3d1ce', capture ? 1.45 : 1.1)
  if (burnWindow && burnWindow > 0) {
    const stop = opening(burnWindow, burnScale)
    const star = opening(Math.min(5, burnWindow), burnScale)
    for (const side of [-1, 1]) {
      c.save()
      c.scale(side, 1)
      const a = radius + 12
      c.beginPath()
      c.arc(0, 0, a, top + star, top + stop)
      stroke(amber, 3.5)
      c.beginPath()
      c.arc(0, 0, a, top + 0.024, top + Math.max(0.025, star - 0.02))
      stroke(mint, 3.5)
      c.restore()
    }
  }
  for (let side = -1; side <= 1; side += 2) {
    c.save()
    c.scale(side, 1)
    c.beginPath()
    c.arc(0, 0, radius, top + gap, top + sweep)
    c.lineTo((radius + 6 * unit) * sin(sweep), -(radius + 6 * unit) * cos(sweep))
    stroke(color, 2.2 * unit + 0.95)
    c.rotate(gap)
    c.beginPath()
    c.moveTo(1.4, -radius - 7 * unit)
    c.lineTo(1.4, -radius + 6 * unit)
    c.lineTo(6.8 * unit, -radius + 10.8 * unit)
    stroke(color, 2.1 * unit + 0.3)
    c.restore()
  }
  c.save()
  c.translate(0, -radius - 4 * unit)
  index(amber, 5.4 * unit)
  c.restore()
  if (capture) {
    // The lower gate is the actual incidence cone of the eye relative
    // to the pilot's bank. Its pointer stops at the edge while tumbling.
    const arc = 1.27
    c.beginPath()
    c.arc(0, 0, radius, PI / 2 - arc, PI / 2 + arc)
    stroke('#afbfbc', 1)
    c.beginPath()
    c.arc(0, 0, radius, PI / 2 - CONE, PI / 2 + CONE)
    stroke(mint, 2.1)
    c.rotate(-clamp(captureAngle, -arc, arc))
    c.translate(0, radius - 1)
    index(Math.abs(captureAngle) <= CONE ? white : amber, 7.5 * unit)
  }
  c.restore()
}

// The controls use the same optical geometry as the live sight.
export function pipper(hud: Instruments, x: number, y: number, open = 1) {
  const { dot, c } = hud
  dot(x, y, 2.45, 'rgba(3,10,17,.8)')
  dot(x, y, 1.45)
  if (!open) return
  const alpha = c.globalAlpha
  c.globalAlpha *= open
  const radius = 9
  c.beginPath()
  for (const side of [-1, 1]) {
    const a = PI * (side === 1 ? 0.11 : 1.11)
    c.moveTo(x + radius * cos(a), y + radius * sin(a))
    c.arc(x, y, radius, a, a + PI * 0.78)
    c.moveTo(x + side * 14, y)
    c.lineTo(x + side * 24, y)
  }
  c.strokeStyle = 'rgba(3,10,17,.74)'
  c.lineWidth = 3.25
  c.stroke()
  c.strokeStyle = white
  c.lineWidth = 1.4
  c.stroke()
  c.globalAlpha = alpha
}
