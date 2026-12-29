// Replay-only v1 physics at 462b30c. Never used to advance a live player.
export const theatres = [
  {
    name: 'Storm Carrier Intercept',
    altitude: 4000,
    entry: 1780,
    waves: 3,
    pods: 2,
    radius: 10,
    brief: 'Suit up in freefall, save two pilots and land on a moving deck.',
  },
  {
    name: 'Orbital Re-Entry Suit-Up',
    altitude: 8500,
    entry: 3100,
    waves: 3,
    pods: 2,
    radius: 9,
    brief: 'Catch the armor as you slow through Mach 1. Chase two diving pilots.',
  },
  {
    name: 'High-Altitude Convoy Rescue',
    altitude: 5600,
    entry: 3650,
    waves: 4,
    pods: 4,
    radius: 8,
    brief: 'Escort four crews through flak corridors. Intercept the crossing salvos.',
  },
  {
    name: 'Dreadnought Armada Siege',
    altitude: 3400,
    entry: 2050,
    waves: 5,
    pods: 3,
    radius: 4,
    brief: 'Break two regenerating dreadnoughts. Touch down inside a four-metre zone.',
  },
] as const
export type Theatre = number
export type Mode = 'campaign' | 'daily' | 'endless'
// Release slots are spatial, never a prescribed collection order. A part
// the pilot passes or deflects can still be picked up out of sequence.
export const formations = [
  { name: 'Gauntlets first', order: [0, 1, 2, 3, 4, 5, 6], benefit: 'Pair the steering jets early' },
  {
    name: 'Back plate first',
    order: [2, 1, 0, 3, 4, 6, 5],
    benefit: 'Brace against the wind for tighter turns',
  },
  { name: 'Core first', order: [3, 1, 0, 5, 4, 2, 6], benefit: 'Bypass the three-second thrust limit' },
  {
    name: 'Helmet first',
    order: [4, 2, 0, 1, 3, 5, 6],
    benefit: 'Seal the visor and project the flight path',
  },
  { name: 'Boots first', order: [5, 6, 2, 4, 1, 0, 3], benefit: 'Brake early on auxiliary power' },
] as const
export const dailyFormation = (seed: number) => (seed >>> 8) % formations.length
export const marks = ['I', 'II', 'III', 'IV', 'V']
export const systems = [
  'Flight Thrusters',
  'Pulse Emitters',
  'Micro-Missile Pods',
  'The arc',
  'HUD & Stabilizers',
]
export type Levels = [number, number, number, number, number]
export const stock = (): Levels => [1, 1, 1, 1, 1]
export const price = (level: number) => [0, 150, 1200, 6200, 24000][level]
export function loadout(levels = stock()) {
  const [flight, pulse, rack, core, hud] = levels.map((n) => n - 1)
  return Object.freeze({
    mark: Math.floor(levels.reduce((n, a) => n + a, 0) / 5),
    boost: 465 + 30 * flight,
    agility: 1 + flight * 0.1,
    fuel: 1 + flight * 0.2,
    velocity: 840 + pulse * 95,
    damage: 11 + pulse * 2,
    heat: 0.087 - pulse * 0.009,
    capacity: 8 + rack,
    reload: 4 - rack * 0.4,
    tracking: 0.34 - rack * 0.07,
    charge: 2.2 + core * 0.7,
    beam: 2.2 + core * 0.3,
    shred: 35 + core * 6,
    cone: 0.65 - hud * 0.085,
    assist: hud,
    parry: 0.38 + hud * 0.065,
  })
}
export type LandingSite = 0 | 1 | 2
export type Run = {
  theatre: Theatre
  site?: LandingSite
  mode: Mode
  seed: number
  suit: ReturnType<typeof loadout>
  formation?: number
  firstJump?: true
}
export function daily(date: Date) {
  const badge = 'HARD-DECK-' + date.toISOString().slice(0, 10)
  let seed = 2166136261
  for (const c of badge) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0
  return { badge, seed: seed || 1, theatre: (seed % 4) as Theatre }
}
export function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function wavePlan(run: Run, wave: number) {
  const endless = run.mode === 'endless',
    id = run.theatre
  const boss = endless ? wave % 3 === 0 : wave === theatres[id].waves || (id === 3 && wave === 3)
  const salvo = wave % 2 === 0 || (id === 3 && boss)
  const drones = endless ? Math.min(14, 5 + wave) : boss ? 4 : salvo ? id : 8 + id
  return {
    boss,
    drones,
    salvo,
    armor: endless ? wave - 1 : id,
    strikes: endless ? Math.min(10, 3 + Math.floor(wave / 2)) : id === 3 ? 5 : 6,
    pod: endless || id === 2 || wave % 2 === 1,
    milestone: endless && wave % 3 === 0,
  }
}
