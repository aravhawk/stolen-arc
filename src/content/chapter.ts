// Chapter one, approved caption script v3. Names are substituted at the
// last possible moment, including on the jet, the record and the bench.
import type { Role } from './schema.ts'

export const cast: Record<Role, string> = {
  '[INVENTOR]': 'Ivo Rennox',
  '[COMPANY]': 'Rennox Aerospace',
  '[AI]': 'Beacon',
  '[COFOUNDER]': 'Ben Talford',
}
export const resolveNames = (line: string) =>
  line.replace(/\[(?:INVENTOR|COMPANY|AI|COFOUNDER)\]/g, (key) => cast[key as Role])

type Speaker = Role | 'Pilot' | 'Boat crew' | ''
type Line = [speaker: Speaker, text: string, seconds: number]
export const captions = {
  lights: ['[COFOUNDER]', 'Just the lights when you land?', 1.8],
  ship: ['[INVENTOR]', 'Hook up the whole ship.', 1.7],
  generators: ['[INVENTOR]', 'When I plug in, cut the generators.', 2.5],
  eject: ['Pilot', 'Ejecting!', 1],
  guidance: ['', 'Missile guidance by [INVENTOR]', 2.1],
  release: ['[INVENTOR]', 'Beacon, release the suit.', 2.2],
  arc: ['', 'Suit powered by the arc', 2.4],
  early: ['[AI]', 'Plate’s drawing power.', 2.2],
  limit: ['[AI]', 'Right pin’s past its limit.', 2.3],
  load: ['[INVENTOR]', 'It’ll hold. I tested it at twice the load.', 3.4],
  boot: ['[AI]', 'You tested one boot.', 2.1],
  jam: ['', 'Boot steering jammed · Fins and brakes working', 3.4],
  lift: ['[INVENTOR]', 'Hold twelve knots, Ben. I’ll meet you at the bow.', 3.5],
  fans: ['[COFOUNDER]', 'Fans are off. You’ve got the whole deck.', 3.2],
  chute: ['[COFOUNDER]', 'I can see her chute. I’m sending a boat.', 3.3],
  twist: ['[INVENTOR]', 'I missed the twist.', 2.1],
  drawer: ['[COFOUNDER]', 'Bottom drawer. I kept the thick ones.', 3],
  heels: ['[INVENTOR]', 'That’ll hold. I want the heels to turn separately.', 3.6],
  photo: ['[COFOUNDER]', 'One picture got through. The recorder caught their launch.', 3.8],
  missile: ['', 'Drone 31 shot down your jet with your own missile.', 3.5],
  crane: ['Pilot', 'My chute’s caught on a crane. I’m still strapped in.', 3.7],
  winch: ['[COFOUNDER]', 'The boat’s under her. I’ll run the winch.', 3.2],
  doors: ['[INVENTOR]', 'Open the sea doors. I’m going under the storm.', 3.4],
  boat: ['[COFOUNDER]', 'Thirty-one’s firing on the boat. The crew’s under cover.', 3.8],
  seen: ['[AI]', 'It’s seen you.', 1.7],
  net: ['[COFOUNDER]', 'Net’s open.', 1.7],
  caught: ['Boat crew', 'Got it. Joint’s in one piece.', 2.5],
  hook: ['[COFOUNDER]', 'I’ve got the winch. Take her the hook.', 3.1],
  clear: ['[COFOUNDER]', 'I’ve got her. Lowering her to the boat.', 3.1],
  choice: ['[AI]', 'You can save only one: the recording or the radar.', 4],
  recording: ['', 'Recording saved · Radar lost', 4],
  radar: ['', 'Radar saved · Recording lost', 4],
  channel: ['[COFOUNDER]', 'Follow the channel back. I’ll leave the deck lit.', 3.4],
  return: ['[INVENTOR]', 'Ben, set both drives to full thrust for the test.', 3.8],
  intact: ['', 'Pin intact', 2],
} satisfies Record<string, Line>
export type LineId = keyof typeof captions
export const opening = ['lights', 'ship', 'generators', 'eject'] as const
export const recovered = {
  recording: 'Recording recovered · Launch site identified',
  radar: 'Radar saved · Recording lost',
}
export const flightCard = {
  inventor: '[INVENTOR] · Founder and CEO of [COMPANY]',
  test: 'Today’s test aboard the ship · The arc, a power core he built and wears in his chest',
}
export const documentText = {
  title: '[COMPANY] test drones 31–33',
  sale: 'Stolen Monday · Sold Tuesday · Collected at Pier 6',
  stamp: 'Sale approved inside Hangar 2',
  wall: 'Hangar 2 · Staff only',
}
export const chapter = {
  id: 'pier-six',
  number: 1,
  jump: { altitude: 9000, lanes: [3, 5, 6, 0, 1, 2, 4] },
  range: { stationary: [19, 6, 132], moving: [-18, 11, 168], travel: 45, frequency: 0.48 },
  channel: { endOfShip: 252, cruise: 142, length: 2414, height: 42 },
  fight: { bars: 2, mounts: 2, warning: 1.5, opening: 3, touchScale: 1.3 },
  choice: { seconds: 15, options: ['recording', 'radar'] },
  unlock: { mark: 'II', ability: 'strafe' },
  objectives: ['assemble', 'land', 'repair', 'recover-joint', 'rescue', 'choose', 'return', 'test-boost'],
} as const

export type Chapter = typeof chapter
export function validateChapter(data: Chapter, people = cast, lines = captions) {
  function check(valid: unknown, path: string) {
    if (!valid) throw Error('Invalid chapter data at ' + path)
  }
  check(!!data?.id && Number.isInteger(data.number) && data.number > 0, 'id')
  check(data.jump.altitude >= 1000 && [...data.jump.lanes].sort().join() === '0,1,2,3,4,5,6', 'jump')
  for (const plate of [data.range.stationary, data.range.moving])
    check(plate.length === 3 && plate.every(Number.isFinite) && plate[2] > 0, 'range')
  check([data.range.travel, data.range.frequency].every(n => Number.isFinite(n) && n > 0), 'range')
  const open = data.channel.length / data.channel.cruise
  check(open >= 15 && open <= 20 && data.channel.height > 0, 'channel')
  const fight = data.fight
  check(
    fight.bars === 2 &&
      fight.mounts === 2 &&
      fight.warning >= 1.5 &&
      fight.opening >= 3 &&
      fight.touchScale >= 1,
    'fight',
  )
  check(data.choice.seconds > 0 && data.choice.options.join() === 'recording,radar', 'choice')
  check(data.objectives.length > 0 && new Set(data.objectives).size === data.objectives.length, 'objectives')
  for (const role of Object.keys(cast) as Role[])
    check(people?.[role]?.trim() && !/[<>]/.test(people[role]), 'cast.' + role)
  for (const id of Object.keys(captions) as LineId[]) {
    const line = lines?.[id]
    check(
      line &&
        (['', 'Pilot', 'Boat crew'].includes(line[0]) || Object.hasOwn(people, line[0])) &&
        line[1]?.trim() &&
        !/[<>]/.test(line[1]) &&
        Number.isFinite(line[2]) &&
        line[2] > 0,
      'captions.' + id,
    )
  }
  check(lines.choice[2] >= 4 && opening.reduce((sum, id) => sum + lines[id][2], 0) === 7, 'timing')
  return data
}
