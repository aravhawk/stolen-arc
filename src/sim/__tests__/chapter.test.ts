import { promptFor } from '../../coach'
import { fitJoint, parseProfile, settle } from '../../progress'
import { phase } from '../../touch'
import { expect, test, vi } from 'vitest'
import { finaleStyle, rememberFlight } from '../../maneuvers'
import { chapterOne, game } from '../../content/game'
import { readGhost, shareGhost } from '../../ghostLink'
import { captions, cast, chapter, resolveNames, validateChapter } from '../../content/chapter'
import { onBench, type Skill } from '../../content/training'
import { stock } from '../campaign'
import { attackHits, bridgeZ, channel, currentLine, type Choice } from '../chapter'
import { clearOfLine, clipLimits } from '../cable'
import { hitRadius } from '../encounter'
import { firstFlight } from '../jump'
import { neutral, STEP, type Flight } from '../flight'
import { hookOrigin } from '../chapter'
import { missionTick, type Controls } from '../mission'
import { Checkpoints, stageOf } from '../training'
import { FlightRecorder } from '../recorder'
import { student } from './pilot'
import { follow } from './reader'

const empty = (s: Flight) => {
  s.events.length = 0
  if (s.mission) s.mission.cues.length = 0
}

// Every fixture here is reached by flying, including the previously
// broken mount, the moving seat and both sides of the bridge.
function fly(route: Choice, record = false) {
  const s = firstFlight()
  const log = record ? new FlightRecorder(5) : undefined
  const saves = new Checkpoints()
  const stages = new Map<Skill, Flight>()
  const checkpoints: Flight[] = []
  const frames = new Map<string, Flight>()
  let i: Controls = neutral
  while (s.status === 'fall' && s.ticks < 450 / STEP) {
    const skill = s.lesson!.skill
    if (!stages.has(skill)) stages.set(skill, structuredClone(s))
    const c = s.chapter!
    if (c.attack && ['evade', 'shoot', 'motor'].includes(skill)) {
      const tag = skill + '-' + c.attack.mode
      if (!frames.has(tag)) frames.set(tag, structuredClone(s))
    }
    if (c.choiceAt && !frames.has('reading')) frames.set('reading', structuredClone(s))
    if (c.deadline && !frames.has('timed')) frames.set('timed', structuredClone(s))
    if (c.consequence && !frames.has('result')) frames.set('result', structuredClone(s))
    if (s.ticks % 6 === 0) i = student(s, route)
    if (log) log.step(s, i)
    else missionTick(s, i)
    empty(s)
    saves.observe(s)
    if (saves.tick === s.ticks) checkpoints.push(saves.retry()!)
  }
  return { s, stages, checkpoints, frames, log }
}

const flight = fly('recording', true)

test('the return prompts can be flown through touchdown with a delayed keyboard response', () => {
  expect(follow(flight.stages.get('turn')!, 'takeJoint', 150, 0.24, 1).success).toBe(true)
})
test('the finale only learns from the powered Mark I outbound leg, even after the bench upgrade', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (id: string) => data.get(id),
    setItem: (id: string, value: string) => data.set(id, value),
  })
  try {
    const { s, log } = flight
    expect(s.run.suit.mark).toBe(2)
    for (let n = 0; n < game.finale.minimumRuns; n++) {
      expect(finaleStyle().source).toBe('authored')
      expect(rememberFlight(log!.log, s)).toBe(true)
    }
    const style = finaleStyle()
    if (style.source !== 'player') throw Error('Missing recorded moves')
    const { mark, mission, frames } = style.runs[0]
    expect(mark).toBe(1)
    expect(mission).toBe(chapterOne.id)
    const { launched, choiceTick } = s.chapter!
    expect(frames.length).toBe(Math.min(900, Math.floor(choiceTick! / 12) - Math.ceil(launched! / 12)))
    expect(frames[0][1]).toBeGreaterThan(0)
    expect(frames.some((row) => row[6] & 2)).toBe(true)
  } finally {
    vi.unstubAllGlobals()
  }
})

test('Mark II carries lateral speed past the post until the player countersteers', () => {
  const s = structuredClone(flight.stages.get('sideBoost')!)
  const old = structuredClone(s)
  old.run.suit = firstFlight().run.suit
  for (const pilot of [old, s])
    for (let n = 0; n < 48; n++) missionTick(pilot, { ...neutral, x: -1, boost: true })
  expect(old.vx).toBe(0)
  expect(s.vx).toBeLessThan(-25)
  const speed = s.vx
  const released = structuredClone(s)
  for (let n = 0; n < 48; n++) {
    missionTick(s, { ...neutral, boost: true })
    missionTick(released, neutral)
  }
  expect(s.vx).toBeCloseTo(speed, 8)
  expect(released.vx).toBeCloseTo(speed, 8)
  expect(s.mission?.axes.forward).toEqual(old.mission?.axes.forward)
  for (let n = 0; n < 20; n++) missionTick(s, { ...neutral, x: 1 })
  expect(Math.abs(s.vx)).toBeLessThan(Math.abs(speed))
})

test('a failed simulator test keeps the rescued pilot, bridge decision and fitted joint', () => {
  const p = parseProfile(null)
  expect(fitJoint(p, flight.stages.get('fitJoint')!)).toBe(false)
  expect(fitJoint(p, flight.stages.get('clamp')!)).toBe(true)
  const save = JSON.stringify(p)
  const game = structuredClone(flight.stages.get('approachPost')!)
  for (let n = 0; n < 600 && game.status === 'fall'; n++) missionTick(game, { ...neutral, boost: true })
  expect(game.status).toBe('impact')
  settle(p, game)
  expect(p).toEqual(parseProfile(save))
  expect(p.chapter).toEqual({ choice: 'recording', pilot: true, joint: true, mark: 2 })
})
test('approved cast, script times, ordered rack and activity references validate', () => {
  expect(resolveNames('[AI] · [COFOUNDER] · [INVENTOR] · [COMPANY]')).toBe(
    'Beacon · Ben Talford · Ivo Rennox · Rennox Aerospace',
  )
  expect(captions.choice[1]).toBe('You can save only one: the recording or the radar.')
  for (const [speaker, line] of Object.values(captions))
    expect(resolveNames(speaker + line)).not.toMatch(/\[[A-Z]+\]|next (flight|mission)/i)
  expect(chapter.jump.lanes.slice(0, 3)).toEqual([3, 5, 6])
  expect(validateChapter(chapter)).toEqual(chapter)
  const invalid = structuredClone(chapter)
  Reflect.set(invalid.channel, 'length', 0)
  expect(() => validateChapter(invalid)).toThrow('channel')
  const empty = structuredClone(cast)
  empty['[AI]'] = ''
  expect(() => validateChapter(chapter, empty)).toThrow('cast')
  const short = structuredClone(captions)
  short.choice[2] = 2
  expect(() => validateChapter(chapter, cast, short)).toThrow('timing')
})

test('open water is a distance flown entirely by the pilot, with no horizon, drift or speed servo', () => {
  const s = structuredClone(flight.stages.get('open')!)
  const end = flight.stages.get('reverse')!
  expect((end.ticks - s.ticks) * STEP).toBeGreaterThanOrEqual(15)
  expect((end.ticks - s.ticks) * STEP).toBeLessThanOrEqual(20)
  expect(channel.length / channel.cruise).toBe(17)
  const fast = structuredClone(s)
  while (fast.lesson!.skill === 'open' && fast.ticks - s.ticks < 20 / STEP)
    missionTick(fast, { ...neutral, boost: true })
  expect(fast.lesson?.skill).toBe('reverse')
  expect(fast.ticks).toBeLessThan(end.ticks)
  s.vx = 5
  const start = structuredClone(s)
  for (let i = 0; i < 42; i++) {
    missionTick(s, neutral)
    expect(currentLine(s)).toBeUndefined()
    expect(s.mission!.axes).toEqual(start.mission!.axes)
  }
  expect(s.vx).toBe(start.vx)
  expect(s.vz).toBe(start.vz)
  expect(s.v - start.v).toBeCloseTo(9.81 * 42 * STEP, 7)
})

test('any held axis overrides steadying through combat, the cable, the choice and the home leg', () => {
  for (const skill of [
    'open',
    'evade',
    'shoot',
    'net',
    'hook',
    'slide',
    'clip',
    'bridge',
    'turn',
    'return',
    'land',
  ] as const) {
    const state = flight.stages.get(skill)!
    for (const command of [
      { burn: true },
      { x: 0.025 },
      { throttle: -1 },
      { lift: -1 },
      { yaw: 0.7 },
      { pitch: -0.4 },
    ]) {
      const a = structuredClone(state),
        b = structuredClone(state)
      for (let n = 0; n < 9; n++) {
        missionTick(a, { ...neutral, ...command })
        missionTick(b, { ...neutral, ...command, freeDrift: true })
      }
      const sample = (s: Flight) => [s.x, s.h, s.z, s.vx, s.v, s.vz, s.mission!.axes]
      expect(sample(a), skill + ' ' + JSON.stringify(command)).toEqual(sample(b))
    }
  }
})

test('the aircraft freezes its lane before firing, covers stop shots and a burst costs at most one bar', () => {
  const s = structuredClone(flight.frames.get('evade-warning')!)
  const a = s.chapter!.attack!,
    lane = { ...a.lane }
  const t = s.ticks
  while (a.mode === 'warning') {
    missionTick(s, { ...neutral, fire: true })
    expect(a.lane).toEqual(lane)
    expect(s.mission!.targets).toHaveLength(0)
  }
  expect((s.ticks - t) * STEP).toBe(1.5)
  expect(attackHits(a)).toBe(0)
  while (a.mode === 'burst') missionTick(s, neutral)
  expect(a.health).toBe(1)
  expect(flight.stages.get('shoot')!.chapter!.attack!.health).toBe(2)
  expect(flight.stages.get('net')!.chapter!.attack).toMatchObject({ left: true, right: true, passes: 2 })
  const retries = flight.checkpoints.filter((t) => stageOf(t) === 'attack')
  expect(retries.map((t) => attackHits(t.chapter!.attack!))).toEqual([0, 1])
  expect(retries[1].chapter!.attack!.kick).not.toBe(0)
  expect(retries[1].chapter!.attack!.health).toBe(2)
  expect(retries[1].mission!.armor).toBe(100)
})

test('the joint and motor have separate physical hit zones even with the larger phone marks', () => {
  const s = structuredClone(flight.frames.get('motor-disarmed')!)
  const [motor, joint] = s.mission!.targets
  expect([motor.weakPoint, joint.weakPoint]).toEqual(['motor', 'joint'])
  const r = hitRadius(s, motor)
  s.overrides = { touchAim: true }
  expect(hitRadius(s, motor)).toBeCloseTo(r * 1.3, 10)
  expect(hitRadius(s, motor) + hitRadius(s, joint)).toBeLessThan(joint.h - motor.h)
  s.overrides.preciseHits = true
  expect(hitRadius(s, motor)).toBeLessThan(r)
})

test('rescue retries keep the moving hook, grip and clip and require manual clearance', () => {
  expect(clipLimits).toEqual({ distance: 1.44, speed: 2 })
  const saves = flight.checkpoints.filter((s) => stageOf(s) === 'rescue')
  expect(saves.map((s) => s.mission!.cable!.state)).toEqual(['free', 'held', 'clipped'])
  expect(saves.map((s) => s.lesson!.skill)).toEqual(['hook', 'slide', 'clear'])
  for (const s of saves) {
    expect(s.chapter!.recovered).toBeTruthy()
    expect(s.mission!.rescued).toBe(0)
    expect(s.mission!.cable!.origin).toEqual(hookOrigin)
    const still = structuredClone(s)
    for (let i = 0; i < 120; i++) missionTick(still, neutral)
    expect(still.mission!.rescued).toBe(0)
  }
  expect(clearOfLine).toBe(7)
  expect(flight.stages.get('bridge')!.mission!.rescued).toBe(1)
})

test('choice is readable for four seconds before either side can be committed, including on retry', () => {
  const s = structuredClone(flight.frames.get('reading')!)
  const start = s.ticks
  expect(bridgeZ - s.z).toBeGreaterThan(s.run.suit.boost * 4)
  for (let i = 0; i < 4 / STEP; i++) {
    expect(currentLine(s)).toBe('choice')
    expect(s.chapter!.deadline).toBeUndefined()
    expect(s.mission!.targets).toHaveLength(0)
    missionTick(s, { ...neutral, fire: true, boost: true })
  }
  expect(s.ticks - start).toBe(480)
  expect(s.chapter!.choice).toBeUndefined()
  const fail = structuredClone(flight.frames.get('timed')!)
  expect(fail.chapter!.deadline! - fail.ticks).toBe(15 / STEP)
  while (fail.status === 'fall' && fail.ticks <= fail.chapter!.deadline!)
    missionTick(fail, { ...neutral, throttle: 1 })
  expect(fail.mission!.reason).toBe('Both drones escaped')
  const retry = flight.checkpoints.find((c) => stageOf(c) === 'bridge')!
  expect(retry.chapter!.deadline).toBeUndefined()
  expect(retry.chapter!.choice).toBeUndefined()
  expect(retry.mission!.rescued).toBe(1)
})

test.each(['recording', 'radar'] as const)('preserve %s and Mark II through the last manual leg', (route) => {
  const { s, stages, frames, checkpoints } = route === 'recording' ? flight : fly(route)
  const decision = stages.get('turn')!
  expect(decision.chapter!.choice).toBe(route)
  expect(decision.chapter!.consequence).toBeUndefined()
  expect(decision.mission!.targets).toHaveLength(0)
  expect(frames.get('result')!.ticks).toBe(decision.chapter!.deadline)
  expect(currentLine(frames.get('result')!)).toBe(route)
  const legs = checkpoints.filter((t) => t.chapter!.choice)
  expect(legs.map(stageOf).slice(0, 3)).toEqual(['return', 'return', 'land'])
  for (const save of legs) {
    expect(save.chapter!.choice).toBe(route)
    expect(save.chapter!.recovered).toBeTruthy()
    expect(save.mission!.rescued).toBe(1)
  }
  expect([...stages.keys()].filter(onBench)).toEqual([
    'testBoot',
    'removePin',
    'fitPin',
    'testPair',
    'inspect',
    'takeJoint',
    'fitJoint',
    'clamp',
    'testDrive',
  ])
  expect(s.run.suit.mark).toBe(2)
  expect(s.chapter!.upgraded).toBe(true)
  expect(s.status).toBe('save')
  expect(s.mission!.touchdown).toBeLessThanOrEqual(6)
})

test('a full manual chapter ghost recreates the exact decision, actions, clocks and landing', async () => {
  const { s, log } = flight
  const source = await shareGhost(log!.log!, s, stock())
  const read = await readGhost(source)
  expect(read.recorder.version).toBe(3)
  expect(read.flight).toEqual(s)
  const tape = read.recorder.open()!
  expect(tape.seek(0)).toEqual(firstFlight())
  expect(tape.seek(flight.frames.get('timed')!.ticks).chapter!.deadline).toBe(s.chapter!.deadline)
  expect(tape.seek(s.ticks)).toEqual(s)
})

test('the live reading desk, range and flight show one cue per device, none on open water or the choice', () => {
  const prompts = new Set<string>()
  for (const [key, s] of flight.stages) {
    for (const device of ['pad', 'keys', 'touch', 'mouse'] as const) {
      const p = promptFor(s, device)
      if (key === 'open' || key === 'bridge' || onBench(key)) {
        expect(p, key).toBeUndefined()
        continue
      }
      if (p) {
        expect(p.title + p.instruction + (p.detail ?? '')).not.toMatch(/undefined|NaN|Infinity/)
        prompts.add(key)
      }
    }
  }
  expect(prompts.size).toBeGreaterThanOrEqual(21)
  expect(phase(flight.stages.get('thrust')!)).toBe(phase(flight.stages.get('open')!))
  expect(phase(flight.stages.get('open')!)).toBe(phase(flight.stages.get('reverse')!))
  expect(phase(flight.stages.get('shoot')!)).toBe('fight')
  expect(phase(flight.stages.get('slide')!)).toBe('winch')
  expect(phase(flight.stages.get('return')!)).toBe('home')
  expect(promptFor(flight.stages.get('steer')!, 'keys')?.instruction).toBe('A')
  expect(promptFor(flight.stages.get('steer')!, 'touch')?.instruction).toBe('Drag left')
  expect(promptFor(flight.stages.get('slow')!, 'mouse')?.instruction).toBe('Right button')
  expect(promptFor(flight.stages.get('dive')!, 'pad')?.instruction).toBe('Right trigger')
})

test('skipping lessons leaves control with the player and floating plates can resume before the attack', () => {
  const first = firstFlight()
  missionTick(first, { ...neutral, use: true })
  expect(first.lesson?.skill).toBe('catch')
  expect(first.vx).toBe(0)
  const s = structuredClone(flight.stages.get('aim')!)
  missionTick(s, neutral)
  missionTick(s, { ...neutral, use: true })
  expect(s.lesson?.pause).toBe('lead')
  expect(s.chapter?.skippedPractice).toBe(true)
  expect(currentLine(s)).toBe('crane')
  let i: Controls = neutral
  while (s.lesson?.skill !== 'cross' && s.status === 'fall' && s.ticks * STEP < 250) {
    if (s.ticks % 6 === 0) i = student(s, 'recording')
    missionTick(s, i)
  }
  expect(s.lesson!.skill).toBe('cross')
  const start = s.ticks
  missionTick(s, { ...neutral, use: true })
  expect(s.lesson!.skill).toBe('aim')
  expect(s.chapter?.resumedPractice).toBe(true)
  expect(s.chapter?.attack).toBeUndefined()
  const stages = new Set<string>()
  while (s.lesson!.skill !== 'cross' && s.ticks - start < 30 / STEP && s.status === 'fall') {
    stages.add(s.lesson!.skill)
    if (s.ticks % 6 === 0) i = student(s, 'recording')
    missionTick(s, i)
  }
  expect([...stages]).toEqual(['aim', 'fire', 'lead'])
  expect(s.lesson!.skill).toBe('cross')
  expect(s.mission!.range).toBe(false)
  expect(s.chapter?.resumedPractice).toBe(false)
  expect(s.chapter?.attack).toBeUndefined()
})

test('the ending saves the real decision and unlock, without overwriting better equipment or paying for retries', () => {
  const p = parseProfile(null)
  p.levels[0] = 4
  const before = structuredClone(p)
  settle(p, flight.stages.get('land')!)
  expect(p).toEqual(before)
  const result = settle(p, flight.s, true)
  expect(result.earned).toBe(0)
  expect(p.levels).toEqual([4, 2, 2, 2, 2])
  expect(parseProfile(JSON.stringify(p)).chapter).toEqual({
    choice: 'recording',
    pilot: true,
    joint: true,
    mark: 2,
  })
  expect(
    parseProfile(JSON.stringify({ ...p, chapter: { ...p.chapter, choice: 'both' } })).chapter,
  ).toBeUndefined()
})
