import { afterEach, expect, test, vi } from 'vitest'
import { controls } from './controls'
import { Clock, launch, neutral, STEP } from './sim/flight'
import { missionTick, sortie } from './sim/mission'

afterEach(() => vi.unstubAllGlobals())

test('a tap shorter than a frame is sampled once, and pausing cancels pending actions', () => {
  const keys = new Set<string>()
  const device = controls(keys)
  const s = launch(4000)
  sortie(s, true)
  const tap = (code: string) => {
    device.press(code)
    keys.delete(code)
  }
  tap('Mouse0')
  tap('KeyQ')
  expect(device.read(s, STEP)).toMatchObject({ fire: true, left: true })
  expect(device.read(s, STEP)).toMatchObject({ fire: false, left: false })
  tap('Mouse2')
  vi.stubGlobal('document', {})
  device.clear()
  expect(device.read(s, STEP).paint).toBe(false)
})

test('the same mouse travel produces the same turn at incommensurate refresh rates', () => {
  for (const hz of [50, 60, 72, 90, 120, 144, 165, 240]) {
    const s = launch(4000)
    sortie(s, true)
    const clock = new Clock()
    const device = controls(new Set())
    let turn = 0
    for (let i = 0; i < hz; i++) {
      device.mouse({ movementX: 320 / hz, movementY: 0 } as MouseEvent)
      let input
      clock.advance(1 / hz, (duration) => {
        input ??= device.read(s, duration)
        turn += input.yaw * STEP
      })
    }
    expect(turn).toBeCloseTo(0.8, 9)
  }
})

test('standard controller handles empty slots, dead zone, held buttons and disconnect', () => {
  const s = launch(4000)
  const device = controls(new Set())
  const pad = {
    mapping: 'standard',
    connected: true,
    axes: [0.09, -1, 0.8, -0.4],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: [2, 5, 7, 12, 15].includes(i) })),
  }
  vi.stubGlobal('navigator', { getGamepads: () => [null, pad] })
  expect(device.poll().has(2)).toBe(true)
  expect(device.poll().has(2)).toBe(false)
  expect(device.read(s, STEP)).toMatchObject({ x: 0, z: 1, pose: 1, right: true })
  sortie(s, true)
  const flight = device.read(s, STEP)
  expect(flight).toMatchObject({ fire: true, throttle: 1, ram: true })
  expect(flight.assist).toBeUndefined()
  expect(flight.track).toBeUndefined()
  expect(flight.pitch).toBeGreaterThan(0)
  expect(flight.yaw).toBeGreaterThan(0)
  expect(flight.roll).toBeGreaterThan(0)
  pad.connected = false
  device.poll()
  expect(device.read(s, STEP).assist).toBeUndefined()
  expect(device.read(s, STEP)).toMatchObject({ fire: false, throttle: 0, ram: false })
})

test('mouse movements accumulate until consumed and keyboard fallback can paint and fire', () => {
  const s = launch(4000)
  sortie(s, true)
  const device = controls(new Set(['KeyP', 'KeyK']))
  for (let i = 0; i < 2; i++) device.mouse({ movementX: 3, movementY: -2 } as MouseEvent)
  const input = device.read(s, STEP)
  expect(input).toMatchObject({ fire: true, paint: true })
  expect(input.yaw).toBeCloseTo(1.8)
  expect(input.pitch).toBeCloseTo(1.2)
  expect(device.read(s, STEP)).toMatchObject({ yaw: 0, pitch: 0 })
})

test('steering drag holds a bounded command until release and never leaks into mouse aim', () => {
  const s = launch(4000)
  const keys = new Set(['Mouse2'])
  const device = controls(keys)
  device.drag(37, -120)
  for (let n = 0; n < 2; n++)
    expect(device.read(s, STEP)).toMatchObject({ x: 0.5, z: 1, pose: -1, burn: false })
  device.release()
  expect(device.read(s, STEP)).toMatchObject({ x: 0, z: 0 })
  device.drag(8, 15)
  sortie(s, true)
  expect(device.read(s, STEP)).toMatchObject({ x: 0, yaw: 0, pitch: 0 })
  s.mission!.phase = 'deck'
  expect(device.read(s, STEP).burn).toBe(true)
})

test('a held quick-sortie button is consumed until released and analog triggers retain partial travel', () => {
  const device = controls(new Set())
  const s = launch(4000)
  const pad = {
    mapping: 'standard',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 2, value: i === 7 ? 0.525 : 0 })),
  }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  vi.stubGlobal('document', {})
  expect(device.poll().has(2)).toBe(true)
  expect(device.read(s, STEP).pose).toBeCloseTo(0.5)
  device.clear()
  sortie(s, true)
  device.poll()
  expect(device.read(s, STEP).ram).toBe(false)
  pad.buttons[2].pressed = false
  device.poll()
  pad.buttons[2].pressed = true
  device.poll()
  expect(device.read(s, STEP).ram).toBe(true)
})

test('the last probe keeps freefall drag and arrows until both latches seat', () => {
  const keys = new Set(['ArrowLeft', 'KeyW', 'KeyQ', 'Mouse2'])
  const device = controls(keys)
  const s = launch(4000)
  for (const p of s.parts.slice(0, 6)) p.locked = true
  Object.assign(s.parts[6], { x: 0, z: 0, h: s.h - 3 })
  missionTick(s, neutral)
  expect(s.mission?.targets).toHaveLength(8)
  device.drag(37, 18.5)
  expect(device.read(s, STEP)).toMatchObject({ x: -0.5, z: -0.25, pose: 0, left: true, burn: false })
  for (let i = 0; i < 40 && !s.mission!.elapsed; i++) missionTick(s, neutral)
  expect(s.mission!.elapsed).toBe(STEP)
  device.press('KeyE')
  keys.delete('KeyE')
  device.handoff()
  expect(device.read(s, STEP)).toMatchObject({
    x: 0,
    z: 1,
    yaw: -2.3,
    throttle: 1,
    left: false,
    right: false,
    paint: false,
  })
  device.press('KeyQ')
  device.press('Mouse2')
  expect(device.read(s, STEP)).toMatchObject({ left: true, paint: true })
})

test('a held pitch trigger or steering bumper needs a new press to fire or evade', () => {
  const device = controls(new Set())
  const pad = {
    mapping: 'standard',
    connected: true,
    axes: [-1, 0, 0, 0],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: [4, 5, 6, 7].includes(i) })),
  }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const s = launch(4000)
  device.poll()
  expect(device.read(s, STEP)).toMatchObject({ left: true, right: true, pose: 0 })
  device.handoff()
  sortie(s, true)
  device.poll()
  expect(device.read(s, STEP)).toMatchObject({ x: -1, left: false, right: false, fire: false, paint: false })
  for (const i of [4, 7]) pad.buttons[i].pressed = false
  device.poll()
  for (const i of [4, 7]) pad.buttons[i].pressed = true
  device.poll()
  expect(device.read(s, STEP)).toMatchObject({ x: -1, left: true, right: false, fire: true, paint: false })
})

test('a blocked gamepad API still permits steering and a keyboard launch', () => {
  const device = controls(new Set(['KeyA', 'KeyW']))
  vi.stubGlobal('navigator', {
    getGamepads() {
      throw new DOMException('denied', 'SecurityError')
    },
  })
  expect(device.poll().size).toBe(0)
  expect(device.gamepad()).toBe(false)
  expect(device.read(launch(4000), STEP)).toMatchObject({ x: -1, pose: 1 })
})

test('release moves on the first draw without adding time to the run', () => {
  for (const hz of [50, 60, 72, 90, 120, 144, 165, 240]) {
    for (const lead of [0, 0.001, 0.003, 0.007, 0.009, 0.016]) {
      const clock = new Clock(true)
      let count = 0,
        duration = 0
      const step = (t: number) => {
        count++
        duration = t
      }
      clock.advance(lead, step)
      expect(count).toBe(Math.max(1, Math.floor(lead / STEP)))
      expect(duration).toBe(count * STEP)
      for (let i = 0; i < hz; i++) {
        const before = count
        clock.advance(1 / hz, step)
        if (count > before) expect(duration).toBe((count - before) * STEP)
      }
      expect(count).toBe(Math.floor((1 + lead + 1e-12) / STEP))
    }
  }
  const clock = new Clock(true)
  const draw = vi.fn()
  clock.advance(0, draw)
  clock.advance(0, draw)
  clock.advance(STEP, draw)
  expect(draw).toHaveBeenCalledExactlyOnceWith(STEP)
  clock.advance(STEP, draw)
  expect(draw).toHaveBeenCalledTimes(2)
})

test('rescue and the trip home map arrows to steering and never turn the camera', () => {
  const s = launch(4000)
  const m = sortie(s, true)
  m.targets = []
  const keys = new Set(['ArrowLeft', 'ArrowUp', 'KeyX', 'ShiftLeft'])
  const device = controls(keys)
  for (const phase of ['combat', 'return'] as const) {
    m.phase = phase
    expect(device.read(s, STEP)).toMatchObject({ x: -1, z: 1, lift: -1, boost: true, yaw: 0, pitch: 0 })
  }
  keys.clear()
  device.press('Mouse2')
  expect(device.read(s, STEP)).toMatchObject({ lift: -1, burn: false })
})
