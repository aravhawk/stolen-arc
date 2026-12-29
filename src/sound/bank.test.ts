import { afterEach, expect, test, vi } from 'vitest'
import { bank, lines, shots } from './bank'
import legacyVoice from './voice.mp3?url'

afterEach(() => vi.unstubAllGlobals())

// Record the actual Web Audio schedule without requiring an output device.
function mixer(voice: string | null = legacyVoice) {
  vi.stubGlobal('fetch', async () => new Response())
  const start = vi.fn()
  const stop = vi.fn()
  const route = vi.fn()
  const clock = {
    currentTime: 0,
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({ playbackRate: {}, connect: vi.fn(), start, stop }),
    createGain: () => ({
      connect: route,
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
        setTargetAtTime: vi.fn(),
      },
    }),
  }
  const master = {} as AudioNode
  const effects = clock.createGain()
  const radio = bank(
    clock as unknown as AudioContext,
    master,
    effects as unknown as GainNode,
    master,
    new Set(),
    voice ?? undefined,
  )
  const ready = () => vi.waitFor(() => expect(radio.loaded()).toBe(3), { interval: 1 })
  return { radio, clock, ready, start, stop, route, master, effects }
}

test('the captions-only game loads the engine and effects without any speech', async () => {
  const { radio, start } = mixer(null)
  await vi.waitFor(() => expect(radio.loaded()).toBe(2), { interval: 1 })
  start.mockClear()
  radio.say('Burn', 0)
  expect(start).not.toHaveBeenCalled()
})

test('a cold drill can recover the opening call, never after a reset or late download', async () => {
  for (const [delay, reset] of [[0.04, false], [0.04, true], [0.3, false]] as const) {
    const { radio, clock, ready, start } = mixer()
    radio.say('On final', 0)
    if (reset) radio.stop()
    clock.currentTime = delay
    await ready()
    if (!reset && delay === 0.04) expect(start).toHaveBeenCalledWith(delay, ...lines['On final'])
    else expect(start).toHaveBeenCalledTimes(1) // turbine only
  }
})

test('crossing 80 m during ignition starts the altitude call on time without cutting off the command', async () => {
  const { radio, clock, ready, start, stop } = mixer()
  await ready()
  radio.say('Burn', 0)
  const crossing = (clock.currentTime = 53 / 120)
  radio.say('Eighty meters', 0)
  expect(stop).not.toHaveBeenCalled()
  expect(start).toHaveBeenLastCalledWith(crossing, ...lines['Eighty meters'])
})

test('the slow descent can call fifty metres on the tail of eighty', async () => {
  const { radio, clock, ready, start } = mixer()
  await ready()
  radio.say('Eighty meters', 0)
  // The two downward crossings can be just 90 simulation ticks apart.
  const crossing = (clock.currentTime = 90 / 120)
  radio.say('Fifty', 0)
  expect(start).toHaveBeenLastCalledWith(crossing, ...lines.Fifty)
})

test('an early burn preserves the altitude tail and starts the command and ignition on time', async () => {
  const { radio, clock, ready, start, stop, route, master, effects } = mixer()
  await ready()
  radio.say('Eighty meters', 0)
  const burn = (clock.currentTime = 81 / 120)
  radio.say('Burn', 0)
  expect(stop).not.toHaveBeenCalled()
  expect(start).toHaveBeenLastCalledWith(burn, ...lines.Burn)
  expect(route).toHaveBeenLastCalledWith(master)
  const [dip, release] = effects.gain.setTargetAtTime.mock.calls
  expect(dip[0]).toBeGreaterThan(0)
  expect(dip[0]).toBeLessThan(0.32)
  expect(dip[1]).toBe(burn)
  expect(release[0]).toBe(1)
  expect(release[1] - burn).toBeGreaterThan(0.43)
  expect(release[1] - burn).toBeLessThan(lines.Burn[1])
  clock.currentTime += 0.18
  radio.hit('light', 0.56, 0, 1.36)
  expect(start).toHaveBeenLastCalledWith(clock.currentTime, ...shots.light)
  expect(route).toHaveBeenLastCalledWith(effects)
  radio.stop()
  expect(effects.gain.cancelScheduledValues).toHaveBeenLastCalledWith(clock.currentTime)
  expect(effects.gain.setTargetAtTime).toHaveBeenLastCalledWith(1, clock.currentTime, expect.any(Number))
})
