// The script can change independently of controls, recordings and visuals.
// Mission order is the wire index for this ruleset. Append new entries, and
// keep the IDs stable across edits to labels or dialogue.
export const roles = ['[INVENTOR]', '[AI]', '[COMPANY]', '[COFOUNDER]'] as const
export type Role = (typeof roles)[number]
export type Environment = 0 | 1 | 2 | 3
export type Wave = {
  drones: number
  strikes: number
  pod: boolean
  boss: boolean
  shields: number
}
export type Objectives = {
  finish: 'land'
  pilots: number
  precisionBelow: number
}
export type MissionData = {
  id: string
  name: string
  brief: string
  sites?: Partial<Record<1 | 2, { name: string; brief: string }>>
  environment: Environment
  altitude: number
  entry: number
  radius: number
  encounters: Wave[]
  objectives: Objectives
  requires: string[]
  firstClear: number
  dialogue: string[]
}
export const abilities = ['standard', 'strafe', 'vent', 'climb', 'recharge'] as const
export type Ability = (typeof abilities)[number]
export type Mark = {
  number: string
  price: number
  ability: Ability
  benefit: string
}
export type Game = {
  title: string
  betweenMissions: 'workshop'
  workshop: { systems: string[]; marks: Mark[] }
  missions: MissionData[]
  dialogue: {
    id: string
    speaker: Role
    cue: 'launch' | 'assembly' | 'clear' | 'landing' | 'workshop'
    text: string
  }[]
  finale: {
    minimumRuns: number
    fallback: { seconds: number; strafe: number; lift: number; boost: boolean; fire: boolean }[]
  }
}

function check(value: unknown, path: string): asserts value {
  if (!value) throw new Error('Invalid game data at ' + path)
}
const label = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0 && !/[<>&"\u0000-\u001f]/.test(value)
const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
const id = (s: string) => typeof s === 'string' && /^[a-z][a-z0-9-]*$/.test(s)
const unique = (items: unknown[]) => new Set(items).size === items.length

// Validate content at build and load. A missing link or impossible rescue
// quota should fail before the player starts a flight.
export function validateGame(value: unknown): Game {
  const data = value as Game
  check(label(data?.title), 'title')
  check(data.betweenMissions === 'workshop', 'betweenMissions')
  const systems = data.workshop?.systems, marks = data.workshop?.marks
  check(Array.isArray(systems) && systems.length === 5 && systems.every(label) && unique(systems), 'workshop.systems')
  check(Array.isArray(marks) && marks.length === 5, 'workshop.marks')
  marks.forEach((mark, i) => {
    const path = 'workshop.marks[' + i + ']'
    check(mark?.number === ['I', 'II', 'III', 'IV', 'V'][i], path + '.number')
    check(integer(mark.price, i ? 1 : 0, i ? 1e7 : 0), path + '.price')
    check(abilities.includes(mark.ability) && label(mark.benefit), path + '.ability')
  })
  check(unique(marks.map(mark => mark.ability)) && marks[0].ability === 'standard', 'workshop.abilities')
  check(Array.isArray(data.dialogue), 'dialogue')
  const slots = new Set<string>()
  for (const slot of data.dialogue) {
    check(id(slot?.id) && !slots.has(slot.id), 'dialogue.id')
    check(roles.includes(slot.speaker), slot.id + '.speaker')
    check(['launch', 'assembly', 'clear', 'landing', 'workshop'].includes(slot.cue), slot.id + '.cue')
    check(typeof slot.text === 'string' && !/[<>]/.test(slot.text), slot.id + '.text')
    slots.add(slot.id)
  }
  check(Array.isArray(data.missions) && integer(data.missions.length, 1, 255), 'missions')
  const seen = new Set<string>()
  for (const m of data.missions) {
    check(id(m?.id) && !seen.has(m.id), 'missions.id')
    check(label(m.name) && label(m.brief), m.id + '.brief')
    if (m.sites !== undefined) {
      check(m.sites && typeof m.sites === 'object' && !Array.isArray(m.sites), m.id + '.sites')
      for (const [key, site] of Object.entries(m.sites))
        check(['1', '2'].includes(key) && label(site?.name) && label(site.brief), m.id + '.sites.' + key)
    }
    check(integer(m.environment, 0, 3), m.id + '.environment')
    check(integer(m.altitude, 1000, 50000) && integer(m.entry, 500, m.altitude), m.id + '.altitude')
    check(integer(m.radius, 4, 40), m.id + '.radius')
    check(Array.isArray(m.encounters) && m.encounters.length > 0, m.id + '.encounters')
    for (const w of m.encounters) {
      check(typeof w?.pod === 'boolean' && typeof w.boss === 'boolean', m.id + '.encounter')
      check(integer(w.drones, 0, 32) && integer(w.strikes, 0, 16) && (w.drones || w.strikes || w.boss), m.id + '.targets')
      check(integer(w.shields, 0, w.boss ? 2 : 0), m.id + '.shields')
    }
    const { objectives: o } = m
    check(o?.finish === 'land' && integer(o.pilots, 0, m.encounters.filter(w => w.pod).length), m.id + '.objectives')
    check(Number.isFinite(o.precisionBelow) && o.precisionBelow > 0 && o.precisionBelow <= 100, m.id + '.precisionBelow')
    check(Array.isArray(m.requires) && unique(m.requires) && m.requires.every(ref => seen.has(ref)), m.id + '.requires')
    check(integer(m.firstClear, 0, 1e8), m.id + '.firstClear')
    check(Array.isArray(m.dialogue) && unique(m.dialogue) && m.dialogue.every(ref => slots.has(ref)), m.id + '.dialogue')
    seen.add(m.id)
  }
  const finale = data.finale
  check(integer(finale?.minimumRuns, 1, 8), 'finale.minimumRuns')
  check(Array.isArray(finale.fallback) && finale.fallback.length > 0, 'finale.fallback')
  for (const move of finale.fallback) {
    check(Number.isFinite(move?.seconds) && move.seconds > 0 && move.seconds <= 30, 'finale.duration')
    check([move.strafe, move.lift].every(n => Number.isFinite(n) && Math.abs(n) <= 1), 'finale.axes')
    check(typeof move.boost === 'boolean' && typeof move.fire === 'boolean', 'finale.actions')
  }
  return data
}
