// Replay-only v1 physics at 462b30c. Never used to advance a live player.
import { sites, siteName } from '../sim/sites'
import { droneStep, pressureAt } from '../sim/traffic'
import { collision, ricochet } from '../sim/collision'
import { separation } from '../sim/rails'
import { releasing } from './rescue'
import { ramDuration, ramCycle, strike, resolveStrike } from '../sim/ram'
import { soundSpeed } from '../sim/air'
import { fragment, hazards } from '../sim/hazards'
import { clearFraction } from '../sim/visibility'
import { onWing, patrol, separate, shipFrame, train, slewGun, type Pointing, type Station } from '../sim/gunship'
import { chargeTime, pulseMount, pulsePeriod } from '../sim/emitters'
import { lead, reaching } from './guidance'
import { sequence, wavePlan } from './campaign'
import { STEP, clamp, type Flight } from './flight'
import { point, delta, dot, norm, offset, unit, speed, type Point } from '../sim/navigation'
import type { Mission, Deflection } from './mission'

export type Kind = 'drone' | 'turbine' | 'turret' | 'core' | 'strike' | 'seeker'
export type Target = Point & {
  kind: Kind
  id: number
  hp: number
  max: number
  cooldown: number
  velocity: Point
  origin: Point
  side?: number
  aim?: Pointing
  previousAim?: Pointing
}
export type Round = Point & {
  target: number
  direction: Point
  age: number
  trail: Point[]
  multi: boolean
} & ({ kind: 'salvo'; station: number } | { kind: 'bolt' | 'return' })
export type Cue =
  | 'interlock'
  | 'paint'
  | 'launch'
  | 'pulse'
  | 'beam'
  | 'ram'
  | 'strike'
  | 'collision'
  | 'parry'
  | 'redirect'
  | 'hit'
  | 'break'
  | 'rupture'
  | 'pressure'
  | 'alert'
  | 'damage'
  | 'catch'
  | 'roll'
  | 'clear'
  | 'charge'
  | 'thunder'
export type Blast = Point & { age: number; size: number; breach?: boolean }
export const grades = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS']
export const tier = (m: Mission) => Math.min(6, Math.floor(m.combo / 3))
export function award(m: Mission, base: number, title: string, chain = 1) {
  m.combo += chain
  m.peak = Math.max(m.peak, tier(m))
  m.chainTime = 7
  const gain = Math.round(base * (1 + tier(m) * 0.5))
  m.score += gain
  m.notice = title + '  +' + gain
  m.noticeTime = 1.5
}
export function spawn(m: Mission, kind: Kind, p: Point, hp: number, cooldown = 0) {
  const target = {
    ...p,
    velocity: point(),
    origin: point(p.x, p.h, p.z),
    kind,
    id: m.serial++,
    hp,
    max: hp,
    cooldown,
  }
  m.targets.push(target)
  return target
}
function mount(m: Mission, core: Point, kind: Station, side: number, hp: number, delay = 0) {
  const p = onWing(shipFrame(m), core, kind, side)
  const component: Target = spawn(m, kind, p, hp, delay)
  component.side = side
}
export function wave(s: Flight, m: Mission, stage: number) {
  m.wave = stage
  m.elapsed = m.searchTicks = m.barrage = 0
  m.flak = undefined
  m.nextFlak = 4
  m.nextStrike = 2.9 + ((s.run.seed + stage * 73) % 17) * 0.11
  const plan = wavePlan(s.run, stage)
  const random = sequence(s.run.seed ^ Math.imul(stage, 2654435761))
  const jitter = () => (s.run.seed ? random() - 0.5 : 0)
  m.shieldPhases = s.run.theatre === 3 && plan.boss ? (stage === 5 ? 2 : 1) : 0
  const { forward, right, up } = m.axes
  function ahead(x: number, y: number, z: number) {
    const p = offset(offset(offset(s, forward, z), right, x), up, y)
    p.h = Math.max(65, p.h)
    return p
  }
  if (plan.drones) {
    const n = plan.drones
    for (let i = 0; i < n; i++)
      spawn(
        m,
        'drone',
        ahead(
          (i % 2 ? 1 : -1) * (22 + Math.floor(i / 2) * 31),
          22 * Math.sin(i * 1.9),
          125 + i * 9 + jitter() * 60,
        ),
        36 + plan.armor * 3,
        3 + i * 0.65 + jitter(),
      )
  }
  if (plan.salvo) {
    m.barrage = 1
    for (let i = 0; i < plan.strikes; i++)
      spawn(
        m,
        'strike',
        ahead((i - 2.5) * 82, 100 + Math.sin(i * 3) * 68, 460 + jitter() * 120 + 92 * Math.cos(i * 2)),
        22,
      )
  }
  if (plan.boss) {
    const center = ahead(0, 0, 192)
    m.bearing = Math.atan2(forward.x, forward.z)
    spawn(m, 'core', center, 480 + plan.armor * 35)
    for (const side of [-1, 1]) {
      mount(m, center, 'turbine', side, 125)
      mount(m, center, 'turret', side, 80, side < 0 ? 2 : 3.4)
    }
  }
  if (plan.pod) {
    const p = ahead(-56 + jitter() * 120, 60, 170)
    p.h = Math.max(460, p.h)
    m.pod = {
      ...p,
      v: s.run.theatre === 1 ? 105 : 22,
      vx: s.run.theatre === 2 ? 26 * (stage % 2 ? 1 : -1) : 4,
      vz: 0,
    }
  }
}
export const salvoSpeed = 335
export const lockTime = 0.12

export const missile = (t: Target) => t.kind === 'strike' || t.kind === 'seeker'
export const protectedCore = (m: Mission, t: Target) =>
  t.kind === 'core' && m.targets.some((a) => a.kind === 'turbine' && a.hp > 0)
// At wave entry the two hardpoints are mirrors. A last-bit difference
// in sin/cos across JS engines must not steer a replay down the other wing.
// At fixed alignment this window amounts to less than 3 µm in range.
function betterLock(candidate: Target, current: Target | undefined, gain: number) {
  return !current || gain > 1e-10 || (Math.abs(gain) <= 1e-10 && candidate.id < current.id)
}
export function sight(s: Point, m: Mission, cos: number, range = 1300, ignore: number[] = []) {
  let result: Target | undefined,
    best = -Infinity
  for (const t of m.targets) {
    if (t.hp <= 0 || ignore.includes(t.id) || protectedCore(m, t)) continue
    const r = delta(s, t),
      dist = norm(r),
      alignment = dot(m.axes.forward, r) / (dist || 1)
    if (dist > range || alignment < cos) continue
    const weight = alignment - dist * 0.000045 + (missile(t) ? 0.014 : 0)
    if (betterLock(t, result, weight - best) && clearFraction(s, t, m) === 1) {
      result = t
      best = weight
    }
  }
  return result
}
// The next rail and the painted contact must agree through a crossing.
export function nextLock(s: Flight, m: Mission, inhibited = reaching(s)) {
  if (m.reload || m.locks.length >= s.run.suit.capacity || inhibited) return
  return sight(s, m, s.run.suit.cone, 1100, m.locks)
}

// Use the steering servo's own acquisition range for the edge caret.
export function trackTarget(s: Point, m: Mission) {
  return sight(s, m, -1, 10000)
}

const pulseRange = 960

// The visor and the emitters use the same acquisition envelope. The
// continuous beam can track a wider angle and has no time of flight.
export function directFire(s: Point, m: Mission) {
  return m.beam ? sight(s, m, 0.95, 1250) : sight(s, m, 0.969, pulseRange)
}

// Let brief crossings pass without changing the pilot's instructions.
// Turn first. The booster thrust is along the current nose, even when
// the tracking servo still has most of a reversal to fly.
export function pursuitCue(s: Flight, m: Mission, contact: Target) {
  if (m.searchTicks * STEP < 0.2) return
  const r = delta(s, contact)
  const distance = norm(r)
  if (distance <= pulseRange || dot(m.axes.forward, r) < 0.9 * distance) return 'track'
  // Releasing boost restores a quarter of the tank per second.
  return m.fuel <= 0 || (!s.boost && m.fuel < 0.2) ? 'close' : 'pursue'
}

function hit(s: Flight, m: Mission, t: Target, damage: number, style: string) {
  if (t.hp <= 0 || protectedCore(m, t)) return
  t.hp -= damage
  if (t.kind === 'core' && m.shieldPhases && t.hp <= (t.max * m.shieldPhases) / 3) {
    t.hp = (t.max * m.shieldPhases) / 3
    m.shieldPhases--
    const wing = shipFrame(m).right
    for (const side of [-1, 1]) {
      mount(m, t, 'turbine', side, 95)
      spawn(m, 'seeker', offset(t, wing, side * 40), 12)
    }
    m.cues.push('alert')
    m.notice = 'Shield restored. Break the turbines.'
    m.noticeTime = 2
  }
  if (t.hp <= 0) {
    m.cues.push(t.kind === 'core' ? 'rupture' : 'break')
    if (t.kind === 'turbine') fragment(s, m, t, t.velocity)
    if (t.kind === 'core') {
      m.wreck = separate(m, t)
      for (const turret of m.targets) {
        if (turret.kind !== 'turret' || turret.hp <= 0) continue
        turret.hp = 0
        m.blasts.push({ ...point(turret.x, turret.h, turret.z), age: 0, size: 13 })
      }
    }
    const fast = speed(s) >= soundSpeed(s.h)
    award(
      m,
      (t.kind === 'core' ? 1800 : missile(t) ? 220 : 320) * (fast ? 2 : 1) * (style === 'Salvo' ? 1.5 : 1),
      (fast ? 'Mach   ' : '') +
        (style === 'Ram' && m.strike
          ? 'Ram  ' + Math.round(m.strike.speed) + ' m/s'
          : style + ' / ' + t.kind),
      fast || style === 'Salvo' ? 2 : 1,
    )
    m.charge = Math.min(100, m.charge + 9)
  } else {
    m.cues.push('hit')
    if (style === 'Ram' && m.strike && !protectedCore(m, t)) {
      m.notice = 'Ram  ' + Math.round(m.strike.speed) + ' m/s'
      m.noticeTime = 1.2
    }
  }
  m.blasts.push({
    ...(style === 'Ram' && m.strike && t.hp > 0 ? m.strike.at : point(t.x, t.h, t.z)),
    age: 0,
    breach: style === 'Ram',
    size: t.hp > 0 ? 2 : t.kind === 'core' ? 42 : missile(t) ? 5 : 10,
  })
}
function shoot(m: Mission, kind: 'return' | 'bolt', p: Point, t?: Target, aim?: Point) {
  const dir = t ? unit(delta(p, aim ?? t)) : m.axes.forward
  m.rounds.push({
    ...point(p.x, p.h, p.z),
    kind,
    target: t?.id ?? -1,
    direction: { ...dir },
    age: 0,
    trail: [],
    multi: m.locks.length > 1,
  })
}
function ordnance(s: Flight, m: Mission) {
  for (const b of m.rounds) {
    const t = m.targets.find((a) => a.id === b.target && a.hp > 0)
    const bolt = b.kind === 'bolt'
    if (!bolt && !t) {
      b.age = 4
      continue
    }
    const travel = STEP * (bolt ? s.run.suit.velocity : b.kind === 'return' ? 550 : salvoSpeed)
    if (!bolt) {
      b.trail.unshift(point(b.x, b.h, b.z))
      if (b.trail.length > 30) b.trail.pop()
    }
    if (t) {
      const r = delta(b, t)
      const pass = clamp(dot(r, b.direction), 0, travel)
      const radius = t.kind === 'core' ? 10 : t.kind === 'turbine' ? 6 : t.kind === 'drone' ? 3.5 : 2
      if (bolt ? norm(offset(r, b.direction, -pass)) <= radius : norm(r) < travel + 2) {
        hit(
          s,
          m,
          t,
          bolt ? s.run.suit.damage : b.kind === 'return' ? 165 : 64,
          b.kind === 'return' ? 'Return' : bolt ? 'Twin pulse' : b.multi ? 'Salvo' : 'Missile',
        )
        b.age = 4
        continue
      }
      if (!bolt) {
        const eta = Math.min(0.78, norm(r) / salvoSpeed)
        const course = unit(offset(r, t.velocity, eta * 0.83))
        const authority = clamp(b.age * 11, 0.07, 1)
        const rate = (24 - s.run.suit.tracking * 31) * authority
        b.direction = unit(offset(b.direction, delta(b.direction, course), 1 - Math.exp(-rate * STEP)))
      }
    }
    const next = offset(b, b.direction, travel)
    const clear = clearFraction(b, next, m, t?.kind === 'core')
    if (clear < 1) {
      const point = offset(b, b.direction, travel * clear)
      m.blasts.push({ ...point, age: 0, size: bolt ? 2 : 5 })
      b.age = 4
      continue
    }
    Object.assign(b, next)
    b.age += STEP
  }
  m.rounds = m.rounds.filter((b) => b.age < 4)
}
export type Actions = Partial<
  Record<'fire' | 'paint' | 'beam' | 'shield' | 'ram' | 'boost' | 'assist' | 'track', boolean>
>
const coolingRate = 0.43
export const resetHeat = 0.24
export function cutoutTime(s: Flight) {
  if (!s.hot) return 0
  // The next shot is allowed on the first tick strictly below the reset line.
  return (1 + Math.floor((s.heat - resetHeat) / (STEP * coolingRate))) * STEP
}
export function coolEmitters(s: Flight) {
  s.heat = Math.max(0, s.heat - STEP * coolingRate)
  if (s.heat < resetHeat) s.hot = false
}

export function weapons(s: Flight, m: Mission, i: Actions, from?: Point) {
  const { suit } = s.run
  const crossing = !!m.ram
  // Exact multiples of the fixed step can retain a tiny positive residue.
  // Don't hold an input for a whole extra tick at that boundary.
  for (const key of ['reload', 'cycle', 'paintTime', 'shield', 'guard', 'ram', 'fist', 'beam'] as const)
    m[key] = m[key] <= STEP + 1e-10 ? 0 : m[key] - STEP
  m.charge = Math.min(100, m.charge + (m.beam ? 0 : STEP * suit.charge))
  if (i.shield && !m.guard) {
    m.guard = 1.6
    m.shield = suit.parry
    m.cues.push('parry')
  }
  const safe = reaching(s)
  if (safe) {
    m.ram = m.beam = 0
    m.ramAt = undefined
    if (!i.paint) m.locks.length = 0
  }
  if (!safe && crossing && from) strike(s, m, from, (target, damage) => hit(s, m, target, damage, 'Ram'))
  if (!m.ram) m.ramLock = undefined
  if (!m.fist) m.ramAt = undefined
  if (!safe && i.ram && !m.fist && !m.beam && !m.dodge && !releasing(m) && !(m.pod && i.assist)) {
    m.fist = ramCycle
    m.ramAt = s.ticks
    m.ram = ramDuration
    // Acquire on the input edge, before this tick's displacement can
    // sweep a fast crossing target out of the displayed gate.
    const origin = from ?? s
    const victim = directFire(origin, m)
    m.ramLock = victim && norm(delta(origin, victim)) <= 165 ? victim.id : undefined
    m.cues.push('ram')
  }
  if (!safe && !m.ram && i.beam && m.charge >= 100 && !m.beam) {
    m.beam = suit.beam
    m.charge = 0
    m.cues.push('beam')
  }
  // Damage and light respond on the command edge. The body takes
  // time to pitch into the beam, then to recover from the recoil.
  m.beamStroke = clamp(m.beamStroke + (m.beam ? STEP / 0.138 : -STEP / 0.208), 0, 1)
  m.locks = m.locks.filter((id) => m.targets.some((t) => t.id === id && t.hp > 0))
  if (i.paint && !m.paintTime) {
    const t = nextLock(s, m, safe)
    if (t) {
      m.locks.push(t.id)
      m.cues.push('paint')
      m.paintTime = lockTime
    }
  }
  const release = !i.paint && m.locks.length ? m.locks : undefined
  if (release) {
    m.locks = []
    m.reload = suit.reload
    m.cues.push('launch')
  }
  // Carry the travel in the recording so a scrub through a partial
  // stroke reproduces both the lift and the post-launch dwell.
  const ejecting = suit.reload - m.reload < 0.092
  const stroke = ejecting ? STEP / 0.0105 : m.locks.length && !safe ? STEP / lockTime : -STEP / 0.196
  m.railTravel = clamp(m.railTravel + stroke, 0, 1)

  const aim = safe || m.ram ? undefined : directFire(s, m)
  m.searchTicks = aim || safe || m.ram || !m.targets.length || (i.assist && m.pod) ? 0 : m.searchTicks + 1

  // Commit a short tap to a single charged pair. A rescue, beam or
  // thermal cutoff can still interrupt it before ignition.
  const firing = !safe && !m.ram && (i.fire || m.charging) && !s.hot && !m.beam
  if (firing) {
    // Start charging on the press. A wrist still spread for freefall
    // can need up to seven extra ticks to reach the firing line.
    const ready =
      m.transfer && !m.transfer.armed ? chargeTime + 7 * STEP * (1 - m.transfer.travel) : chargeTime
    if (!m.trigger) {
      m.cues.push('charge')
      m.cycle = Math.max(m.cycle, ready)
      m.charging = true
    }
    m.extension = Math.min(1, m.extension + STEP / ready)
    m.pulseAim = aim && (lead(s, aim, aim.velocity) ?? point(aim.x, aim.h, aim.z))
    if (!m.cycle) {
      s.vx -= m.axes.forward.x * 3
      s.v += m.axes.forward.h * 3
      s.vz -= m.axes.forward.z * 3
      for (const side of [-1, 1]) shoot(m, 'bolt', offset(s, pulseMount(s, m, side)), aim, m.pulseAim)
      m.charging = false
      m.pulseAt = s.ticks
      m.cycle = pulsePeriod
      s.heat = Math.min(1, s.heat + suit.heat)
      if (s.heat >= 1) s.hot = true
      m.cues.push('pulse')
    }
  } else {
    m.charging = false
    m.pulseAim = undefined
    const retract = m.ram || m.beam ? 0.103 : 0.18
    if (m.beam || m.ram) m.pulseAt = undefined
    m.extension = safe ? 0 : Math.max(0, m.extension - STEP / retract)
    coolEmitters(s)
  }
  m.trigger = !!firing
  m.beamEnd = undefined
  if (m.beam) {
    const dir = aim ? unit(delta(s, aim)) : m.axes.forward
    const reach = 1250 * clearFraction(s, offset(s, dir, 1250), m)
    m.beamEnd = offset(s, dir, reach)
    for (const a of m.targets) {
      const r = delta(s, a),
        d = dot(r, dir)
      if (
        d > 0 &&
        d < 1250 &&
        norm(offset(r, dir, -d)) < (missile(a) ? 35 : 10) &&
        clearFraction(s, a, m) === 1
      ) {
        // Emit sparks at 12 Hz instead of allocating one per physics step.
        if (s.ticks % 10 === 0) hit(s, m, a, suit.shred, 'Overcharge')
      }
    }
  }
  // Resolve the moving launch frame after this tick's brace and recoil.
  if (release)
    for (const [station, target] of release.entries()) {
      m.rounds.push({
        kind: 'salvo',
        station,
        target,
        ...separation(s, m, station),
        age: 0,
        trail: [],
        multi: release.length > 1,
      })
    }
  ordnance(s, m)
}
function damage(s: Flight, m: Mission, site: boolean) {
  if (site) m.hull = Math.max(0, m.hull - 15)
  else m.armor = Math.max(0, m.armor - 10)
  m.combo = m.chainTime = 0
  m.cues.push('damage')
  m.notice = site ? siteName(s.run.site) + ' hit' : 'Armor hit'
  m.noticeTime = 1
}
export function enemies(s: Flight, m: Mission, start?: Point) {
  // The incoming plume and the outbound trail share one world-space
  // turning point even after the seeker has been removed from radar.
  function deflect(at: Point, path: Pick<Deflection, 'surface' | 'incoming'> = {}) {
    m.deflections.push({ ...point(at.x, at.h, at.z), tick: s.ticks, ...path })
    if (!m.cues.includes('redirect')) m.cues.push('redirect')
  }
  hazards(
    s,
    m,
    () => damage(s, m, false),
    (h) => {
      m.charge = Math.min(100, m.charge + 17)
      award(m, 600, 'Deflection', 3)
      deflect(h)
    },
  )
  const time = m.elapsed
  const pressure = pressureAt(s, m)
  if (s.run.theatre === 2) {
    if (time >= m.nextFlak && m.flak) {
      m.blasts.push({ ...m.flak, age: 0, size: 18 })
      if (norm(delta(s, m.flak)) < 26) {
        if (m.shield) deflect(m.flak)
        else if (!m.dodge) damage(s, m, false)
      }
      m.flak = undefined
      m.nextFlak += 5
    } else if (!m.flak && time >= m.nextFlak - 1.5) {
      m.flak = point(s.x, s.h, s.z)
      m.cues.push('alert')
    }
  }
  if (m.barrage === 1 && time >= 3.8) {
    m.barrage = 2
    m.cues.push('alert')
    // A second group crosses from the port quarter while the rack reloads.
    for (let j = 0; j < (s.run.theatre === 3 ? 3 : 6); j++) {
      const launch = offset(offset(s, m.axes.forward, 250 + j * 36), m.axes.right, -360 + j * 51)
      launch.h = Math.max(175, launch.h - 90 + j * 27)
      spawn(m, 'strike', launch, 22)
    }
  }
  const core = m.targets.find((t) => t.kind === 'core' && t.hp > 0)
  const position = core && patrol(core.origin, time)
  const axes = core && shipFrame(m)
  for (const t of m.targets) {
    if (t.hp <= 0) continue
    const x = t.x,
      h = t.h,
      z = t.z
    if (missile(t)) {
      const deck = t.kind === 'strike',
        r = delta(t, deck ? point(0, sites[s.run.site ?? 0].datum, 0) : s)
      if (m.shield && norm(delta(s, t)) < 48) {
        t.hp = 0
        let enemy: Target | undefined
        let closest = Infinity
        for (const candidate of m.targets) {
          if (missile(candidate) || candidate.hp <= 0 || protectedCore(m, candidate)) continue
          const distance = norm(delta(candidate, s))
          if (betterLock(candidate, enemy, closest - distance)) {
            enemy = candidate
            closest = distance
          }
        }
        if (enemy) shoot(m, 'return', t, enemy)
        award(m, 750, 'Perfect parry', 4)
        m.charge = Math.min(100, m.charge + 25)
        deflect(t, { incoming: unit(r) })
      } else if (norm(r) < (deck ? 10 : 4)) {
        t.hp = 0
        if (deck || !m.dodge) damage(s, m, deck)
        else award(m, 300, 'Slipstream', 2)
      } else {
        const d = norm(r)
        const velocity = deck ? clamp(d * 0.22, 42, 165 + pressure * 9) : 155 + pressure * 10
        t.velocity.x = (r.x * velocity) / d
        t.velocity.h = (r.h * velocity) / d
        t.velocity.z = (r.z * velocity) / d
        t.x += t.velocity.x * STEP
        t.h += t.velocity.h * STEP
        t.z += t.velocity.z * STEP
      }
      continue
    }
    if (t.kind === 'drone') {
      Object.assign(t, droneStep(t, t, s, time, pressure))
    } else if (axes && position && t.side && (t.kind === 'turbine' || t.kind === 'turret'))
      Object.assign(t, onWing(axes, position, t.kind, t.side))
    else Object.assign(t, t === core ? position : patrol(t.origin, time))
    t.velocity.x = (t.x - x) / STEP
    t.velocity.h = (t.h - h) / STEP
    t.velocity.z = (t.z - z) / STEP
    if (t.kind === 'turret' && axes) {
      const next = slewGun(axes, t, s, STEP)
      t.previousAim = t.aim ?? next
      t.aim = next
    }
    if (t.kind === 'turret' || t.kind === 'drone') {
      const mount = t.kind === 'turret' && axes && t.cooldown <= 1 + STEP ? train(axes, t, s) : undefined
      // Reload while masked. Reacquisition must give the pilot the
      // full one-second warning, even if the previous lock was lost late.
      if (mount && !mount.clear) {
        t.cooldown = 1
        continue
      }
      t.cooldown -= STEP
      if (t.cooldown < 1 && t.cooldown + STEP >= 1) m.cues.push('alert')
      if (t.cooldown <= 0) {
        if (t.aim && !t.aim.aligned) {
          t.cooldown = 0
          continue
        }
        if (norm(delta(s, t)) < 1100) {
          const origin = mount?.muzzle ?? point(t.x, t.h, t.z)
          spawn(m, 'seeker', origin, 12)
        }
        t.cooldown = t.kind === 'turret' ? 3 : 6.5 - pressure * 0.28
      }
    }
  }
  if (start && m.strike?.tick !== s.ticks && s.h > 0 && m.armor > 0) {
    const impact = collision(s, m, start)
    if (impact && m.ram) {
      // An off-axis wing or muzzle can reach the charged fist before
      // the targeting envelope does. Resolve one impulse at most.
      const { normal, speed, time, target } = impact
      const inward = point(-normal.x, -normal.h, -normal.z)
      resolveStrike(s, m, start, time, { normal: inward, speed, target }, (t, d) => hit(s, m, t, d, 'Ram'))
    } else if (impact) {
      const { at, loss, speed, normal, velocity, age, slide } = ricochet(s, m, start, impact)
      if (loss) {
        const shielded = !!m.shield
        if (!shielded) {
          m.armor = Math.max(0, m.armor - loss)
          m.combo = m.chainTime = 0
        }
        // One acoustic impulse for a scrape across adjoining panels.
        // Absorption still accumulates on every change of direction.
        const last = m.airframeImpact
        if (!last || shielded !== last.shielded || !m.armor || (s.ticks - last.tick) * STEP >= 0.16) {
          m.airframeImpact = { tick: s.ticks, speed, normal, shielded }
          m.notice = (shielded ? 'Deflected' : 'Collision') + '  ' + Math.round(speed) + ' m/s'
          m.noticeTime = 1.2
          if (shielded) deflect(at, { surface: { normal, speed, age, slide, velocity: { ...velocity } } })
          else {
            m.cues.push('collision')
            m.blasts.push({ ...at, age: 0, size: Math.min(2.6, 0.65 + speed * 0.006) })
          }
        }
      }
    }
  }
  m.targets = m.targets.filter((t) => t.hp > 0)
}
