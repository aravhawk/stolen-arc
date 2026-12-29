import { chapter } from '../content/chapter'
import type { ChapterState } from './chapter'
import { environment } from './campaign'
import type { Lesson } from './training'
import { steadying, type Overrides } from './assists'
import { density } from './air'
import { windAt } from './wind'
import type { Callout } from '../sound/bank'
import { dailyFormation, formations, loadout, sequence, type Run, type theatres } from './campaign'
import type { Mission } from './mission'
export const drops = [4000, 3000, 2500] as const
export type Drop = (typeof drops)[number] | (typeof theatres)[number]['altitude']
export const names = [
  'Left gauntlet',
  'Right gauntlet',
  'Back plate',
  'Chest plate',
  'Helmet',
  'Left boot',
  'Right boot',
]
export const STEP = 1 / 120,
  RANGE = 5.5,
  MATCH = 17,
  SAFE = 6
export const G = 9.81
const pilotMass = 88,
  moduleMass = 5.6
export const flightMass = (fitted: number) => pilotMass + moduleMass * fitted
export const suitedMass = flightMass(names.length)
export const AUX_LIMIT = 3
export const AUX_COOLING = 1.5
// The director projects the same damped velocity and crosswind as tick().
export const GLIDE_RESPONSE = 3.4
export const TRIM_RESPONSE = 1.42
// A stabilised module pays out a short pilot line. The lock event is the
// coupling of its tip. The jaws then close at the end of the powered stroke.
export const PROBE = 3.04,
  SEAT = 0.12,
  CONE = Math.PI / 5,
  MAX_OPENING = 2
export const APPROACH = 23.5
export const DRIFT_DAMPING = 1.4
export const trainingSink = 66
export const trainingPieceSink = 59
export const trimRate = (s: Flight) => s.run.firstJump ? trainingSink - trainingPieceSink : 11
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export type Input = Overrides & { x: number; z: number; pose: number; left: boolean; right: boolean; burn: boolean }
export const neutral: Input = { x: 0, z: 0, pose: 0, left: false, right: false, burn: false }
export type Body = { x: number; h: number; z: number; vx: number; v: number; vz: number }
export type Piece = Body & {
  id: number
  passSide?: -1 | 1
  winch?: { turn: number; exit: number }
  locked: boolean
  cooldown: number
  tumble: number
  angularRate: number
  rejection?: { at: number; speed: number; incidence: number; closing: number }
  coupling?: { at: number; duration: number; x: number; y: number; z: number; closing: number }
}
export type Event = { kind: 'lock' | 'bounce'; id: number } | { kind: 'say'; line: Callout; delay?: number }
export type Flight = Body & {
  run: Run
  wind: number
  phaseOffset: number
  mission?: Mission
  obstacle?: { reason: string; normal: { x: number; h: number; z: number } }
  deflected?: boolean
  assembly?: number
  drop: Drop
  ticks: number
  gLoad: number
  parts: Piece[]
  airflow: { x: number; z: number; vx: number; vz: number }
  stick: Pick<Input, 'x' | 'z' | 'pose'>
  overrides?: Overrides
  chapter?: ChapterState
  lesson?: Lesson
  pose: number
  brace: number
  bank: number
  spin: number
  yaw: number
  heat: number
  hot: boolean
  thrust: boolean
  relighting?: boolean
  boost: number
  status: 'fall' | 'save' | 'impact'
  events: Event[]
  calls: number
}

// x is starboard, z is forward. Altitude increases upward, descent speed downward.
const corridor = [
  [-10, 25, 3],
  [16, 74, -4],
  [-18, 124, 9],
  [13, 181, 16],
  [-7, 236, -6],
  [-25, 292, 8],
  [10, 354, 0],
]
// The first course trades crosswind and large depth changes for time.
// Ribbons keep each part slower than a neutral fall. The first gap leaves
// room to learn both poses before steering into the catch.
const firstOrder = chapter.jump.lanes
const trainingLane = [
  [-13, 95, 0],
  [11, 203, 1],
  [-12, 311, -1],
  [12, 419, 0],
  [-10, 527, 1],
  [11, 635, -1],
  [-11, 743, 0],
]
// Shared entry velocity keeps the relative capture envelope intact through re-entry.
function entry(run: Run, t: number) {
  return environment(run) === 1 ? 290 * clamp(1 - t / 15, 0, 1) : 0
}
// The drop corridor starts astern, clear of the ship if the boots are
// used to arrest an incomplete suit over the water. Quick sorties and
// isolated physics exercises start over the origin.
export const releaseZ = -840
// Over the open water outside the last row of the eastern district.
export const releaseStation = (site: Run['site']) => (site === 1 ? -2040 : releaseZ)
export function launch(drop: Drop, options: Partial<Run> = {}, startZ = 0): Flight {
  const run: Run = { mode: 'campaign', theatre: 0, seed: 0, suit: loadout(), ...options }
  if (run.mode === 'daily') run.formation = dailyFormation(run.seed)
  const order = run.firstJump ? firstOrder : formations[run.formation ?? 0].order
  const random = sequence(run.seed)
  const scatter = () => (run.seed ? random() * 10 - 5 : 0)
  const extra = entry(run, 0)
  const parts = (run.firstJump ? trainingLane : corridor)
    .map(([x, gap, z], slot) => ({
      id: order[slot],
      x: x + scatter(),
      h: drop - gap,
      z: startZ + z + scatter(),
      vx: 0,
      v: run.firstJump ? trainingPieceSink : 64 + extra,
      vz: 0,
      locked: false,
      cooldown: 0,
      tumble: 0,
      angularRate: 1.37 + order[slot] * 0.14,
    }))
    .sort((a, b) => a.id - b.id)
  return {
    drop,
    run,
    lesson: run.firstJump ? { skill: 'steer', start: 0 } : undefined,
    wind: scatter(),
    phaseOffset: run.seed ? random() * 60 : 0,
    ticks: 0,
    gLoad: 1,
    parts,
    airflow: { x: 0, z: 0, vx: 0, vz: 0 },
    stick: { x: 0, z: 0, pose: 0 },
    x: 0,
    h: drop,
    z: startZ,
    vx: 0,
    v: run.firstJump ? trainingSink : 75 + extra,
    vz: 0,
    pose: 0,
    brace: 0,
    bank: 0,
    spin: 0,
    yaw: 0,
    heat: 0,
    hot: false,
    thrust: false,
    boost: 0,
    status: 'fall',
    events: [],
    calls: 0,
  }
}
export const has = (s: Flight, i: number) => s.parts[i].locked
export const visor = (s: Flight) => has(s, 4)
export const count = (s: Flight) => s.parts.reduce((n, p) => n + Number(p.locked), 0)
export const boots = (s: Flight) => +powered(s, 5) + +powered(s, 6)
export const rank = (h: number) => (h < 5 ? 'S' : h < 15 ? 'A' : h < 40 ? 'B' : 'C')
export const roll = (spin: number) => clamp(spin * 0.17, -0.87, 0.87)
function braking(engines: number, spin: number) {
  const vertical = engines === 1 ? Math.cos(roll(spin)) : 1
  return G * (2 * engines * vertical - 1)
}
export function stoppingDistance(v: number, engines = 2, spin = 0) {
  return engines ? (v * v) / (2 * braking(engines, spin)) : Infinity
}
export function relative(s: Body, p: Body) {
  const x = p.x - s.x,
    y = s.h - p.h,
    z = p.z - s.z
  const dx = s.vx - p.vx,
    dy = s.v - p.v,
    dz = s.vz - p.vz
  const distance = Math.hypot(x, y, z)
  return {
    x,
    y,
    z,
    distance,
    speed: Math.hypot(dx, dy, dz),
    closing: (x * dx + y * dy + z * dz) / (distance || 1),
  }
}
function arc(radians: number) {
  return Math.atan2(Math.sin(radians), Math.cos(radians))
}

export function alignment(s: Flight, p: Piece) {
  return arc(p.tumble - harness.roll(s.bank) - roll(s.spin))
}

// A freely falling module can stop tumbling. Its bearings exert torque
// only. They never translate the module or change the pilot's attitude.
export function trimJets(s: Flight, p: Piece, r = relative(s, p)) {
  if (p.locked || p.cooldown || r.distance > APPROACH) return
  return { spin: clamp(-144 * p.tumble - 24 * p.angularRate, -123, 123) || 0 }
}

// The line is paid out only after the pilot has made the intercept.
// Inside the last 3.16 m vertically a spread catcher has up to 5 m of
// lateral reach in training. With reach disabled only direct contact counts.
export const captureLimits = {
  training: 5, standard: 4.3, physical: 1.15,
  crossSpeed: 11, relativeSpeed: MATCH, angle: CONE, opening: MAX_OPENING,
}
export function catchRadius(s: Flight) {
  return s.overrides?.shortReach ? captureLimits.physical :
    s.run.firstJump ? captureLimits.training : captureLimits.standard
}
function steeringAway(s: Flight, i: Input, x: number, y: number, z: number) {
  if ((i.x || i.z) && i.x * x + i.z * z <= 0) return true
  if (i.pose * y < 0 || (i.burn && y > 0)) return true
  if (s.boost) {
    const jet = steering(s)
    if (jet.x * x + jet.z * z <= 0) return true
  }
  return false
}
export function catchable(s: Flight, p: Piece, i: Input, r = relative(s, p)) {
  const reach = catchRadius(s)
  const vertical = s.overrides?.shortReach ? reach : PROBE + SEAT
  if (p.locked || p.cooldown || p.h <= 0 || Math.abs(r.y) > vertical ||
      Math.hypot(r.x, r.z) > reach || r.distance > Math.max(reach, vertical)) return false
  // Check the actual command as well as momentum. During the tick that
  // crosses the centreline a new stick input can oppose incoming speed.
  if (steeringAway(s, i, r.x, r.y, r.z)) return false
  return r.speed <= MATCH && Math.hypot(s.vx - p.vx, s.vz - p.vz) <= captureLimits.crossSpeed &&
    Math.abs(alignment(s, p)) <= CONE && r.closing >= -MAX_OPENING
}

// Nominal freefall attitude. The same axes drive the steering
// servo and the pilot, before the smaller wind and shoulder reactions.
export const harness = {
  height: 0.12,
  pitch: (pose: number) => 1.23 + pose * 0.24,
  roll: (bank: number) => bank * 0.57,
  slip: (s: Flight) => 0.163 * (clamp(s.vx / 27, -1, 1) - s.bank * 0.7),
  buffet: (time: number) => 0.042 * Math.sin(time * 2.3),
  turn: (x: number, y: number) => Math.atan2(y + 0.365, x),
  exit: (y: number, depth: number) => Math.atan2(-y, 0.537 - depth),
}
export const PAYOUT = 12

function slew(old: number, angle: number, rate: number) {
  return arc(old + clamp(arc(angle - old), -rate * STEP, rate * STEP))
}

// A plate caught head-on can cross the roll axis in one tick. Drive
// both cable guides at bounded angular rates, then hold their headings
// at capture. Recording the bearings keeps seeks and 120 Hz play alike.
function aimWinch(s: Flight, p: Piece, r: ReturnType<typeof relative>) {
  if (p.id !== 2 && p.id !== 3) return
  if (r.distance > PAYOUT || p.cooldown) {
    p.winch = undefined
    return
  }
  const tilt = roll(s.spin),
    pitch = harness.pitch(s.pose),
    bank = harness.roll(s.bank)
  // Undo the body roll, thoracic offset and YXZ attitude in order.
  const lateral = r.x * Math.cos(tilt) - r.y * Math.sin(tilt)
  const height = -r.x * Math.sin(tilt) - r.y * Math.cos(tilt) - harness.height
  const right = -lateral * Math.cos(s.yaw) - r.z * Math.sin(s.yaw)
  const along = -lateral * Math.sin(s.yaw) + r.z * Math.cos(s.yaw)
  const up = height * Math.cos(pitch) + along * Math.sin(pitch)
  const depth = (along * Math.cos(pitch) - height * Math.sin(pitch)) * (p.id === 3 ? 1 : -1)
  const x = right * Math.cos(bank) + up * Math.sin(bank)
  const y = up * Math.cos(bank) - right * Math.sin(bank)
  const turn = harness.turn(x, y),
    exit = harness.exit(y, depth)
  if (!p.winch) p.winch = { turn, exit }
  else {
    p.winch.turn = slew(p.winch.turn, turn, 8.2)
    p.winch.exit = slew(p.winch.exit, exit, 7.5)
  }
}

function stabilize(s: Flight, p: Piece, r: ReturnType<typeof relative>) {
  const jets = trimJets(s, p, r)
  if (!jets) {
    p.angularRate += (1.37 + p.id * 0.14 + 8 * p.cooldown - p.angularRate) * STEP * 3
  } else {
    p.angularRate += jets.spin * STEP
  }
  p.tumble = arc(p.tumble + p.angularRate * STEP)
}

export function reel(p: Piece, tick: number) {
  if (!p.coupling) return 1
  const c = p.coupling
  const k = clamp(((tick - c.at) * STEP) / c.duration, 0, 1)
  // Hermite interpolation preserves the radial speed at latch, reaching
  // zero relative speed as the two clamp halves seat.
  const initial = clamp((c.closing * c.duration) / Math.max(0.1, Math.hypot(c.x, c.y, c.z)), 0, 2.6)
  return k * k * (3 - 2 * k) + initial * k * (1 - k) * (1 - k)
}

// Capture, load transfer and seat are separate events. A probe can hold
// a module, but the pilot cannot fire a thruster on an open clamp.
export function powered(s: Flight, id: number) {
  return has(s, id) && reel(s.parts[id], s.ticks) >= 1
}
export function fitted(s: Flight) {
  return s.parts.reduce((n, p) => n + Number(powered(s, p.id)), 0)
}
export function seating(s: Flight) {
  return !!s.assembly && s.ticks * STEP - s.assembly < 0.3 && s.parts.some((p) => reel(p, s.ticks) < 1)
}
// The helmet seals on its own. If it arrived ahead of another module,
// hold the outer leaves clear until the last winch takes load. An empty
// stop is already closed, including in an equipped or quick-start suit.
export const FACE_TRAVEL = 11 * STEP
export function faceAge(s: Flight) {
  const grab = s.parts[4].coupling
  if (!grab) return Infinity
  if (s.assembly === undefined)
    return s.parts.some((p) => p.id !== 4 && !powered(s, p.id)) ? -Infinity : Infinity
  if (grab.at === Math.round(s.assembly / STEP)) return Infinity
  if (s.mission?.transfer) return s.mission.elapsed - FACE_TRAVEL
  return seating(s) ? -Infinity : Infinity
}

// Targets can be staged while the final probe is still hauling.
// Authority transfers only when the last jaw is carrying its load.
export function activeMission(s: Flight) {
  return s.mission && !seating(s) ? s.mission : undefined
}
// A suit-up time is earned on the first tick that all seven jaws bear
// load. A final probe contact by itself is still an incomplete suit.
export function assemblyTime(s: Flight) {
  if (s.assembly === undefined) return
  let complete = Math.round(s.assembly / STEP)
  for (const p of s.parts) {
    if (!p.locked) return
    const c = p.coupling
    if (c) complete = Math.max(complete, c.at + Math.ceil(c.duration / STEP))
  }
  return complete <= s.ticks ? complete * STEP : undefined
}
export function handoff(s: Flight) {
  if (!s.mission) return 0
  if (s.assembly === undefined) return 1
  const t = clamp((s.ticks * STEP - s.assembly - 0.18) / 0.55, 0, 1)
  return t * t * (3 - 2 * t)
}

function movePiece(s: Flight, p: Piece, input: Input, before: number) {
  if (p.locked || p.h <= 0) return
  // Evaluate both ends. Incoming inertia can carry the pilot across the
  // centreline in the very tick in which they command a turn away.
  const veto = steeringAway(s, input, p.x - s.x + s.vx * STEP, before - p.h, p.z - s.z + s.vz * STEP)
  p.cooldown = Math.max(0, p.cooldown - STEP)
  const t = s.ticks * STEP
  const flow = windAt(s, p.h, t)
  p.vx += (flow.x - p.vx) * STEP * DRIFT_DAMPING
  p.vz += (flow.z - p.vz) * STEP * DRIFT_DAMPING
  const stream = entry(s.run, t)
  const reduction = stream - entry(s.run, t - STEP)
  const sink = s.run.firstJump ? trainingPieceSink : 64 + stream
  p.v += reduction + (sink - p.v - reduction) * STEP
  p.h -= p.v * STEP
  p.x += p.vx * STEP
  p.z += p.vz * STEP
  const r = relative(s, p)
  // Retain the side on which the module actually entered the approach,
  // even if the pilot later crosses the centreline.
  if (r.distance > APPROACH) p.passSide = undefined
  else p.passSide ??= r.x < 0 ? -1 : 1
  aimWinch(s, p, r)
  stabilize(s, p, r)
  if (p.h <= 0 || p.cooldown || r.distance > Math.max(catchRadius(s), PROBE + SEAT)) return
  const incident = Math.abs(alignment(s, p))
  if (!veto && catchable(s, p, input, r)) {
    p.rejection = undefined
    p.coupling = {
      at: s.ticks,
      duration: 0.12 + Math.min(PROBE + SEAT, r.distance) * 0.055,
      x: r.x,
      y: -r.y,
      z: -r.z,
      closing: r.closing,
    }
    p.locked = true
    if (count(s) === 7) s.assembly = s.ticks * STEP
    s.events.push({ kind: 'lock', id: p.id })
    if (p.id === 4) s.events.push({ kind: 'say', line: 'Seal confirmed', delay: p.coupling.duration + 0.187 })
  } else if (r.distance <= PROBE + SEAT && (r.speed > MATCH || incident > CONE)) {
    // Take the reading before the rebound impulse changes relative speed.
    p.rejection = { at: s.ticks, speed: r.speed, incidence: incident, closing: r.closing }
    const impulse = (14 + Math.min(18, Math.max(0, r.closing) * 0.6)) / (r.distance || 1)
    p.vx += impulse * r.x + (p.id % 2 ? 12 : -12)
    p.vz += impulse * r.z
    p.v += impulse * r.y
    p.angularRate += p.id % 2 ? 6 : -6
    p.cooldown = 1.1
    s.events.push({ kind: 'bounce', id: p.id })
  }
}
// Read the same surface crossing as the altitude tape. The braking
// margin is already falling through zero while the pilot is still high
// above the deck, and the height calls continue during a powered descent.
export function altitudeCallouts(s: Flight, before: number, after: number) {
  const eighty = before > 80 && after <= 80
  const fifty = before > 50 && after <= 50 && s.v <= 29
  if ((!eighty && !fifty) || !powered(s, 4) || !boots(s) || s.v <= SAFE) return
  s.events.push({ kind: 'say', line: eighty ? 'Eighty meters' : 'Fifty' })
}

export function callouts(s: Flight, remaining?: number, ignite?: boolean) {
  if (!powered(s, 4) || !boots(s) || s.thrust || s.v <= SAFE || s.calls === 4) return
  remaining ??= projectedArrest(s).available
  const stage = (ignite ?? remaining <= s.v * 0.25) ? 4 : remaining <= s.v * 3.5 ? 1 : 0
  if (stage <= s.calls) return
  s.calls = stage
  if (stage === 1 && s.mission) return
  s.events.push({ kind: 'say', line: stage === 4 ? 'Burn' : 'Approaching limit' })
}
// The trim controller varies exposed drag area to hold the chosen descent
// rate. The small streamlined area bounds dive acceleration below gravity.
// The high-altitude entry stream decelerates the pilot and modules together.
function descent(s: Flight) {
  const t = s.ticks * STEP
  const stream = entry(s.run, t - STEP)
  const airspeed = s.v - stream
  const trim = s.run.firstJump
    ? trainingSink + s.pose * (s.pose > 0 ? 22 : 21)
    : 75 + s.pose * (s.pose > 0 ? 40 : powered(s, 2) ? 41 : 25)
  const mass = flightMass(count(s))
  const rho = density(s.h)
  const pressure = 0.5 * rho * airspeed * airspeed
  const area = (2 * mass * G) / (rho * trim * trim)
  const correction = (TRIM_RESPONSE * mass * (airspeed - trim)) / Math.max(1, pressure)
  const drag = pressure * clamp(area + correction, 0.055, s.run.firstJump ? 4 : powered(s, 2) ? 2.6 : 1.75)
  return G - drag / mass + (entry(s.run, t) - stream) / STEP
}

function energize(s: Flight, power: boolean, core: boolean) {
  if (core) {
    s.heat = 0
    s.hot = false
    return power
  }
  const firing = power && !s.hot
  if (firing) {
    s.heat = Math.min(AUX_LIMIT, s.heat + STEP)
    if (s.heat >= AUX_LIMIT - 1e-9) s.hot = true
  } else {
    s.heat = Math.max(0, s.heat - STEP * AUX_COOLING)
    if (s.heat < 1e-9) {
      s.heat = 0
      s.hot = false
    }
  }
  return firing
}

function angularRate(spin: number, asymmetric: boolean, torque: number) {
  // One boot acts 14 cm off axis. I = m k², with k the transverse
  // radius of gyration. Counter-bank shifts the centre of thrust.
  const alpha = (torque * (2 * G * 0.14)) / 0.46
  return spin + (alpha - spin * (asymmetric ? 1.1 : 4)) * STEP
}

// Project the displayed command: hold the brake, centre pitch and
// counter the live boot. Residual roll still bleeds vertical impulse.
// With no core, model both the coast during thermal cutout and relight.
// No credit is given for hardware still out on the probe.
export function projectedArrest(s: Flight, engines = boots(s)) {
  if (!engines) return { available: -Infinity, cutouts: 0 }
  const core = powered(s, 3)
  const steady = braking(engines, 0)
  const duration = Math.max(0, (s.v - SAFE) / steady)
  if ((engines === 2 || !s.spin) && (core || (!s.hot && duration <= AUX_LIMIT - s.heat)))
    return { available: s.h - duration * (s.v + SAFE) * 0.5, cutouts: 0 }
  const projected = { ...s }
  let cutouts = +s.hot
  while (projected.v > SAFE) {
    projected.ticks++
    projected.pose -= projected.pose * STEP * 5
    const firing = energize(projected, true, core)
    projected.spin = angularRate(projected.spin, firing && engines === 1, 0)
    const accel = firing ? -braking(engines, projected.spin) : descent(projected)
    const dt = firing ? Math.min(STEP, (projected.v - SAFE) / -accel) : STEP
    projected.h -= projected.v * dt + 0.5 * accel * dt * dt
    projected.v += accel * dt
    if (firing && projected.hot && projected.v > SAFE) cutouts++
  }
  return { available: projected.h, cutouts }
}

// A body accelerometer sees proper acceleration. Velocity is positive
// down, so ballistic flight reads zero and a steady hover reads one.
// Integrate the instrument lag on the same 120 Hz clock as the controls
// to preserve brief impulses across slow frames and replay seeks.
const braceResponse = 1 - Math.exp(-12 * STEP)
const loadResponse = 1 - Math.exp(-9 * STEP)
export function senseLoad(s: Flight, dx: number, dv: number, dz: number) {
  const dy = dv - G * STEP
  const load = Math.sqrt(dx * dx + dy * dy + dz * dz) / (G * STEP)
  s.gLoad += (load - s.gLoad) * loadResponse
}

// Before the two wrists can cross-feed, each valve has a fixed trim.
// The controller and the palm bearings use the same horizontal demand.
const port = { x: -1, z: 0 }
const starboard = { x: 1, z: 0.6 }
const paired = { x: 0, z: 0.6 }
export function steering(s: Flight, linked = powered(s, 0) && powered(s, 1)) {
  if (!s.boost) return neutral
  if (linked && (s.stick.x || s.stick.z)) return s.stick
  return s.boost === 2 ? paired : s.boost < 0 ? port : starboard
}

export function inputOverrides(i: Overrides): Overrides | undefined {
  if (!(i.freeDrift || i.shortReach || i.straightMissiles || i.preciseHits || i.touchAim)) return
  return {
    freeDrift: !!i.freeDrift, shortReach: !!i.shortReach, straightMissiles: !!i.straightMissiles,
    preciseHits: !!i.preciseHits, touchAim: !!i.touchAim,
  }
}

export function tick(s: Flight, input: Input) {
  if (s.status !== 'fall') return
  s.ticks++
  s.overrides = inputOverrides(input)
  const steady = steadying(input)
  s.pose += (input.pose - s.pose) * STEP * 5
  s.bank += (input.x - s.bank) * STEP * 6
  const engines = boots(s)
  const left = input.left && powered(s, 0),
    right = input.right && powered(s, 1)
  const power = (input.burn && engines > 0) || left || right
  const firing = energize(s, power, powered(s, 3))
  s.thrust = firing && input.burn && engines > 0
  s.relighting = !firing && input.burn && engines > 0
  // Keep the pilot's pitch-over with the physics tape, including a
  // partially flexed knee when the other motor arrives mid-burn.
  const brace = Number(s.thrust || s.relighting)
  s.brace += (brace - s.brace) * braceResponse
  if (Math.abs(brace - s.brace) < 0.00001) s.brace = brace
  s.boost = firing ? (right && left ? 2 : +right - +left) : 0
  const asymmetric = s.thrust && engines === 1
  const torque = asymmetric ? (powered(s, 5) ? 1 : -1) + input.x : 0
  s.spin = angularRate(s.spin, asymmetric, torque)
  if (steady) s.spin *= 1 - 2 * STEP
  s.yaw += s.spin * STEP
  if (!asymmetric) s.yaw -= Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw)) * STEP * 3
  const glide = s.run.firstJump ? 14 : (powered(s, 2) ? 18 : 16) - s.pose * 6
  const stabilized = powered(s, 0) && powered(s, 1)
  const boost = firing && (left || right)
  s.stick.x = input.x
  s.stick.z = input.z
  s.stick.pose = input.pose
  const { x, z } = steering(s, stabilized)
  const snap = boost ? (stabilized ? 48 : 32) : 0
  const response = boost ? 7 : GLIDE_RESPONSE
  const drag = steady || boost || input.x || input.z ? response : 1.7
  const flow = windAt(s, s.h, s.ticks * STEP)
  // Keep the displacement as well as instantaneous velocity. Exposure
  // and replay can then advect the rain without sliding its origin.
  s.airflow.vx = flow.x
  s.airflow.vz = flow.z
  s.airflow.x += flow.x * STEP
  s.airflow.z += flow.z * STEP
  const { vx, vz } = s
  s.vx += ((input.x * glide + flow.x + x * snap + torque * 23) * response - drag * s.vx) * STEP
  s.vz += ((input.z * glide + flow.z + z * snap) * response - drag * s.vz) * STEP
  s.x += s.vx * STEP
  s.z += s.vz * STEP
  const accel = s.thrust ? -braking(engines, s.spin) : descent(s)
  senseLoad(s, s.vx - vx, accel * STEP, s.vz - vz)
  // Integrate to the first event inside the step, including a water crossing.
  const dt = s.thrust ? Math.min(STEP, (s.v - SAFE) / -accel) : STEP
  const fall = s.v * dt + 0.5 * accel * dt * dt
  if (s.h <= fall) {
    s.v = Math.sqrt(s.v * s.v + 2 * accel * s.h)
    s.h = 0
    s.status = 'impact'
    return
  }
  const before = s.h
  s.h -= fall
  s.v += accel * dt
  if (s.thrust && s.v <= SAFE) s.status = 'save'
  for (const p of s.parts) movePiece(s, p, input, before)
  altitudeCallouts(s, before, s.h)
  callouts(s)
}

export class Clock {
  private remainder = 0
  constructor(private launchPending = false) {}
  advance(seconds: number, step: (simulatedSeconds: number) => void) {
    this.remainder += seconds
    // Distribute accumulated mouse travel across precisely the ticks
    // that consume it, even when refresh and physics rates don't divide.
    // On release, present one real step even if the frame timestamp
    // precedes the key event. Keep the deficit so the next frames
    // settle back onto the same 120 Hz timeline without a double tick.
    const steps = Math.max(this.launchPending ? 1 : 0, Math.floor((this.remainder + 1e-12) / STEP))
    this.launchPending = false
    const duration = steps * STEP
    this.remainder -= duration
    for (let i = 0; i < steps; i++) step(duration)
  }
}
