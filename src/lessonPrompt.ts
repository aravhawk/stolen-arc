import type { Device, Prompt } from './coach'
import { confirmation, cues, onBench, type Skill } from './content/training'
import { activeMission, catchRadius, count, names, STEP, type Flight } from './sim/flight'
import { command, dropCue } from './sim/guidance'
import { atRange, practiceSight } from './sim/training'
import { clipLimits, pickup } from './sim/cable'
import { approachHeight, buoy, deckH, firedAt, net, returns, testSix } from './sim/chapter'
import { homeRadius, laneDistance, laneRadius, overNet, releaseSpeed, wakeWidth } from './sim/harbor'
import { mapAxes } from './sim/handling'
import { pilotReach } from './sim/rescue'
import { delta, dot, norm, unit, type Point } from './sim/navigation'

const bindings = {
  keys: ['Arrows', 'Hold K', 'W', 'S', 'Hold Shift', 'Space', 'Ctrl'],
  mouse: ['Move mouse', 'Hold left button', 'W', 'S', 'Hold Shift', 'Space', 'Ctrl'],
  touch: [
    'Drag on the right',
    'Hold Pulse and drag',
    'Thrust',
    'Reverse',
    'Hold Boost',
    'Drag up on the left',
    'Drag down on the left',
  ],
  pad: ['Right stick', 'Right trigger', 'Left stick up', 'Left stick down', 'Hold L3', 'A / ×', 'B / ○'],
}
const drop = {
  keys: ['W', 'S'],
  mouse: ['Middle button', 'Right button'],
  touch: ['Dive', 'Flare'],
  pad: ['Right trigger', 'Left trigger'],
}
const distance = (d: number) => Math.round(Math.abs(d)).toLocaleString('en-US') + ' m'
const sign = (x: number) => (x < 0 ? 'left' : 'right')
function move(device: Device, x: number, z = 0, powered = false) {
  const side = Math.abs(x) >= Math.abs(z)
  const dir = side ? sign(x) : z > 0 ? 'up' : 'down'
  if (powered && !side) return bindings[device][z > 0 ? 2 : 3]
  if (device === 'pad') return 'Left stick ' + dir
  if (device === 'touch') return powered ? 'Left thumb · Slide ' + dir : 'Drag ' + dir
  if (device === 'mouse' && !powered) return 'Left drag ' + dir
  return side ? (x > 0 ? 'D' : 'A') : z > 0 ? '↑' : '↓'
}

function pointAt(s: Flight, target: Point, device: Device, vertical = false) {
  const { forward, right, up } = s.mission!.axes
  const d = delta(s, target)
  const x = dot(right, d),
    y = dot(up, d)
  const dir = !vertical && (dot(d, forward) < 0 || Math.abs(x) >= Math.abs(y)) ? sign(x) : y < 0 ? 'down' : 'up'
  if (device === 'keys') return { left: '←', right: '→', up: '↑', down: '↓' }[dir]
  if (device === 'touch') return 'Right thumb · Drag ' + dir
  return bindings[device][0] + ' ' + dir
}

function call(skill: Skill, hint: boolean) {
  return cues[skill]?.[hint ? 1 : 0] ?? ''
}

function socket(s: Flight, device: Device, delayed: boolean): Prompt {
  const { focus } = dropCue(s)
  if (!focus) return { title: 'Out of reach', instruction: 'Retry this catch' }
  const { part, r } = focus
  const cue = command(s, focus)
  const side = cue.x || cue.z
  const above = r.y < -1
  const slow = (above && !focus.coast && s.v >= part.v - 1) || (!side && cue.pose < 0)
  const dive = !side && cue.pose > 0 && !slow
  const tip = delayed && !above && !part.cooldown
  const title = slow
    ? above
      ? 'Let the part catch up.'
      : 'Slow down.'
    : dive
      ? 'Dive after it.'
      : side
        ? call('catch', tip)
        : 'Coast to latch.'
  const instruction =
    slow || dive ? drop[device][+slow] : side ? move(device, cue.x, cue.z) : 'Release the controls'
  return {
    title,
    instruction,
    target: part,
    scope: { x: r.x, z: r.z, reach: catchRadius(s) },
    detail: names[part.id] + '   ·   ' + count(s) + '/7 latched   ·   ' + distance(r.y) + (above ? ' above' : ' below'),
  }
}

function rescue(s: Flight, device: Device, delayed: boolean): Prompt {
  const m = s.mission!,
    l = s.lesson!,
    cable = m.cable!
  const title = call(l.skill, delayed)
  if (l.skill === 'clear') return { title, instruction: move(device, cable.releaseSide!, 0, true) }
  const p = pickup(m)
  const clip = l.skill === 'clip'
  const reach = clip ? clipLimits.distance : pilotReach(s)
  const d = mapAxes(m, p.x - s.x, p.z - s.z)
  const speed = mapAxes(m, s.vx - p.vx, s.vz - p.vz)
  const x = d.x - speed.x * 0.19,
    z = d.z - speed.z * 0.2
  const y = p.h - s.h + (s.v - p.v) * 0.14
  const vertical = Math.abs(y) > Math.max(reach * 0.36, Math.max(Math.abs(x), Math.abs(z)) * 0.44)
  const near = Math.hypot(x, z, y) < reach * 0.64
  const instruction = near
    ? 'Release the controls'
    : vertical
      ? bindings[device][y > 0 ? 5 : 6]
      : move(device, x, z, true)
  return {
    title: l.skill === 'hook' && near ? 'Let go to grab the hook.' : title,
    instruction,
    scope: { ...d, reach },
    target: p,
    detail: clip
      ? Math.hypot(speed.x, speed.z, s.v - p.v).toFixed(1) + ' m/s   ·   Limit 2 m/s'
      : distance(norm(delta(s, p))) + ' away',
  }
}

function firing(s: Flight, device: Device, delayed: boolean): Prompt {
  const l = s.lesson!,
    m = s.mission!
  const target =
    m.targets.find((t) => practiceSight(s, t)?.aligned && t.weakPoint !== 'joint') ?? m.targets[0]
  const sight = practiceSight(s, target)
  const title = call(l.skill, delayed)
  const aim = l.skill === 'aim'
  const instruction = s.hot
    ? 'Release fire to cool the guns'
    : !sight
      ? ''
      : !aim && (sight.aligned || device === 'touch')
        ? bindings[device][1]
        : sight.aligned
          ? 'Hold steady'
          : pointAt(s, sight.at, device)
  return { title, instruction, target, sight, progress: aim ? (l.progress ?? 0) / 12 : undefined }
}

function fight(s: Flight, device: Device, delayed: boolean): Prompt {
  const a = s.chapter!.attack!
  const target = a.drone
  const skill = s.lesson!.skill
  if (firedAt(skill)) {
    if (a.mode === 'warning' || a.mode === 'burst') {
      const clear = laneDistance(s, a) > laneRadius + 1.5
      const side = Math.abs(s.x - a.lane.x) > 1 ? s.x - a.lane.x : a.lane.x > 0 ? -1 : 1
      return {
        title: clear ? 'Clear of fire' : call('evade', a.passes > 0),
        urgent: !clear,
        target,
        instruction: clear ? '' : move(device, side, 0, true),
      }
    }
    if (a.mode === 'exposed') {
      const title = a.left ? 'Shoot the right gun.' : a.right ? 'Shoot the left gun.' : 'Shoot either square.'
      return { ...firing(s, device, a.passes > 2), title }
    }
    return {
      title: a.left || a.right ? 'One gun down. Watch for fire.' : 'Dodge the burst before firing.',
      instruction: '',
      target,
    }
  }
  if (skill === 'motor' && overNet(a)) return firing(s, device, delayed)
  const drone = delta(s, a.drone)
  const toNet = delta(a.drone, net)
  const push = mapAxes(s.mission!, drone.x, drone.z)
  const side = mapAxes(s.mission!, toNet.x, toNet.z)
  const lateral = push.x - (side.x * push.z) / Math.max(side.z, 1)
  const angle = dot(unit(drone), s.mission!.axes.forward)
  const instruction =
    angle < 0.96
      ? pointAt(s, target, device)
      : Math.abs(lateral) > 6
        ? move(device, lateral, 0, true)
        : bindings[device][2]
  return { title: side.z < 0 ? 'Approach from opposite the net' : call('net', delayed), instruction, target }
}

function home(s: Flight, device: Device, delayed: boolean): Prompt {
  const m = s.mission!,
    l = s.lesson!
  const target = deckH
  const d = delta(s, target)
  const range = Math.hypot(d.x, d.z)
  const speed = Math.hypot(s.vx, s.vz)
  const aim = dot(unit(d), m.axes.forward)
  const pitchError = Math.asin(unit(d).h) - Math.asin(m.axes.forward.h)
  const horizon = range > 180 && Math.abs(pitchError) > Math.max(0.011, 21 / range)
  const turning = l.skill === 'turn' || (range > 130 && (aim < 0.997 || horizon))
  const detail = distance(range) + ' to the deck'
  if (s.h - Math.max(0, s.v) * 0.6 < 23)
    return { title: 'Climb clear of the water.', target, instruction: bindings[device][5], detail }
  if (turning)
    return { title: call('turn', delayed), target, instruction: pointAt(s, target, device, horizon && aim > 0.996), detail }
  const pos = mapAxes(m, d.x, d.z)
  const v = mapAxes(m, s.vx, s.vz)
  const halt = (speed * speed) / 420 + speed * 0.245
  const goal = range < homeRadius && speed <= releaseSpeed
  const reverse = v.z > 0 && pos.z < halt + 3
  if (range <= 130) {
    const x = pos.x - v.x * 0.22
    const z = pos.z - v.z * 0.2
    const low = s.h < approachHeight.min + 6
    const vertical = low || s.h > approachHeight.max - 5
    const adjust = Math.abs(x) > 10 && speed < 54
    // With the deck close, coast between short corrections. Calling
    // for full reverse directly after thrust can set up an oscillation.
    const coast = !adjust && !goal && speed < 87 && speed > 16 && Math.abs(z) < 34 && pos.z * v.z > 0
    if (coast && !vertical)
      return { title: 'Let the suit slow.', instruction: 'Release the controls', scope: { ...pos, reach: homeRadius }, drift: v, detail }
    return {
      title: vertical
        ? low
          ? 'Climb above the deck.'
          : 'Descend toward the pad.'
        : goal
          ? 'Start your descent.'
          : reverse
            ? 'Reverse thrust.'
            : 'Line up over the pad.',
      instruction:
        vertical || goal
          ? bindings[device][low ? 5 : 6]
          : adjust
            ? move(device, x, 0, true)
            : reverse
              ? bindings[device][3]
              : move(device, 0, z, true),
      scope: { ...pos, reach: homeRadius },
      drift: v,
      detail,
    }
  }
  return {
    title: reverse ? 'Reverse thrust.' : call('return', delayed),
    target,
    instruction: bindings[device][reverse ? 3 : 2],
    detail,
  }
}

export function lessonPrompt(s: Flight, device: Device, retry = false): Prompt | undefined {
  const l = s.lesson!
  const skill = l.skill
  const progress = skill === 'catch' ? Math.max(l.start, s.chapter?.lastCatch ?? 0) : l.start
  const age = (s.ticks - progress) * STEP
  const delayed = retry || age > 4
  const title = call(skill, delayed)
  const m = activeMission(s)
  if (onBench(skill) || skill === 'open' || skill === 'bridge' || l.pause) return
  if (l.confirmed !== undefined) return { title: confirmation[skill] ?? '', instruction: '', complete: true }
  if (skill === 'steer')
    return { title, instruction: move(device, -1), target: s.parts[3], detail: 'Catch 7 suit parts', progress: Math.max(0, -s.x / 3) }
  if (skill === 'dive' || skill === 'slow') {
    const slow = skill === 'slow'
    return {
      title,
      instruction: drop[device][+slow],
      target: dropCue(s).focus?.part,
      progress: Math.max(0, slow ? -s.pose / 0.35 : s.pose / 0.42),
    }
  }
  if (!m)
    return s.assembly === undefined
      ? socket(s, device, delayed)
      : { title: 'Securing the suit', instruction: 'Release the controls' }
  if (skill === 'boost') return { title, instruction: bindings[device][4], progress: (l.progress ?? 0) / 30 }
  if (skill === 'align' && m.phase === 'combat')
    return { title: 'Line up over the pad.', instruction: 'Release boost' }
  if (atRange(s)) return firing(s, device, delayed)
  if (skill === 'thrust' || skill === 'reverse') {
    const reverse = skill === 'reverse'
    return {
      title,
      instruction: bindings[device][reverse ? 3 : 2],
      target: buoy,
      detail: reverse ? Math.round(Math.abs(s.vz)) + ' m/s' : distance(norm(delta(s, buoy))) + ' to the buoy',
    }
  }
  if (skill === 'cross')
    return {
      title,
      instruction: move(device, s.x < s.chapter!.wake! ? -1 : 1, 0, true),
      progress: Math.abs(s.x - s.chapter!.wake!) / wakeWidth,
    }
  if (firedAt(skill) || skill === 'net' || skill === 'motor') return fight(s, device, delayed)
  if (m.cable) return rescue(s, device, delayed)
  if (returns(skill)) return home(s, device, delayed)
  if (skill === 'approachPost' || skill === 'sideBoost') {
    const boost = bindings[device][4]
    const slide = skill === 'sideBoost' ? ' + ' + move(device, s.x < 0 ? -1 : 1, 0, true) : ''
    return { title, target: testSix, instruction: boost + slide }
  }
}
