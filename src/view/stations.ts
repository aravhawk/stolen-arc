import { rejectionReason } from '../readout'
import { AUX_LIMIT, STEP, reel, names, powered, assemblyTime, type Flight, type Piece } from '../sim/flight'
import { white, metal, amber, red, mint, type Instruments } from './instruments'

// Locations follow the pilot as seen from astern. Port and starboard
// actuators have independent feeds even in the reverse capture order.
function plate(outline: string, top: number, bottom: number) {
  return { outline, bottom, height: bottom - top, path: undefined as Path2D | undefined }
}
const shell = [
  plate('M-39 -19H-24L-13 -8L-18 -3Z', -19, -3),
  plate('M39 -19H24L13 -8L18 -3Z', -19, -3),
  plate('M-18 -19H-12L0 -8L12 -19H18L0 -1Z', -19, -1),
  plate('M-13 -4L0 4L13 -4V3L0 12L-13 3Z', -4, 12),
  plate('M-7 -19H7L0 -12Z', -19, -12),
  plate('M-20 1L-2 17L-2 23L-16 11Z', 1, 23),
  plate('M20 1L2 17L2 23L16 11Z', 1, 23),
]

// The map fills as a probe reels in. Neither contact nor a partial
// stroke is sufficient to register the unit as available.
export function stations(hud: Instruments, s: Flight, x: number, focus?: number) {
  const { c, text, label } = hud
  let fitted = 0
  let latest = s.ticks - 1.3 / STEP,
    notice: Piece | undefined
  c.save()
  c.translate(x + 39, 49)
  c.lineJoin = 'miter'
  for (const part of s.parts) {
    const { id, coupling } = part
    const cell = shell[id]
    const path = (cell.path ??= new Path2D(cell.outline))
    const fill = part.locked ? reel(part, s.ticks) : 0
    const lost = !part.locked && part.h <= 0
    const active = id === focus || part.locked
    const warning = lost || part.cooldown > 0
    const seated = fill >= 1
    if (seated) fitted++
    const since = seated && id !== 4 && coupling ? coupling.at + coupling.duration / STEP : part.rejection?.at
    if (since !== undefined && since >= latest) {
      latest = since
      notice = part
    }
    const color = warning ? red : seated ? mint : active ? amber : metal
    c.strokeStyle = 'rgba(1,12,20,.77)'
    c.lineWidth = 3
    c.stroke(path)
    c.fillStyle = warning ? 'rgba(194,50,19,.46)' : active ? 'rgba(234,136,39,.4)' : 'rgba(4,15,20,.5)'
    c.fill(path, 'evenodd')
    c.strokeStyle = color
    c.lineWidth = seated ? 1 : active || warning ? 1.65 : 1.15
    c.stroke(path)
    if (fill) {
      if (!seated) {
        c.save()
        c.beginPath()
        c.rect(-40, cell.bottom - fill * cell.height, 80, cell.height)
        c.clip()
      }
      c.fillStyle = color
      c.fill(path, 'evenodd')
      if (!seated) c.restore()
    }
  }
  c.restore()
  if (s.mission) {
    const time = assemblyTime(s)
    text(
      time === undefined ? 'FINAL LOCK' : 'ASSEMBLED',
      x + 98,
      40,
      15,
      time === undefined ? amber : mint,
      'left',
    )
    text((time ?? s.ticks * STEP).toFixed(2) + ' s', x + 98, 63, 14, white, 'left')
    return
  }
  if (notice?.rejection && !s.hot) {
    label(names[notice.id] + ' deflected', x + 98, 40, 15, red, 'left')
    text(rejectionReason(notice.rejection), x + 98, 63, 13, white, 'left')
    return
  }
  text(fitted + ' SEATED', x + 98, 40, 16, white, 'left')
  if (notice && !s.hot) label(names[notice.id] + ' locked', x + 98, 63, 15, mint, 'left')
  else {
    const state = s.hot
      ? 'THERMAL CUTOUT'
      : powered(s, 3)
        ? 'CORE ONLINE'
        : 'AUX  ' + Math.round(100 * (1 - s.heat / AUX_LIMIT)) + '%'
    text(state, x + 98, 63, 13, s.hot ? red : metal, 'left')
  }
}
