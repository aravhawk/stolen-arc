import { soundSpeed } from '../sim/air'
import { indicated } from '../readout'
import { activeMission, clamp, SAFE, type Flight } from '../sim/flight'
import { clearance } from '../sim/navigation'
import { deckSink } from '../sim/guidance'
import { amber, metal, white, phosphor, type Instruments } from './instruments'
const { PI, cos, sin } = Math
const radius = 108
const inset = 144

export function gaugeHeight(w: number, h: number, thumbY = Infinity) {
  // Leave room for both the lower rim and a fingertip in landscape.
  // On short portrait screens keep even the unsealed ±10 divisions
  // clear of the race target above them. Taller phones use the upper quarter.
  if (h > 1.24 * w) return Math.max(384, h * 0.263)
  // A race target sits above the midpoint and never moves the dials.
  if (thumbY < h * 0.5) return h * 0.5
  return Math.min(h * 0.5, Math.max(230, thumbY - 167))
}
// Metres per division. As the deck approaches, subdivide each 5 m
// interval in place instead of jumping to a different tape in one frame.
export function altitudeStep(height: number, deck: boolean) {
  if (!deck) return 10
  const t = clamp((height - 15) / 40, 0, 1)
  return 5 ** (t * t * (3 - 2 * t))
}

// Ramp curvature before magnifying the engraved pitch. The centre stays
// fixed while the unpowered ruler wraps onto the projector. Points, ticks
// and limit cursors all share the same normal, even during the seal.
function pitch(glass: number) {
  return ((11 + 1.5 * glass ** 3) * glass) / radius
}
export function graduation(intervals: number, glass = 1) {
  if (!glass) return { u: 0, v: intervals * 11, angle: 0 }
  const angle = intervals * pitch(glass)
  const r = radius / glass
  return { u: r * (1 - cos(angle)), v: r * sin(angle), angle }
}

type Gauge = {
  side: 1 | -1
  caption: 'SINK' | 'DECK' | 'ALT' | 'AIRSPEED'
  value: number
  step: number
  dp: number
  fraction: number
  color?: string
}
function scale(
  hud: Instruments,
  w: number,
  h: number,
  glass: number,
  { side, caption, value, step, dp, fraction, color = white }: Gauge,
) {
  const x = side > 0 ? inset : w - inset,
    y = gaugeHeight(w, h, hud.controls[0]?.y)
  const floor = caption !== 'SINK'
  const fine = caption === 'DECK' ? clamp((11 / step - 4.6) / 3, 0, 1) : 0
  const grid = caption === 'DECK' ? (fine > 0 ? 1 : 5) : step
  const { c, line, text } = hud
  const align = side === 1 ? 'right' : 'left'
  const bright = glass > 0 ? phosphor : metal
  const index = color === white ? bright : color
  if (glass > 0.001) {
    const r = radius / glass
    c.save()
    c.translate(x - side * r, y)
    c.scale(side, 1)
    c.globalAlpha = glass
    const end = 10 * pitch(glass)
    function rail(size: number, start: number, end: number, ink: string, width: number) {
      c.beginPath()
      c.arc(0, 0, size, start, end)
      c.strokeStyle = 'rgba(2,16,22,.54)'
      c.lineWidth = width + 1.95
      c.stroke()
      c.strokeStyle = ink
      c.lineWidth = width
      c.stroke()
    }
    rail(r, -end, end, 'rgba(141,233,255,.79)', 1.2)
    // The second arc is a fixed range reading. Four equal spans let
    // the eye estimate the value without following the moving numbers.
    const level = end * (1 - 2 * clamp(fraction, 0, 1))
    for (let j = 0; j < 4; j++) {
      const start = end * (j * 0.5 - 1) + 0.014 * glass
      const stop = end * (j * 0.5 - 0.5) - 0.014 * glass
      if (level > start) rail(r + 5, start, Math.min(level, stop), 'rgba(122,215,255,.42)', 2.75)
      if (level < stop) rail(r + 5, Math.max(level, start), stop, index, 3.15)
    }
    c.restore()
  }
  const bounds = 10 * step
  for (let n = Math.ceil((value - bounds) / grid) * grid; n <= value + bounds; n += grid) {
    const d = (value - n) / step
    if ((n < 0 && floor) || Math.abs(d) < 0.84) continue
    const { u, v, angle } = graduation(d, glass)
    const coarse = caption === 'DECK' ? 25 : step * 5
    const major = n % coarse === 0 ? 1 : n % 5 === 0 ? fine : 0
    const a = x - side * u,
      b = y + v
    const dx = side * cos(angle),
      dy = sin(angle)
    const minor = caption === 'DECK' && n % 5 !== 0 ? fine : 1
    c.globalAlpha = (0.72 + 0.28 * major) * minor * clamp((10 - Math.abs(d)) / 1.7, 0, 1)
    const length = 10 + 7 * major
    line(a - 3 * dx, b - 3 * dy, a - length * dx, b - length * dy, major ? bright : metal, 1.1 + 0.8 * major)
    const ty = b - 22 * dy
    if (major && Math.abs(ty - y) >= 40) {
      c.globalAlpha *= major * clamp((Math.abs(ty - y) - 40) / 10, 0, 1)
      text(String(n), a - 22 * dx - 4 * side, ty, 12, bright, align)
    }
  }
  c.globalAlpha = 1
  hud.caret(x - 9 * side, y, side === 1 ? 0 : PI, index, 11)
  const tx = x - 69 * side
  text(caption, tx, y - 27, 12, bright)
  const number = caption === 'SINK' ? indicated(value, SAFE, dp) : value.toFixed(dp)
  text(number, tx, y, number.length > 5 ? 23 : number.length === 5 ? 28 : 30, color)
  text(side > 0 ? 'm' : 'm/s', tx, y + 25, 12, bright)
}

// Both arcs share a source with the reflected image in the visor.
// In particular, switch from airspeed to deck-relative sink on final.
export function tapeValues(s: Flight, speed: number) {
  const phase = activeMission(s)?.phase
  const deck = phase === 'deck',
    combat = phase === 'combat'
  const altitude = deck ? Math.max(0, clearance(s)) : s.h
  const velocity = combat ? speed : deck ? deckSink(s) : s.v
  const metres = altitudeStep(altitude, deck)
  const rate = combat ? 5 : deck ? 1 : 2
  return { deck, combat, altitude, velocity, metres, rate }
}

export function arcs(hud: Instruments, s: Flight, w: number, h: number, opt: number, speed: number) {
  const { deck, combat, altitude, velocity, metres, rate } = tapeValues(s, speed)
  scale(hud, w, h, opt, {
    side: 1,
    caption: deck ? 'DECK' : 'ALT',
    value: altitude,
    step: metres,
    fraction: altitude / (deck ? 250 : s.drop),
    dp: deck || s.h < 100 ? 1 : 0,
  })
  scale(hud, w, h, opt, {
    side: -1,
    caption: combat ? 'AIRSPEED' : 'SINK',
    value: velocity,
    step: rate,
    fraction: velocity / (combat || s.mission?.phase === 'return' ? soundSpeed(s.h) : 100),
    dp: combat ? 0 : 1,
    color: (deck && velocity > SAFE) || (combat && velocity >= soundSpeed(s.h)) ? amber : white,
  })
}

// The pointer above the burn arc also travels up the altitude scale.
// The opposite mark brackets the permitted relative speed at contact.
export function limit(
  hud: Instruments,
  w: number,
  h: number,
  side: 1 | -1,
  intervals: number,
  color: string,
  glass: number,
) {
  if (!Number.isFinite(intervals) || Math.abs(intervals) >= 10) return
  const { c } = hud
  const { u, v, angle } = graduation(intervals, glass)
  c.save()
  c.translate(side === 1 ? inset : w - inset, gaugeHeight(w, h))
  c.scale(side, 1)
  c.translate(-u, v)
  c.rotate(angle)
  c.globalAlpha *= glass * clamp((10 - Math.abs(intervals)) * 0.7, 0, 1)
  c.beginPath()
  c.moveTo(15, -6)
  c.lineTo(8, 0)
  c.lineTo(15, 6)
  c.strokeStyle = 'rgba(3,14,20,.8)'
  c.lineWidth = 4
  c.stroke()
  c.strokeStyle = color
  c.lineWidth = 2
  c.stroke()
  c.restore()
}

// Yaw can accumulate many turns under an asymmetric burn.
export function bearing(degrees: number) {
  return String(((degrees % 360) + 360) % 360).padStart(3, '0')
}

export function compass(hud: Instruments, cx: number, heading: number) {
  const { c, line, text, caret } = hud
  const alpha = c.globalAlpha
  const zero = ((heading * 36) / PI) % 72
  const r = 560
  for (let j = -8; j <= 8; j++) {
    const n = Math.floor(zero) + j
    const angle = ((n - zero) * 18) / r
    const a = sin(angle),
      b = cos(angle)
    const x = cx + a * r,
      y = 56 + (1 - b) * r
    const major = n % 3 === 0
    const length = major ? 11 : 5
    c.globalAlpha = alpha * clamp((141 - Math.abs(x - cx)) / 48, 0, 1)
    line(x, y, x - a * length, y + b * length, major ? phosphor : metal, major ? 1.6 : 1)
    // Relative headings use the carrier bow as the 000 datum.
    if (n % 6 === 0) text(bearing(n * 5), x - a * 31, y + b * 31, 12, phosphor)
  }
  c.globalAlpha = alpha
  caret(cx, 70, -PI / 2, amber, 9)
}
