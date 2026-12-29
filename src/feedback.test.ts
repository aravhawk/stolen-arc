import { expect, test, vi } from 'vitest'
import { feedback, liveFeedback } from './feedback'
import { soundSpeed } from './sim/air'
import { launch, neutral, STEP } from './sim/flight'
import { pressureFront, separate, vent } from './sim/gunship'
import { student, recovery } from './sim/__tests__/pilot'
import { firstFlight } from './sim/jump'
import { landingDrill, missionTick, sortie } from './sim/mission'
import { clearance, orient, point } from './sim/navigation'
import { lines } from './sound/bank'
import { tapeValues } from './view/scales'
import { stage } from './view/stage'

test('each chapter shot plays once across the gun and net transitions', () => {
  const s = firstFlight()
  const scene = { hit: vi.fn(), bounce: vi.fn() }
  const sound = { latch: vi.fn(), speak: vi.fn(), combat: vi.fn() }
  const queue: string[] = []
  let controls = neutral
  while (s.lesson!.skill !== 'hook' && s.ticks < 200 / STEP && s.status === 'fall') {
    if (s.ticks % 6 === 0) controls = student(s)
    missionTick(s, controls)
    if (s.mission) queue.push(...s.mission.cues)
    liveFeedback(s, scene, sound)
    if (s.mission?.cues.length) throw new Error('Live cue persisted beyond its tick')
    s.events.length = 0
  }
  expect(s.lesson?.skill).toBe('hook')
  expect(queue).toContain('pulse')
  expect(queue).toContain('alert')
  expect(sound.combat.mock.calls.map(([cue]) => cue)).toEqual(queue)
})

test.each([
  ['return', 1158],
  ['first flight', 11952],
  ['drill', 231],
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
  let input = neutral
  while (s.status === 'fall' && s.ticks < 160 / STEP) {
    before = clearance(s)
    if (s.ticks % 6 === 0) input = mode === 'first flight' ? student(s) :
      mode === 'return' && s.mission!.phase === 'return' ? recovery(s) : neutral
    missionTick(s, input)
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

test('crossing the final approach twice only repeats the call on a new return', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  m.phase = 'return'
  m.approach = point(0, 214, 0)
  s.h = 214
  function cross() {
    s.events.length = 0
    for (const x of [85, 96, 85]) {
      s.x = x
      missionTick(s, neutral)
    }
    expect(s.events).toEqual([{ kind: 'say', line: 'On final' }])
  }
  cross()
  m.returnAt = s.ticks
  cross()
})

test('a volley reports actual emitter heat on every paired strike', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const scene = { hit: vi.fn(), bounce: vi.fn() }
  const sound = { latch: vi.fn(), speak: vi.fn(), combat: vi.fn() }
  for (let k = 0; k < 60; k++) {
    missionTick(s, { ...neutral, fire: true })
    feedback(s, scene, sound)
    m.cues.length = 0
  }
  const shots = sound.combat.mock.calls.filter(([cue]) => cue === 'pulse')
  expect(shots.length).toBeGreaterThan(2)
  for (const [i, [, , heat]] of shots.entries()) expect(heat).toBeCloseTo(s.run.suit.heat * (i + 1))
})

test('the pressure front follows a moving listener across a turn and only arrives once', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  const h = 4000
  const origin = point(0, h, 0)
  m.wreck = separate(m, { ...origin, velocity: point(130, 30, 97) })
  m.phase = 'return'
  for (let j = 1; j <= 120; j++) {
    vent(m, STEP)
    pressureFront(point(-40 - j * STEP * 400, h, 0), m)
  }
  expect(m.wreck.arrival).toBeUndefined()
  expect(m.cues).not.toContain('pressure')
  orient(m.axes, Math.PI, 0, 0)
  const t = 880 / (soundSpeed(h) + 400)
  for (let j = 121; j < 240; j++) {
    vent(m, STEP)
    pressureFront(point(-880 + j * STEP * 400, h, 0), m)
    expect(m.wreck.arrival !== undefined).toBe(j * STEP >= t)
  }
  expect(m.cues.filter((c) => c === 'pressure')).toHaveLength(1)
  expect(m.wreck.arrival?.pan).toBeCloseTo(-1, 9)
  expect(m.wreck.arrival?.level).toBeCloseTo(126 / Math.hypot(126, t * soundSpeed(h)), 2)
})

test('recorder reconstruction applies the same pressure impulse without playing audio', () => {
  const { s } = stage('breakup')!
  const m = s.mission!
  const scene = { hit: vi.fn(), bounce: vi.fn() }
  const sound = { latch: vi.fn(), speak: vi.fn(), combat: vi.fn() }
  expect(m.wreck?.arrival).toBeUndefined()
  feedback(s, scene, sound)
  expect(sound.combat).toHaveBeenCalledWith('rupture', undefined)
  expect(scene.hit).not.toHaveBeenCalled()
  for (let j = 0; j < 120 && !m.wreck?.arrival; j++) {
    m.cues.length = 0
    missionTick(s, neutral)
  }
  const wave = m.wreck!.arrival!
  expect(wave.level).toBeGreaterThan(0.7)
  expect(wave.pan).toBeGreaterThan(0)
  feedback(s, scene, sound)
  expect(sound.combat).toHaveBeenCalledWith('pressure', wave)
  const level = scene.hit.mock.calls[0][0]
  feedback(s, scene)
  expect(scene.hit.mock.calls).toEqual([[level], [level]])
  expect(sound.combat.mock.calls.filter((c) => c[0] === 'pressure')).toHaveLength(1)
})

test('a port-side grazing hit pans the impulse and rewind reproduces it without audio', () => {
  const { s } = stage('wingtip', 96)!
  const m = s.mission!
  const scene = { hit: vi.fn(), bounce: vi.fn() }
  const sound = { latch: vi.fn(), speak: vi.fn(), combat: vi.fn() }
  m.cues.length = 0
  missionTick(s, { ...neutral, boost: true })
  feedback(s, scene, sound)
  expect(m.armor).toBe(97)
  expect(sound.combat).toHaveBeenCalledWith(
    'collision',
    expect.objectContaining({ pan: expect.closeTo(-0.937, 2) }),
  )
  const strength = scene.hit.mock.calls[0][0]
  expect(strength).toBeGreaterThan(0.3)
  expect(strength).toBeLessThan(0.5)
  feedback(s, scene)
  m.cues.length = 0
  missionTick(s, { ...neutral, boost: true })
  feedback(s, scene, sound)
  expect(m.armor).toBe(95)
  expect(scene.hit.mock.calls).toEqual([[strength], [strength]])
  expect(sound.combat.mock.calls.filter(([k]) => k === 'collision')).toHaveLength(1)
})
