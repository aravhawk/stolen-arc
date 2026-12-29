import { maskSurface } from './stencil'
import * as T from 'three'
import { sequence } from '../sim/campaign'

// Three different channels, each rooted at its point of contact with
// the sea. Local strikes have a separate three-dimensional channel.
export function forkAtlas() {
  const random = sequence(93)
  const ctx = maskSurface(1536, 1024)
  ctx.shadowColor = '#b5daff93'
  ctx.strokeStyle = '#fff'
  ctx.lineJoin = ctx.lineCap = 'round'
  function fork(x: number, y: number, length: number, dx: number, width: number) {
    const branches = []
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let j = 0; j < length; j++) {
      dx = dx * 0.927 + random() * 2.43 - 1.215
      x += dx + random() * 16 - 8
      y -= 2.3 + random() * 5.6
      ctx.lineTo(x, y)
      if (width > 0.72 && random() < 0.052) branches.push([x, y])
    }
    ctx.lineWidth = width
    ctx.shadowBlur = 9
    ctx.stroke()
    ctx.shadowBlur = 1
    ctx.stroke()
    for (const [bx, by] of branches)
      fork(bx, by, length * (0.16 + random() * 0.19), random() * 18 - 9, width * 0.415)
  }
  for (let i = 0; i < 3; i++) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(i * 512 + 4, 0, 504, 1024)
    ctx.clip()
    fork(i * 512 + 256, 1023, 215, 0, 2.55)
    ctx.restore()
  }
  return new T.CanvasTexture(ctx.canvas)
}

// The point of contact stays fixed through the leader and both strokes.
// XYZ give its lateral position, atlas slot and range along the ship axis.
export function distantStrike(time: number, theatre: number, cell: T.Vector4) {
  const interval = theatre === 3 ? 3.8 : 7.9
  const beat = (time + 1.9) / interval
  const i = Math.floor(beat)
  const t = (beat - i) * interval
  const flash = Math.exp(-t * 8) + Math.exp(-Math.abs(t - 0.217) * 26) * 0.72
  const x = -2390 * Math.cos((i - 1) * 2.61) + 720 * Math.sin((i - 1) * 0.976)
  const z = -4120 + 940 * Math.sin((i - 1) * 1.66)
  return cell.set(x, i % 3, z, flash)
}
