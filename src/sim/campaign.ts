import { game, title } from '../content/game.ts'
import type { Ability } from '../content/schema.ts'

export const theatres = game.missions.map(m => ({
  ...m, waves: m.encounters.length, pods: m.objectives.pilots,
  prerequisites: m.requires.map(id => game.missions.findIndex(item => item.id === id)),
}))
export type Theatre = number
export const environment = (run: Pick<Run, 'theatre'>) => theatres[run.theatre].environment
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
  { name: 'Chest plate first', order: [3, 1, 0, 5, 4, 2, 6], benefit: 'Connect the arc to power the boots' },
  {
    name: 'Helmet first',
    order: [4, 2, 0, 1, 3, 5, 6],
    benefit: 'Seal the visor and project the flight path',
  },
  { name: 'Boots first', order: [5, 6, 2, 4, 1, 0, 3], benefit: 'Brake early on auxiliary power' },
] as const
export const dailyFormation = (seed: number) => (seed >>> 8) % formations.length
export const upgrades = game.workshop.marks
export const marks = upgrades.map(m => m.number)
export const systems = game.workshop.systems
const unlocks = Object.fromEntries(upgrades.map((m, i) => [m.ability, i + 1])) as Record<Ability, number>
export const equipped = (suit: Run['suit'], ability: Ability) => suit.mark >= unlocks[ability]
export type Levels = [number, number, number, number, number]
export const stock = (): Levels => [1, 1, 1, 1, 1]
export const price = (level: number) => upgrades[level]?.price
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
  // Seed and save namespace are part of the published replay format.
  const day = date.toISOString().slice(0, 10)
  const key = 'HARD-DECK-' + day
  const badge = title + ' · ' + day
  let seed = 2166136261
  for (const c of key) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0
  return { key, badge, seed: seed || 1, theatre: seed % theatres.length }
}
export function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function wavePlan(run: Run, wave: number) {
  if (run.mode === 'endless') {
    const boss = wave % 3 === 0
    return {
      boss, drones: Math.min(14, 5 + wave), salvo: wave % 2 === 0, armor: wave - 1,
      strikes: Math.min(10, 3 + Math.floor(wave / 2)), pod: true, shields: 0, milestone: boss,
    }
  }
  const mission = theatres[run.theatre]
  const plan = mission.encounters[wave - 1]
  return { ...plan, salvo: plan.strikes > 0, armor: mission.environment, milestone: false }
}
