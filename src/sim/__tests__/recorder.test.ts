import { expect, test } from 'vitest'
import { launch, neutral, PROBE, releaseZ, type Flight } from '../flight'
import { missionTick, sortie, type Controls } from '../mission'
import { FlightRecorder } from '../recorder'

function drain(s: Flight) {
  s.events.length = 0
  if (s.mission) s.mission.cues.length = 0
}

test('arbitrary seeks and repeated playback reproduce all projectiles, locks, axes and damage', () => {
  const log = new FlightRecorder()
  const live = launch(4000, { mode: 'daily', seed: 825 })
  sortie(live, true)
  const expected = structuredClone(live)
  const checkpoints = new Map([[0, structuredClone(expected)]])
  const stick: Controls = { ...neutral }
  for (let i = 0; i < 815; i++) {
    stick.yaw = Math.sin(i / 36)
    stick.roll = 0.65 * Math.cos(i / 72)
    stick.throttle = i % 92 < 60 ? 0.6 : 0
    stick.track = i % 134 < 85
    stick.assist = i > 192 && i < 534
    stick.paint = i % 234 < 105
    stick.fire = i % 194 < 154
    if (i % 157 === 3) stick.left = true
    else stick.left = false
    if (i === 232) stick.boost = true
    if (i === 278) delete stick.boost
    missionTick(expected, stick)
    log.step(live, stick)
    drain(expected)
    drain(live)
    if ([1, 119, 120, 122, 231, 269, 360, 709, 815].includes(expected.ticks))
      checkpoints.set(expected.ticks, structuredClone(expected))
  }
  expect(live).toEqual(expected)
  const tape = log.open()!
  expect(tape.last).toBe(815)
  expect(tape.profile).toHaveLength(83)
  for (const { tick, height } of tape.profile) expect(tape.seek(tick).h).toBe(height)
  expect(tape.profile.at(-1)).toEqual({ tick: 815, height: live.h })
  for (const tick of [709, 119, 122, 120, 231, 815, 269, 1, 360, 0])
    expect(tape.seek(tick)).toEqual(checkpoints.get(tick))
  const ticks: number[] = []
  expect(tape.seek(999, (s) => ticks.push(s.ticks))).toEqual(expected)
  expect(ticks).toEqual(Array.from({ length: 815 }, (_, i) => i + 1))
  expect(log.open()!.flight).toEqual(checkpoints.get(0))
  expect(live).toEqual(expected)
})

test('the lock bookmark falls inside the powered stroke and fresh seeks never change the result', () => {
  const log = new FlightRecorder()
  const s = launch(4000, {}, releaseZ)
  expect(log.open()).toBeUndefined()
  Object.assign(s.parts[0], { x: s.x, z: s.z, h: s.h - PROBE })
  for (let n = 0; n < 120; n++) {
    log.step(s, neutral)
    drain(s)
  }
  const tape = log.open()!
  const end = structuredClone(s)
  const latch = tape.moments[0]
  const c = end.parts[0].coupling!
  expect(latch.name).toBe('Left gauntlet')
  expect(latch.part).toBe(0)
  expect(latch.tick).toBeGreaterThan(c.at)
  expect(latch.tick).toBeLessThan(c.at + 120 * c.duration)
  expect(tape.seek(tape.last)).toEqual(end)
  expect(tape.seek(latch.tick).parts[0].coupling).toEqual(c)
  expect(tape.seek(-1).parts[0].locked).toBe(false)
  expect(tape.seek(tape.last)).toEqual(end)
  expect(s).toEqual(end)
})

test('a long session evicts whole seconds and replays the final partial second', () => {
  const log = new FlightRecorder()
  const s = launch(4000)
  s.h = 20000
  let retained: Flight | undefined
  for (let n = 0; n < 181 * 120 + 13; n++) {
    if (n === 240) retained = structuredClone(s)
    log.step(s, neutral)
    drain(s)
  }
  const tape = log.open()!
  expect(tape.first).toBe(240)
  expect(tape.profile[0]).toEqual({ tick: tape.first, height: retained!.h })
  expect(tape.profile.at(-1)).toEqual({ tick: tape.last, height: s.h })
  expect(tape.profile).toHaveLength(179 * 12 + 3)
  expect(tape.last).toBe(s.ticks)
  expect(tape.seek(tape.last)).toEqual(s)
  expect(tape.seek(0)).toEqual(retained)
})
