import { offsetFromCenter } from './sim/footprint'
import { radius as landingRadius, siteName } from './sim/sites'
import {
  boots,
  CONE,
  has,
  MATCH,
  MAX_OPENING,
  names,
  powered,
  SAFE,
  STEP,
  type Flight,
  type Piece,
} from './sim/flight'
import type { Mission } from './sim/mission'
import type { compareRun, RecordBook } from './progress'

// Keep one extra digit at a hard threshold. If even that would show
// a legal value for an overrun, report the inequality explicitly.
export function indicated(value: number, limit: number, places = 1) {
  const digits = value.toFixed(places)
  if (value <= limit || Number(digits) > limit) return digits
  const fine = value.toFixed(places + 1)
  return Number(fine) > limit ? fine : '>' + limit
}
export function rejectionReason(hit: NonNullable<Piece['rejection']>) {
  if (hit.speed > MATCH) return 'Δv ' + indicated(hit.speed, MATCH) + ' m/s    MAX ' + MATCH
  if (hit.incidence > CONE) {
    const degrees = Math.round((CONE * 180) / Math.PI)
    return 'ANGLE ' + indicated((hit.incidence * 180) / Math.PI, degrees) + '°    MAX ' + degrees + '°'
  }
  return 'OPENING ' + indicated(-hit.closing, MAX_OPENING) + ' m/s    MAX ' + MAX_OPENING
}

export type Measurement = {
  label: string
  value: string
  unit: string
}
type Finding = {
  outcome: string
  failed: boolean
  primary?: Measurement
  note?: string
}
function metres(label: string, value: number, limit = Infinity): Measurement {
  return { label, value: indicated(value, limit, 2), unit: 'm' }
}
function velocity(label: string, value: number): Measurement {
  return { label, value: indicated(value, SAFE, value < 10 ? 2 : 1), unit: 'm/s' }
}

export function finding(s: Flight): Finding {
  const m = s.mission
  const radius = landingRadius(s.run)
  if (s.chapter && s.status === 'save') return {
    outcome: 'Chapter one complete', failed: false,
    primary: velocity('Touchdown', s.chapter.landing?.touchdown ?? m?.touchdown ?? 0),
  }
  if (s.chapter && s.status === 'impact') {
    const outcome = m?.reason || s.obstacle?.reason || 'Water impact'
    const failure = { outcome, failed: true }
    if (!m) return { ...failure, note: 'Match the part’s speed before the latch closes.' }
    if (m.phase === 'deck') {
      const drift = Math.hypot(s.vx, s.vz)
      const miss = offsetFromCenter(s)
      if (miss > radius) return { ...failure, primary: metres('From center', miss), note: 'Steer the dot inside.' }
      if (drift > SAFE) return { ...failure, primary: velocity('Drift', drift), note: 'Steer against the drift.' }
      return { ...failure, primary: velocity('At contact', m.touchdown ?? s.v), note: 'Start braking on amber.' }
    }
    const correction: Record<string, string> = {
      'Steering joint damaged': 'Shoot the red motor below the silver joint.',
      'Drone missed the net': 'Wait for the drone’s shadow to enter the net.',
      'Both protection bars lost': 'Slide outside the stripes when they turn red.',
      'Both drones escaped': 'Shoot the marker for the one you want to save.',
      'The six left the sight': 'Keep the sight on the six as you slide.',
      'Post not cleared under side boost': 'Hold boost as you slide past the post.',
      'Deck collision': 'Fly straight out through the doors.',
    }
    return { ...failure, note: correction[outcome] ?? 'Climb before you lose more height.' }
  }
  if (s.status === 'save') {
    if (!m || m.phase !== 'deck' || m.flare === undefined) {
      const missing = s.parts.filter((p) => !powered(s, p.id))
      const note =
        missing.length === 1
          ? 'Fit the ' + names[missing[0].id].toLowerCase() + ' to join the patrol.'
          : 'Seat all seven modules to join the patrol.'
      return { outcome: 'Emergency hover', failed: false, primary: metres('Above water', s.h), note }
    }
    return {
      outcome: s.run.site ? siteName(s.run.site) + ' secure' : 'Deck secure',
      failed: false,
      primary: s.run.mode === 'daily' ? undefined : metres('Flare height', m.flare),
      note:
        m.flare >= 5
          ? m.drill || s.run.firstJump
            ? 'Let the margin close further. Aim below 5 m.'
            : 'Flare below 5 m for the precision star.'
          : undefined,
    }
  }

  if (s.obstacle)
    return {
      outcome: s.obstacle.reason,
      failed: true,
      primary: velocity('Impact speed', Math.hypot(s.v, s.vx, s.vz)),
      note:
        m?.phase === 'deck'
          ? 'Center the dot over the pad before ignition.'
          : s.run.site === 1
            ? 'Climb above the skyline or stay over open water.'
            : 'Keep clear of the derrick and crane arms.',
    }
  const failure = { outcome: m?.reason || 'Water impact', failed: true }
  if (m?.touchdown !== undefined) {
    const distance = offsetFromCenter(s)
    if (distance > radius)
      return {
        ...failure,
        primary: metres('From center', distance, radius),
        note: 'Land inside the ' + radius + ' m circle. Center the dot before the burn.',
      }
    const drift = Math.hypot(s.vx, s.vz)
    if (drift > SAFE && m.touchdown <= SAFE)
      return {
        ...failure,
        outcome: 'Excess drift',
        primary: velocity('Sideways', drift),
        note: 'Release steering as the dot centers. Keep drift below ' + SAFE + ' m/s.',
      }
    const primary = velocity('At contact', m.touchdown)
    const limit = 'Limit ' + SAFE + ' m/s. '
    let note = 'Hold the burn through contact.'
    if (m.ignitionGap === undefined)
      note = s.run.firstJump
        ? 'Hold the burn when the arc turns amber. Keep holding through touchdown.'
        : 'No ignition. Hold the burn as the jaws close.'
    else if (m.reserve < 0.001 || !Number.isFinite(m.ignitionGap))
      note = 'Thrust reserve exhausted. Wait for the amber cue.'
    else if (m.ignitionGap < 0) {
      const miss = m.ignitionGap > -0.005 ? 'less than 1 cm' : (-m.ignitionGap).toFixed(2) + ' m'
      note = 'The last burn was ' + miss + ' late.'
    } else if (m.flare !== undefined) note = 'Keep burning after the flare.'
    return { ...failure, primary, note: limit + note }
  }
  if (!m) {
    let note = 'Start braking before the margin reaches zero.'
    if (!boots(s))
      note = s.deflected
        ? 'Match the next piece at ' + MATCH + ' m/s or less. Catch either boot to brake.'
        : 'Catch a boot to brake. Follow the bearing to the nearest piece.'
    else if (s.hot) note = 'The jets overheated. Catch the chest plate to power them from the arc.'
    else if (boots(s) === 1)
      note = 'Steer ' + (has(s, 5) ? 'left' : 'right') + ' during the burn to counter the single boot.'
    return { ...failure, primary: velocity('Water entry', s.v), note }
  }
  if (m.reason === 'All pilots lost')
    return { ...failure, note: 'Rescue at least one pilot to complete the convoy mission.' }
  if (m.reason === siteName(s.run.site) + ' lost')
    return {
      ...failure,
      note: 'Intercept incoming missiles before they reach the ' + siteName(s.run.site).toLowerCase() + '.',
    }
  if (m.reason === 'Midair collision' && m.airframeImpact)
    return {
      ...failure,
      primary: velocity('Impact speed', m.airframeImpact.speed),
      note: 'Brake before contact or time a shield parry to deflect the impact.',
    }
  if (m.reason === 'Armor breached')
    return { ...failure, note: 'Parry incoming seekers and dodge the flak bursts.' }
  const surface = m.reason === 'Water impact' ? 'Water entry' : 'At contact'
  return {
    ...failure,
    primary: s.run.mode === 'endless' ? undefined : velocity(surface, Math.hypot(s.v, s.vx, s.vz)),
    note: 'Pull up sooner. Keep the altitude tape in sight.',
  }
}

export function drillReport(s: Flight, m: Mission): [string, string][] {
  const point = offsetFromCenter(s)
  const sideways = Math.hypot(s.vx, s.vz)
  const gap = m.ignitionGap
  const margin =
    gap === undefined || !Number.isFinite(gap) ? '—' : (gap > 0 ? '+' : '') + gap.toFixed(2) + ' m'
  return [
    ['Ignition', m.ignitionHeight === undefined ? 'No burn' : m.ignitionHeight.toFixed(1) + ' m'],
    m.reason === 'Hard touchdown'
      ? ['Margin', margin]
      : ['Sink', indicated(m.touchdown ?? s.v, SAFE) + ' m/s'],
    ['Drift', indicated(sideways, SAFE) + ' m/s'],
    m.reason === 'Outside landing zone'
      ? ['Radius', landingRadius(s.run) + ' m']
      : ['Offset', point.toFixed(2) + ' m'],
  ]
}
export function burnOffset(ticks?: number) {
  if (ticks === undefined) return
  if (ticks === 0) return 'Last safe tick'
  const ms = Math.round(Math.abs(ticks) * STEP * 1000)
  return 'Ignition ' + ms + (ticks < 0 ? ' ms late' : ' ms early')
}

const points = (n: number) => n.toLocaleString('en-US')
export function milestone(previous: RecordBook | undefined, attempt: ReturnType<typeof compareRun>) {
  const { record: current } = attempt
  const delta = (n: number, label: string, unit: string) =>
    n >= 0.005 ? label + ' −' + n.toFixed(2) + ' ' + unit : 'New best ' + label.toLowerCase()
  if (attempt.lower && previous?.flare !== undefined)
    return delta(previous.flare - current.flare!, 'Flare', 'm')
  if (attempt.saved && previous?.hover !== undefined)
    return delta(previous.hover - current.hover!, 'Hover', 'm')
  if (attempt.faster && previous?.assembly !== undefined)
    return delta(previous.assembly - current.assembly!, 'Suit-up', 's')
  if (attempt.pb && current.score > 0) {
    if (previous && current.score > previous.score && previous.clear === current.clear)
      return 'Best score +' + points(current.score - previous.score)
    if (current.clear) return 'Personal best'
    if (previous?.score) return 'New record'
  }
  if (previous?.flare !== undefined && current.clear) return 'Best flare ' + previous.flare.toFixed(2) + ' m'
  return previous?.score ? 'Best ' + points(previous.score) : ''
}
