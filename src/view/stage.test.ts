import { expect, test } from 'vitest'
import { powered, STEP } from '../sim/flight'
import { shots, stage } from './stage'

test('every named camera has an exposed frame for the capture harness', () => {
  expect(stage('unlisted')).toBeUndefined()
  for (const name of shots) expect(stage(name)?.s.ticks, name).toBeGreaterThan(0)
})

test('a bare control sequence shows its maneuver and explicit offsets still start at release', () => {
  expect(stage('aileron-roll')!.s.mission!.axes.up.h).toBeLessThan(0)
  expect(stage('volley')!.s.mission!.rounds).toHaveLength(2)
  expect(stage('ripple')!.s.mission!.rounds).toHaveLength(8)
  expect(stage('drill')!.s.mission!.twr).toBeCloseTo(4, 6)
  for (const name of ['aileron-roll', 'volley', 'ripple', 'drill']) {
    expect(stage(name, 0)!.s.ticks).toBe(0)
    expect(stage(name, 11)!.s.ticks).toBe(11)
  }
})

test('the external helmet view follows a flight from release and measures time from the catch', () => {
  const contact = stage('lockon', 0)!.s
  const helmet = contact.parts[4].coupling!
  const arrival = stage('intercept', contact.ticks)!.s
  expect(contact).toEqual(arrival)
  expect(helmet.at).toBe(contact.ticks)
  expect(powered(contact, 3)).toBe(true)
  expect(powered(contact, 4)).toBe(false)
  expect(contact.boost).toBe(0)

  const { s, history } = stage('lockon')!
  expect(s.parts[4].coupling).toEqual(helmet)
  expect(s.ticks).toBe(helmet.at + 23)
  expect(s.h).toBeLessThan(contact.h)
  expect(s.boost).toBe(2)
  expect(history?.length).toBe(11)
  expect(history?.every((frame, i) => frame.boost === 2 && frame.ticks === helmet.at + 1 + 2 * i)).toBe(true)
  const last = Math.ceil(helmet.duration / STEP)
  expect(powered(stage('lockon', last - 1)!.s, 4)).toBe(false)
  expect(powered(stage('lockon', last)!.s, 4)).toBe(true)
})
