import * as T from 'three'
import { roofModel } from '../geometry/rooftop'
import { reflectOnDeck } from './reflection'
import type { DeckSignals } from './signals'
import { skyline } from './skyline'
import { stencil } from './stencil'
import { lights, outline, shipSteel } from './yard'

// This stencil lives in metres. The inset lights, touchdown circle and
// wear remain in the common wet-deck pass, independent of the pad size.
export function paintRoof(c: CanvasRenderingContext2D) {
  c.save()
  const white = '#e6e2cf',
    yellow = '#efac49'
  function rim(inset: number, width: number, color: string) {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    for (const [x, z] of outline(0, 0, 48 - inset * 2, 54 - inset * 2, 4 - inset * 0.586)) c.lineTo(x, z)
    c.closePath()
    c.stroke()
  }
  rim(0.46, 0.22, white)
  rim(1.15, 0.12, white)
  c.setLineDash([2.4, 1.6])
  rim(4.9, 0.31, white)
  c.setLineDash([])
  c.strokeStyle = white
  stencil(c, 2, 0, -16.8, 5.2)
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    c.fillStyle = white
    c.fillRect(4.9, -17.2, 6.9, 0.48)
    for (let i = 0; i < 3; i++) c.fillRect(1.1 + i * 1.65, 14.4, 0.75, 5.55)
    c.fillStyle = yellow
    c.fillRect(13.15, -8.2, 0.22, 16.4)
    for (const end of [-1, 1]) {
      c.save()
      c.scale(1, end)
      c.fillRect(12.45, 7.88, 1.6, 0.37)
      c.fillRect(13.15, 13, 3.95, 0.27)
      c.fillRect(16.83, 10.4, 0.27, 2.8)
      c.translate(21.16, 19.62)
      c.transform(1, -0.68, 0, 1, 0, 0)
      for (let i = 0; i < 11; i++) c.fillRect(-1.08, -i * 1.17, 2.16, 0.49)
      c.restore()
    }
    c.restore()
  }
  c.restore()
}

export function rooftop(parent: T.Group, signals: DeckSignals) {
  const city = skyline(parent, signals)
  const { parts, beacons } = roofModel()
  for (const light of beacons) signals.lens(...light)
  const { platform, lamps, details, structure } = parts
  const steel = shipSteel()
  const frame = new T.Mesh(platform, steel)
  const strips = new T.Mesh(lamps, lights(0xffffff, 0.74))
  const edge = new T.Mesh(details, steel)
  parent.add(frame, strips, edge)
  reflectOnDeck(edge)
  return (time: number, height: number, flash: number, impact = false) => {
    edge.visible = height < 620
    strips.visible = height < 390
    frame.geometry.setDrawRange(0, strips.visible ? Infinity : structure)
    city(time, flash, impact)
  }
}
