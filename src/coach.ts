import { activeMission, boots, catchRadius, count, names, STEP, type Flight } from './sim/flight'
import { command, dropCue, ignition } from './sim/guidance'
import { gate, gateHeight, mapAxes } from './sim/handling'
import { burnWindow, releasePoint } from './sim/landing'
import { type Point } from './sim/navigation'
import { pilotReach } from './sim/rescue'
import { radius, siteName } from './sim/sites'
import { rescuing } from './sim/training'
import { lessonPrompt } from './lessonPrompt'
import { cues } from './content/training'

export type Device = 'keys' | 'mouse' | 'pad' | 'touch'
type Direction = 'left' | 'right' | 'forward' | 'back'
type Action = 'dive' | 'slow' | 'boost' | 'fire' | 'up' | 'down' | 'brake'
const action: Record<Device, Record<Action, string>> = {
  keys: { dive: 'W', slow: 'S', boost: 'Shift', fire: 'K', up: 'Space', down: 'X', brake: 'Space' },
  mouse: { dive: 'Middle click', slow: 'Right click', boost: 'Shift', fire: 'Left click',
    up: 'Middle click', down: 'Right click', brake: 'Right click' },
  pad: { dive: 'RT', slow: 'LT', boost: 'L3', fire: 'RT', up: 'A', down: 'B', brake: 'A' },
  touch: { dive: 'Dive', slow: 'Flare', boost: 'Boost', fire: 'Pulse', up: 'Up', down: 'Down', brake: 'Burn' },
}
type Scope = { x: number; z: number; reach: number }
export type Prompt = {
  title: string
  instruction: string
  hint?: string
  step?: string
  complete?: boolean
  urgent?: boolean
  scope?: Scope
  drift?: { x: number; z: number }
  target?: Point
  sight?: { at: Point; aligned: boolean }
  progress?: number
  detail?: string
}

function steer(device: Device, dir: Direction, falling = false) {
  if (device === 'pad') return 'Left stick ' + dir
  if (device !== 'keys') return (device === 'mouse' ? 'Left drag ' : 'Drag ') + (dir === 'forward' ? 'up' : dir === 'back' ? 'down' : dir)
  const key = { left: 'A', right: 'D', forward: falling ? '↑' : 'W', back: falling ? '↓' : 'S' }
  return 'Hold ' + key[dir] + ' to move ' + dir
}

function direction(x: number, z: number): Direction {
  return Math.abs(x) >= Math.abs(z) ? x < 0 ? 'left' : 'right' : z < 0 ? 'back' : 'forward'
}

const metres = (n: number) => Math.round(Math.abs(n)).toLocaleString('en-US') + ' m'
function hold(device: Device, key: Action) {
  return 'Hold ' + action[device][key]
}

function collect(s: Flight, device: Device, delayed: boolean): Prompt {
  const { focus } = dropCue(s)
  if (!focus) {
    const ready = boots(s) > 0 && ignition(s).available < Math.max(15, s.v * 0.8)
    return {
      title: boots(s) ? 'Brake before impact' : 'No parts in reach',
      instruction: !boots(s) ? 'Retry the drop' : ready ? hold(device, 'brake') + ' to brake' : 'Wait for amber',
      urgent: ready, detail: metres(s.h) + ' above water',
    }
  }
  const { part, r } = focus
  const cue = command(s, focus)
  const moving = cue.x || cue.z
  const passed = r.y < -1
  const slow = cue.pose < 0
  const dive = cue.pose > 0
  const catchUp = passed && !focus.coast && s.v >= part.v - 1
  const instruction = catchUp || (slow && !moving)
    ? hold(device, 'slow') + ' to slow down'
    : moving ? steer(device, direction(cue.x, cue.z), true)
      : dive ? hold(device, 'dive') + ' to dive' : 'Release the controls'
  const hint = passed ? 'Let the part fall back to you.'
    : focus.part.cooldown ? 'The part bounced. Slow down and line up again.'
      : moving ? 'Move the gold dot into the ring.'
        : dive ? 'Close the gap while you’re lined up.'
          : slow ? 'You’re closing too fast.' : delayed ? 'Stay in the ring until the part connects.' : 'On course. Let the gap close.'
  return {
    title: 'Catch the ' + names[part.id].toLowerCase(),
    instruction, hint: delayed || passed || focus.part.cooldown ? hint : undefined, target: part,
    scope: { x: r.x, z: r.z, reach: catchRadius(s) },
    detail: (count(s) + 1) + ' of 7   ·   ' + metres(r.y) + (passed ? ' above' : ' below'),
  }
}

function navigation(s: Flight, device: Device, delayed: boolean): Prompt {
  const m = s.mission!
  const pod = rescuing(m) ? m.pod : undefined
  const distance = mapAxes(m, (pod?.x ?? 0) - s.x, (pod?.z ?? 0) - s.z)
  const speed = mapAxes(m, s.vx - (pod?.vx ?? 0), s.vz - (pod?.vz ?? 0))
  const decel = s.overrides?.freeDrift ? 0.7 : 4.8
  const stop = (v: number) => v / decel + v * 0.16 + Math.sign(v) * Math.max(0, Math.abs(v) - 220 / decel) ** 2 / 440
  const x = distance.x - stop(speed.x), z = distance.z - stop(speed.z)
  const height = pod ? s.h - pod.h : gateHeight(s)
  const far = Math.hypot(distance.x, distance.z)
  const reach = pod ? pilotReach(s) : gate.radius
  const above = pod ? height - (s.v - pod.v) / 5.4 : height - (gate.max - 28)
  const vertical = pod ? Math.abs(above) > reach * 0.45 : height < gate.min + 10 || height > gate.max
  const tolerance = pod ? reach * 0.41 : 4.6
  const horizontal = Math.abs(x) > tolerance || Math.abs(z) > tolerance
  const goUp = above < 0
  const rising = goUp && vertical && (!pod || far < reach)
  const tilt = horizontal && !rising
  const brake = Math.hypot(speed.x, speed.z) > (pod ? 4 : 11) && !tilt
  const cruise = !pod && (tilt ? far > 335 : height > 600) && device !== 'mouse'
  const axis = direction(Math.abs(z) > tolerance ? 0 : x, z)
  const boost = m.fuel > 0.03 ? 'Add ' + action[device].boost + ' for speed. Release it near the pad.' : 'Release boost to recharge.'
  const hint = brake ? 'Let your sideways speed drop.'
    : cruise ? boost : tilt ? 'Bring the gold dot into the ring.'
      : pod ? 'Match the pilot’s height to catch them.' : height < gate.min ? 'Climb above the landing pad to try again.'
        : 'Descend through the ring to start landing.'
  return {
    title: pod ? 'Save the pilot' : 'Return to the ' + siteName(s.run.site).toLowerCase(),
    instruction: tilt ? steer(device, axis) : brake ? 'Release the controls'
      : !vertical && pod ? 'Release the controls' : rising ? hold(device, 'up') + ' to climb' :
        hold(device, 'down') + ' to descend',
    hint: delayed && !cruise && tilt && device === 'touch' ? 'Drag the left stick toward the gold dot.' : hint,
    target: pod ?? m.approach,
    scope: { ...distance, reach },
    detail: metres(far) + ' away   ·   ' + metres(height) + (pod ? height >= 0 ? ' below' : ' above' : ' above deck'),
  }
}

function landing(s: Flight, device: Device, retry: boolean): Prompt {
  const { h, available } = ignition(s)
  const window = available > 80 && !s.thrust ? { span: 0, dry: false, open: false, coast: false, early: false } : burnWindow(s, available)
  const m = s.mission!
  const p = h > 400 && !s.run.site ? { x: s.x + s.vx / 6, aft: -s.z - s.vz / 6 } : releasePoint(s)
  const offset = mapAxes(m, -p.x, p.aft)
  const reach = radius(s.run)
  const miss = Math.hypot(offset.x, offset.z)
  const adjust = miss > reach * 0.58
  const speed = mapAxes(m, s.vx, s.vz)
  const brake = hold(device, 'brake')
  const alignment = { scope: { ...offset, reach }, drift: speed }
  const hint = retry || (s.ticks - (s.lesson?.start ?? 0)) * STEP > 4 ? 1 : 0
  if (s.lesson?.skill === 'align') return {
    title: cues.align![hint], instruction: adjust ? steer(device, direction(offset.x, offset.z), true) : 'Release the controls',
    ...alignment,
  }
  if (s.lesson?.skill === 'drift') return {
    title: cues.drift![hint],
    instruction: Math.hypot(speed.x, speed.z) > 6 ? steer(device, direction(-speed.x, -speed.z), true) :
      adjust ? steer(device, direction(offset.x, offset.z), true) : 'Release the controls',
    ...alignment,
  }
  const ready = window.open || available <= 0
  const wait = !ready && !s.thrust
  const seconds = Math.max(0, available - window.span) / Math.max(1, s.v)
  if (s.chapter) {
    const release = window.early || window.coast
    const correcting = adjust && !s.thrust && !ready
    return {
      ...alignment,
      title: window.dry ? 'Braking fuel empty' : release ? 'Stop braking.' :
        correcting ? cues.align![hint] : wait ? cues.burn![1] : s.thrust ? 'Touch down at 6 m/s or less.' : cues.burn![0],
      instruction: window.dry ? 'Retry landing' : release ? 'Release ' + action[device].brake :
        correcting ? steer(device, direction(offset.x, offset.z), true) : wait ? '' : brake,
      detail: wait && !correcting && !release && !window.dry
        ? 'Burn in about ' + Math.max(1, Math.ceil(seconds)) + ' s'
        : metres(h) + ' above pad',
      urgent: ready && !s.thrust, progress: wait ? 1 - Math.min(1, seconds / 2) : 1,
    }
  }
  return {
    title: 'Land on the pad',
    drift: speed,
    instruction: window.dry ? 'Burn fuel empty' : window.early || window.coast ? 'Release Burn' :
      wait ? adjust ? steer(device, direction(offset.x, offset.z)) : 'Wait for amber' :
        s.thrust ? 'Keep holding ' + action[device].brake : brake + ' now',
    hint: adjust && !wait ? steer(device, direction(offset.x, offset.z)) :
      wait ? 'Burn on amber with ' + action[device].brake + '.' : 'Keep drift and descent at 6 m/s or less.',
    scope: { ...offset, reach },
    detail: metres(h) + ' above pad   ·   ' + Math.max(0, s.v).toFixed(1) + ' m/s down',
    urgent: ready && !s.thrust, progress: wait ? 1 - Math.min(1, seconds / 2) : 1,
  }
}

// The instructor is read-only. It returns a single instruction and an
// optional second line, never a command for the physics integrator.
export function promptFor(s: Flight, device: Device, retry = false): Prompt | undefined {
  const m = activeMission(s)
  if (s.lesson && (s.lesson.confirmed !== undefined || m?.phase !== 'deck'))
    return lessonPrompt(s, device, retry)
  if (!m && s.assembly !== undefined) return { title: 'Securing the suit', instruction: 'Release the controls' }
  if (!m) return collect(s, device, s.ticks * STEP > 4)
  if (m.phase === 'deck') return landing(s, device, retry)
  if (m.phase === 'return' || rescuing(m)) return navigation(s, device, true)
}
