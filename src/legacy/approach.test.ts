import { expect, test, vi } from 'vitest'
import { feedback } from '../feedback'
import { rejectionReason } from '../readout'
import { clearance, point } from '../sim/navigation'
import { lines } from '../sound/bank'
import { tapeValues } from '../view/scales'
import { launch, neutral, STEP, releaseZ, powered, relative } from './flight'
import { command, solution } from './guidance'
import { firstFlight } from './jump'
import { missionTick, landingDrill, sortie } from './mission'

// v1 qualification inputs and contact timestamps from the old capture.
function stage(_shot: 'overspeed', until: number) {
  const s = launch(4000, { formation: 0 }, releaseZ)
  let controls = neutral
  while (s.ticks < until) {
    if (s.ticks % 24 === 0) {
      const cue = solution(s)
      controls = cue ? { ...neutral, ...command(s, cue) } : neutral
    }
    const dive = s.ticks >= 152 && s.ticks < 200
    missionTick(s, dive ? { ...controls, pose: 1 } : controls)
    s.events.length = 0
  }
  return { s }
}

test('an overspeed pass reports entry speed and withholds jet authority through the second probe', () => {
  const bounced = stage('overspeed', 239)!.s,
    p = bounced.parts[0]
  const hit = p.rejection!
  expect(hit.at).toBe(239)
  expect(hit.speed).toBeCloseTo(17.26, 2)
  expect(relative(bounced, p).speed).toBeGreaterThan(27)
  expect(rejectionReason(hit)).toBe('Δv 17.3 m/s    MAX 17')
  expect(stage('overspeed', 305)!.s.parts[0].rejection).toEqual(hit)
  const second = stage('overspeed', 574)!.s
  expect(second.parts[0].locked).toBe(true)
  expect(second.parts[0].rejection).toBeUndefined()
  expect(powered(second, 0)).toBe(false)
  expect(powered(stage('overspeed', 609)!.s, 0)).toBe(false)
  expect(powered(stage('overspeed', 610)!.s, 0)).toBe(true)
})

test.each([
  ['return', 854],
  ['first flight', 4830],
  ['drill', 216],
] as const)('%s leaves a full phrase before the burn window and calls true height', (mode, burn) => {
  const s = mode === 'first flight' ? firstFlight() : launch(4000)
  if (mode === 'drill') landingDrill(s)
  if (mode === 'return') {
    const m = sortie(s, true)
    m.phase = 'return'
    m.approach = point(0, 214, 0)
  }
  const calls: [string, number][] = []
  const scene = { hit: vi.fn(), bounce: vi.fn() }
  const sound = {
    combat: vi.fn(),
    latch: vi.fn(),
    speak(line: string, delay = 0) {
      calls.push([line, s.ticks * STEP + delay])
    },
  }
  let before = 0
  while (s.status === 'fall' && s.ticks < 60 / STEP) {
    before = clearance(s)
    missionTick(s, neutral)
    feedback(s, scene, sound)
    s.events.length = 0
    if (s.mission) s.mission.cues.length = 0
    if (calls.at(-1)?.[0] === 'Eighty meters') break
  }
  const approach = calls.filter(([line]) => ['On final', 'Eighty meters', 'Burn'].includes(line))
  expect(approach.map(([line]) => line)).toEqual(['On final', 'Burn', 'Eighty meters'])
  expect(approach[1][1] - approach[0][1]).toBeGreaterThan(lines['On final'][1] + 0.06)
  expect(approach[1][1]).toBe(burn * STEP)
  expect(before).toBeGreaterThan(80)
  expect(clearance(s)).toBeLessThanOrEqual(80)
  expect(tapeValues(s, 0)).toMatchObject({ deck: true, altitude: clearance(s) })
  expect(approach[2][1]).toBe(s.ticks * STEP)
})
