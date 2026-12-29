import type { Matrix4 } from 'three'
import { indicated } from '../readout'
import { stations } from './stations'
import { projection, sealAge } from './iris'
import { altitudeStep, limit } from './scales'
import type { Station } from '../sim/footprint'
import { command, deckSink, dropCue, ignition, recoveryCue } from '../sim/guidance'
import {
  STEP,
  MATCH,
  SAFE,
  AUX_LIMIT,
  AUX_COOLING,
  powered,
  names,
  boots,
  clamp,
  type Flight,
} from '../sim/flight'
import { delta } from '../sim/navigation'
import { burnWindow } from '../sim/landing'
import { amber, mint, white, metal, red, rule, type Instruments } from './instruments'
import { bearingAngle, markerLayout, type silhouette } from './markers'
import { jaws } from './closure'

export function fall(
  hud: Instruments,
  s: Flight,
  w: number,
  h: number,
  pad: boolean,
  armor: ReturnType<typeof silhouette>,
) {
  const { text, line, caret, arc, dot, map, label } = hud
  const { focus, braking } = dropCue(s)
  const cx = w * 0.5,
    cy = h * 0.5,
    x = w * 0.05
  stations(hud, s, x, focus?.part.id)
  const minutes = Math.floor((s.ticks * STEP) / 60)
  text(
    String(minutes).padStart(2, '0') + ':' + ((s.ticks * STEP) % 60).toFixed(2).padStart(5, '0'),
    w - x,
    43,
    18,
    white,
    'right',
  )
  text('T +', w - x - 104, 43, 11, metal, 'right')
  if (focus) {
    const { part, r, slow, matched } = focus
    const hot = r.speed > MATCH || slow || !!part.cooldown
    const color = hot ? amber : matched ? mint : white
    // Continue to give the next steering command during a latch, but
    // leave the bearing and the pilot's hands clear while it closes.
    const coupling = s.parts.some(
      (p) => p.coupling && (s.ticks - p.coupling.at) * STEP < p.coupling.duration + 0.126,
    )
    if (!coupling) {
      const at = map(delta(s, part))
      const markers = markerLayout(w, h, armor(w, h, false, hud.center(w, h)), hud.controls)
      const off =
        at.behind ||
        at.x < 153 ||
        at.x > w - 153 ||
        at.y < 112 ||
        at.y > h - 137 ||
        markers.reserved(at.x, at.y, 32, 32)
      const heading = bearingAngle(at, w, h)
      const { x: a, y: b } = off
        ? (markers.pin(heading) ?? {
            x: cx + Math.cos(heading) * Math.min(0.322 * w, 380),
            y: cy + Math.sin(heading) * h * 0.282,
          })
        : at
      const radius = off ? 17 : clamp(23 + 166 / Math.max(1, r.distance), 26, 54)
      // Label the primary return only. A secondary piece is context for a
      // route change, without a second stack of instructions.
      for (const other of s.parts) {
        if (other.locked || other === part || other.h <= 0) continue
        const d = delta(s, other)
        if (Math.hypot(d.x, d.h, d.z) > 98) continue
        const n = map(d)
        if (n.behind || n.x < 190 || n.x > w - 190 || n.y < 110 || n.y > h - 130 || Math.abs(n.x - cx) < 112)
          continue
        arc(n.x, n.y, 8, rule, 1.2)
        dot(n.x, n.y, 1.4)
      }
      if (off) caret(a, b, heading, color, 16)
      else {
        jaws(hud.c, a, b, radius, focus.gap, color, focus.incidence)
        if (powered(s, 4) && r.distance > 9) {
          const k = 0.33
          const pip = map({
            x: r.x + (part.vx - s.vx) * k,
            h: -r.y + (s.v - part.v) * k,
            z: r.z + (part.vz - s.vz) * k,
          })
          if (!pip.behind && Math.hypot(pip.x - a, pip.y - b) < 119) {
            line(a, b, pip.x, pip.y, rule)
            arc(pip.x, pip.y, 4, white, 1.4)
          }
        }
      }
      const position = markers.bearing(a, b, radius)
      if (position) {
        const { x: tx, y: ty, side } = position
        const direction = side < 0 ? 'right' : 'left'
        const slope = Math.atan2(ty - b, tx - a)
        line(a + Math.cos(slope) * radius, b + Math.sin(slope) * radius, tx, ty, rule)
        line(tx, ty, tx + side * 36, ty, color, 1.5)
        label(names[part.id], tx, ty - 15, 17, white, direction)
        text(
          r.distance.toFixed(r.distance < 10 ? 1 : 0) + ' m   Δv ' + indicated(r.speed, MATCH) + ' m/s',
          tx,
          ty + 16,
          12,
          color,
          direction,
        )
      }
    }
    const cue = command(s, focus)
    let action = ''
    let key = ''
    if (cue.pose < 0 && !s.run.firstJump) {
      key = pad ? 'LT' : 'S'
      action = r.y < 0 ? 'Flare for return' : slow ? 'Flare to slow' : 'Flare to align'
    } else if (cue.x || cue.z) {
      const horizontal = !!cue.x
      const dist = horizontal ? focus.x : focus.z
      key = pad ? 'LS' : horizontal ? (dist < 0 ? 'A' : 'D') : dist < 0 ? '↓' : '↑'
      action =
        (horizontal ? (dist < 0 ? 'Left' : 'Right') : dist < 0 ? 'Back' : 'Forward') +
        ' ' +
        Math.round(Math.abs(dist)) +
        ' m'
    } else if (cue.pose > 0) {
      key = pad ? 'RT' : 'W'
      action = hud.touch ? 'Hold Dive to close' : 'Dive to close'
    }
    // The switch legend stays at a single datum through a key change.
    // The two marks pull in when the pilot applies the requested axis.
    const x = cx - 56,
      y = h - 72
    const stick = s.stick
    const applied = cue.x * stick.x + cue.z * stick.z + cue.pose * stick.pose
    const moving = stick.x || stick.z || stick.pose || s.boost
    const release = !key && moving && !s.thrust && !s.run.firstJump
    const dive = cue.pose > 0 && !cue.x && !cue.z && !s.run.firstJump
    const advice = hud.posture(s.ticks, release ? 'coast' : dive ? 'dive' : key ? 'steer' : 'idle')
    const ink = applied > 0 ? mint : slow || cue.pose < 0 ? amber : white
    if (s.run.firstJump && s.ticks * STEP < 2.18)
      hud.prompt(pad ? 'LS' : 'A   D', hud.touch ? 'Drag to steer' : 'Steer into the armor', cx, y)
    else if (advice === 'steer' || advice === 'dive') {
      if (hud.touch) label(cue.x || cue.z ? 'Drag ' + action.toLowerCase() : action, cx, y, 23, ink)
      else {
        hud.keymark(key, x, y, 19 - 5 * clamp(applied, 0, 1), ink, 16)
        label(action, x + 31, y, 19, white, 'left')
      }
    } else if (advice === 'coast') label('Release to coast', cx, y, 19, white)
    else
      text(
        s.run.firstJump && focus.r.y <= 14 ? 'MATCHING SPEED' : matched ? 'ON COURSE' : 'ALIGNING',
        cx,
        y,
        15,
        color,
      )
    const altitude = Math.round(Math.abs(r.y))
    text(
      (altitude ? altitude + ' m ' + (r.y > 0 ? 'below' : 'above') : 'Level') +
        '     ' +
        Math.abs(r.closing).toFixed(1) +
        ' m/s ' +
        (r.closing > 0 ? 'closing' : 'opening'),
      cx,
      h - 37,
      13,
      metal,
    )
  } else if (!boots(s)) label('No modules in range', cx, h - 62, 18, amber)
  if (braking) burn(hud, s, w, h, pad, !!focus)
  else if (boots(s)) {
    const config = boots(s) === 1 ? (powered(s, 5) ? 'PORT BOOT' : 'STBD BOOT') : 'DUAL BOOTS'
    text(config, x, h - 40, 12, white, 'left')
  }
  if (!hud.touch)
    text(
      pad
        ? 'START  Controls'
        : s.run.firstJump
          ? w < 900
            ? 'ESC  Menu  R  Retry'
            : 'ESC   Menu    H   Controls    R   Retry'
          : w < 900
            ? 'H  Help   R  Retry'
            : 'H   Controls     R   Retry',
      w - x,
      h - 40,
      12,
      metal,
      'right',
    )
}

export function burn(hud: Instruments, s: Flight, w: number, h: number, pad: boolean, side = false) {
  const { available: margin, h: height, cutouts } = ignition(s)
  const { c, text, prompt } = hud
  const x = side ? w * 0.05 + 110 : w * 0.5
  const radius = side ? 104 : 124
  const y = h - 116
  const deck = s.mission?.phase === 'deck' ? s.mission : undefined
  const offset = !deck && boots(s) === 1
  const port = powered(s, 5)
  const cooling = !deck && (s.hot || s.relighting) && !s.thrust
  const sink = deck ? deckSink(s) : s.v
  const window = deck ? burnWindow(s, margin) : undefined
  const coast = window?.coast
  const flare = deck && (coast || (s.thrust && sink <= SAFE)) ? deck.flare : undefined
  const dry = window?.dry
  const early = window?.early
  const emergency = window ? window.open : !s.thrust && margin <= s.v * 0.3
  const late = margin < 0 && flare === undefined
  const color =
    dry || late ? red : early || cooling ? amber : s.thrust || coast ? mint : emergency ? amber : white
  const glass = projection(sealAge(s))
  if (glass) {
    if (!dry && flare === undefined)
      limit(
        hud,
        w,
        h,
        1,
        margin / altitudeStep(height, !!deck),
        late ? red : s.thrust && !early ? mint : amber,
        glass,
      )
    if (deck) limit(hud, w, h, -1, sink - SAFE, sink <= SAFE ? mint : amber, glass)
  }
  let signal = 'BURN MARGIN'
  if (dry) signal = 'LOW RESERVE'
  else if (cooling)
    signal = s.heat
      ? 'COOLING  ' + (Math.ceil((10 * s.heat) / AUX_COOLING) / 10).toFixed(1) + ' s'
      : 'RELIGHT'
  else if (early) signal = 'EARLY BURN'
  else if (late) signal = side ? 'OUT OF RANGE' : 'LATE BURN'
  else if (coast) signal = 'COAST'
  else if (flare !== undefined) signal = 'FLARE'
  else if (s.thrust && offset) signal = port ? 'PORT THRUST' : 'STBD THRUST'
  else if (s.thrust) signal = 'BRAKING'
  else if (emergency) signal = 'IGNITE'
  else if (cutouts) signal = 'AUX BURN'
  // The feet move directly behind the dial during a water arrest.
  // Attenuate the reflected plume through the lower visor.
  if (!deck && s.thrust && !side) {
    c.save()
    c.translate(x, h - 47)
    c.scale(1.31, 0.76)
    c.globalAlpha *= clamp((70 - s.h) / 40, 0.59, 1)
    const shade = c.createRadialGradient(0, 0, 52, 0, 0, 254)
    shade.addColorStop(0, 'rgba(1,10,19,.59)')
    shade.addColorStop(1, 'rgba(1,10,19,0)')
    c.fillStyle = shade
    c.fillRect(-254, -254, 508, 508)
    c.restore()
  }
  jaws(
    c,
    x,
    y + radius,
    radius,
    flare !== undefined ? 0 : margin,
    color,
    undefined,
    !s.thrust ? window?.span : undefined,
  )
  text(signal, x, y + 27, 12, color)
  text(
    dry
      ? 'ABORT'
      : flare !== undefined
        ? flare.toFixed(2) + ' m'
        : (margin > 0 ? '+' : '') + margin.toFixed(Math.abs(margin) < 1 ? 2 : 1) + ' m',
    x,
    y + 53,
    24,
    color,
  )
  // While a capture is still viable, only that intercept owns the
  // steering prompt. The side dial states which engines the margin uses.
  if (side) text(offset ? (port ? 'PORT ONLY' : 'STBD ONLY') : 'DUAL BOOTS', x, h - 28, 12, color)
  else if (dry) prompt(pad ? 'BACK' : 'R', 'Retry', x, h - 28, color)
  else if (cooling) prompt(pad ? 'A' : 'SPACE', 'Hold to relight', x, h - 28, color)
  else if (early) hud.label('Release to coast', x, h - 28, 16, color)
  else if (!s.thrust && !coast)
    prompt(
      pad ? 'A' : 'SPACE',
      offset
        ? 'Brake + steer ' + (port ? 'left' : 'right')
        : deck && !emergency
          ? s.run.firstJump
            ? 'Hold on amber'
            : 'Burn on amber'
          : 'Hold to brake',
      x,
      h - 28,
      color,
    )
  else if (deck && s.run.firstJump && !coast)
    hud.label('Hold to touchdown', x, h - 28, hud.touch ? 20 : 16, color)
  else if (offset) {
    const held = (port ? -s.bank : s.bank) > 0.94
    prompt(
      pad ? 'LS' : port ? 'A' : 'D',
      (held ? 'Hold' : 'Counter') + (port ? ' left' : ' right'),
      x,
      h - 28,
      color,
    )
  } else if (!s.mission)
    text(
      powered(s, 3)
        ? 'TARGET    ' + SAFE.toFixed(1) + ' m/s'
        : 'AUX    ' + (AUX_LIMIT - s.heat).toFixed(1) + ' s',
      x,
      h - 28,
      12,
      color,
    )
}

// Aft is down on this bow-up display. The hollow end tracks the
// pilot and the filled dot is where the free stick will take them.
function landingGate(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: number,
  radius: number,
  here: Station,
  aim: Station,
  color: string,
) {
  c.save()
  c.translate(x, y)
  const edge = 'rgba(0,10,19,.79)'
  function stroke(ink: string, width: number) {
    c.strokeStyle = edge
    c.lineWidth = width + 2
    c.stroke()
    c.strokeStyle = ink
    c.lineWidth = width
    c.stroke()
  }
  const r = Math.max(5, k * radius)
  const turn = Math.PI / 2
  c.beginPath()
  for (let i = 0; i < 4; i++) {
    const a = turn * i + 0.15
    c.moveTo(r * Math.cos(a), r * Math.sin(a))
    c.arc(0, 0, r, a, (i + 1) * turn - 0.15)
  }
  stroke(color, 1.6)
  c.beginPath()
  for (const sign of [-1, 1]) {
    c.moveTo(sign * 5, 0)
    c.lineTo(sign * 38, 0)
    c.lineTo(sign * 42, 4)
    c.moveTo(0, sign * 5)
    c.lineTo(0, sign * 35)
    for (const side of [-1, 1]) {
      c.moveTo(sign * 32, side * 3)
      c.lineTo(sign * 32, 0)
      c.moveTo(side * 3, sign * 32)
      c.lineTo(0, sign * 32)
    }
  }
  stroke(metal, 1)
  const ax = aim.x * k,
    ay = aim.aft * k,
    bx = here.x * k,
    by = here.aft * k
  const distance = Math.hypot(ax - bx, ay - by)
  if (distance > 4) {
    c.globalAlpha *= clamp((distance - 4) / 5, 0, 1)
    c.beginPath()
    c.arc(bx, by, 3.2, 0, Math.PI * 2)
    c.moveTo(bx + ((ax - bx) * 3.2) / distance, by + ((ay - by) * 3.2) / distance)
    c.lineTo(ax, ay)
    stroke(white, 1.25)
  }
  c.restore()
  c.beginPath()
  c.arc(x + ax, y + ay, 4, 0, Math.PI * 2)
  c.strokeStyle = edge
  c.lineWidth = 2.5
  c.stroke()
  c.fillStyle = color
  c.fill()
}

export function recovery(
  hud: Instruments,
  s: Flight,
  w: number,
  h: number,
  pad: boolean,
  ship?: Matrix4,
  canBoost = false,
) {
  const { text, caret } = hud
  const { target, radius, here, aim, error, x: side, z: fore } = recoveryCue(s)
  if (ship && target) shipDatum(hud, ship, w, h, radius)
  const x = w * 0.5,
    y = 110
  const good = error <= radius
  const k = 35 / Math.max(radius * 1.42, error, Math.hypot(here.x, here.aft))
  const color = good ? mint : amber
  landingGate(hud.c, x, y, k, radius, here, aim, color)
  text(indicated(error, radius) + ' m', x + 56, y - 6, 16, color, 'left')
  text(target ? 'AIM POINT' : 'AT CONTACT', x + 56, y + 13, 11, metal, 'left')
  if (side || fore) {
    const heading = Math.atan2(-aim.aft, -aim.x)
    caret(x + Math.cos(heading) * 44, y + Math.sin(heading) * 44, heading, color, 11)
    const lateral = side ? (side < 0 ? 'A' : 'D') : ''
    const forward = fore ? (fore > 0 ? 'W' : 'S') : ''
    const key = forward && lateral ? forward + ' + ' + lateral : forward + lateral
    hud.prompt(
      pad ? 'LS' : key,
      'Center the dot',
      x,
      target ? h - 62 : y + (hud.touch ? 57 : 71),
      good ? white : amber,
    )
  }
  if (target && !side && !fore && s.run.firstJump) {
    hud.prompt(
      pad ? 'A' : 'SPACE',
      hud.touch ? (canBoost ? 'Hold Boost to close' : 'Ready for final') : 'Hold on amber',
      x,
      h - 62,
      white,
    )
  }
  if (!target) burn(hud, s, w, h, pad)
}

// Project the real deck centre and two ten-metre baselines through
// the live eye. Keep the H upright in a bank. The two splayed tips
// point aft until the painted landing circle is large enough to read.
export function carrierFix(map: Instruments['map'], ship: Matrix4, w: number, h: number) {
  // Read the baselines from the rendered ship, including pitch, roll
  // and displacement of the floating origin in the wave troughs.
  const m = ship.elements
  const at = map({ x: m[12], h: m[13], z: -m[14] })
  if (at.behind) return
  const { x, y } = at
  const edge = Math.min(x - 178, w - 178 - x, y - 198, h - 126 - y)
  if (edge <= 0) return
  const bow = map({ x: m[12] - 10 * m[8], h: m[13] - 10 * m[9], z: 10 * m[10] - m[14] })
  const beam = map({ x: m[12] + 10 * m[0], h: m[13] + 10 * m[1], z: -m[14] - 10 * m[2] })
  const length = Math.hypot(bow.x - x, bow.y - y)
  const span = Math.max(length, Math.hypot(beam.x - x, beam.y - y))
  const alpha = clamp((11 - span) / 6, 0, 1) * clamp(edge / 52, 0, 1)
  if (!alpha || !span) return
  const bearing = Math.atan2(bow.x - x, y - bow.y)
  // A foreshortened bow can reverse direction at the horizon.
  const heading = clamp((length / span - 0.04) / 0.14, 0, 1)
  return { x, y, bearing, alpha, heading, span }
}

function shipDatum(hud: Instruments, ship: Matrix4, w: number, h: number, radius: number) {
  const { map, c } = hud
  const fix = carrierFix(map, ship, w, h)
  if (!fix) return
  const { x, y, bearing, alpha, heading, span } = fix
  c.save()
  c.translate(x, y)
  function trace(ink: string) {
    c.strokeStyle = 'rgba(4,12,19,.78)'
    c.lineWidth = 3.45
    c.stroke()
    c.strokeStyle = ink
    c.lineWidth = 1.6
    c.stroke()
  }
  const r = 16 + (span * radius) / 10
  c.save()
  c.globalAlpha *= alpha * heading
  c.rotate(bearing)
  c.beginPath()
  for (const side of [-1, 1]) {
    const dx = side * r
    c.moveTo(dx * 0.6, -r * 0.62)
    c.lineTo(dx, -r * 0.36)
    c.lineTo(dx, r * 0.36)
    c.lineTo(dx * 0.6, r * 0.62)
    c.moveTo(dx, r * 0.36)
    c.lineTo(dx * 1.44, r * 1.12)
  }
  trace(mint)
  c.restore()
  const strength = Math.max(1 - heading, clamp((2.35 - span) * 0.8, 0, 1))
  if (strength > 0) {
    c.globalAlpha *= alpha * strength
    c.beginPath()
    c.moveTo(-3.45, -4.5)
    c.lineTo(-3.45, 4.5)
    c.moveTo(3.45, -4.5)
    c.lineTo(3.45, 4.5)
    c.moveTo(-3.45, 0)
    c.lineTo(3.45, 0)
    trace(white)
  }
  c.restore()
}
