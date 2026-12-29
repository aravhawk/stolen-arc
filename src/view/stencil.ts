import * as T from 'three'
import { title } from '../content/game'

// Clipped naval paint stencils in a 10 by 16 unit cell. Leave narrow
// ties across counters so the same cutters work on decks and fin skins.
const numerals = [
  'M4.7 1.45H3.4L1.45 3.4V12.6L3.4 14.55H4.7 M5.3 14.55H6.6L8.55 12.6V3.4L6.6 1.45H5.3',
  'M1.5 4.5 5.4 1.45H6V14.55 M2 14.55H9.5',
  'M1.45 4.8V3.3L3.3 1.45H6.7L8.55 3.3V5.9L1.45 12.7V14.55H10',
  'M0.5 1.45H6.7L8.55 3.3V6L6.55 8H3 M6.55 8L8.55 10V12.7L6.7 14.55H0.5',
  'M7.55 16V1.45H6.85L1.45 9.3V10H5.45 M7 10H10.5',
  'M9.6 1.45H1.45V7.25H6.7L8.55 9.1V12.7L6.7 14.55H0.5',
  'M9 1.45H4.5L1.45 4.5V12.6L3.4 14.55H4.8 M5.4 14.55H6.6L8.55 12.6V9.15L6.6 7.2H3.5',
  'M1.45 4V1.45H8.55V3.2L2.9 15.55',
] as const
const marks: Record<string, string> = {
  A: 'M1.45 16V5L4.5 1.45H5.5L8.55 5V16 M1.45 9.75H8.55',
  C: 'M8.55 5V3.5L6.5 1.45H3.5L1.45 3.5V12.5L3.5 14.55H6.5L8.55 12.5V11',
  D: 'M4.68 14.55H1.45V1.45H4.68 M5.45 1.45H6L8.55 4V12L6 14.55H5.45',
  E: 'M10 1.45H1.45V14.55H10 M2 7.92H8',
  G: 'M8.55 5V3.3L6.7 1.45H3.3L1.45 3.3V12.7L3.3 14.55H8.55V8H5',
  H: 'M1.45 0V16 M8.55 0V16 M2 8H8',
  I: 'M1 1.45H9 M5 2V14 M1 14.55H9',
  K: 'M1.45 0V16 M9.13 .61L1.45 9.25 M4.69 5.73L9.13 15.36',
  L: 'M1.45 0V14.55H10',
  N: 'M1.45 16V1.45H1.7L8.3 14.55H8.55V0',
  O: numerals[0],
  P: 'M1.45 16V1.45H4.71 M5.45 1.45H6.6L8.55 3.4V6.5L6.6 8.45H5.45 M4.71 8.45H1.45',
  R: 'M1.45 16V1.45H4.63 M5.41 1.45H6.6L8.55 3.4V6.1L6.6 8.05H1.45 M4.48 8.05L8.91 15.4',
  S: 'M8.55 4.9V3.43L6.57 1.45H3.43L1.45 3.43V5.65L8.55 10.3V12.6L6.6 14.55H3.4L1.45 12.6V11.1',
  T: 'M0 1.45H10 M5 2V16',
  U: 'M1.45 0V12.7L3.3 14.55H6.7L8.55 12.7V0',
  '-': 'M0 8H10',
  '<': 'M8.6 2L1.6 8L8.6 14 M8.4 5V11 M5.5 6.5V9.5',
  '>': 'M0 8H9 M3 2L9 8L3 14',
}

// On the armor, the ties in each letter have the same width as
// those cut into the deck numerals. This atlas does not depend on fonts.
export function suitMarks(c: CanvasRenderingContext2D) {
  c.strokeStyle = c.fillStyle = 'white'
  const initials = title.toUpperCase().split(/\s+/).map(word => word[0]).join('')
  const stamp = [...initials].every(ch => marks[ch]) ? initials : 'AC'
  for (const [i, line] of [
    '07',
    'LOCK 01',
    'DANGER <',
    'RESCUE',
    stamp + '-07',
    'DANGER >',
    'LOCK 02',
    stamp + '-12',
  ].entries()) {
    const y = i * 128
    if (!i) {
      c.save()
      c.translate(256, 64)
      c.scale(2.28, 1)
      stencil(c, 7, 0, 0, 98)
      c.restore()
      continue
    }
    c.save()
    c.translate(12, y + 12)
    c.scale(488 / (line.length * 13 - 3), 104 / 16)
    c.lineWidth = 2.9
    for (const letter of line) {
      if (letter !== ' ') c.stroke(new Path2D(marks[letter] ?? numerals[Number(letter)]))
      c.translate(13, 0)
    }
    c.restore()
  }
}
export function stencil(c: CanvasRenderingContext2D, number: number, x: number, y: number, height: number) {
  c.save()
  c.translate(x, y)
  c.scale(height / 16, height / 16)
  c.lineWidth = 2.9
  c.translate(-11.5, -8)
  for (const digit of [Math.floor(number / 10), number % 10]) {
    c.stroke(new Path2D(numerals[digit]))
    c.translate(13, 0)
  }
  c.restore()
}

// Rasterize the one-time stencil and light maps before the texture upload.
// A GPU-backed canvas can stall the first WebGL draw while the browser
// prepares a second set of pipelines for gradients, strokes and shadows.
export function maskSurface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d', { willReadFrequently: true })!
}

export function finAtlas() {
  // Six airframes per flight. Each instance samples its own cell.
  const c = maskSurface(512, 256)
  c.strokeStyle = '#fff'
  for (let i = 0; i < 12; i++) {
    const number = (i < 6 ? 41 : 51) + (i % 6)
    stencil(c, number, (i % 4) * 128 + 64, Math.floor(i / 4) * 64 + 32, 57)
  }
  const texture = new T.CanvasTexture(c.canvas)
  texture.anisotropy = 4
  return texture
}
