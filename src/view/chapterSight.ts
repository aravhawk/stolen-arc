import { chapter } from '../content/chapter'
import { pickup } from '../sim/cable'
import { bridgeZ, firedAt, netCatch, onStrip, returns, testSix } from '../sim/chapter'
import { hitRadius } from '../sim/encounter'
import { clamp, STEP, type Flight } from '../sim/flight'
import { laneDistance, laneRadius } from '../sim/harbor'
import { delta, dot, norm, offset, type Point } from '../sim/navigation'
import { atRange, practiceSight } from '../sim/training'
import { amber, mint, red, white, type Instruments } from './instruments'
import { reticle } from './coach'

const tau = Math.PI * 2
const shade = '#02111ce6'

// Bearings are derived from the pilot's actual view. The sight, projected
// impact area and lead ring use the same flight axis, speed and hit radius
// as the projectile simulation. All three remain independent of lock-on.
export function chapterSight(hud: Instruments, s: Flight, w: number, h: number) {
  const { c, line, arc, dot: spot, label, map } = hud
  const l = s.lesson!,
    skill = l.skill,
    m = s.mission!,
    state = s.chapter!
  const narrow = w < h,
    scale = narrow ? 1.66 : 1
  const cx = w * 0.5,
    cy = h * 0.5
  const frame = m?.axes
  const edge = 34 * scale
  function pin(p: Point, margin = edge) {
    const d = delta(s, p)
    const screen = map(d)
    if (
      !screen.behind &&
      screen.x >= margin &&
      screen.x <= w - margin &&
      screen.y >= edge &&
      screen.y <= h - edge
    )
      return { ...screen, outside: false }
    let x = dot(d, frame.right),
      y = -dot(d, frame.up)
    if (Math.abs(x) < 0.0001 && Math.abs(y) < 0.0001) x = 1
    const t = Math.min(
      (cx - margin) / Math.max(Math.abs(x), 0.00001),
      (h * 0.24) / Math.max(Math.abs(y), 0.00001),
    )
    x = x * t
    y = y * t
    c.save()
    c.translate(cx + x, cy + y)
    c.rotate(Math.atan2(y, x))
    c.scale(scale, scale)
    for (const ink of [shade, amber]) {
      const size = ink === shade ? 6 : 2.7
      line(-4, -8, 8, 0, ink, size)
      line(-4, 8, 8, 0, ink, size)
    }
    c.restore()
    return { x: cx + x, y: cy + y, outside: true }
  }
  if (returns(skill) && l.confirmed === undefined) {
    const p = pin(m.approach!)
    if (!p.outside) {
      arc(p.x, p.y, 17 * scale, shade, 5 * scale)
      arc(p.x, p.y, 17 * scale, amber, 2 * scale)
    }
    label('H', p.x + (p.outside ? (p.x < cx ? 23 : -23) * scale : 0), p.y + 1, 19 * scale, white)
    return true
  }
  if (onStrip(s)) {
    const p = pin(testSix)
    const a = map(offset({ x: 0, h: 0, z: 0 }, frame.forward, norm(delta(s, testSix))))
    reticle(hud, a.x, a.y, scale, !p.outside && Math.hypot(a.x - p.x, a.y - p.y) < 30 * scale)
    return true
  }
  if (m?.cable && m.cable.state !== 'clipped' && l.confirmed === undefined) {
    pin(pickup(m))
    // Let the rescue scope and depth prompts draw over this bearing.
    return false
  }
  const range = atRange(s),
    bridge = skill === 'bridge'
  const attack = firedAt(skill)
  if (!(range || bridge || attack || netCatch(skill))) return false
  if (bridge && !m.targets.length) {
    if (!state.choiceAt) pin({ x: 0, h: 70, z: bridgeZ })
    return true
  }

  const a = state.attack
  if (attack && a) {
    for (let i = 0; i < 2; i++) {
      const x = cx + (i ? 3 : -44) * scale
      const y = h * (narrow ? 0.68 : 0.78)
      line(x, y, x + 41 * scale, y, shade, 9 * scale)
      line(x, y, x + 41 * scale, y, a.health > i ? mint : '#937265', 5 * scale)
    }
    if (a.mode === 'tracking' || a.mode === 'warning' || a.mode === 'burst') {
      const locked = a.mode !== 'tracking'
      const clear = locked && laneDistance(s, a) > laneRadius
      const ink = clear ? mint : locked ? '#ff6546' : amber
      const lane = delta(s, a.lane)
      const x = clamp(dot(lane, frame.right) * 11, -235, 235)
      const y = -dot(lane, frame.up) * 11
      const warning = clamp(((s.ticks - a.at) * STEP) / chapter.fight.warning, 0, 1)
      c.save()
      c.translate(cx + x * scale, cy + clamp(y, -160, 160) * scale)
      c.scale(scale, scale)
      if (locked && !clear) {
        c.fillStyle = '#ff32252b'
        c.fillRect(-laneRadius * 11, -57, laneRadius * 22, 130)
      }
      c.globalAlpha = locked ? 0.96 : 0.47
      for (const side of [-1, 1]) {
        const bx = side * laneRadius * 11
        line(bx, -57, bx, 73, shade, 4)
        line(bx, -57, bx, 73, ink, 1.6)
        for (let i = -5; i <= 5; i++) line(bx, 7 + i * 11, bx + side * 8, i * 11, ink, 3)
      }
      if (locked && !clear) {
        const width = a.mode === 'warning' ? 72 * (1 - warning) : 0
        line(-width, 83, width, 83, ink, 4)
      }
      c.restore()
    }
    if (a.mode === 'tracking' || a.mode === 'burst' || a.mode === 'warning') pin(a.drone)
  }
  if (netCatch(skill) && a && !m.targets.length) pin(a.drone)
  const target = m.targets.find((t) => t.weakPoint !== 'joint' && practiceSight(s, t)?.aligned)
  const at = target ?? m.targets[0] ?? a?.drone
  const depth = at ? Math.max(12, norm(delta(s, at))) : 130
  const sight = map({ x: frame.forward.x * depth, h: frame.forward.h * depth, z: frame.forward.z * depth })
  const sweep = state.deadline ? clamp(((state.deadline - s.ticks) * STEP) / chapter.choice.seconds, 0, 1) : 1
  for (const t of m.targets) {
    const key = t.weakPoint
    const joint = key === 'joint'
    const p = pin(t, bridge ? 55 * scale : edge)
    const r = hitRadius(s, t)
    const edgeAt = map(offset(delta(s, t), frame.right, r))
    const size = Math.min(h / 3, Math.hypot(edgeAt.x - p.x, edgeAt.y - p.y))
    const ink = joint ? '#d2dce1' : key === 'motor' ? '#ff6357' : t === target ? mint : amber
    if (!p.outside) {
      const square = key === 'left' || key === 'right'
      c.save()
      c.translate(p.x, p.y)
      for (const color of [shade, ink]) {
        const width = color === shade ? 4 * scale : 1.75 * scale
        if (square) {
          const half = size * Math.SQRT1_2
          c.strokeStyle = color
          c.lineWidth = width
          c.strokeRect(-half, -half, half * 2, half * 2)
        } else arc(0, 0, size, color, width)
      }
      if (joint) {
        line(-size * 0.66, -size * 0.66, size * 0.66, size * 0.66, red, 2 * scale)
        c.restore()
        continue
      }
      if ((bridge && state.deadline) || skill === 'aim') {
        const track = bridge ? Math.max(size + 6, 16 * scale) : size + 8
        const fraction = bridge ? sweep : (l.progress ?? 0) / 12
        arc(0, 0, track, shade, 4.2 * scale)
        arc(0, 0, track, mint, 2.2 * scale, -tau / 4, tau * (fraction - 0.25))
      }
      c.restore()
      const lead = practiceSight(s, t)!
      const leadAt = map(delta(s, lead.at))
      if (
        (!bridge || state.deadline) &&
        !leadAt.behind &&
        (Math.hypot(p.x - leadAt.x, p.y - leadAt.y) > 1 || !range)
      ) {
        if (Math.hypot(p.x - leadAt.x, p.y - leadAt.y) > size)
          line(p.x, p.y, leadAt.x, leadAt.y, '#f4ffffaa', 1.25 * scale)
        const ring = Math.max(5 * scale, Math.min(11 * scale, size * 0.54))
        arc(leadAt.x, leadAt.y, ring, '#000c', 4 * scale)
        arc(leadAt.x, leadAt.y, ring, lead.aligned ? mint : white, 1.7 * scale)
        spot(leadAt.x, leadAt.y, 1.5 * scale, ink)
      }
    }
    if (bridge) {
      const low = key === 'recording'
      const y = clamp(p.y + Math.max(size + 20 * scale, 35 * scale) * (low ? 1 : -1), edge, narrow ? h * 0.62 : h - edge)
      const text = low ? 'Recording' : 'Radar'
      const x = clamp(p.x, scale * 58, w - scale * 58)
      c.fillStyle = '#071620e6'
      const width = (low ? 108 : 76) * scale
      c.fillRect(x - width * 0.5, y - 14 * scale, width, 28 * scale)
      label(text, x, y, 16 * scale)
    }
  }
  reticle(hud, sight.x, sight.y, scale, !!target)
  return true
}
