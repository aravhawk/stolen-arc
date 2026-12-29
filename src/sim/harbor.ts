import { captions, chapter } from '../content/chapter'
import { equipped } from './campaign'
import { cableStep, rigRescue } from './cable'
import {
  approachHeight,
  attackHits,
  bridgeZ,
  channel,
  closeToPier,
  deckH,
  droneStart,
  firedAt,
  hookOrigin,
  net,
  netCatch,
  onStrip,
  returns,
  say,
  sideClear,
  testPost,
  testSix,
  wallZ,
  type Attack,
  type Choice,
  type WeakPoint,
} from './chapter'
import { steadying } from './assists'
import { award, coolEmitters, spawn, weapons } from './encounter'
import { STEP, clamp, type Flight } from './flight'
import { drive, freeSlide, mapAxes, worldAxes } from './handling'
import { turn } from './look'
import type { Mission, Controls } from './mission'
import { delta, dot, norm, offset, point, speed, unit, type Point } from './navigation'
import { lesson } from './training'

const { fight } = chapter
export const laneRadius = 6.6
export const releaseSpeed = 18
export const wakeWidth = 11
export const attackSpeed = 20
export const choiceRange = 820
export const homeRadius = 22
const burstSpeed = 490
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const since = (s: Flight, at: number) => (s.ticks - at) * STEP
const across = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

export function miss(s: Flight, reason: string) {
  s.status = 'impact'
  s.mission!.reason = reason
}

// Every velocity request below is made in the pilot's own axes. Positions
// of targets, the carrier, buoy and pier never enter the force calculation.
export function channelFlight(s: Flight, m: Mission, i: Controls) {
  turn(m.axes, i, s.run.suit.agility)
  const skill = s.lesson!.skill
  const cable = m.cable
  const strip = onStrip(s)
  const slow = closeToPier(skill)
  const fine = skill === 'clip'
  const carry = !!cable && cable.state !== 'free'
  const throttle = i.throttle ?? 0
  const lift = i.lift ?? 0
  const burning = !!i.boost && m.fuel > 0 && !carry
  const canSlide = !burning || equipped(s.run.suit, 'strafe')
  const slide = canSlide ? i.x : 0
  const forward = burning ? 1 : throttle
  const commanded = forward || slide || lift
  const jets = burning ? (strip ? 142 : s.run.suit.boost) : 0
  const cruise = cable ? (fine ? 2.2 : carry ? 6 : 18) : slow ? attackSpeed : channel.cruise
  const lateral = cable ? (fine ? 2.2 : carry ? 6 : 12) : slow ? 16 : 48
  const vertical = cable ? (fine ? 2.2 : carry ? 5 : 9) : slow ? 14 : 44
  const scale = Math.max(1, Math.hypot(forward, slide))
  const across = worldAxes(m, (slide * (strip ? 56 : jets || lateral)) / scale, 0)
  const v = offset({ ...across, h: lift * vertical }, m.axes.forward, (forward * (jets || cruise)) / scale)
  const free = skill === 'open' && !commanded
  if (free) Object.assign(v, { x: s.vx, h: -s.v, z: s.vz })
  // Unpowered coasting always loses altitude. In clear air even the
  // optional drift damper is disconnected until the harbor wall.
  const response = free
    ? 1
    : commanded
      ? cable
        ? 12
        : slow
          ? 8
          : 5.6
      : cable || slow
        ? steadying(i)
          ? 13
          : 9
        : steadying(i)
          ? 4.8
          : 2.6
  drive(
    s,
    m,
    freeSlide(s, m, v, slide, burning && canSlide),
    response,
    burning ? 420 : 210,
    !commanded || (!forward && !lift),
  )
  m.fuel = clamp(m.fuel + STEP * (burning ? -0.125 : i.boost ? 0 : 0.25), 0, 1)
  s.boost = burning ? 2 : 0
  s.thrust = m.twr > 0.01
  s.pose = clamp(speed(s) / 140, 0, 1)
  s.bank += (clamp(slide * 0.72 + (i.yaw || 0) * 0.33, -1, 1) - s.bank) * STEP * 6
}

function target(m: Mission, key: WeakPoint, position: Point, velocity: Point) {
  let t = m.targets.find((t) => t.weakPoint === key)
  if (!t) {
    t = spawn(m, 'drone', position, 1, Infinity)
    t.weakPoint = key
  }
  Object.assign(t, point(position.x, position.h, position.z))
  Object.assign(t.velocity, velocity)
}

function newAttack(s: Flight): Attack {
  return {
    mode: 'tracking',
    at: s.ticks,
    lane: point(),
    from: point(),
    duration: 0,
    health: fight.bars,
    hit: false,
    left: false,
    right: false,
    passes: 0,
    drone: { ...droneStart },
    shift: 0,
    kick: 0,
    bank: 0,
    velocity: point(),
  }
}
function attackPhase(s: Flight, a: Attack, mode: Attack['mode']) {
  a.mode = mode
  a.at = s.ticks
  s.mission!.targets.length = 0
  s.mission!.contactPoint = undefined
}

export function laneDistance(s: Flight, a: Attack) {
  const ray = unit(delta(a.from, a.lane))
  const along = dot(delta(a.from, s), ray)
  return norm(delta(s, offset(a.from, ray, Math.max(0, along))))
}

export function burstAt(s: Flight, a: Attack, lag = 0) {
  const t = since(s, a.at) - lag
  if (a.mode !== 'burst' || t < 0) return
  return offset(a.from, unit(delta(a.from, a.lane)), burstSpeed * t)
}

function attack(s: Flight, m: Mission, i: Controls) {
  const c = s.chapter!
  const a = (c.attack ??= newAttack(s))
  const time = since(s, a.at)
  const tracking = a.mode === 'tracking'
  // The aircraft dodges when a mount breaks. Cover position, velocity
  // and the lead marker all come from the same moving frame.
  const sweep = s.ticks * STEP * 0.64
  const x = droneStart.x + 11 * Math.sin(sweep) + a.shift
  const old = a.drone.x
  a.drone.x = mix(old, x, 1 - Math.exp(-STEP * 4))
  a.velocity.x = (a.drone.x - old) / STEP
  a.bank = a.kick * Math.max(0, 1 - time * 0.75)
  a.shift *= Math.exp(-STEP * 0.82)
  if (tracking) {
    Object.assign(a.lane, point(s.x, s.h, s.z))
    Object.assign(a.from, a.drone)
    if (time >= (a.passes === 0 ? 6.2 : 2.45)) {
      a.hit = false
      attackPhase(s, a, 'warning')
      m.cues.push('alert')
    }
  } else if (a.mode === 'warning') {
    // The lock is immutable for 1.5 s and throughout the following
    // burst. Hiding behind the same lane twice costs at most two bars.
    if (time >= fight.warning) {
      a.duration = Math.max(0.1, norm(delta(a.from, a.lane)) / burstSpeed) + 0.65
      attackPhase(s, a, 'burst')
      m.cues.push('pulse')
    }
  } else if (a.mode === 'burst') {
    if (!a.hit)
      for (const delay of [0, 0.11, 0.22]) {
        const shot = burstAt(s, a, delay)
        if (!shot || norm(delta(s, shot)) > laneRadius) continue
        a.hit = true
        m.armor = --a.health * 50
        m.cues.push('damage')
        if (!a.health) return miss(s, 'Both protection bars lost')
        break
      }
    if (time >= a.duration) {
      a.passes++
      attackPhase(s, a, 'exposed')
    }
  } else if (a.mode === 'exposed') {
    if (time >= fight.opening) attackPhase(s, a, 'tracking')
    else {
      for (const key of ['left', 'right'] as const) {
        if (!a[key]) target(m, key, offset(a.drone, point(key === 'left' ? -13 : 13)), a.velocity)
      }
    }
  }
  weapons(s, m, { fire: i.fire })
  if (m.contactPoint === 'left' || m.contactPoint === 'right') {
    const side = m.contactPoint
    a[side] = true
    a.kick = side === 'left' ? -1 : 1
    a.shift += 22 * a.kick
    award(m, 600, 'Gun disabled')
    if (attackHits(a) === 2) {
      attackPhase(s, a, 'disarmed')
      say(s, 'net')
    } else attackPhase(s, a, 'tracking')
  }
}

export function overNet(a: Attack) {
  return across(a.drone, net) <= net.radius
}

function recoverJoint(s: Flight, m: Mission, i: Controls) {
  const c = s.chapter!,
    a = c.attack!
  if (a.mode === 'caught') return
  const d = delta(s, a.drone),
    range = Math.hypot(d.x, d.z)
  const normal = unit(point(d.x, 0, d.z))
  const closing = s.vx * normal.x + s.vz * normal.z
  // The drone flees the approaching pilot, never the opposite way
  // around. A wide pass or a push from the wrong side can miss the net.
  const push = (i.throttle ?? 0) > 0 && range < 205 && closing > 3
  const flee = push ? clamp(closing * 0.79, 5, 18) : 0
  for (const k of ['x', 'z'] as const) {
    a.velocity[k] = mix(a.velocity[k], normal[k] * flee, 1 - Math.exp(-STEP * 3))
    a.drone[k] += a.velocity[k] * STEP
  }
  a.bank = clamp(a.velocity.x * 0.04, -0.65, 0.65)
  const open = overNet(a)
  if (open && s.lesson!.skill === 'net') s.lesson = lesson('motor', s.ticks)
  if (s.lesson!.skill === 'motor' && open) {
    target(m, 'motor', offset(a.drone, point(0, -7)), a.velocity)
    target(m, 'joint', offset(a.drone, point(0, 8)), a.velocity)
  } else if (!open && m.targets.length) {
    m.targets.length = 0
    m.contactPoint = undefined
  }
  weapons(s, m, { fire: i.fire })
  if (m.contactPoint === 'joint') return miss(s, 'Steering joint damaged')
  if (m.contactPoint === 'motor') {
    if (!open) return miss(s, 'Drone missed the net')
    attackPhase(s, a, 'caught')
    c.recovered = s.ticks
    say(s, 'caught', 'hook')
    award(m, 1200, 'Joint recovered')
    m.rounds.length = 0
    m.cues.push('catch')
    rigRescue(s, m, { ...hookOrigin })
  }
}

export const bridgeTargets = {
  recording: { x: -63, h: 28, z: bridgeZ },
  radar: { x: 60, h: 113, z: bridgeZ + 5 },
}

export function bridgePoint(route: Choice, t: number) {
  const side = route === 'recording' ? -1 : 1
  const shift = 10 * Math.sin(t * 0.46)
  return {
    at: offset(bridgeTargets[route], point(side * shift)),
    velocity: point(side * 4.6 * Math.cos(t * 0.46)),
  }
}
function bridge(s: Flight, m: Mission, i: Controls) {
  const c = s.chapter!
  if (c.choice) return
  const toSpan = delta(s, point(0, 70, bridgeZ))
  const facing = dot(unit(toSpan), m.axes.forward)
  if (!c.choiceAt) {
    if (facing > 0.82 && since(s, c.rescued!) >= 3.1) {
      c.choiceAt = s.ticks
      say(s, 'choice')
    }
    return
  }
  if (since(s, c.choiceAt) < captions.choice[2]) return
  if (!c.deadline && norm(toSpan) <= choiceRange && facing > 0.74)
    c.deadline = s.ticks + Math.round(chapter.choice.seconds / STEP)
  if (c.deadline && s.ticks >= c.deadline) return miss(s, 'Both drones escaped')
  for (const key of chapter.choice.options) {
    const p = bridgePoint(key, s.ticks * STEP)
    target(m, key, p.at, p.velocity)
  }
  weapons(s, m, { fire: !!c.deadline && i.fire })
  const route = m.contactPoint
  if (route === 'recording' || route === 'radar') {
    c.choice = route
    c.choiceTick = s.ticks
    m.phase = 'return'
    m.approach = { ...deckH }
    m.returnAt = s.ticks
    m.targets.length = m.rounds.length = 0
    m.contactPoint = undefined
    award(m, 1250, 'Bridge clear')
  }
}

function returnFlight(s: Flight, m: Mission, i: Controls) {
  const c = s.chapter!
  if (c.choice && !c.consequence && s.ticks >= c.deadline!) {
    c.consequence = s.ticks
    say(s, c.choice, 'channel', 'return')
  }
  const distance = across(s, deckH)
  if (s.lesson!.skill === 'return' && !c.headingHome && distance < bridgeZ - choiceRange - 150)
    c.headingHome = s.ticks
  // Enter the descent only on a deliberate reverse or downward command
  // with the pilot already above the deck. Preserve every velocity.
  if (
    s.lesson!.skill === 'return' &&
    distance <= homeRadius &&
    s.h >= approachHeight.min &&
    s.h <= approachHeight.max &&
    Math.hypot(s.vx, s.vz) <= releaseSpeed &&
    Math.abs(s.v) < 70 &&
    ((i.lift ?? 0) < 0 || (i.throttle ?? 0) < 0)
  ) {
    m.phase = 'deck'
    m.elapsed = 0
    s.calls = s.boost = s.pose = 0
    s.thrust = false
    m.twr = 0
    s.lesson = lesson('land', s.ticks)
  }
}

function strip(s: Flight, m: Mission) {
  if (s.lesson!.skill === 'approachPost' && s.boost && s.z >= 75) s.lesson = lesson('sideBoost', s.ticks)
  if (s.z < testPost.z) return
  const aimed = dot(m.axes.forward, unit(delta(s, testSix))) > 0.987
  if (!aimed || Math.abs(s.x) < sideClear || !s.boost || !m.sliding || s.lesson!.skill !== 'sideBoost')
    return miss(s, !aimed ? 'The six left the sight' : 'Post not cleared under side boost')
  const contact = s.chapter!.landing!
  Object.assign(s, { x: contact.x, z: contact.z, h: contact.h, v: 0, vx: 0, vz: 0, thrust: false, boost: 0 })
  m.phase = 'deck'
  m.touchdown = contact.touchdown
  m.flare = contact.flare
  m.reserve = contact.reserve
  s.status = 'save'
}

export function harborStep(s: Flight, m: Mission, i: Controls) {
  const c = s.chapter!,
    skill = s.lesson!.skill
  // The lift is a physical support before launch. It imparts no motion.
  if (skill === 'thrust' && !s.vz && !s.vx && !s.v && !i.boost && !i.throttle && !i.lift && !i.x) {
    turn(m.axes, i, 1)
    return
  }
  channelFlight(s, m, i)
  if ((m.cable || returns(skill)) && !m.range) {
    m.charging = false
    weapons(s, m, {})
  }
  if (s.h <= 0) return miss(s, 'Water impact')
  if (onStrip(s)) return strip(s, m)
  if (skill === 'thrust' && s.h < 16 && s.z < channel.endOfShip) return miss(s, 'Deck collision')
  if (skill === 'thrust' && s.z >= channel.endOfShip) {
    c.track = undefined
    s.lesson = lesson('open', s.ticks)
    m.cues.push('clear')
  } else if (skill === 'open' && s.z >= wallZ) {
    c.wall = s.ticks
    s.lesson = lesson('reverse', s.ticks)
  } else if (skill === 'reverse' && !s.boost && (i.throttle ?? 0) < 0 && Math.abs(s.vz) < releaseSpeed) {
    c.wake = s.x
    s.lesson = lesson('cross', s.ticks)
  } else if (skill === 'cross' && !s.boost && i.x && Math.abs(s.x - c.wake!) >= wakeWidth) {
    say(s, 'boat', 'seen')
    s.lesson = lesson('evade', s.ticks)
    c.attack = newAttack(s)
  } else if (firedAt(skill)) attack(s, m, i)
  else if (netCatch(skill)) recoverJoint(s, m, i)
  else if (m.cable) {
    const direction = mapAxes(
      m,
      i.x * m.axes.right.x + (i.throttle ?? 0) * m.axes.forward.x,
      i.x * m.axes.right.z + (i.throttle ?? 0) * m.axes.forward.z,
    )
    if (cableStep(s, m, { ...i, ...direction })) {
      c.rescued = s.ticks
      say(s, 'clear')
      award(m, 1250, 'Pilot secured')
    }
  } else if (skill === 'bridge') bridge(s, m, i)
  else if (returns(skill)) returnFlight(s, m, i)
  else coolEmitters(s)
}
