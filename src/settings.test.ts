import { expect, test, vi } from 'vitest'
import { budgets, detectTier, filmScale, loadSettings, saveSettings, watchContext } from './settings'
import { trimDemand } from './view/brakes'

test('auto budgets scale cloud shading, resolution and effects with the GPU', () => {
  expect(detectTier('ANGLE (NVIDIA GeForce RTX 5070 Ti)', 24)).toBe('Ultra')
  expect(detectTier('Apple M4 Pro', 12)).toBe('High')
  expect(detectTier('Apple GPU', 8)).toBe('Balanced')
  expect(detectTier('SwiftShader', 24)).toBe('Balanced')
  for (const key of Object.keys(budgets.Ultra) as (keyof typeof budgets.Ultra)[]) {
    expect(budgets.Ultra[key]).toBeGreaterThan(budgets.High[key])
    expect(budgets.High[key]).toBeGreaterThan(budgets.Balanced[key])
  }
})

test('quality and muted volume survive reload and reject malformed settings', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  try {
    const defaults = loadSettings()
    const prefs = { quality: 'High', muted: true, volume: 37 } as const
    saveSettings(prefs)
    expect(loadSettings()).toEqual(prefs)
    saveSettings({ ...prefs, hideGhost: true })
    expect(loadSettings().hideGhost).toBe(true)
    saveSettings({ ...prefs, helmetView: true })
    expect(loadSettings()).toEqual({ ...prefs, helmetView: true })
    data.set([...data.keys()][0], '{"helmetView":"true"}')
    expect(loadSettings()).toEqual(defaults)
    saveSettings({ quality: 'Auto', muted: false, volume: 0 })
    expect(loadSettings()).toEqual({ ...defaults, volume: 0 })
    data.set([...data.keys()][0], '{"quality":"constructor","volume":101,"muted":"true"}')
    expect(loadSettings()).toEqual(defaults)
  } finally {
    vi.unstubAllGlobals()
  }
})

test('the optical resolve uses only spare Ultra pixels and never reduces native detail', () => {
  expect(filmScale(1280, 720, 'Ultra')).toBe(1.5)
  expect(filmScale(1440, 900, 'Ultra')).toBe(1.2)
  expect(filmScale(1400, 1079, 'Ultra') * 1079).toBeCloseTo(1080)
  for (const tier of ['Balanced', 'High'] as const) expect(filmScale(1280, 720, tier)).toBe(1)
  for (const width of [1920, 2560, 3840]) expect(filmScale(width, 1080, 'Ultra')).toBe(1)
})

test('context loss suspends once and only resumes after a recovery frame', () => {
  const canvas = new EventTarget(),
    pause = vi.fn(),
    draw = vi.fn(() => expect(lost()).toBe(true))
  const lost: () => boolean = watchContext(canvas, pause, draw)
  for (let i = 0; i < 2; i++)
    expect(canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))).toBe(false)
  expect(lost()).toBe(true)
  expect(pause).toHaveBeenCalledOnce()
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(draw).toHaveBeenCalledOnce()
  expect(lost()).toBe(false)
})

test('wrist jets respond to deceleration, spread and terminal flare independently', () => {
  expect(trimDemand(400, -60, 0, 0)).toBe(0)
  expect(trimDemand(90, 0, 1, 0)).toBeCloseTo(0.68)
  const partial = trimDemand(180, 50, 0, 0)
  expect(partial).toBeGreaterThan(0)
  expect(trimDemand(360, 50, 0, 0)).toBeGreaterThan(partial)
  expect(trimDemand(360, 900, 0, 0)).toBe(1)
  expect(trimDemand(3, 0, 0, 1)).toBe(1)
})

test('each aid, camera motion and lesson preference persists independently', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: data.get.bind(data), setItem: data.set.bind(data) })
  try {
    const base = loadSettings()
    for (const key of ['freeDrift', 'shortReach', 'straightMissiles', 'preciseHits', 'reducedMotion', 'trained']) {
      saveSettings({ ...base, [key]: true })
      expect(loadSettings()).toEqual({ ...base, [key]: true })
      data.set('hard-deck.settings', JSON.stringify({ [key]: 'true' }))
      expect(loadSettings()).toEqual(base)
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
