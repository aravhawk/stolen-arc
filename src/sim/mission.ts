import { drive, freeSlide, gate, gateHeight, insideGate, maneuver, worldAxes } from './handling'
import { dropPitch, turn } from './look'
import { steadying } from './assists'
import { learn, lesson, rescuing } from './training'
import type { Cable } from './cable'
import { chapter } from '../content/chapter'
import { latchCaptions, handFlying, say, type WeakPoint } from './chapter'
import { harborStep, channelFlight, miss } from './harbor'
import { onBench } from '../content/training'
import { loadout } from './campaign'
import { structureHit } from './structures'
import { sites, siteName, radius as landingRadius } from './sites'
import { aboard, contact } from './footprint'
import { recovering, ramAcceleration, ramLimit, ramResponse, type RamStrike } from './ram'
import {
  advanceCanopies,
  bearingLoad,
  releasing,
  rescue,
  type Crew,
  type FallingCrew,
} from './rescue'
import type { Hazard } from './hazards'
import { pressureFront, vent, type Breakup } from './gunship'
import { ignition, reaching } from './guidance'
import { burnWindow, descend, reserveFor } from './landing'
import { equipped, theatres, wavePlan } from './campaign'
import {
  G,
  STEP,
  clamp,
  count,
  tick,
  inputOverrides,
  altitudeCallouts,
  callouts,
  boots,
  roll,
  seating,
  faceAge,
  senseLoad,
  type Flight,
  type Input,
} from './flight'
import {
  award,
  coolEmitters,
  enemies,
  spawn,
  wave,
  weapons,
  type Actions,
  type Blast,
  type Cue,
  type Round,
  type Target,
} from './encounter'
import {
  clearance,
  dot,
  frame,
  offset,
  orient,
  point,
  soleHeight,
  surface,
  type Frame,
  type Point,
} from './navigation'

export type Controls = Input &
  Actions &
  Partial<Record<'yaw' | 'pitch' | 'roll' | 'lift' | 'throttle', number>>
export type Deflection = Point & {
  tick: number
  incoming?: Point
  surface?: { normal: Point; slide: Point; velocity: Point; speed: number; age: number }
}
export type Mission = {
  phase: 'combat' | 'return' | 'deck'
  axes: Frame
  quick: boolean
  transfer?: {
    pose: number
    cant: number
    yaw: number
    brace: number
    idle: number
    travel: number
    pressure: number
    armed: boolean
  }
  drill?: boolean
  range?: boolean
  cable?: Cable
  contactPoint?: WeakPoint
  lastSafe?: number
  ignitionTicks?: number
  wave: number
  elapsed: number
  searchTicks: number
  serial: number
  bearing: number
  twr: number
  jetTrim: Point
  drive?: { velocity: Point; response: number; limit: number }
  sliding?: boolean
  forwardBoost?: boolean
  reverseStroke: number
  trimX: number
  trimZ: number
  fuel: number
  reserve: number
  shieldPhases: number
  flak?: Point
  nextFlak: number
  hazards: Hazard[]
  nextStrike: number
  completed: number
  barrage: number
  targets: Target[]
  rounds: Round[]
  deflections: Deflection[]
  blasts: Blast[]
  wreck?: Breakup
  cues: Cue[]
  pod?: FallingCrew
  chute?: Crew
  deployed: Crew[]
  rescued: number
  lost: number
  armor: number
  hull: number
  charge: number
  reload: number
  cycle: number
  trigger: boolean
  charging: boolean
  extension: number
  pulseAt?: number
  pulseAim?: Point
  locks: number[]
  paintTime: number
  railTravel: number
  beam: number
  beamStroke: number
  beamEnd?: Point
  shield: number
  guard: number
  ramAt?: number
  ramLock?: number
  strike?: RamStrike
  ram: number
  fist: number
  dodge: number
  dodgeSide: number
  evasion: number
  score: number
  peak: number
  combo: number
  chainTime: number
  notice: string
  noticeTime: number
  approach?: Point
  returnAt?: number
  finalAt?: number
  ignitionGap?: number
  ignitionHeight?: number
  flare?: number
  touchdown?: number
  reason: string
  airframeImpact?: { tick: number; speed: number; normal: Point; shielded: boolean }
}
// Finish the last freefall step before admitting power to the flight
// controller. Wrist selection and boost share the same control channel.
function takeFlight(s: Flight) {
  s.yaw = s.spin = s.heat = s.boost = 0
  s.hot = false
  s.relighting = false
  s.thrust = true
}

function initialize(s: Flight, quick: boolean) {
  if (quick) {
    s.parts.forEach((p) => (p.locked = true))
    s.h = theatres[s.run.theatre].entry
    s.v = 0
    s.vz = 70
  }
  if (quick || !seating(s)) {
    s.bank = 0
    takeFlight(s)
  }
  const m: Mission = {
    phase: 'combat',
    quick,
    axes: frame(),
    wave: 0,
    elapsed: 0,
    searchTicks: 0,
    serial: 1,
    bearing: 0,
    twr: 1,
    jetTrim: point(0, 1),
    reverseStroke: 0,
    trimX: 0,
    trimZ: 0,
    fuel: 1,
    reserve: reserveFor(s),
    shieldPhases: 0,
    nextFlak: 0,
    hazards: [],
    nextStrike: 0,
    completed: 0,
    barrage: 0,
    targets: [],
    rounds: [],
    deflections: [],
    blasts: [],
    cues: [],
    rescued: 0,
    deployed: [],
    lost: 0,
    armor: 100,
    hull: 100,
    charge: 50,
    reload: 0,
    cycle: 0,
    trigger: false,
    charging: false,
    extension: 0,
    locks: [],
    paintTime: 0,
    railTravel: 0,
    beam: 0,
    beamStroke: 0,
    shield: 0,
    guard: 0,
    ram: 0,
    fist: 0,
    dodge: 0,
    dodgeSide: 0,
    evasion: 0,
    score: 0,
    peak: 0,
    combo: 0,
    chainTime: 0,
    notice: '',
    noticeTime: 0,
    reason: '',
  }
  s.mission = m
  return m
}
export function sortie(s: Flight, quick = false, clean = true) {
  const m = initialize(s, quick)
  if (!quick) s.events.push({ kind: 'say', line: 'Suit online', delay: 0.34 })
  if (!quick) award(m, clean ? 2000 : 800, clean ? 'Perfect assembly' : 'Suit online', clean ? 5 : 2)
  if (s.assembly !== undefined) orient(m.axes, 0, dropPitch, 0)
  if (!s.run.firstJump) wave(s, m, 1)
  else m.nextStrike = Infinity
  return m
}

// Re-enter the same approach every retry, including the phase of the
// swell. The regular deck integrator, radio and touchdown rules take over.
export function landingDrill(s: Flight) {
  const m = initialize(s, true)
  m.phase = 'deck'
  m.drill = true
  m.twr = 0
  s.phaseOffset = 4 + s.run.theatre * 6.5
  const [x, z] = sites[s.run.site ?? 0].drill
  s.x = x
  s.z = z
  s.vx = s.vz = 0
  s.v = 70
  s.h = surface(s.phaseOffset, s.x, s.z, s.run.site) + soleHeight + 246
  s.thrust = false
  s.events.push({ kind: 'say', line: 'On final' })
  return m
}
// Maximum specific force for a normal vector change, in m/s².
const cruiseForce = 182
// The knees unbend over 48 ticks. Preserve any load the first
// boot was carrying while the manifold opens, even on a direct return.
function authority(m: Mission, rating: number) {
  const t = m.transfer
  if (!t) return rating
  const fraction = Math.min(1, m.elapsed / (48 * STEP))
  t.travel = fraction * fraction * (3 - 2 * fraction)
  const limit = t.idle + (rating - t.idle) * t.travel
  t.pressure = limit / rating
  return limit
}

function interlock(s: Flight, m: Mission) {
  if (!m.transfer) return
  if (Math.round(faceAge(s) / STEP) === 0) m.cues.push('interlock')
  if (m.transfer.travel === 1) m.transfer = undefined
  else if (m.extension === 1) m.transfer.armed = true
}
function fly(s: Flight, m: Mission, i: Controls) {
  const { suit } = s.run
  const f = m.axes
  turn(f, i, suit.agility)
  m.evasion = Math.max(0, m.evasion - STEP)
  m.dodge = Math.max(0, m.dodge - STEP)
  const side = +i.right - +i.left
  if (side && !m.evasion) {
    m.dodge = 0.48
    m.evasion = 1.05 / suit.agility
    m.dodgeSide = side
    m.cues.push('roll')
  }
  if (m.dodge && m.ram) {
    m.ram = 0
    m.ramAt = undefined
  }
  s.bank += (i.x * 0.56 + clamp(i.yaw || 0, -1, 1) * 0.44 - s.bank) * STEP * 7
  s.boost = i.boost && !m.ram && m.fuel > 0 ? 2 : 0
  m.fuel = clamp(m.fuel + STEP * (s.boost ? -0.125 / suit.fuel : i.boost ? 0 : 0.25), 0, 1)
  const boostSpeed = s.run.firstJump ? 110 : suit.boost
  // New marks can redirect a commanded boost. Preserve speed on a
  // diagonal and never infer a vector from a target or a camera marker.
  const sideJet = s.boost && equipped(suit, 'strafe') ? i.x : 0
  const verticalJet = s.boost && equipped(suit, 'climb') ? i.lift ?? 0 : 0
  // From rest the initial stick direction chooses the boost vector.
  // Deflect the independent heel during a forward burn and keep the
  // other heel lit, just as on the workshop test strip.
  const ahead = verticalJet ? i.throttle ?? 0 : sideJet ? i.throttle || Number(!!m.forwardBoost) : 1
  m.forwardBoost = !!s.boost && ahead > 0
  const jet = boostSpeed / Math.max(1, Math.hypot(ahead, sideJet, verticalJet))
  const forward = m.ram ? ramLimit : s.boost ? jet * ahead : (i.throttle || 0) * 135
  const strafe = (s.boost ? jet * sideJet : i.x * 85) + (m.dodge ? m.dodgeSide * 160 : 0)
  let v = offset(offset(point(), f.forward, forward), f.right, strafe)
  v = offset(v, f.up, verticalJet ? jet * verticalJet : (i.lift || 0) * 90)
  const rating = m.ram ? ramAcceleration : m.dodge ? 379 :
    s.boost ? 421 * suit.agility : cruiseForce * suit.agility
  const limit = authority(m, rating)
  const coast = !forward && !strafe && !i.lift
  const response = coast ? (steadying(i) ? 3.91 : 0.65) :
    m.ram ? ramResponse : m.dodge ? 13 : s.boost ? 5.1 : 3.91
  if (coast && bearingLoad(m)) {
    // Do not fight the joined bodies' momentum during handover.
    v = point(s.vx, -s.v, s.vz)
  }
  drive(s, m, freeSlide(s, m, v, i.x, !!sideJet), response, limit, coast)
  // Slew past neutral before reversing flow. A diagonal descent only
  // needs a partial stroke until the force clears the shoulder line.
  const downward = -dot(m.jetTrim, f.up)
  // Strip the reverse command throughout a recovery. A valve that
  // travelled unseen during handover would throw the wrists through
  // the entire stroke on the frame that the interlock clears.
  const targetStroke =
    s.boost || m.dodge || m.beam || m.ram || m.shield || m.extension || reaching(s)
      ? 0
      : clamp((downward - 0.044) / 0.539, 0, 1)
  const travel = STEP / 0.151
  m.reverseStroke += clamp(targetStroke - m.reverseStroke, -travel, travel)
  s.pose = clamp(forward / 150, 0, 1)
  s.thrust = true
}
function home(s: Flight, m: Mission, i: Controls) {
  maneuver(s, m, i, false)
  if (gateHeight(s) <= gate.max + 90 && Math.hypot(s.x, s.z) <= 90 &&
      (m.finalAt === undefined || m.finalAt < (m.returnAt ?? 0))) {
    m.finalAt = s.ticks
    s.events.push({ kind: 'say', line: 'On final' })
  }
  // The player must command descent at the gate. Coasting over it does
  // not change the controls, the velocity or the landing aim point.
  if ((i.lift ?? 0) < 0 && insideGate(s)) {
    m.phase = 'deck'
    s.calls = 0
    m.elapsed = 0
    s.thrust = false
    s.boost = 0
    s.pose = 0
    m.twr = 0
  }
}

// Only the player can leave the completed exercise. The caller stops
// the clock at each boundary, so wall-clock reading time is not recorded
// as pilot input. Replays advance to the same starting state in one tick.
function beginExercise(s: Flight) {
  const previous = s.mission!
  const after = s.lesson!.pause
  const m = initialize(s, false)
  m.nextStrike = Infinity
  m.score = previous.score
  m.peak = previous.peak
  s.ticks++
  s.calls = s.pose = s.bank = s.brace = 0
  s.v = s.vx = s.vz = 0
  m.rescued = previous.rescued
  s.thrust = false
  s.boost = s.heat = 0
  s.hot = false
  if (after === 'burn' || after === 'land') {
    m.range = true
    s.lesson = lesson(after === 'land' ? 'takeJoint' : 'testBoot', s.ticks)
  } else if (after === 'lead') {
    s.lesson = lesson('thrust', s.ticks)
    s.chapter!.launched = s.ticks
    say(s, 'doors')
    s.h = chapter.channel.height
    s.z = 110
    s.x = 0
    m.wave = 1
  } else {
    s.lesson = lesson('approachPost', s.ticks)
    s.run = { ...s.run, suit: loadout([2, 2, 2, 2, 2]) }
    s.h = chapter.channel.height
    s.z = s.x = 0
    m.wave = 1
  }
}

function rangeStep(s: Flight, m: Mission, i: Controls) {
  if (onBench(s.lesson?.skill)) return
  if (!m.wave) {
    m.wave = 1
    const [x, h, z] = chapter.range.stationary
    spawn(m, 'drone', point(s.x + x, s.h + h, s.z + z), 20, Infinity)
  }
  // No movement inputs change position on the bench. Use exactly the
  // same sights, emitter charge, projectile and impact path as flight.
  if (s.chapter?.resumedPractice) {
    channelFlight(s, m, i)
    if (s.h <= 0) return miss(s, 'Water impact')
  } else turn(m.axes, i, 1)
  if (s.lesson?.skill === 'lead' && m.wave === 1) {
    m.wave = 2
    m.elapsed = 0
    m.rounds.length = 0
    const [x, h, z] = chapter.range.moving
    spawn(m, 'drone', point(s.x + x, s.h + h, s.z + z), 20, Infinity)
  }
  const armed = s.lesson?.skill !== 'aim' && !s.lesson?.confirmed
  weapons(s, m, { fire: armed && i.fire })
  enemies(s, m)
}

export function landing(s: Flight, m: Mission, i: Controls) {
  const { vx, vz } = s
  const burning = i.burn && m.reserve > 1e-8
  const axis = worldAxes(m, i.x, i.z)
  const { before, after, initial, acceleration, flare, gap, spent, headroom } = descend(
    s,
    axis.x,
    axis.z,
    burning ? m.reserve : 0,
    i.burn || steadying(i),
  )
  m.reserve -= spent
  if (gap !== undefined) {
    m.ignitionTicks = headroom
    m.ignitionGap = gap
    m.ignitionHeight = before
  }
  s.bank += (i.x - s.bank) * STEP * 5
  s.thrust = burning
  // Actual lateral acceleration, including crosswind and residual drift.
  m.trimX = (s.vx - vx) / STEP
  m.trimZ = (s.vz - vz) / STEP
  m.twr = s.thrust ? clamp(1 - acceleration / G, 0, 4) : 0
  if (s.lesson?.skill === 'burn' && m.finalAt === undefined && before < 310) {
    m.finalAt = s.ticks
    s.events.push({ kind: 'say', line: 'On final' })
  }
  altitudeCallouts(s, before, after)
  if (!s.thrust && m.reserve > 1e-8 && (s.calls < 4 || m.drill || s.run.firstJump)) {
    const available = ignition(s).available
    if ((m.drill || s.run.firstJump) && available >= 0) m.lastSafe = s.ticks
    if (s.calls < 4 && Number.isFinite(available)) {
      // The last call follows the same window as the sight. There is
      // no need to project fuel exhaustion during the high approach.
      callouts(s, available, available <= 30 && burnWindow(s, available).open)
    }
  }
  if (flare !== undefined && flare >= 0 && m.flare === undefined) m.flare = flare
  if (after > 0) return
  const at = contact(s)
  if (!aboard(at, s.run.site)) return
  // Below the lip, use the actual support geometry, not an infinitely
  // deep extrusion of the landing zone.
  if (s.run.site && before < 0) return
  const miss = Math.hypot(at.x, at.aft)
  const radius = landingRadius(s.run)
  m.touchdown = Math.sqrt(Math.max(0, initial * initial + 2 * acceleration * Math.max(0, before)))
  if (miss <= radius && m.touchdown <= 6 && Math.hypot(s.vx, s.vz) <= 6 && m.flare !== undefined) {
    s.status = 'save'
    award(
      m,
      Math.round(m.hull * 10 + 100 * (10 - miss) + 2000 / (1 + m.flare * 0.2)),
      'Landed',
      m.flare < 5 ? 5 : 2,
    )
  } else {
    s.status = 'impact'
    m.reason = miss > radius ? 'Outside landing zone' : 'Hard touchdown'
  }
  s.h -= clearance(s)
}
export function missionTick(s: Flight, i: Controls) {
  if (s.status !== 'fall') return
  if (s.lesson?.pause) {
    beginExercise(s)
    return
  }
  integrate(s, i)
  if (s.lesson) learn(s, i)
}

function integrate(s: Flight, i: Controls) {
  const m = s.mission
  const previous = s.run.site && s.h < 505 ? point(s.x, s.h, s.z) : undefined
  if (!m) {
    tick(s, i)
    if (s.chapter) latchCaptions(s)
    if (previous && structureHit(s, previous)) return
    if (s.events.some((e) => e.kind === 'bounce') || s.parts.some((p) => !p.locked && p.h > s.h + 5.5))
      s.deflected = true
    if (count(s) === 7 && s.status === 'fall') sortie(s, false, !s.deflected)
    return
  }
  // Acquire the first wave as soon as contact closes. Keep flight
  // control on the loaded actuators until the last jaw seats.
  if (seating(s)) {
    const available = boots(s)
    tick(s, i)
    if (previous) structureHit(s, previous)
    // The patrol is staged on probe contact. An arrest or water strike
    // before load transfer still belongs to the drop, with no wave award.
    if (s.status !== 'fall') s.mission = undefined
    else if (!seating(s)) {
      m.twr = s.thrust ? 2 * available : 1
      const idle = G * m.twr
      m.transfer = {
        pose: s.pose,
        cant: roll(s.spin),
        yaw: Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw)),
        brace: s.brace,
        idle,
        travel: 0,
        pressure: idle / (cruiseForce * s.run.suit.agility),
        armed: false,
      }
      takeFlight(s)
    }
    return
  }
  const { vx, v, vz } = s
  s.overrides = inputOverrides(i)
  s.ticks++
  m.elapsed += STEP
  m.chainTime = Math.max(0, m.chainTime - STEP)
  if (!m.chainTime) m.combo = 0
  m.noticeTime = Math.max(0, m.noticeTime - STEP)
  m.blasts = m.blasts.filter((b) => (b.age += STEP) < 1.4)
  if (m.deflections.length) m.deflections = m.deflections.filter((p) => (s.ticks - p.tick) * STEP < 0.42)
  if (m.wreck) vent(m, STEP)
  if (m.strike && (s.ticks - m.strike.tick) * STEP > 0.4) {
    m.strike = undefined
    m.ramAt = undefined
  }
  if (m.range) {
    rangeStep(s, m, i)
    return
  }
  if (handFlying(s)) {
    harborStep(s, m, i)
    senseLoad(s, s.vx - vx, s.v - v, s.vz - vz)
    return
  }
  if ((s.lesson?.skill === 'align' || (s.lesson?.skill === 'boost' && s.lesson.confirmed)) && m.phase === 'combat') {
    m.phase = 'deck'
    m.elapsed = 0
    s.boost = 0
    s.thrust = false
    s.calls = 0
  }
  if (m.phase === 'combat') {
    const start = point(s.x, s.h, s.z)
    if (rescuing(m) && !bearingLoad(m)) {
      m.ram = 0
      m.ramAt = undefined
      maneuver(s, m, i, true)
    }
    else fly(s, m, i)
    if (previous && structureHit(s, previous)) return
    const axis = worldAxes(m, i.x, i.z)
    const saved = rescue(s, m, { ...axis, h: i.lift ?? 0 })
    if (saved) award(m, 1250, 'Pilot secured', 4)
    weapons(s, m, s.lesson ? { fire: s.lesson.skill === 'shoot' && i.fire } : i, start)
    interlock(s, m)
    enemies(s, m, start)
    const theatre = theatres[s.run.theatre]
    if (s.run.firstJump && m.lost) {
      s.status = 'impact'
      m.reason = 'Pilot lost'
    } else if (m.lost === theatre.pods && theatre.id === 'convoy' && s.run.mode !== 'endless') {
      s.status = 'impact'
      m.reason = 'All pilots lost'
    } else if (!m.hull || !m.armor) {
      s.status = 'impact'
      m.reason = !m.hull
        ? siteName(s.run.site) + ' lost'
        : m.airframeImpact?.tick === s.ticks && !m.airframeImpact.shielded
          ? 'Midair collision'
          : 'Armor breached'
    } else if (!m.targets.length && !m.pod && m.barrage !== 1) {
      m.completed = m.wave
      if (s.run.firstJump && !m.rescued) {
        // Complete the current flight exercise before the next one.
      } else if (s.run.mode === 'endless') {
        const milestone = wavePlan(s.run, m.wave).milestone
        if (milestone) {
          m.hull = Math.min(100, m.hull + 30)
          m.armor = Math.min(100, m.armor + 25)
          m.cues.push('clear')
        }
        award(
          m,
          200 * m.wave,
          milestone ? 'Repair drop   Hull +30   Armor +25' : 'Wave clear',
          milestone ? 4 : 1,
        )
        wave(s, m, m.wave + 1)
      } else if (!s.run.firstJump && m.wave < theatre.waves) wave(s, m, m.wave + 1)
      else if (!releasing(m) && !recovering(s, m)) {
        m.phase = 'return'
        m.approach = point(0, sites[s.run.site ?? 0].datum + gate.max, 0)
        m.returnAt = s.ticks
        m.elapsed = 0
        m.cues.push('clear')
        m.beamStroke = m.beam = m.dodge = m.shield = m.ram = 0
        m.ramLock = undefined
        m.trigger = m.charging = false
        m.pulseAt = m.pulseAim = undefined
        m.extension = m.cycle = 0
        m.locks.length = m.railTravel = 0
        m.flak = undefined
        m.hazards = []
        m.rounds = []
        m.beamEnd = undefined
      }
    }
  } else {
    coolEmitters(s)
    advanceCanopies(s, m)
    if (m.phase === 'return') {
      home(s, m, i)
      interlock(s, m)
    } else landing(s, m, i)
    if (previous && s.status === 'fall' && structureHit(s, previous)) return
  }
  if (m.wreck) pressureFront(s, m)
  senseLoad(s, s.vx - vx, s.v - v, s.vz - vz)
  if (
    m.phase !== 'deck' &&
    clearance(s) <= 0 &&
    (!s.run.site || clearance(s) > -soleHeight) &&
    aboard(contact(s), s.run.site)
  ) {
    s.status = 'impact'
    m.reason = 'Deck collision'
  }
  if (s.h <= 0) {
    s.status = 'impact'
    m.reason = 'Water impact'
  }
}
