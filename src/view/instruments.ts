import { clamp } from '../sim/flight'
import type { Point } from '../sim/navigation'
import { combatNotice, postureAdvice } from './readouts'

export const white = '#faf9f1',
  metal = '#c0cdd0',
  phosphor = '#a1f2ff',
  mint = '#9bedd5',
  amber = '#ffae55',
  red = '#ff704a'
export const rule = 'rgba(228,240,239,.4)'
export const mono = '"IBM Plex Mono",monospace',
  display = '"Archivo Variable",sans-serif'
export type Project = (x: number, y: number, z: number) => { x: number; y: number; behind: boolean }

export function instruments(canvas: HTMLCanvasElement, project: Project) {
  // Keep these short vector paths on the native 2D rasterizer. The
  // moving seal and weapon sights otherwise trigger first-use Vulkan
  // pipelines in flight. The world and the final composite stay on GPU.
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  let fingers = false
  const controls: { x: number; y: number; w: number; h: number }[] = []
  let scale = 1,
    minimum = 0,
    dx = 0,
    dy = 0
  const { PI } = Math
  const shadow = 'rgba(1,9,18,.61)'
  function begin(ox: number, oy: number, areas?: readonly DOMRect[], target?: DOMRect, caption?: DOMRect) {
    fingers = !!areas
    const pixels = Math.min(devicePixelRatio, 2, 2560 / innerWidth)
    const width = Math.round(innerWidth * pixels),
      height = Math.round(innerHeight * pixels)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    scale =
      innerWidth <= innerHeight * 1.1
        ? clamp(Math.min(innerWidth / 706, innerHeight / 944), 0.45, 1.25)
        : Math.min(1.8, Math.max(0.55, Math.min(innerHeight / 720, innerWidth / 1110)))
    // Keep small legends legible on compact displays. The upper
    // bound preserves the spacing of adjacent scales and key marks.
    minimum = Math.min(fingers ? 16 : 14, 9 / scale)
    const hands = areas?.length ?? 0
    const count = hands + Number(!!target) + Number(!!caption)
    for (let i = 0; i < count; i++) {
      const rect = i < hands ? areas![i] : i === hands && target ? target : caption!
      const box = (controls[i] ??= { x: 0, y: 0, w: 0, h: 0 })
      box.w = rect.width / (2 * scale)
      box.h = rect.height / (2 * scale)
      box.x = rect.x / scale + box.w - ox
      box.y = rect.y / scale + box.h - oy
    }
    controls.length = count
    const w = innerWidth / scale,
      h = innerHeight / scale
    dx = ox
    dy = oy
    c.setTransform(pixels * scale, 0, 0, pixels * scale, 0, 0)
    c.clearRect(0, 0, w, h)
    c.translate(dx, dy)
    c.textBaseline = 'middle'
    c.lineCap = 'butt'
    c.lineJoin = 'round'
    c.shadowColor = 'rgba(0,8,15,.85)'
    c.shadowOffsetY = 0.8 * pixels * scale
    return { w, h, cx: w / 2, cy: h / 2 }
  }
  function center(w: number, h: number) {
    return { x: w * 0.5 - dx, y: h * 0.5 - dy }
  }
  function map(p: Point) {
    const a = project(p.x, p.h, -p.z)
    return { x: a.x / scale - dx, y: a.y / scale - dy, behind: a.behind }
  }
  function fontSize(size: number) {
    return Math.max(size, minimum)
  }
  function text(
    str: string,
    x: number,
    y: number,
    size = 13,
    color = white,
    align: CanvasTextAlign = 'center',
    face = mono,
    weight = 500,
  ) {
    size = fontSize(size)
    c.font = weight + ' ' + size + 'px ' + face
    c.fillStyle = color
    c.textAlign = align
    // A narrow dark edge preserves the letterform on sunlit cloud or
    // a lightning flash, without putting a field behind the instruments.
    c.strokeStyle = shadow
    c.lineWidth = size <= 15 ? 1.95 : 2.25
    c.strokeText(str, x, y)
    c.fillText(str, x, y)
  }
  function label(
    str: string,
    x: number,
    y: number,
    size = 17,
    color = white,
    align: CanvasTextAlign = 'center',
  ) {
    text(str, x, y, size, color, align, display, 635)
  }
  function line(x: number, y: number, x2: number, y2: number, color = rule, width = 1) {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x2, y2)
    c.stroke()
  }
  function arc(x: number, y: number, r: number, color = white, width = 1, a = 0, b = 2 * PI) {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.arc(x, y, r, a, b)
    c.stroke()
  }
  function dot(x: number, y: number, r = 2, color = white) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, 2 * PI)
    c.fill()
  }
  function caret(x: number, y: number, angle: number, color = white, size = 10) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(size * 0.52, 0)
    c.lineTo(-size * 0.72, size * 0.59)
    c.lineTo(-size * 0.37, 0)
    c.lineTo(-size * 0.72, -size * 0.59)
    c.closePath()
    c.strokeStyle = shadow
    c.lineWidth = 1.6
    c.stroke()
    c.fill()
    c.restore()
  }
  function corners(x: number, y: number, r: number, color: string, width = 1.4) {
    const stub = Math.min(9, r * 0.59)
    c.beginPath()
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const u = x + sx * r,
          v = y + sy * r
        c.moveTo(u - sx * stub, v)
        c.lineTo(u, v)
        c.lineTo(u, v - sy * stub)
      }
    c.strokeStyle = shadow
    c.lineWidth = width + 1.9
    c.stroke()
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  function gauge(
    x: number,
    y: number,
    len: number,
    name: string,
    value: string,
    fill: number,
    color: string,
  ) {
    text(name, x, y, 11, metal, 'left')
    text(value, x + len, y, 12, color, 'right')
    line(x, y + 12, x + len, y + 12, rule, 2)
    line(x, y + 12, x + clamp(fill, 0, 1) * len, y + 12, color, 2.5)
  }
  function keymark(key: string, x: number, y: number, half: number, color: string, size = 14) {
    const tall = size === 16
    const dy = tall ? 11 : 10
    const weight = tall ? 2 : 1.65
    for (const side of [-1, 1]) {
      const edge = x + side * half
      line(edge, y - dy - 1, edge, y + dy + 1, color, weight)
      for (const sign of [-1, 1]) line(edge, y + sign * dy, edge - 5 * side, y + sign * dy, color, weight)
    }
    text(key, x, y, size, color)
  }
  function prompt(key: string, verb: string, x: number, y: number, color = white) {
    if (fingers) return label(verb, x, y, 21, color)
    c.font = '635 16px ' + display
    const width = c.measureText(verb).width
    c.font = '500 14px ' + mono
    const keyWidth = 18 + c.measureText(key).width
    const left = x - (keyWidth + 11 + width) * 0.5
    keymark(key, left + 0.5 * keyWidth, y, keyWidth * 0.5, color)
    label(verb, left + keyWidth + 11, y, 16, color, 'left')
  }
  return {
    c,
    controls,
    posture: postureAdvice(),
    notice: combatNotice(),
    get touch() {
      return fingers
    },
    begin,
    center,
    fontSize,
    map,
    text,
    label,
    line,
    arc,
    dot,
    caret,
    corners,
    gauge,
    keymark,
    prompt,
  }
}
export type Instruments = ReturnType<typeof instruments>
