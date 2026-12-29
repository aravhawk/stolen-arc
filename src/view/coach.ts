import type { Prompt } from '../coach'
import { captureLimits, clamp, relative, STEP, type Flight } from '../sim/flight'
import { delta, offset } from '../sim/navigation'
import { amber, mint, white, type Instruments } from './instruments'

// A horizontal plan view, independent of the player's camera pitch. One
// ring is one catch radius at any distance. Compress only the outer range.
export function plan(hud: Instruments, cx: number, cy: number, scale: number, scope: NonNullable<Prompt['scope']>) {
  const { c, arc, line } = hud
  const { x, z, reach } = scope
  const distance = Math.hypot(x, z)
  const radius = distance / reach
  const extent = radius < 1 ? radius : 1 + Math.log(radius) * 0.55
  const travel = Math.min(57, 24 * extent) / (distance || 1)
  const dx = x * travel, dy = -z * travel
  const color = radius <= 1 ? mint : amber
  c.save()
  c.translate(cx, cy)
  c.scale(scale, scale)
  c.fillStyle = '#07141dcc'
  c.beginPath()
  c.arc(0, 0, 69, 0, Math.PI * 2)
  c.fill()
  arc(0, 0, 68, '#cee7eb80', 1)
  for (let j = 0; j < 4; j++) {
    line(0, 68, 0, 61, '#eaf7fcbb', 1.6)
    line(0, 58, 0, 27, '#eaf7fc35', 1)
    c.rotate(Math.PI / 2)
  }
  arc(0, 0, 24, radius <= 1 ? mint : white, 1.8)
  c.fillStyle = white
  c.beginPath()
  c.moveTo(0, -7)
  c.lineTo(6, 6)
  c.lineTo(0, 3)
  c.lineTo(-6, 6)
  c.closePath()
  c.fill()
  if (distance > reach) line(0, 0, dx, dy, '#ffbf6477', 1.2)
  c.fillStyle = color
  c.beginPath()
  c.arc(dx, dy, 5.3, 0, Math.PI * 2)
  c.fill()
  if (radius > 1) arc(dx, dy, 8.6, color, 1.2)
  c.restore()
}

export function guidanceDisplay(hud: Instruments, s: Flight, prompt: Prompt, w: number, h: number) {
  const { c, map, line } = hud
  const narrow = w < h
  const scale = narrow ? 1.66 : 1
  const inset = scale * 27
  const cx = narrow ? w * 0.5 : w - 130, cy = narrow ? h * 0.342 : 125
  if (prompt.scope) {
    const { x, z, reach } = prompt.scope
    const deck = s.mission?.phase === 'deck'
    plan(hud, cx, cy, scale, deck ? { x: -x, z: -z, reach } : prompt.scope)
    const skill = s.lesson?.skill
    if (deck && s.chapter && (skill === 'burn' || skill === 'land' || skill === 'drift')) {
      const speed = Math.hypot(s.vx, s.vz)
      const descent = Math.max(0, s.v)
      const base = cy + 91 * scale
      for (const [i, value] of [speed, descent].entries()) {
        if (i && skill === 'drift') break
        const ink = value <= 6 ? mint : amber
        const y = base + 25 * scale * i
        line(cx - 78 * scale, y, cx + 78 * scale, y, '#061622c9', 24 * scale)
        hud.label(i === 0 ? 'Drift' : 'Descent', cx - 70 * scale, y, 13 * scale, white, 'left')
        hud.text(value.toFixed(1) + ' m/s', cx + 70 * scale, y, 13 * scale, ink, 'right')
      }
    }
  }
  if (prompt.drift) {
    const d = prompt.drift
    const v = Math.hypot(d.x, d.z)
    if (v > 0.6) {
      const len = Math.min(v * 3.5, 55)
      const ink = v <= 6 ? mint : '#ff825a'
      c.save()
      c.translate(cx, cy)
      c.scale(scale, scale)
      c.rotate(Math.atan2(-d.z, d.x))
      line(0, 0, len, 0, ink, 2)
      line(len - 5, -4, len, 0, ink, 2)
      line(len - 5, 4, len, 0, ink, 2)
      c.restore()
    }
  }
  if (!prompt.target) return
  const at = map(delta(s, prompt.target))
  const color = prompt.sight?.aligned ? mint : amber
  const lesson = s.lesson?.skill
  if (!s.mission && lesson === 'steer' && !at.behind) {
    const origin = map({ x: 0, h: 0, z: 0 })
    const dx = at.x - origin.x
    const dy = at.y - origin.y
    // A path that terminates at the loose part. Only the indication
    // moves. The inputs, camera and trajectory are entirely independent.
    for(let i=0;i<10;i++) {
      const u = (i + s.ticks * STEP * 3 % 1) / 10
      if (Math.hypot(dx,dy) * (1-u) < 20 * scale) continue
      const x = origin.x + dx * u, y = origin.y + dy * u
      hud.dot(x, y, 3.3 * scale, '#0009')
      hud.dot(x, y, 1.9 * scale, amber)
    }
  }
  if (!s.mission && (lesson === 'slow' || lesson === 'catch')) {
    const part = s.parts.find(p => p === prompt.target)
    if (part) {
      const r = relative(s, part)
      if (lesson === 'slow' || Math.abs(r.y) < 24) {
        const value = Math.min(34, r.speed)
        const good = value <= captureLimits.relativeSpeed
        const x = cx - scale * 69, y = cy + scale * (lesson === 'slow' ? 0 : 91)
        line(x, y, x + 138*scale, y, '#031421df', 18 * scale)
        line(x + 4*scale, y, x + 134*scale, y, '#c77c49', 6 * scale)
        line(x + 4*scale, y, x + 69*scale, y, good ? mint : '#639384', 9 * scale)
        const needle = x + (4 + 130 * value / 34) * scale
        line(needle, y - 11*scale, needle, y + 11*scale, white, 3 * scale)
      }
    }
  }
  if (!at.behind && at.x >= inset && at.x <= w - inset && at.y >= inset && at.y <= h - inset) {
    const size = (prompt.sight ? 18 : 15) * scale
    // Leave the real piece visible through the open centre.
    c.save()
    c.translate(at.x, at.y)
    for (let i = 0; i < 4; i++) {
      line(-size, -size, -size * 0.45, -size, '#000a', 4.2)
      line(-size, -size, -size, -size * 0.45, '#000a', 4.2)
      line(-size, -size, -size * 0.45, -size, color, 2.2)
      line(-size, -size, -size, -size * 0.45, color, 2.2)
      c.rotate(Math.PI / 2)
    }
    c.restore()
  }
  if (!prompt.sight) return
  const m = s.mission!
  const d = delta(s, prompt.sight.at)
  const sight = map(delta(s, offset(s, m.axes.forward, Math.max(12, Math.hypot(d.x, d.h, d.z)))))
  const lead = map(d)
  const px = clamp(lead.x, inset, w - inset)
  const py = clamp(lead.y, h * 0.27, h * 0.73)
  if (!lead.behind && px === lead.x && py === lead.y) {
    c.save()
    c.translate(px, py)
    c.rotate(Math.PI / 4)
    c.strokeStyle = '#000c'
    const a = scale * 6
    c.lineWidth = scale * 4
    c.strokeRect(-a, -a, 2 * a, 2 * a)
    c.strokeStyle = color
    c.lineWidth = scale * 2
    c.strokeRect(-a, -a, 2 * a, 2 * a)
    c.restore()
  } else {
    const x = lead.behind ? w - px : px
    const y = lead.behind ? h - py : py
    c.save()
    c.translate(x, y)
    c.rotate(Math.atan2(y - h * 0.5, x - w * 0.5))
    line(-13 * scale, -9 * scale, 0, 0, amber, 3 * scale)
    line(-13 * scale, 9 * scale, 0, 0, amber, 3 * scale)
    c.restore()
  }
  reticle(hud, sight.x, sight.y, scale, prompt.sight.aligned)
}

export function reticle(hud: Instruments, x: number, y: number, scale: number, aligned: boolean) {
  const { c, arc, line } = hud
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  const reticle = aligned ? mint : white
  arc(0, 0, 12, '#0009', 4)
  arc(0, 0, 12, reticle, 1.8)
  for (let i = 0; i < 4; i++) {
    line(0, 9, 0, 18, '#000a', 4)
    line(0, 9, 0, 18, reticle, 2)
    c.rotate(Math.PI / 2)
  }
  arc(0, 0, 1, reticle, 2)
  c.restore()
}

export function coachPanel() {
  const box = document.getElementById('coach')!
  const step = document.getElementById('lesson-step')!
  const heading = document.getElementById('lesson-heading')!
  const instruction = document.getElementById('lesson-action')!
  const hint = document.getElementById('lesson-hint')!
  const detail = document.getElementById('lesson-detail')!
  const bar = document.getElementById('lesson-progress')!
  function set(el: HTMLElement, value = '') {
    if (el.textContent !== value) el.textContent = value
  }
  return (p?: Prompt) => {
    if (box.hidden === !!p) box.hidden = !p
    if (!p) return
    box.toggleAttribute('data-long', p.title.length > 24)
    set(step, p.step)
    set(heading, p.title)
    set(instruction, p.instruction)
    set(hint, p.hint)
    set(detail, p.detail)
    box.classList.toggle('complete', !!p.complete)
    box.classList.toggle('urgent', !!p.urgent)
    if (bar.hidden === (p.progress !== undefined)) bar.hidden = p.progress === undefined
    if (p.progress !== undefined) bar.style.setProperty('--progress', String(p.progress))
  }
}
