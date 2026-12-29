import { validateGame, type Game } from './schema.ts'

import { chapter, validateChapter } from './chapter.ts'

// Keep existing scenario indices and the legacy daily seed stable. The
// chapter has a separate entry point and reuses the same suit unlocks.
export const game = validateGame({
  title: 'Stolen Arc',
  betweenMissions: 'workshop',
  workshop: {
    systems: ['Flight Thrusters', 'Pulse Emitters', 'Micro-Missile Pods', 'The arc', 'Shield Controls'],
    marks: [
      { number: 'I', price: 0, ability: 'standard', benefit: 'Boost forward' },
      { number: 'II', price: 150, ability: 'strafe', benefit: 'Boost sideways' },
      { number: 'III', price: 1200, ability: 'vent', benefit: 'Reflect a missile to cool the guns' },
      { number: 'IV', price: 6200, ability: 'climb', benefit: 'Boost straight up or down' },
      { number: 'V', price: 24000, ability: 'recharge', benefit: 'Ram a target to recharge the beam' },
    ],
  },
  dialogue: [
    { id: 'pilot', speaker: '[INVENTOR]', cue: 'launch', text: '' },
    { id: 'system', speaker: '[AI]', cue: 'assembly', text: '' },
    { id: 'base', speaker: '[COMPANY]', cue: 'landing', text: '' },
    { id: 'contact', speaker: '[COFOUNDER]', cue: 'workshop', text: '' },
  ],
  missions: [
    {
      id: 'intercept', name: 'Storm Carrier Intercept', environment: 0,
      altitude: 4000, entry: 1780, radius: 10,
      brief: 'Assemble the suit, save two pilots and land on the carrier.',
      sites: {
        1: { name: 'Rooftop Intercept', brief: 'Save two pilots and land in a crosswind over the city.' },
        2: { name: 'Offshore Intercept', brief: 'Protect the rig and land on its moving pad.' },
      },
      encounters: [
        { drones: 8, strikes: 0, pod: true, boss: false, shields: 0 },
        { drones: 0, strikes: 6, pod: false, boss: false, shields: 0 },
        { drones: 4, strikes: 0, pod: true, boss: true, shields: 0 },
      ],
      objectives: { finish: 'land', pilots: 2, precisionBelow: 5 },
      requires: [], firstClear: 750, dialogue: [],
    },
    {
      id: 'orbital', name: 'Orbital Re-Entry Suit-Up', environment: 1,
      altitude: 8500, entry: 3100, radius: 9,
      brief: 'Catch the armor as you slow through Mach 1. Save two pilots.',
      encounters: [
        { drones: 9, strikes: 0, pod: true, boss: false, shields: 0 },
        { drones: 1, strikes: 6, pod: false, boss: false, shields: 0 },
        { drones: 4, strikes: 0, pod: true, boss: true, shields: 0 },
      ],
      objectives: { finish: 'land', pilots: 2, precisionBelow: 5 },
      requires: ['intercept'], firstClear: 6000, dialogue: [],
    },
    {
      id: 'convoy', name: 'High-Altitude Convoy Rescue', environment: 2,
      altitude: 5600, entry: 3650, radius: 8,
      brief: 'Dodge the flak, intercept incoming missiles and save four pilots.',
      encounters: [
        { drones: 10, strikes: 0, pod: true, boss: false, shields: 0 },
        { drones: 2, strikes: 6, pod: true, boss: false, shields: 0 },
        { drones: 10, strikes: 0, pod: true, boss: false, shields: 0 },
        { drones: 4, strikes: 6, pod: true, boss: true, shields: 0 },
      ],
      objectives: { finish: 'land', pilots: 4, precisionBelow: 5 },
      requires: ['orbital'], firstClear: 31000, dialogue: [],
    },
    {
      id: 'siege', name: 'Dreadnought Armada Siege', environment: 3,
      altitude: 3400, entry: 2050, radius: 4,
      brief: 'Destroy two warships. Land within four meters of the center.',
      encounters: [
        { drones: 11, strikes: 0, pod: true, boss: false, shields: 0 },
        { drones: 3, strikes: 5, pod: false, boss: false, shields: 0 },
        { drones: 4, strikes: 5, pod: true, boss: true, shields: 1 },
        { drones: 3, strikes: 5, pod: false, boss: false, shields: 0 },
        { drones: 4, strikes: 5, pod: true, boss: true, shields: 2 },
      ],
      objectives: { finish: 'land', pilots: 3, precisionBelow: 5 },
      requires: ['convoy'], firstClear: 120000, dialogue: [],
    },
  ],
  finale: {
    minimumRuns: 3,
    fallback: [
      { seconds: 0.8, strafe: -0.8, lift: 0.2, boost: false, fire: true },
      { seconds: 0.6, strafe: 0, lift: 0.6, boost: true, fire: false },
      { seconds: 1.2, strafe: 0.7, lift: -0.2, boost: false, fire: true },
    ],
  },
} satisfies Game)
export const chapterOne = validateChapter(chapter)
if (!game.workshop.marks.some(m => m.number === chapterOne.unlock.mark && m.ability === chapterOne.unlock.ability))
  throw Error('Unknown suit unlock in ' + chapterOne.id)
export const title = game.title
export const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
