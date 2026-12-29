import type { LandingSite } from './campaign'
import { clamp, G, SAFE, STEP, type Body, type Flight } from './flight'
import { station } from './footprint'
import { clearance, deck, soleHeight, surface } from './navigation'

const fullBurn = 3 * G
// Brake thrust tapers as airflow falls. Thrust always exceeds weight
// while the button is held and fuel remains. It can stop and reverse
// the descent. There is no velocity lock or automatic touchdown.
export function brakeForce(v: number, training = false) {
  // The training brake has a longer lever travel at low speed. It still
  // accelerates upward on every held tick, including through zero.
  const taper = training ? 0.32 : 0.95
  const low = training ? 5.12 : 4
  return Math.min(fullBurn, taper + 30 * Math.max(0, v - low))
}
export const landingReserve = 150
// Flight training carries an extra 50 m/s of reserve. This widens the
// window from the early side only. The last safe tick is unchanged.
export const reserveFor = (s: Flight) => (s.run.firstJump ? landingReserve + 50 : landingReserve)
// End the window at the bottom of the powered arc or the first
// unsafe crossing after the reserve is depleted, whichever comes first.
// The fractional tick follows the same moving plane as a live contact.
function burnRange(s: Flight, flare: number, reserve: number) {
  if (!Number.isFinite(flare) || flare < 0) return 0
  const { x, h, z, vx, v, vz, phaseOffset } = s
  const body = { x, h, z, vx, v, vz }
  let before = clearance(s)
  // At most reserve/g seconds of support and a short free fall from trim.
  const steps = Math.ceil((reserve / G + 2) / STEP)
  for (let i = 1; i <= steps; i++) {
    const previous = body.v
    const after = move(
      body,
      before,
      (s.ticks + i) * STEP + phaseOffset,
      true,
      0,
      0,
      reserve,
      s.run.site,
      s.run.firstJump,
    )
    reserve -= Math.min(reserve, previous + G * STEP - body.v)
    if (body.v <= 0 && reserve > 1e-8) return Math.max(0, flare - after)
    if (reserve <= 1e-8) {
      reserve = 0
      const change = body.v - previous
      const initial = (before - after) / STEP - change * 0.5
      if (initial + change > SAFE) {
        const height =
          initial >= SAFE ? before : before - ((SAFE * SAFE - initial * initial) * STEP) / (2 * change)
        return Math.max(0, flare - height)
      }
    }
    before = after
  }
  return 0
}

// The amber command invites one sustained press. Before that, show the
// same envelope as a band alongside the closing jaws. An exhausted cell
// can still coast safely for the last few centimetres after flare.
export function burnWindow(s: Flight, gap: number) {
  const m = s.mission!
  const dry = m.reserve <= 1e-8 || !Number.isFinite(gap)
  if (dry) {
    const h = clearance(s)
    const coast = m.flare !== undefined && h > 0 && h <= burnRange(s, h, 0)
    return { span: 0, coast, dry: !coast, open: false, early: false }
  }
  const span = burnRange(s, gap, m.reserve)
  return {
    span,
    coast: false,
    dry: false,
    open: !s.thrust && gap >= 0 && gap <= span,
    early: s.thrust && gap > span,
  }
}

// Both the visor prediction and the live landing walk this same trajectory.
// In the prediction the pilot lets go of the steering controls at ignition.
function move(
  body: Body,
  before: number,
  time: number,
  damp: boolean,
  steerX: number,
  steerZ: number,
  impulse: number,
  site: LandingSite = 0,
  training = false,
) {
  const lateral = Math.min(22, 4 + Math.max(0, before) * 0.18)
  const x = steerX * lateral
  const z = steerZ * lateral
  // The pilot deploys the brake vanes with Burn, including on an empty
  // tank. Their cross-flow drag is identical with steadying off.
  const response = steerX || steerZ || damp || impulse ? 6 : 1.1
  // Residual drift under velocity hold. Cross-flow accelerates over
  // the parapet. The rig's derrick sheds a weaker, reversing wake.
  // Blend into ground effect in the final three metres.
  let drift = 0
  if (site === 1) {
    const layer = clamp(1 - Math.abs(before - 54) / 86, 0, 1)
    drift = -(0.62 + layer * (2.18 + 0.45 * Math.sin(time * 2.35)))
  } else if (site === 2) {
    drift = 0.43 + 1.26 * Math.sin(1.63 * time + 0.025 * before)
  }
  if (site) drift *= clamp(before / 3, 0, 1)
  body.vx += (x + drift - body.vx) * STEP * response
  body.vz += (z + drift * (site === 1 ? -0.32 : 0.68) - body.vz) * STEP * response
  body.x += body.vx * STEP
  body.z += body.vz * STEP

  const free = body.v + G * STEP
  // In the opening descent thin air allows a higher terminal speed.
  // Drag grows in the denser layer above the deck. It never brakes a
  // fall to a safe landing speed, even with steadying enabled.
  const terminal = training ? 75 + 75 * clamp((before - 450) / 1200, 0, 1) : 75
  const next = Math.min(terminal, free - Math.min(impulse, (G + brakeForce(body.v, training)) * STEP))
  body.h -= (body.v + next) * 0.5 * STEP
  body.v = next
  return body.h - surface(time, body.x, body.z, site) - soleHeight
}

// The dot marks the first crossing of the moving deck plane after
// releasing the stick and holding the current throttle. Use the same
// trim, reserve and last simulation step as the contact test.
export function releasePoint(s: Flight) {
  const { x, h, z, vx, v, vz, phaseOffset } = s
  const body = { x, h, z, vx, v, vz }
  let reserve = s.thrust ? (s.mission?.reserve ?? landingReserve) : 0
  let tick = s.ticks
  let above = clearance(s)
  while (above > 0 && body.h > 0) {
    const impulse = reserve > 1e-8 ? reserve : 0
    const previous = body.v
    above = move(body, above, ++tick * STEP + phaseOffset, s.thrust || !s.overrides?.freeDrift, 0, 0, impulse, s.run.site, s.run.firstJump)
    reserve -= Math.min(impulse, previous + G * STEP - body.v)
  }
  return station(body.x, body.z, deck(tick * STEP + phaseOffset, s.run.site))
}

// Distance at the first crossing of the relative speed limit, including
// crossings between ticks. Over one tick the measured deck rise is linear.
function crossing(before: number, after: number, previous: number, next: number) {
  const change = next - previous
  const initial = (before - after) / STEP - change * 0.5
  if (initial + change > SAFE) return
  return initial > SAFE ? before - ((initial * initial - SAFE * SAFE) * STEP) / (-2 * change) : before
}

export function descend(s: Flight, x: number, z: number, impulse: number, damp: boolean) {
  const burn = impulse > 0
  const time = s.ticks * STEP + s.phaseOffset
  const before = s.h - surface((s.ticks - 1) * STEP + s.phaseOffset, s.x, s.z, s.run.site) - soleHeight
  // Input acts at the start of this step. Log the same margin the pilot
  // saw, before any of this step's acceleration has been applied.
  const gap =
    burn && (!s.thrust || s.mission?.ignitionGap === undefined)
      ? projectedFlare(s, before, s.ticks - 1)
      : undefined
  const headroom =
    gap !== undefined && (s.mission?.drill || s.run.firstJump) ? ignitionTicks(s, before, gap) : undefined
  const previous = s.v
  const after = move(s, before, time, damp, x, z, impulse, s.run.site, s.run.firstJump)
  const spent = Math.min(impulse, previous + G * STEP - s.v)
  const acceleration = (s.v - previous) / STEP
  const initial = (before - after) / STEP - (s.v - previous) * 0.5
  const flare = burn ? crossing(before, after, previous, s.v) : undefined
  return { before, after, initial, acceleration, flare, gap, spent, headroom }
}

// Drill feedback counts whole control ticks, not metres divided by the
// current sink. Postponing ignition changes both deck heave and airspeed.
// A negative count measures back to the last viable unpowered step.
function ignitionTicks(s: Flight, clearance: number, margin: number) {
  const at = s.ticks - 1
  if (!Number.isFinite(margin) || s.v < 15) return
  if (margin < 0) {
    const last = s.mission?.lastSafe
    return last === undefined ? undefined : last - at
  }
  if (margin > 30) return
  let low = 0
  let high = Math.ceil((margin + 1) / ((s.v - 3) * STEP)) + 1
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    const coast = { ...s }
    let h = clearance
    for (let i = 1; i <= mid; i++)
      h = move(coast, h, (at + i) * STEP + s.phaseOffset, !s.overrides?.freeDrift, 0, 0, 0, s.run.site, s.run.firstJump)
    if (projectedFlare(coast, h, at + mid) >= 0) low = mid
    else high = mid
  }
  return low
}

export function projectedFlare(s: Flight, clearance: number, ticks = s.ticks) {
  const { x, h, z, vx, v, vz, phaseOffset } = s
  const body = { x, h, z, vx, v, vz }
  let reserve = s.mission?.reserve ?? landingReserve
  if (reserve <= 1e-8) return -Infinity
  let before = clearance
  // Stop even if the ship is lost over the horizon. A nominal terminal
  // descent has a full-thrust segment and a short tapered stroke.
  const brakingTicks = Math.max(1, Math.ceil((Math.max(0, v - SAFE) / fullBurn + 1.6) / STEP))
  for (let i = 1; i <= brakingTicks; i++) {
    const previous = body.v
    const after = move(
      body,
      before,
      (ticks + i) * STEP + phaseOffset,
      true,
      0,
      0,
      reserve,
      s.run.site,
      s.run.firstJump,
    )
    const gap = crossing(before, after, previous, body.v)
    if (gap !== undefined) return gap
    reserve -= previous + G * STEP - body.v
    if (reserve <= 1e-8) return -Infinity
    before = after
  }
  return before
}
