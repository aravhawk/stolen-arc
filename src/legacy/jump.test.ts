import { expect, test } from 'vitest'
import { firstFlight } from './jump'
import { neutral, STEP, assemblyTime, fitted, type Input } from './flight'
import { missionTick } from './mission'
import { command, dropCue, ignition } from './guidance'
import { burnWindow } from './landing'
import { FlightRecorder } from '../sim/recorder'
import { stock } from './campaign'
import { parseProfile, settle } from '../progress'
import { readGhost, shareGhost } from '../ghostLink'

function approach(lag?: number) {
  const s = firstFlight()
  const tape = new FlightRecorder(180, missionTick)
  const plan: Input[] = []
  const contacts: number[] = []
  while (s.status === 'fall' && s.mission?.phase !== 'deck' && s.ticks < 60 / STEP) {
    const target = dropCue(s).focus
    plan.push(target ? { ...neutral, ...command(s, target) } : neutral)
    tape.step(s, lag === undefined || s.mission ? neutral : (plan.at(-1 - lag) ?? neutral))
    for (const e of s.events) if (e.kind === 'lock') contacts.push(e.id)
    s.events.length = 0
  }
  expect(contacts).toEqual([3, 1, 0, 5, 4, 2, 6])
  expect(fitted(s)).toBe(7)
  expect(s.mission?.phase).toBe('deck')
  expect(s.mission?.targets).toHaveLength(0)
  return { s, tape }
}

test('the displayed steering requests leave time for the pilot to follow each one', () => {
  const s = firstFlight(),
    requests: { code: number; ticks: number }[] = []
  const buffer: Input[] = []
  while (!s.mission && s.ticks < 40 / STEP) {
    const { x = 0, dive = false } = s.legacyInput ?? {}
    const code = dive ? 2 : x
    const last = requests.at(-1)
    if (last?.code === code) last.ticks++
    else requests.push({ code, ticks: 1 })
    buffer.push({ ...neutral, x, pose: Number(dive) })
    missionTick(s, buffer.at(-25) ?? neutral)
    s.events.length = 0
  }
  expect(requests.filter((r) => r.code === 2)).toHaveLength(6)
  expect(requests.every((r) => r.ticks * STEP > 0.23)).toBe(true)
  expect(requests.length).toBeLessThanOrEqual(20)
  expect(s.assembly).toBeLessThan(30)
})

test('the first drop steers at reduced authority and lets a delayed human beat the guide', () => {
  const passive = approach().s
  expect(assemblyTime(passive)).toBeGreaterThan(30)
  expect(assemblyTime(passive)).toBeLessThan(35)
  for (const delay of [0, 24, 52]) {
    const flown = approach(delay).s
    expect(assemblyTime(flown)).toBeLessThan(assemblyTime(passive)! - 3)
    expect(flown.ticks * STEP).toBeGreaterThan(30)
  }
  while (passive.status === 'fall' && passive.ticks < 60 / STEP) missionTick(passive, neutral)
  expect(passive.status).toBe('impact')
  expect(passive.mission?.ignitionHeight).toBeUndefined()
})

test('the training load widens the early edge, with a real late ignition failure one tick after the last save', () => {
  const { s } = approach()
  const starts = []
  while (s.status === 'fall' && s.ticks < 60 / STEP) {
    const margin = ignition(s).available
    if (margin < 40 && burnWindow(s, margin).open) starts.push(s.ticks)
    missionTick(s, neutral)
  }
  expect(starts.length * STEP).toBeGreaterThan(0.32)
  expect(starts.length * STEP).toBeLessThan(0.43)
  const checkpoint = approach().s
  for (const [tick, status] of [
    [starts[0] - 1, 'impact'],
    [starts[0], 'save'],
    [starts.at(-1)!, 'save'],
    [starts.at(-1)! + 1, 'impact'],
  ] as const) {
    const run = structuredClone(checkpoint)
    while (run.status === 'fall' && run.ticks < 60 / STEP)
      missionTick(run, { ...neutral, burn: run.ticks >= tick })
    expect(run.status).toBe(status)
    expect(run.mission?.ignitionTicks).toBe(starts.at(-1)! - tick)
  }
})

test('first-jump links replay the inputs and guidance exactly without unlocking campaign medals', async () => {
  const { s, tape } = approach(24)
  let amber = Infinity
  while (s.status === 'fall' && s.ticks < 60 / STEP) {
    tape.step(s, { ...neutral, burn: s.ticks >= amber + 31 })
    if (s.events.some((e) => e.kind === 'say' && e.line === 'Burn')) amber = s.ticks
    s.events.length = 0
  }
  expect(s.status).toBe('save')
  expect(s.ticks * STEP).toBeGreaterThan(30)
  expect(s.ticks * STEP).toBeLessThan(60)
  const profile = parseProfile(null)
  expect(settle(profile, s)).toMatchObject({ earned: 0, stars: 0 })
  expect(profile).toEqual(parseProfile(null))
  const link = await shareGhost(tape.log!, s, stock())
  expect(typeof link).toBe('string')
  const { flight } = await readGhost(link)
  expect(flight.run.firstJump).toBe(true)
  expect(flight.ticks).toBe(s.ticks)
  expect(flight.mission?.ignitionTicks).toBe(s.mission?.ignitionTicks)
  expect(flight.mission?.flare).toBe(s.mission?.flare)
  expect(flight.mission?.touchdown).toBe(s.mission?.touchdown)
})
