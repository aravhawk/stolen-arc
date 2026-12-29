import { chapterSight } from './chapterSight'
import { guidanceDisplay } from './coach'
import type { Prompt } from '../coach'
import { siteName, radius } from '../sim/sites'
import { warning } from './threat'
import { conflict } from '../sim/conflict'
import { indicated } from '../readout'
import { stations } from './stations'
import { latchShot } from './faceLock'
import { arcs, compass } from './scales'
import { wreckRadius } from '../geometry/turbine'
import { inertial, flightBars, type Lens } from './attitude'
import { ramWeight, ramWindow } from '../sim/ram'
import { catchSpeed, releasing } from '../sim/rescue'
import { soundSpeed } from '../sim/air'
import { markerLayout, type silhouette } from './markers'
import { theatres } from '../sim/campaign'
import { reserveFor } from '../sim/landing'
import { clearFraction } from '../sim/visibility'
import { activeMission, assemblyTime, boots, clamp, relative, SAFE, type Flight } from '../sim/flight'
import {
  grades,
  tier,
  trackTarget,
  pursuitCue,
  resetHeat,
  cutoutTime,
  nextLock,
  lockTime,
  directFire,
  missile,
  protectedCore,
} from '../sim/encounter'
import { delta, dot as projectAxis, norm, offset, speed, type Point } from '../sim/navigation'
import { approachVector, cruise, lead, reaching as inReach } from '../sim/guidance'
import type { Mission } from '../sim/mission'
import { fall, recovery } from './director'
import { gunsight, onCourse, flightFraction, reserveSight, type Aim, type Keepout } from './sight'
import { aperture, projection, sealAge, tacticalView } from './iris'
import {
  amber,
  instruments,
  metal,
  mint,
  red,
  rule,
  white,
  type Instruments,
  type Project,
} from './instruments'

const { PI } = Math
function tactical(
  hud: Instruments,
  s: Flight,
  m: Mission,
  w: number,
  h: number,
  pad: boolean,
  hints: number,
  armor: ReturnType<typeof silhouette>,
  lens: Lens,
  bestFlare?: number,
  race = false,
) {
  const { map, line, text, label, caret, gauge, arc, corners, prompt } = hud
  const x0 = w * 0.05,
    cx = w * 0.5
  const level = tier(m)
  const config = theatres[s.run.theatre]
  const site = siteName(s.run.site)
  const endless = s.run.mode === 'endless'
  const combat = m.phase === 'combat'
  const compact = w < 910
  const meter = hud.fontSize(11) > 14 ? 144 : 128
  if (m.drill) {
    label(s.run.site ? site + ' drill' : 'Landing drill', x0, 48, 23, white, 'left')
    text(
      bestFlare !== undefined
        ? (race ? 'GHOST FLARE   ' : 'BEST FLARE   ') + bestFlare.toFixed(2) + ' m'
        : 'TARGET   BELOW 5 m',
      x0,
      77,
      12,
      metal,
      'left',
    )
  } else {
    const score = m.score.toLocaleString('en-US')
    text(score, x0, 48, 25, white, 'left')
    if (m.combo > 0 && !s.run.firstJump) {
      const scoreWidth = hud.c.measureText(score).width
      const multiplier = '×' + (1 + 0.5 * level).toFixed(1)
      text(
        compact ? multiplier : grades[level] + '   ' + multiplier,
        x0 + scoreWidth + 16,
        48,
        14,
        amber,
        'left',
      )
      line(x0, 66, x0 + (132 * m.chainTime) / 7, 66, amber, 2)
    }
    const wave = endless ? 'SURVIVAL  ' + m.wave : m.wave === config.waves ? 'FINAL WAVE' : 'WAVE  ' + m.wave
    const assembly =
      (combat || (s.run.firstJump && m.phase === 'return')) && !m.quick && m.elapsed < 2.5
        ? assemblyTime(s)
        : undefined
    if (assembly !== undefined) text('SUIT-UP   ' + assembly.toFixed(2) + ' s', x0, 77, 13, mint, 'left')
    else text(combat ? wave : site.toUpperCase() + ' RECOVERY', x0, 77, 12, metal, 'left')
  }
  const transfer = m.phase === 'return' ? approachVector(s, m.approach!) : undefined
  if (m.phase === 'deck') {
    gauge(
      x0,
      h - 66,
      158,
      hud.touch ? 'RESERVE' : 'RESERVE Δv',
      Math.ceil(m.reserve) + ' m/s',
      m.reserve / reserveFor(s),
      m.reserve < 12 ? amber : white,
    )
  } else if (transfer) {
    const boost =
      transfer.limit <= cruise
        ? 'BOOST CUT'
        : m.fuel <= 0
          ? hud.touch
            ? 'RELEASE'
            : 'RELEASE BOOST'
          : hud.touch
            ? 'BOOST'
            : pad
              ? 'L3   BOOST'
              : 'SHIFT   BOOST'
    gauge(x0, h - 66, 158, boost, Math.round(m.fuel * 100) + '%', m.fuel, m.fuel < 0.18 ? amber : white)
  } else {
    gauge(x0, h - 86, meter, 'ARMOR', m.armor + '%', m.armor / 100, m.armor < 31 ? red : white)
    gauge(x0, h - 50, meter, site.toUpperCase(), m.hull + '%', m.hull / 100, m.hull < 40 ? red : white)
  }
  const pilots = m.lost
    ? m.rescued + ' SAFE   ' + m.lost + ' LOST'
    : !endless && !m.rescued
      ? 'RESCUE  ' + config.pods + ' PILOTS'
      : m.rescued + (m.rescued === 1 ? ' PILOT SAFE' : ' PILOTS SAFE')
  if (!combat) {
    if (hud.touch && (m.drill || s.run.firstJump)) text('DRAG TO STEER', w - x0, 44, 12, white, 'right')
    else if (s.run.firstJump)
      text(pad ? 'BACK   Retry' : 'ESC   Menu    R   Retry', w - x0, 44, 12, white, 'right')
    else if (m.drill)
      text(pad ? 'BACK   Retry' : 'H   Controls     R   Retry', w - x0, 44, 12, white, 'right')
    else text(pilots, w - x0, 44, 13, m.lost ? amber : mint, 'right')
    text('LANDING RADIUS  ' + radius(s.run) + ' m', w - x0, 67, 11, metal, 'right')
    if (transfer) {
      const { r: to, distance: range } = transfer
      const closing = (to.x * s.vx - to.h * s.v + to.z * s.vz) / Math.max(range, 0.01)
      text('TO FINAL   ' + Math.round(range) + ' m', w - x0, h - 66, 13, white, 'right')
      text('CLOSURE   ' + Math.round(closing) + ' m/s', w - x0, h - 43, 12, metal, 'right')
    } else {
      const drift = Math.hypot(s.vx, s.vz)
      text(
        'DRIFT   ' + indicated(drift, SAFE) + ' m/s',
        w - x0,
        h - 66,
        13,
        drift > SAFE ? amber : white,
        'right',
      )
      text('LIMIT   ' + SAFE + ' m/s', w - x0, h - 43, 12, metal, 'right')
    }
    recovery(hud, s, w, h, pad, lens.ship, !!transfer && transfer.limit > cruise && m.fuel > 0)
    return
  }
  const reaching = inReach(s)
  const rack = s.run.suit.capacity
  const next = m.locks.length ? nextLock(s, m, reaching) : undefined
  const capture = next ? 1 - m.paintTime / lockTime : 0
  const rackWidth = Math.max(134, hud.fontSize(11) * 10)
  text('SALVO', w - x0 - rackWidth, 42, 11, metal, 'left')
  text(
    m.reload ? m.reload.toFixed(1) + ' s' : m.locks.length ? m.locks.length + ' LOCKED' : rack + ' READY',
    w - x0,
    42,
    14,
    m.reload ? metal : m.locks.length ? amber : white,
    'right',
  )
  for (let i = 0; i < rack; i++) {
    const x = w - x0 - rackWidth + i * ((rackWidth + 3) / rack)
    const span = (rackWidth + 3) / rack - 3
    line(x, 59, x + span, 59, m.reload ? rule : i < m.locks.length ? amber : metal, 3)
    if (m.reload) {
      const progress = clamp((1 - m.reload / s.run.suit.reload) * rack - i, 0, 1)
      if (progress) line(x, 59, x + span * progress, 59, metal, 3)
    } else if (next && i === m.locks.length) line(x, 59, x + span * capture, 59, amber, 3)
  }
  text(pilots, w - x0, 80, 12, m.lost ? amber : mint, 'right')
  gauge(
    w - x0 - meter,
    h - 86,
    meter,
    'ARC',
    Math.round(m.charge) + '%',
    m.charge / 100,
    m.charge >= 100 ? mint : white,
  )
  gauge(
    w - x0 - meter,
    h - 50,
    meter,
    s.hot ? 'CUTOUT' : 'HEAT',
    s.hot ? (Math.ceil(10 * cutoutTime(s)) / 10).toFixed(1) + ' s' : Math.round(s.heat * 100) + '%',
    s.heat,
    s.hot || s.heat > 0.78 ? red : white,
  )
  if (s.hot) {
    const at = w - x0 - meter * (1 - resetHeat)
    line(at, h - 42, at, h - 34, white, 1.5)
  }

  const markers = markerLayout(w, h, armor(w, h, lens.helmet, hud.center(w, h)), hud.controls)
  const breaking = ramWeight(s, m, 0.06, 0.155) > 0.02
  const focus = m.ram ? m.targets.find((t) => t.id === m.ramLock) : breaking ? undefined : directFire(s, m)
  const tracking = !!focus || m.locks.length > 0 || m.rounds.some((b) => b.kind === 'salvo')
  const ready = !!focus && !m.fist && !m.beam && !m.dodge && !releasing(m) && !reaching && ramWindow(s, focus)
  let target: Aim | undefined
  const blocked: Keepout[] = hud.controls.slice()
  const track = focus || trackTarget(s, m)
  const cue = track && !focus ? pursuitCue(s, m, track) : undefined
  const ship = m.targets.find((t) => t.kind === 'core')
  const shield = !!ship && protectedCore(m, ship)
  const danger = m.targets.some((t) => t.kind === 'seeker' && norm(delta(s, t)) < 86)
  const axes = m.axes
  let pilotLabel: Keepout | undefined
  function contact(p: Point, color: string, range: number, edge: boolean) {
    const d = delta(s, p)
    const at = map(d)
    if (
      !at.behind &&
      at.x > 177 &&
      at.x < w - 177 &&
      at.y > 108 &&
      at.y < h - 117 &&
      !markers.reserved(at.x, at.y, 17, 23)
    )
      return at
    if (!edge) return
    const angle = Math.atan2(-projectAxis(axes.up, d), projectAxis(axes.right, d) || 0.0001)
    const placement = markers.pin(angle, pilotLabel)
    if (!placement) return
    const { x, y } = placement
    blocked.push({ x, y: y + 8, w: 31, h: 22 })
    caret(x, y, angle, color, 14)
    text(Math.round(range) + ' m', x, y + 19, 11, color)
  }
  const pip = map(delta(s, offset(s, axes.forward, 164)))
  const visible =
    !breaking &&
    !m.ram &&
    !reaching &&
    !pip.behind &&
    pip.x > 146 &&
    pip.x < w - 146 &&
    pip.y > 94 &&
    pip.y < h - 103
  for (const t of m.targets) {
    if (breaking && t !== focus && t.kind !== 'seeker') continue
    if ((reaching && t.kind !== 'seeker') || clearFraction(s, t, m) < 1) continue
    const locked = m.locks.includes(t.id)
    const round = m.rounds.find((b) => b.kind === 'salvo' && b.target === t.id)
    const distance = norm(delta(s, t))
    const guided = missile(t)
    if (m.ram && t === focus && distance < (t.kind === 'core' ? 52 : 22)) continue
    const color =
      locked || (t === focus && (ready || m.ram)) ? amber : guided ? red : t === focus ? white : '#ff8f6d'
    const at = contact(t, color, distance, t === track || (t.kind === 'seeker' && distance < 110))
    if (!at) continue
    const { x, y } = at
    if (t !== focus && t === ship) {
      const radius = clamp(3900 / distance, 24, 73)
      blocked.push({ x, y, w: radius, h: radius * 0.7 })
    }
    if (t === focus || locked || guided || round || t === next) {
      const r =
        t.kind === 'turbine' ? clamp(4900 / distance, 14, 53) : guided ? 7 : clamp(1610 / distance, 10, 25)
      if (t === focus) {
        const aim = !m.ram && !m.beam && lead(s, t, t.velocity)
        const predicted = aim && map(delta(s, aim))
        target = {
          x,
          y,
          radius: Math.max(16, r + 4),
          locked,
          color,
          label: (m.ram ? 'RAM' : t.kind.toUpperCase()) + '  ' + Math.round(distance) + ' m',
          health: t.max > 80 ? t.hp / t.max : undefined,
          lead:
            predicted &&
            !predicted.behind &&
            predicted.x > 155 &&
            predicted.x < w - 155 &&
            predicted.y > 99 &&
            predicted.y < h - 100
              ? predicted
              : undefined,
        }
      }
      // Do not project a secondary bracket across the pilot's arm. The
      // current gun target and close-in missile warnings always win.
      if (t !== focus || round) {
        const size = t === next ? r + 9 * (1 - capture) : r
        const halfSpan = round ? size + (guided ? 13 : 9) : size
        const fade =
          t === focus || (guided && distance < 110)
            ? 1
            : clamp(markers.margin(x, y, halfSpan, round ? 7 : size, 10) / 10, 0, 1)
        if (!fade) continue
        const alpha = hud.c.globalAlpha
        if (fade !== 1) hud.c.globalAlpha = alpha * fade
        if (round) {
          const a = t === focus ? target : undefined
          if (guided && !a) corners(x, y, r, red, 1.3)
          const span = onCourse(
            hud,
            at,
            a?.radius ?? (guided ? r + 5 : r),
            flightFraction(round, t),
            visible ? pip : undefined,
            a,
          )
          blocked.push({ x, y, w: span, h: Math.max(11, r) })
        } else {
          corners(x, y, size, t === next ? white : color, locked ? 1.8 : 1.3)
          blocked.push({ x, y, w: size, h: size })
        }
        if (fade !== 1) hud.c.globalAlpha = alpha
      }
    } else if (!tracking && !protectedCore(m, t) && !markers.covered(x, y - 12, 6, 4)) {
      blocked.push({ x, y, w: 15, h: 15 })
      line(x - 5, y - 14, x, y - 10, color, 1.6)
      line(x, y - 10, x + 5, y - 14, color, 1.6)
    }
  }
  const center = visible ? pip : undefined
  reserveSight(blocked, center, target)
  // Keep distant rescue hints from flashing up between two locks.
  // The near-pilot readout is independent of the weapon state.
  const acquiring = tracking || m.railTravel > 0 || m.paintTime > 0
  if (m.pod && !releasing(m)) {
    const r = relative(s, m.pod)
    const p = contact(m.pod, mint, r.distance, true)
    const near = r.distance < 80
    let separate = reaching
    if (!reaching && p) {
      const size = clamp(510 / r.distance, 12, 65)
      const alpha = hud.c.globalAlpha
      const fade = clamp(markers.margin(p.x, p.y, size, size, 12) / 12, 0, 1)
      if (fade > 0) {
        hud.c.globalAlpha *= fade
        for (let j = 0; j < 4; j++)
          arc(p.x, p.y, size, mint, 1.5, (j * PI) / 2 + 0.21, ((j + 1) * PI) / 2 - 0.21)
        hud.c.globalAlpha = alpha
      }
      blocked.push({ x: p.x, y: p.y, w: size, h: size })
      // A distant chute only needs its ring during weapons tracking.
      // Restore range and relative speed together for the intercept.
      const info = (near || !acquiring) && !(near && compact) && markers.rescue(p.x, p.y, size, blocked)
      if (info) {
        pilotLabel = info
        blocked.push(info)
        text('PILOT   ' + Math.round(r.distance) + ' m', info.x, info.y - 7, 12, mint)
        if (near)
          text(
            'Δv ' + indicated(r.speed, catchSpeed) + ' m/s',
            info.x,
            info.y + 11,
            11,
            r.speed <= catchSpeed ? mint : amber,
          )
      } else separate = near
    }
    if (separate) {
      const range = reaching ? r.distance.toFixed(2) : Math.round(r.distance)
      const readout = 'PILOT    ' + range + ' m    Δv ' + indicated(r.speed, catchSpeed) + ' m/s'
      const half = readout.length * hud.fontSize(13) * 0.3
      const y = markers.intercept(half, blocked)
      if (y !== undefined) {
        pilotLabel = { x: cx, y, w: half, h: 14 }
        blocked.push(pilotLabel)
        text(readout, cx, y, 13, r.speed <= catchSpeed ? mint : amber)
      }
    }
  }
  const notice = hud.notice(s.ticks, m)
  if (notice) label(notice, x0, compact ? 116 : 106, 15, notice.endsWith(' hit') ? red : white, 'left')
  if (m.shield || m.guard)
    text(
      m.shield ? 'PARRY' : 'SHIELD   ' + m.guard.toFixed(1) + ' s',
      x0,
      hud.touch ? h - 110 : h - 119,
      12,
      m.shield ? mint : metal,
      'left',
    )
  if (s.boost || m.fuel < 0.99)
    text(
      'BOOST   ' + Math.round(m.fuel * 100) + '%',
      w - x0,
      hud.touch ? h - 110 : h - 119,
      12,
      m.fuel < 0.18 ? amber : metal,
      'right',
    )

  const impact = conflict(s, m)
  for (const hazard of m.hazards) {
    if (hazard.spent) continue
    const fragment = hazard.kind === 'debris'
    const r = delta(s, hazard)
    const distance = fragment ? norm(r) : Math.hypot(r.x, r.z)
    if (fragment) {
      if (distance > 145) continue
      const at = contact(hazard, amber, distance, true)
      if (at) {
        const radius = clamp(2200 / distance, 16, 72)
        corners(at.x, at.y, radius, amber)
        // The impact bracket stays small enough to see the escape
        // route. Yield the secondary markings across the full casing.
        const focal = h * 0.5 * lens.projectionMatrix.elements[5]
        const span = (focal * wreckRadius) / Math.sqrt(Math.max(1, distance ** 2 - wreckRadius ** 2))
        blocked.push({ x: at.x, y: at.y, w: span, h: span })
      }
    }
  }
  gunsight(hud, center, target, w, h, blocked, markers)
  if (!breaking && !m.ram && !reaching && !releasing(m)) {
    flightBars(hud, inertial(lens, s, h), w, h, blocked, markers, tracking)
  }
  const y = h - 55
  const ram = ready && !!target && !m.locks.length
  if (impact)
    warning(
      hud,
      s,
      m,
      impact,
      pad,
      cx,
      y,
      ram && !m.shield && impact.kind === 'Collision' && impact.target === focus && focus.kind === 'drone',
    )
  else if (m.shield && m.deflections.length) return
  else if (danger && !m.guard)
    prompt(pad ? 'R3' : 'V', hud.touch ? 'Tap Shield' : 'Block the missile', cx, y, amber)
  else if (m.flak)
    prompt(pad ? 'LB / RB' : 'Q / E', hud.touch ? 'Swipe to dodge' : 'Dodge flak', cx, y, amber)
  else if (releasing(m) || m.ram || breaking) return
  else if (ram) prompt(pad ? 'X' : 'C', 'Ram', cx, y, amber)
  else if (m.locks.length) prompt(pad ? 'LT' : 'RMB', 'Release to launch', cx, y, amber)
  else if (m.fuel < 0.04 && !s.boost) label('Release boost to recharge', cx, y, 17, amber)
  else if (hud.touch && cue === 'track') label('Drag Fire to aim at the diamond', cx, y, 17, white)
  else if (hud.touch && cue) label('Aim first, then hold Boost', cx, y, 17, white)
  else if (cue === 'track') prompt(pad ? 'Right stick' : 'Mouse / arrows', 'Aim at the diamond', cx, y)
  else if (cue === 'pursue') prompt(pad ? 'L3' : 'Shift', 'Boost forward', cx, y)
  else if (cue === 'close') prompt(pad ? 'LS ↑' : 'W', 'Fly closer', cx, y)
  else if (ship) {
    const engines = m.targets.filter((t) => t.kind === 'turbine' && t.hp > 0)
    const directive = engines.length > 1 ? 'Disable both turbines' : 'Disable the last turbine'
    const blocked = shield && engines.every((t) => clearFraction(s, t, m) < 1)
    label(
      blocked ? 'Flank the gunship' : shield ? directive : 'Core exposed',
      cx,
      y,
      17,
      shield ? amber : mint,
    )
  } else if (hud.touch && hints && m.elapsed < 8) label('Hold Fire and drag to aim', cx, y, 17, white)
  else if (hints && m.elapsed < 8) {
    // The observer looks over the right shoulder. Keep the first
    // binding clear of both exhaust columns on entry.
    const station = lens.helmet || w < 950 ? cx : cx + 59
    const baseline = w < 950 ? y - 81 : y
    prompt(pad ? 'RT' : 'K / click', 'Fire', station - 96, baseline)
    prompt(pad ? 'LT' : 'P / right click', 'Hold to lock', station + 78, baseline)
  } else if (m.charge >= 100 && !m.beam) prompt(pad ? 'Y' : 'F', 'Beam ready', cx, y, mint)
  else if (m.pod) label('Clear the threats to reach the pilot', cx, y, 17, mint)
}

export function visorDisplay(
  canvas: HTMLCanvasElement,
  project: Project,
  armor: ReturnType<typeof silhouette>,
  lens: Lens,
) {
  const hud = instruments(canvas, project)
  const { text, c } = hud
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    s: Flight,
    g: number,
    pad: boolean,
    hints: number,
    split?: number,
    bestFlare?: number,
    race?: DOMRect,
    touch?: readonly DOMRect[],
    caption?: DOMRect,
    prompt?: Prompt,
  ) => {
    if (prompt || s.chapter) {
      const { w, h } = hud.begin(0, 0, touch, race)
      if (s.chapter && chapterSight(hud, s, w, h)) return
      if (prompt) guidanceDisplay(hud, s, prompt, w, h)
      return
    }
    const m = activeMission(s)
    const age = sealAge(s)
    const sealed = age >= 0
    const opt = projection(age)
    const parallax = reduced ? 0 : opt
    const slip =
      m?.phase === 'combat' ? m.axes.right.x * s.vx - m.axes.right.h * s.v + m.axes.right.z * s.vz : s.vx
    const { w, h, cx } = hud.begin(
      parallax * (-s.bank * 6.6 - 2.5 * clamp(slip / 75, -1, 1)),
      parallax * (-s.pose * 4 + clamp((g - 1) * 0.17, -2, 3)),
      touch,
      race,
      caption,
    )
    // Blank each projection before the physical lip reaches its glass.
    // Keep the side arcs live for as long as the slit can hold them.
    const opening = reduced ? 1 : aperture(age)
    if (opening < 0.44) return
    const deck = m?.phase === 'deck'
    const v = speed(s)
    arcs(hud, s, w, h, opt, v)
    if (opening < 0.902) return
    if (sealed) {
      c.globalAlpha = opt
      const window = m?.phase === 'return' || deck
      const y = window ? 32 : 40
      const mach = v / soundSpeed(s.h)
      text('M ' + mach.toFixed(2), cx - 76, y, 13, mach >= 1 ? amber : white)
      text(g.toFixed(1) + ' G', cx, y, 13, metal)
      const ratio = m ? m.twr : s.thrust ? boots(s) * 2 : 0
      text(ratio.toFixed(1) + ' T/W', cx + 76, y, 13, white)
      if (!window && (reduced || !latchShot(s))) {
        const angle = m ? Math.atan2(m.axes.forward.x, m.axes.forward.z) : s.yaw
        if (m) c.globalAlpha *= clamp((Math.hypot(m.axes.forward.x, m.axes.forward.z) - 0.04) * 7, 0, 1)
        if (c.globalAlpha > 0) compass(hud, cx, angle)
      }
      c.globalAlpha = 1
    }
    if (s.mission && !tacticalView(s)) {
      stations(hud, s, w * 0.05)
    } else if (m) tactical(hud, s, m, w, h, pad, hints, armor, lens, bestFlare, !!race)
    else fall(hud, s, w, h, pad, armor)
    if (split !== undefined && (race || Math.abs(split) >= 0.005)) {
      const tied = Math.abs(split) < 0.005
      const value = tied ? '0.00' : (split > 0 ? '+' : '') + split.toFixed(2)
      text(
        'GHOST   ' + value + ' s',
        w * 0.95,
        m ? 105 : 70,
        12,
        tied ? metal : split > 0 ? amber : mint,
        'right',
      )
    }
  }
}
