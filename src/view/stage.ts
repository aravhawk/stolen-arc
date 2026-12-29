import { sites } from '../sim/sites'
import { formations, theatres, type Theatre, type LandingSite } from '../sim/campaign'
import { approachHistory } from './intercept'
import { landingDrill, missionTick, sortie } from '../sim/mission'
import { spawn, wave } from '../sim/encounter'
import { shipFrame } from '../sim/gunship'
import { orient, surface, speed } from '../sim/navigation'
import { launch, neutral, releaseStation, releaseZ, STEP, stoppingDistance, SAFE } from '../sim/flight'
import { command, ignition, solution } from '../sim/guidance'

export const shots = [
  'armor',
  'receiver',
  'canopy',
  'freefall',
  'intercept',
  'sideslip',
  'reacquire',
  'overspeed',
  'lockon',
  'helmet-hud',
  'seal',
  'hoverslam',
  'escape',
  'single-boot',
  'aux-cycle',
  'supersonic-flight',
  'mach-pass',
  'aileron-roll',
  'combat-salvo',
  'pulse',
  'volley',
  'reversal',
  'ripple',
  'parry',
  'ram',
  'ram-core',
  'ram-crossing',
  'salvo-inbound',
  'rolling-pulse',
  'broadside',
  'head-on',
  'shield-pass',
  'wingtip',
  'detonation',
  'breakup',
  'lightning',
  'storm-front',
  'evade',
  'wreckage',
  'midair-rescue',
  'climbing-rescue',
  'diving-rescue',
  'handover',
  'chute',
  'ingress',
  'carrier-hoverslam',
  'rooftop-hoverslam',
  'rig-hoverslam',
  'rooftop-dive',
  'rig-dive',
  'rooftop-strike',
  'rig-strike',
  'rooftop',
  'ocean-rig',
  'burn-window',
  'drill',
  'flight-line',
  'lashing',
  'lens-strip',
  'launch-rail',
  'foredeck',
  'windward',
  'navigation',
  'island',
  'portside',
  'bow',
  'approach',
  'waterline',
  'stern',
  'debrief',
  'touchdown',
  'impact',
  'drift',
  'off-center',
  'splash',
  'ditch',
  'wake-entry',
  'patrol-loss',
  'carrier-loss',
  'collision',
] as const
export type Shot = (typeof shots)[number]

// Fixed deck inspection stations keep the same sea state as the landing
// shots. Camera vectors are relative to each station on the pitching deck.
type Station = {
  x: number
  z: number
  eye: [number, number, number]
  aim: [number, number, number]
  fov: number
}
export const survey: Partial<Record<Shot, Station>> = {
  rooftop: { x: 0, z: 0, eye: [55, 32, 66], aim: [-6, -4, -12], fov: 47 },
  'ocean-rig': { x: 0, z: 0, eye: [31, 34, 65], aim: [2, 6, -44], fov: 60 },
  lashing: { x: -15.25, z: 6.1, eye: [1.42, -0.907, 1.52], aim: [-0.1, -1.49, -0.18], fov: 45.4 },
  'lens-strip': { x: 9.91, z: 0, eye: [0.96, -1.18, 0.79], aim: [-0.898, -1.26, -0.89], fov: 44.5 },
  'flight-line': { x: -12, z: 14, eye: [3.52, 0.286, 3.186], aim: [-9.3, 1.276, -5.9], fov: 41 },
  'launch-rail': { x: -7.25, z: 127, eye: [3.6, 1.42, 8.4], aim: [-1.8, -1.97, -8.2], fov: 47 },
  foredeck: { x: 0, z: 169, eye: [26, 61, -47], aim: [-4, -2, 4], fov: 52 },
  windward: { x: 24, z: 99, eye: [-11.3, 5.7, -21.4], aim: [0.25, 8.8, 2.3], fov: 50.5 },
  navigation: { x: 24, z: 99, eye: [-26.5, 1.7, -47], aim: [1.41, 19.51, 9], fov: 46.4 },
  island: { x: 2, z: 48, eye: [-9.1, 3.5, 16], aim: [19, 18.15, -32], fov: 49.8 },
  portside: { x: 0, z: 60, eye: [-119, 44, 135], aim: [0, 2, -9], fov: 41 },
  bow: { x: 0, z: 153, eye: [-53, 30, -133], aim: [-3, 6, -7], fov: 34 },
  waterline: { x: 0, z: 180, eye: [-52, -6.34, -115], aim: [4, -5.5, 46], fov: 31.5 },
  stern: { x: 0, z: 0, eye: [38, -4.7, 164], aim: [-7, 6.1, 37], fov: 33 },
  approach: { x: 0, z: 0, eye: [-33, 9, 115], aim: [6, 1, -19], fov: 32 },
}

// These continuous shots start before the action. Pick a useful instant
// for an unqualified request, preserving explicit tick zero for scrubbing.
const exposure: Partial<Record<Shot, number>> = {
  // Measured from the first helmet contact.
  lockon: 23,
  'aileron-roll': 108,
  volley: 13,
  ripple: 121,
  drill: 441,
  'rooftop-dive': 180,
  'rig-dive': 180,
}

// Short, fixed stick recordings for the close-up camera studies. The
// pilot has to fly clear of a deploying canopy in the manual ruleset.
export function separationInput(shot: Shot, tick: number) {
  if (tick < 22 || tick >= 66) return neutral
  if (shot === 'diving-rescue') return tick < 45 ? { ...neutral, throttle: 0.1, x: -0.4 } : neutral
  if (shot === 'climbing-rescue') return { ...neutral, throttle: -0.36, x: 0.02, lift: -0.05 }
  if (shot === 'midair-rescue') return { ...neutral, throttle: -0.14, x: -0.2, lift: -0.67 }
  return neutral
}

// Build isolated snapshots with fixed inputs. They never enter the score table.
export function stage(name: string | null, offset?: number, plan?: URLSearchParams) {
  const shot = shots.find((id) => id === name)
  if (!shot) return
  const advance = offset ?? exposure[shot] ?? 0
  const fly =
    shot === 'lockon' ||
    shot === 'sideslip' ||
    shot === 'intercept' ||
    shot === 'reacquire' ||
    shot === 'overspeed'
  const corridor = shot === 'helmet-hud' || shot === 'freefall' || shot === 'hoverslam' || fly
  // Only continuous control sequences can be moved between theatres.
  // Static camera studies rely on a specific atmosphere and release point.
  const route =
    shot === 'intercept' || shot === 'volley' || shot === 'ripple' || shot === 'drill' ? plan : undefined
  const theatre = Number(route?.get('theatre') ?? 0) as Theatre
  const formation = Number(route?.get('formation') ?? 0)
  const seed = Number(route?.get('seed') ?? 0)
  if (!theatres[theatre] || !formations[formation] || seed >>> 0 !== seed) return
  const site = (
    shot.startsWith('rooftop')
      ? 1
      : shot === 'ocean-rig' || shot.startsWith('rig-')
        ? 2
        : Number(route?.get('site') ?? 0)
  ) as LandingSite
  if (!sites[site]) return
  const s = launch(
    theatres[theatre].altitude,
    { theatre, formation, seed, ...(site ? { site } : {}) },
    corridor ? releaseStation(site) : 0,
  )
  if (shot === 'escape' || shot === 'single-boot' || shot === 'aux-cycle') {
    // Terminal water arrest after a missed module. One boot is left
    // deliberately unbalanced for inspecting the off-axis impingement.
    const single = shot === 'single-boot'
    const aux = shot === 'aux-cycle'
    const v = aux ? 103 : single ? 11 : 75
    const h = single ? 6.1 : stoppingDistance(v) - stoppingDistance(SAFE) + 0.46
    Object.assign(s, { z: releaseZ, ticks: 6011, v, h, deflected: true })
    for (const p of s.parts) {
      p.locked = p.id !== (aux ? 3 : single ? 6 : 0)
      p.h = -1
    }
    const burn = { ...neutral, burn: true }
    if (aux) for (let i = 0; i < 4; i++) s.h += 2.76 - ignition(s).available
    for (let i = 0; i < (advance || (aux ? 455 : 360)) && s.status === 'fall'; i++) missionTick(s, burn)
    return { s, shot, elapsed: s.ticks * STEP }
  }
  if (fly) {
    // Fly the displayed steering cue at human cadence. Reconstruct the
    // camera and winch history so we can compare the exact same approach.
    const history: (typeof s)[] = []
    let until =
      shot === 'lockon'
        ? Math.ceil(90 / STEP)
        : Math.floor(
            advance ||
              (shot === 'sideslip' ? 816 : shot === 'reacquire' ? 375 : shot === 'overspeed' ? 250 : 56),
          )
    let controls = neutral
    while (s.ticks < until && s.status === 'fall') {
      if (s.ticks % 24 === 0 && (shot !== 'reacquire' || s.ticks >= 312)) {
        const cue = solution(s)
        controls = cue ? { ...neutral, ...command(s, cue) } : neutral
      }
      // A diagonal half-second stick input and a late dive clip the
      // port gauntlet. Fly back under it without lateral attraction.
      if (shot === 'overspeed') {
        if (s.ticks < 239) controls = {
          ...neutral, x: s.ticks < 60 ? -0.865 : 0, z: s.ticks < 60 ? 0.375 : 0,
          pose: Number(s.ticks >= 122),
        }
        else if (s.ticks === 239 || s.ticks % 12 === 0) {
          const cue = solution(s)
          controls = cue ? { ...neutral, ...command(s, cue) } : neutral
        }
      }
      // Change hands on the same approach, then link both jets
      // and reverse the cross-feed while the airframe is banked.
      if (shot === 'sideslip' && s.ticks >= 758) {
        const t = s.ticks
        controls = {
          ...neutral,
          left: t < 838 || t >= 942,
          right: t >= 861,
          x: t >= 1034 ? -1 : t >= 942 ? 1 : 0,
        }
        if (t >= 1120) controls = neutral
      }
      // The exterior camera follows the same pilot. Open the two
      // steering valves after capture and expose at a tick measured
      // from that contact. The pressure seal and impacts run normally.
      if (shot === 'lockon' && s.parts[4].coupling) controls = { ...neutral, left: true, right: true }
      missionTick(s, controls)
      s.events.length = 0
      if (shot === 'lockon' && s.parts[4].coupling?.at === s.ticks) until = s.ticks + Math.floor(advance)
      const age = until - s.ticks
      if (age > 0 && age <= approachHistory && age % 2 === 0) history.push(structuredClone(s))
    }
    return { s, shot, elapsed: s.ticks * STEP, history }
  }
  if (shot === 'rooftop-strike' || shot === 'rig-strike') {
    landingDrill(s)
    const miss = { ...neutral, x: site === 1 ? -1 : 0, z: site === 2 ? 1 : 0 }
    while (s.status === 'fall' && s.ticks < 930) missionTick(s, miss)
    return { s, shot, elapsed: (s.ticks + advance) * STEP }
  }
  if (shot === 'drill' || shot === 'rooftop-dive' || shot === 'rig-dive') {
    // Reproduce the keyboard qualification descent, including the
    // approach and ignition, at any tick for pixel comparisons.
    landingDrill(s)
    const steer = (error: number) => (Math.abs(error) < 1 ? 0 : -Math.sign(error))
    while (s.ticks < advance && s.status === 'fall') {
      missionTick(s, {
        ...neutral,
        x: steer(s.x + s.vx / 6),
        z: steer(s.z + s.vz / 6),
        burn: s.ticks >= 240,
      })
    }
    return { s, shot, elapsed: s.ticks * STEP }
  }
  if (shot === 'seal') {
    // Sample the real faceplate stroke at physics tick resolution.
    const at = 1908
    Object.assign(s, { ticks: at + advance, h: 2730 - advance * 75 * STEP, v: 75 })
    for (const part of s.parts) {
      part.locked = part.id <= 4
      if (part.id >= 5) Object.assign(part, { h: s.h - (part.id - 4) * 63, z: s.z + 36, x: 11 })
    }
    s.parts[4].coupling = { at, duration: 30 * STEP, x: 0.471, y: 1.023, z: -2.131, closing: 10.72 }
    return { s, shot: 'helmet-hud' as const, elapsed: s.ticks * STEP }
  }
  if (shot === 'splash') {
    Object.assign(s, { h: 0.47, z: releaseZ, ticks: 6387, v: 81, deflected: true })
    for (const p of s.parts) {
      p.locked = p.id < 3
      p.h = -1
    }
    missionTick(s, neutral)
    return { s, shot, elapsed: (s.ticks + (advance || 100)) * STEP }
  }
  if (shot !== 'armor' && shot !== 'receiver' && shot !== 'canopy' && !corridor) {
    const m = sortie(s, true)
    let deceleration = 0
    if (shot === 'ditch') {
      Object.assign(s, { z: -212, h: 0.074, ticks: 5321, v: 24, vx: -54, vz: 65 })
      s.run.theatre = 3
      missionTick(s, neutral)
    } else if (shot === 'wake-entry') {
      // A high crest alongside the hull can fill the entire shot when the
      // observer is on the wrong side of the spray.
      Object.assign(s, { x: 32.71, z: 130.389, h: 0.031, ticks: 60960, v: 68.38, vx: 0, vz: 0 })
      missionTick(s, neutral)
    } else if (shot === 'carrier-loss') {
      Object.assign(s, { x: 730, h: 2004, z: -621, ticks: 4140 })
      Object.assign(m, { hull: 0, score: 12840, peak: 3, armor: 46, wave: 2, rescued: 1 })
      missionTick(s, neutral)
    } else if (shot === 'collision') {
      Object.assign(s, { x: 9, v: 31, z: -5, ticks: 5134 })
      s.h = surface(s.ticks * STEP, s.x, s.z, site) + 1.167
      missionTick(s, neutral)
    } else if (shot === 'patrol-loss') {
      s.run.mode = 'endless'
      Object.assign(m, { armor: 0, score: 1234890, peak: 6, wave: 21, rescued: 19 })
      s.ticks = 31415
      missionTick(s, neutral)
    } else if (shot === 'ingress') {
      m.targets.length = 0
      m.pod = undefined
      m.phase = 'return'
      m.rescued = 2
      m.score = 23640
      m.approach = { x: 5, h: 214, z: -19 }
      Object.assign(s, { ticks: 4900, x: 174, z: -664, h: 3578 })
      for (let i = 0; i < 189; i++) missionTick(s, neutral)
    } else if (shot === 'aileron-roll') {
      // Fly a continuous loaded roll for the HUD and horizon checks.
      // No artificial rotation of the camera or velocity vector.
      for (let i = 0; i < advance && s.status === 'fall'; i++)
        missionTick(s, { ...neutral, boost: true, roll: 2.4, pitch: 0.32, x: 0.55 })
      return { s, shot, elapsed: s.ticks * STEP }
    } else if (shot === 'supersonic-flight' || shot === 'mach-pass') {
      s.h = 2210
      orient(m.axes, -0.28, 0.07, -0.29)
      // Mark I folds its fins under boost. Turn the nose before cutting
      // thrust to expose the real airframe slip at transonic speed.
      for (let j = 0; j < 148; j++) missionTick(s, { ...neutral, boost: true, yaw: j >= 136 ? 2.2 : 0 })
      const previous = speed(s)
      for (let j = 0; j < 6; j++) missionTick(s, neutral)
      deceleration = (previous - speed(s)) / (6 * STEP)
    } else if (shot === 'ram' || shot === 'ram-core' || shot === 'ram-crossing') {
      m.targets = []
      m.pod = undefined
      m.rescued = 1
      m.score = 3720
      m.combo = 6
      m.chainTime = 4.23
      s.ticks = 3162
      if (shot === 'ram-core') {
        m.wave = 3
        m.bearing = 0.29
        spawn(m, 'core', { x: 2, h: s.h + 4, z: 93 }, 480)
      } else if (shot === 'ram-crossing') spawn(m, 'strike', { x: 0, h: s.h + 25.8, z: 30 }, 22)
      else {
        orient(m.axes, -0.066, 0.031, -0.31)
        spawn(m, 'drone', { x: -2, h: s.h + 4.7, z: 68 }, 36, 3)
        spawn(m, 'drone', { x: -95, h: s.h + 22, z: 197 }, 36, 4.4)
        spawn(m, 'drone', { x: 89, h: s.h + 6, z: 221 }, 36, 3.7)
      }
    } else if (shot === 'head-on' || shot === 'shield-pass' || shot === 'wingtip') {
      // Fly the same boosted closing pass with and without the shield.
      // A lateral offset puts the suit under the outboard panel instead.
      m.targets = []
      m.pod = undefined
      wave(s, m, 3)
      s.x = shot === 'wingtip' ? 45 : 9
      s.h += 3
      const duration = advance || 97
      for (let j = 0; j < duration && s.status === 'fall'; j++) {
        missionTick(s, { ...neutral, boost: true, shield: shot === 'shield-pass' && j === 70 })
      }
      return { s, shot, elapsed: Math.max(duration, s.ticks) * STEP }
    } else if (shot === 'parry') {
      spawn(m, 'seeker', { x: 18, h: s.h + 8.7, z: 61 }, 12)
      for (let i = 0; i < 18; i++) missionTick(s, { ...neutral, shield: true })
    } else if (shot === 'reversal') {
      // Enter with the real quick-launch velocity. Catch a descent with
      // the palms, fire while loaded, then arrest the fall on the boots.
      for (let j = 0; j < (advance || 55) && s.status === 'fall'; j++) {
        missionTick(s, { ...neutral, lift: j < 87 ? -1 : 0, fire: j >= 60 && j < 72 })
      }
      return { s, shot, elapsed: s.ticks * STEP }
    } else if (shot === 'volley' || shot === 'ripple' || shot === 'salvo-inbound') {
      if (shot === 'salvo-inbound') {
        m.targets.length = 0
        m.pod = undefined
        wave(s, m, 2)
        for (let i = 0; i < 9; i++) missionTick(s, neutral)
      }
      const fire = shot === 'volley'
      for (let j = 0; j < advance && s.status === 'fall'; j++)
        missionTick(s, { ...neutral, fire, paint: !fire && j < 120 })
      return { s, shot, elapsed: s.ticks * STEP }
    } else if (shot === 'pulse' || shot === 'rolling-pulse') {
      if (shot === 'rolling-pulse') {
        for (let j = 0; j < 29; j++) missionTick(s, { ...neutral, left: true, boost: true })
      }
      for (let j = 0; j < 14; j++) missionTick(s, { ...neutral, fire: true })
    } else if (shot === 'breakup') {
      s.ticks = 279
      s.vz = 0
      m.wave = 3
      m.targets = []
      m.bearing = 0.26
      m.elapsed = 2.33
      m.charge = 100
      const core = spawn(m, 'core', { x: 12, h: s.h + 8, z: 94 }, 1)
      Object.assign(core.velocity, { x: 8, h: -3, z: 6 })
      orient(m.axes, 0.08, 0.04, 0)
      missionTick(s, { ...neutral, beam: true })
      m.beam = 0
      m.beamEnd = undefined
    } else if (shot === 'storm-front') {
      m.pod = undefined
      m.rescued = 1
      s.ticks = 722
      Object.assign(s, { x: -131, h: 36, z: -488, v: 0, vz: 0, thrust: true })
    } else if (shot === 'lightning' || shot === 'evade' || shot === 'wreckage' || shot === 'detonation') {
      for (let i = 0; i < 214; i++) missionTick(s, neutral)
      m.targets = m.targets.filter((_, i) => i > 2)
      m.pod = undefined
      m.score = 16200
      m.combo = 6
      m.rescued = 1
      m.chainTime = 5
      if (shot === 'lightning' || shot === 'evade') {
        m.hazards.push({
          kind: 'lightning',
          x: s.x + (shot === 'evade' ? 0 : 14),
          h: s.h,
          z: s.z + (shot === 'evade' ? 0 : 30),
          age: shot === 'evade' ? 1.04 : 1.61,
          impact: 1.55,
          radius: 23,
          spent: shot !== 'evade',
        })
      } else if (shot === 'wreckage') {
        m.hazards.push({
          kind: 'debris',
          mount: { axes: shipFrame({ bearing: m.bearing, elapsed: m.elapsed - 1.09 }), side: -1 },
          x: s.x + 8,
          h: s.h + 5,
          z: s.z + 33,
          age: 1.09,
          impact: 1.41,
          radius: 6.8,
          spent: false,
          velocity: { x: -20, h: -13, z: -138 },
        })
        m.blasts.push({ x: s.x + 14, h: s.h + 14, z: s.z + 120, age: 0.81, size: 28 })
      } else {
        m.blasts.push(
          { x: s.x + 16, h: s.h + 11, z: s.z + 91, age: 0.41, size: 42 },
          { x: s.x - 15, h: s.h + 19, z: s.z + 102, age: 0.71, size: 18 },
          { x: s.x + 29, h: s.h, z: s.z + 99, age: 0.15, size: 13 },
        )
      }
    } else if (shot === 'combat-salvo' || shot === 'broadside') {
      m.targets = []
      m.score = 13700
      m.combo = 9
      m.chainTime = 6
      m.rescued = 1
      wave(s, m, 3)
      Object.assign(m.pod!, { x: -81, h: s.h + 11, z: 94, v: 22, vx: 0 })
      s.vz = 0
      for (const t of m.targets) {
        if (t.kind === 'drone') {
          t.origin.x *= 1.85
          t.origin.h += t.id % 2 ? 31 : -22
        } else {
          t.origin.z -= 119
          t.origin.h += 6
        }
      }
      // Use a single clock for the rack, pulse and beam. Start the flank
      // pass 125 m off the patrol and fly into the separated engine's
      // slipstream. Everything after the initial setup is live input.
      const flank = shot === 'broadside'
      if (flank) {
        orient(m.axes, 0.76, -0.08, 0)
        const f = m.axes.forward
        s.x = 14 - 125 * f.x
        s.h += 12 - 125 * f.h
        s.z = 86 - 125 * f.z
        orient(m.axes, 0, -0.06, -0.16)
      }
      m.charge = 100
      const frame = flank ? 268 : 153
      for (let j = 0; j < frame + advance && s.status === 'fall'; j++) {
        missionTick(s, {
          ...neutral,
          // Fixed stick sweep lines up the left engine. Fire has no tracking.
          yaw: j >= 103 && j < 127 ? (flank ? -0.64 : -0.56) : 0,
          pitch: j >= 103 && j < 127 ? (flank ? 0.53 : 0.88) : 0,
          paint: j < 131,
          fire: j >= 131 && j < 152,
          beam: j === 152,
          throttle: flank && j >= 151 ? 1 : 0,
        })
      }
      return { s, shot, elapsed: s.ticks * STEP }
    } else if (shot === 'diving-rescue') {
      // Almost overhead, rolled through 71 degrees. The pack starts
      // below the rescuer and the opening wing crosses the chase axis.
      Object.assign(s, { ticks: 2400, h: 2080, v: 40.86, vx: 10.7, vz: 0 })
      Object.assign(m.pod!, { x: s.x - 0.153, h: s.h - 1.226, z: s.z - 0.109, v: s.v, vx: s.vx, vz: 0 })
      orient(m.axes, -2.45, -1.42, -1.24)
      missionTick(s, neutral)
    } else if (shot === 'climbing-rescue') {
      // Recorded climbing intercept twelve ticks before the catch.
      // The near boot used to pass through the supporting forearm.
      Object.assign(s, { ticks: 4759, h: 1682, v: 39.89, vx: 4.017, vz: -5.818 })
      Object.assign(m.pod!, { x: s.x + 0.007, h: s.h + 2.1, z: s.z - 1.1, v: 42, vx: 4, vz: 0 })
      orient(m.axes, 3.13856, 0.93784, 0.59243)
      for (let i = 0; i < 12; i++) missionTick(s, { ...neutral, shield: i === 4 })
    } else if (shot === 'midair-rescue' || shot === 'handover' || shot === 'chute') {
      Object.assign(s, { v: 60, vz: 0, h: 1250 })
      Object.assign(m.pod!, { x: shot === 'chute' ? 0.93 : 2.15, h: 1250.12, v: 60, z: shot === 'chute' ? 1.04 : 2.21, vx: 0 })
      missionTick(s, neutral)
      if (shot === 'midair-rescue' || shot === 'handover') {
        if (shot === 'handover') {
          s.run.mode = 'endless'
          m.targets.length = 0
        }
        Object.assign(m.pod!, { x: 0.932, z: 1.047, h: s.h + 0.03 })
        missionTick(s, neutral)
      }
      if (shot === 'chute') {
        for (let i = 0; i < 161; i++) missionTick(s, neutral)
        const p = m.chute!
        s.x = p.x - 4.4
        s.h = p.h + 1.05
        s.z = p.z - 11
        Object.assign(m.axes, {
          forward: { x: 0, h: 0, z: 1 },
          up: { x: 0, h: 1, z: 0 },
          right: { x: 1, h: 0, z: 0 },
        })
      }
    } else {
      Object.assign(s, { x: 1.4, z: -2.1, v: 8.3, vz: 0, thrust: true })
      m.phase = 'deck'
      m.rescued = 2
      m.score = 23640
      m.targets = []
      m.pod = undefined
      s.ticks = 7348
      s.h = surface(s.ticks * STEP, s.x, s.z, site) + 2.73
      if (shot === 'burn-window') {
        // Establish an unlit final at a measured margin. Advancing the
        // real deck solver then closes the sight and overshoots the gate.
        s.thrust = false
        s.v = 73
        s.h += 18 - ignition(s).available
      }
      const station = survey[shot]
      if (station) {
        s.ticks += advance
        s.thrust = false
        s.v = 0
        s.x = station.x
        s.z = station.z
        s.h = surface(s.ticks * STEP, s.x, s.z, site) + 1.53
        return { s, shot, elapsed: s.ticks * STEP, deceleration }
      }
      if (
        shot === 'debrief' ||
        shot === 'touchdown' ||
        shot === 'impact' ||
        shot === 'drift' ||
        shot === 'off-center'
      ) {
        m.quick = false
        m.peak = 6
        m.score = 44050
        s.assembly = 23.85
        if (shot === 'off-center') s.x = 11.2
        if (shot === 'drift') s.vx = -12
        s.h = surface(s.ticks * STEP, s.x, s.z, site) + 1.165
        s.v = shot === 'impact' ? 17 : 3
        if (shot !== 'impact') m.flare = 1.24
      }
      // The 4 g jets remove 3 g of sink. Account for the impulse spent
      // between a terminal-speed ignition and this point on the approach.
      if (s.thrust) m.reserve -= (4 / 3) * (75 - s.v)
      missionTick(s, { ...neutral, burn: shot !== 'burn-window' })
    }
    for (let i = 0; i < advance && s.status === 'fall'; i++)
      missionTick(
        s,
        shot.endsWith('-hoverslam')
          ? { ...neutral, burn: true }
          : !i && shot.startsWith('ram')
            ? { ...neutral, ram: true }
            : separationInput(shot, i),
      )
    return {
      s,
      shot,
      elapsed:
        (s.ticks +
          (['ditch', 'wake-entry', 'patrol-loss', 'carrier-loss'].includes(shot) ? advance || 100 : 0)) *
        STEP,
      deceleration,
    }
  }
  const elapsed = {
    armor: 3.28,
    receiver: 3.28 + advance * STEP,
    canopy: 3.28 + advance * STEP,
    freefall: 6.28,
    'helmet-hud': 42.27,
    hoverslam: 54.28,
  }[shot]
  s.ticks = Math.round(elapsed / STEP)
  const locked = { armor: 7, receiver: 7, canopy: 7, freefall: 0, 'helmet-hud': 6, hoverslam: 7 }[shot]
  for (const p of s.parts) {
    p.locked = p.id < locked
    p.tumble += elapsed * 1.8
  }
  if (shot === 'freefall') {
    Object.assign(s, { h: 3870, v: 91, bank: -0.52 })
    for (const p of s.parts) {
      p.h = s.h - 11 - p.id * 8
      p.x *= p.id === 0 ? 0.55 : 1.15
      p.z = s.z + 8 + p.id * 10
    }
  } else if (shot === 'helmet-hud') {
    Object.assign(s, { h: 423.7, v: 81.4, bank: 0.3, vx: 9, vz: 4 })
    Object.assign(s.parts[6], { h: 402, x: 11, z: s.z + 9, v: 69 })
  } else if (shot === 'canopy') {
    Object.assign(s, { h: 2440, v: 76 })
    const p = s.parts[4]
    p.h = -1
    p.locked = advance > 0
    if (p.locked)
      p.coupling = { at: s.ticks - advance, duration: 34 * STEP, x: -0.93, y: -1.24, z: 2.54, closing: 10.8 }
  } else if (shot === 'receiver') {
    Object.assign(s, { h: 950, v: 0 })
    const p = s.parts[3]
    p.h = -1
    p.locked = advance > 0
    if (p.locked)
      p.coupling = { at: s.ticks - advance, duration: 0.275, x: 1.24, y: 0.307, z: 1.21, closing: 9 }
  } else if (shot === 'armor') Object.assign(s, { h: 950, v: 0 })
  else Object.assign(s, { h: 1.64, v: 8.2, thrust: true })
  return { s, shot, elapsed }
}
