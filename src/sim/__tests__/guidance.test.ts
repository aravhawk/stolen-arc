import { expect, test } from 'vitest'
import {
  callouts,
  launch,
  neutral,
  powered,
  tick,
  stoppingDistance,
  STEP,
  PROBE,
  SEAT,
  MATCH,
  CONE,
} from '../flight'
import { command, deckSink, dropCue, ignition, lead, solution } from '../guidance'
import { formations, theatres, type Theatre } from '../campaign'
import { delta, norm, point, surface } from '../navigation'
import { missionTick, sortie } from '../mission'

test('a reachable last latch yields to ignition without directing a flare into the sea', () => {
  const s = launch(4000)
  for (const p of s.parts) p.locked = p.id !== 0
  Object.assign(s, { h: 181, v: 75 })
  const p = s.parts[0]
  p.h = s.h - 14
  expect(dropCue(s)).toMatchObject({ focus: { part: p }, braking: true })
  p.h = s.h + 900
  expect(solution(s)!.part).toBe(p)
  expect(dropCue(s)).toEqual({ focus: undefined, braking: true })
  s.h = 141
  p.h = s.h - 8
  expect(dropCue(s)).toEqual({ focus: undefined, braking: true })
  Object.assign(s, { h: 23, v: 34, thrust: true })
  p.h = 949
  expect(dropCue(s)).toEqual({ focus: undefined, braking: true })
  s.parts[5].locked = s.parts[6].locked = false
  expect(dropCue(s).braking).toBe(false)
  expect(dropCue(s).focus).toBeDefined()
})

test('the one-boot margin includes roll recovery, cooling coasts and relights on either side', () => {
  for (const boot of [5, 6]) {
    for (const core of [true, false]) {
      for (const [delay, brakes, interruptions] of [
        [0, 1, 4],
        [30, 1, 4],
        [124, 0, 4],
        [124, 1, 5],
      ]) {
        const s = launch(4000)
        for (const p of s.parts) {
          p.h = -1
          p.locked = p.id === boot || (p.id === 2 && !!brakes) || (p.id === 3 && core)
        }
        s.v = 75
        const burn = { ...neutral, burn: true }
        const counter = { ...burn, x: boot === 5 ? -1 : 1 }
        for (let i = 0; i < delay; i++) tick(s, burn)
        const before = structuredClone(s)
        const forecast = ignition(s)
        expect(s).toEqual(before)
        // The heavier load after a 124-tick roll needs a fifth cycle.
        expect(forecast.cutouts).toBe(core ? 0 : interruptions)
        let coasts = 0
        while (s.status === 'fall' && s.ticks < 4600) {
          tick(s, counter)
          if (s.relighting) coasts++
        }
        expect(s.status).toBe('save')
        expect(coasts).toBe(forecast.cutouts * 240)
        expect(s.h).toBeCloseTo(forecast.available, 7)
      }
    }
  }
})

test('an immediate second boot can outrank an otherwise hopeless auxiliary burn', () => {
  const s = launch(4000)
  for (const p of s.parts) p.locked = p.id !== 3 && p.id !== 6
  Object.assign(s, { h: 343, v: 75 })
  s.parts[3].h = -1
  Object.assign(s.parts[6], { h: 332, x: 1, z: 4 })
  expect(ignition(s).available).toBeLessThan(0)
  expect(dropCue(s).focus?.part.id).toBe(6)
  s.parts[6].locked = true
  expect(ignition(s).available).toBeGreaterThan(200)
})

test('the director calls for a release before lateral momentum overshoots the line', () => {
  const s = launch(4000)
  expect(solution(s)?.part.id).toBe(0)
  s.vx = -12
  s.x = -7
  expect(solution(s)!.x).toBeGreaterThan(0)
  s.v = 91
  s.h -= 16
  expect(solution(s)!.slow).toBe(true)
  tick(s, neutral)
  expect(solution(s)!.matched).toBe(false)
})

test('on a short oblique pass a flare leaves enough time for the jets to trim out the lateral error', () => {
  for (const side of [-1, 1]) {
    const s = launch(4000)
    const p = s.parts[0]
    Object.assign(p, { x: side * 8, z: 0, h: s.h - 10 })
    s.v = 77.5
    const entry = solution(s)!
    expect(entry.slow).toBe(false)
    expect(command(s, entry)).toEqual({ pose: -1, x: 0, z: 0 })
    let held = neutral
    let next = neutral
    for (let i = 0; !p.locked && i < 1.5 / STEP; i++) {
      if (i % 38 === 0) next = { ...neutral, ...command(s, solution(s)!) }
      if (i % 38 === 18) held = next
      tick(s, held)
    }
    expect(s.events.some((e) => e.kind === 'bounce')).toBe(false)
    expect(p.locked).toBe(true)
    expect(p.coupling!.closing).toBeLessThan(MATCH)
  }
})

test('coasting through trim drag does not flash a false flare command', () => {
  const s = launch(4000)
  const part = s.parts[0]
  Object.assign(part, { x: 0, h: s.h - 16, z: 0 })
  s.v = 83
  expect(s.v - part.v).toBeGreaterThan(MATCH)
  expect(solution(s)?.slow).toBe(false)
  for (let i = 0; i < 160 && !part.locked; i++) tick(s, neutral)
  expect(part.locked).toBe(true)
  expect(s.v - part.v).toBeLessThan(MATCH)
})

test('an opening pass calls for a flare, then releases the dorsal brakes before the return', () => {
  const s = launch(4000)
  const p = s.parts[0]
  s.parts[2].locked = true
  Object.assign(p, { x: 5, z: 0, h: s.h + 0.5 })
  const miss = solution(s)!
  expect(miss.r.closing).toBeLessThan(0)
  expect(miss.matched).toBe(false)
  expect(command(s, miss).pose).toBe(-1)

  for (const gap of [12, 26, 42]) {
    const f = launch(4000)
    f.parts[2].locked = true
    const eye = f.parts[0]
    Object.assign(eye, { x: 0, z: 0, h: f.h + gap })
    let input = neutral,
      next = neutral,
      coasted = false
    while (!eye.locked && f.ticks < 6 / STEP) {
      if (f.ticks % 38 === 0) {
        const a = solution(f)!
        next = { ...neutral, ...command(f, a) }
        if (a.coast && a.r.y < -PROBE && next.pose === 0) coasted = true
      }
      if (f.ticks % 38 === 18) input = next
      tick(f, input)
    }
    expect(coasted).toBe(true)
    expect(f.events.filter((e) => e.kind === 'bounce')).toHaveLength(0)
    expect(eye.locked).toBe(true)
    expect(eye.coupling!.closing).toBeLessThan(MATCH)
  }
})

test('one cue at a time, read every 317 ms with another 150 ms to react, flies the entry corridors', () => {
  for (const theatre of [0, 1, 2, 3] as Theatre[]) {
    for (const seed of [0, 7807, 54649]) {
      const s = launch(theatres[theatre].altitude, { theatre, seed })
      let applied = neutral
      let next = neutral
      for (let step = 0; step < 40 / STEP && !s.assembly; step++) {
        if (step % 38 === 0) next = { ...neutral, ...command(s, solution(s)!) }
        if (step % 38 === 18) applied = next
        tick(s, applied)
      }
      expect(s.assembly).toBeDefined()
      expect(s.events.filter((e) => e.kind === 'lock')).toHaveLength(7)
      expect(s.events.some((e) => e.kind === 'bounce')).toBe(false)
    }
  }
})

test('every release order can be caught in open air, with the first system coming online on its own', () => {
  for (const [formation, plan] of formations.entries()) {
    const s = launch(4000, { formation })
    expect(s.parts.map((p) => p.id)).toEqual([0, 1, 2, 3, 4, 5, 6])
    const order: number[] = []
    while (s.ticks < 35 / STEP && !s.assembly) {
      const cue = { ...neutral, ...command(s, solution(s)!) }
      for (let j = 0; j < 24 && !s.assembly; j++) tick(s, cue)
      for (const e of s.events) if (e.kind === 'lock') order.push(e.id)
      s.events.length = 0
      if (s.ticks === 3 / STEP) {
        expect(s.parts.filter((p) => powered(s, p.id)).map((p) => p.id)).toEqual([plan.order[0]])
        const probe = structuredClone(s)
        tick(probe, { ...neutral, left: true, burn: true })
        expect(probe.thrust).toBe(plan.order[0] === 5)
        expect(probe.spin > 0).toBe(plan.order[0] === 5)
        expect(probe.boost).toBe(plan.order[0] === 0 ? -1 : 0)
      }
    }
    expect(order).toEqual(plan.order)
    expect(s.h).toBeGreaterThan(1000)
    expect(s.parts.every((p) => p.coupling && p.coupling.closing > 0)).toBe(true)
  }
})

test('the daily release ignores campaign preferences and gives both pilots the same module positions', () => {
  const run = { mode: 'daily', seed: 712 } as const
  const a = launch(4000, { ...run, formation: 1 })
  const b = launch(4000, { ...run, formation: 4 })
  expect(a.parts).toEqual(b.parts)
  expect(solution(a)?.part.id).toBe(3)
})
test('the lead pip meets a crossing target and rejects a receding target faster than the bolt', () => {
  const s = launch(4000)
  const target = point(50, s.h, 500)
  const hit = lead(s, target, point(105, 0, 0))!
  expect(hit.x).toBeGreaterThan(target.x)
  expect((hit.x - target.x) / 105).toBeCloseTo(norm(delta(s, hit)) / s.run.suit.velocity)
  expect(lead(s, target, point(0, 0, 1200))).toBeUndefined()
})
test('deck predictions use the same heave and vertical datum as touchdown', () => {
  const s = launch(4000)
  sortie(s, true).phase = 'deck'
  s.v = 70
  s.vz = 0
  s.ticks = 328
  const t = s.ticks * STEP
  const window = ignition(s)
  expect(window.margin).toBeCloseTo(s.h - 1.16 - surface(t + 64 / 29.43, 0, 0) - stoppingDistance(70))
  expect(deckSink(s)).toBeCloseTo(70 + (surface(t, 0, 0) - surface(t - STEP, 0, 0)) / STEP)
})

test('the latch index closes at probe contact and retains the sign of an out-of-cone return', () => {
  const s = launch(4000)
  const part = s.parts[0]
  Object.assign(part, { x: PROBE + SEAT, z: 0, h: s.h, tumble: -CONE - 0.01, vx: -MATCH, v: s.v, vz: 0 })
  expect(solution(s)).toMatchObject({ gap: 0, matched: false })
  expect(solution(s)!.incidence).toBeLessThan(-CONE)
  part.tumble = CONE - 0.01
  expect(solution(s)!.incidence).toBeGreaterThan(0)
  expect(solution(s)!.matched).toBe(true)
  part.vx -= 0.01
  expect(solution(s)!.matched).toBe(false)
})

test('the sight and voice wait for the second boot and helmet to seat', () => {
  const s = launch(4000)
  s.parts[5].locked = true
  for (const i of [4, 6]) {
    s.parts[i].locked = true
    s.parts[i].coupling = { at: 0, duration: 0.2, closing: 11, x: 1, y: -2, z: 0 }
  }
  s.ticks = 23
  expect(ignition(s).required).toBeCloseTo(stoppingDistance(s.v, 1))
  callouts(s, 12)
  expect(s.events).toEqual([])
  s.ticks++
  expect(ignition(s).required).toBeCloseTo(stoppingDistance(s.v, 2))
  callouts(s, 12)
  expect(s.events).toEqual([{ kind: 'say', line: 'Burn' }])
})

test('the burn index resolves a centimetre on either side of contact across heave, roll and drift', () => {
  let maxError = 0,
    saved = 0,
    lost = 0
  for (let step = 0; step < 48; step++) {
    for (const target of [-0.01, 0.01, 1.22, 4.98]) {
      const s = launch(4000)
      const m = sortie(s, true)
      m.phase = 'deck'
      Object.assign(s, {
        ticks: step * 137,
        x: 4 * Math.cos(step),
        z: 3 * Math.sin(step),
        vx: 10 * Math.sin(step * 0.3),
        vz: 7 * Math.cos(step * 0.41),
        v: 38 + (step % 38),
      })
      for (let i = 0; i < 3; i++) s.h += target - ignition(s).available
      const before = structuredClone(s)
      const predicted = ignition(s).available
      expect(s).toEqual(before)
      expect(predicted).toBeCloseTo(target, 6)
      for (let i = 0; i < 550 && s.status === 'fall'; i++) missionTick(s, { ...neutral, burn: true })
      expect(m.ignitionGap).toBeCloseTo(predicted, 8)
      if (predicted < 0) {
        expect(m.touchdown).toBeGreaterThan(6)
        expect(s.status).toBe('impact')
        lost++
      } else {
        expect(s.status).toBe('save')
        maxError = Math.max(maxError, Math.abs(predicted - m.flare!))
        saved++
      }
    }
  }
  expect(maxError).toBeLessThan(1e-6)
  expect({ saved, lost }).toEqual({ saved: 144, lost: 48 })
})
