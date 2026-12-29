import { switches, type Switch } from './sim/assists'

export const budgets = {
  Ultra: { dpr: 2, width: 2560, sky: 1080, water: 256, steps: 68, shadows: 3, particles: 1 },
  High: { dpr: 1.5, width: 1920, sky: 800, water: 192, steps: 46, shadows: 2, particles: 0.75 },
  Balanced: { dpr: 1, width: 1440, sky: 560, water: 128, steps: 30, shadows: 1, particles: 0.45 },
}
export type Tier = keyof typeof budgets
export type Quality = Tier | 'Auto'
export type Preferences = Partial<Record<Switch, true>> & {
  quality: Quality
  volume: number
  muted: boolean
  hideGhost?: true
  helmetView?: true
  reducedMotion?: true
  trained?: true
}

// Resolve fine panel lines before display. High-density screens already
// have enough samples. Bound the extra work on small or narrow windows.
export function filmScale(width: number, height: number, tier: Tier) {
  if (tier !== 'Ultra') return 1
  return Math.max(1, Math.min(1.5, 1920 / width, 1080 / height))
}

export function detectTier(renderer: string, cores: number): Tier {
  if (/swiftshader|llvmpipe|intel.*(uhd|hd graphics)|adreno|mali/i.test(renderer)) return 'Balanced'
  if (/RTX (30[789]|40[789]|50[789])|RX [679][89]00|Apple M\d+ (Max|Ultra)/i.test(renderer)) return 'Ultra'
  if (/Apple M\d+ Pro|RTX|Radeon RX/i.test(renderer)) return 'High'
  return cores >= 10 ? 'High' : 'Balanced'
}

const key = 'hard-deck.settings'
export function loadSettings(): Preferences {
  const prefs: Preferences = { quality: 'Auto', volume: 65, muted: false }
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}')
    if (typeof data.quality === 'string' && Object.hasOwn(budgets, data.quality)) prefs.quality = data.quality
    if (Number.isInteger(data.volume) && data.volume >= 0 && data.volume <= 100) prefs.volume = data.volume
    prefs.muted = data.muted === true
    if (data.hideGhost === true) prefs.hideGhost = true
    if (data.helmetView === true) prefs.helmetView = true
    if (data.reducedMotion === true) prefs.reducedMotion = true
    if (data.trained === true) prefs.trained = true
    for (const name of switches) if (data[name] === true) prefs[name] = true
  } catch {
    /* Storage may be disabled. */
  }
  return prefs
}

export function saveSettings(prefs: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(prefs))
  } catch {
    /* Keep the session settings. */
  }
}

// Three registers its restore handler first. Repaint even if a pause dialog
// or a frozen capture has stopped the normal render loop.
export function watchContext(canvas: EventTarget, suspend: () => void, redraw: () => void) {
  let lost = false
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    if (lost) return
    lost = true
    suspend()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    if (!lost) return
    redraw()
    lost = false
  })
  return () => lost
}
