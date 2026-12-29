// A single sequence drives lesson progress, checkpoints, controls and the
// pause guide. Activities between flights have no countdown.
export const syllabus = [
  { name: 'First fall', steps: ['steer', 'dive', 'slow', 'catch', 'boost'] },
  { name: 'First landing', steps: ['align', 'drift', 'burn'] },
  { name: 'Workshop', steps: ['testBoot', 'removePin', 'fitPin', 'testPair', 'inspect'] },
  { name: 'Practice range', steps: ['aim', 'fire', 'lead'] },
  { name: 'Pier 6', steps: ['thrust', 'open', 'reverse', 'cross'] },
  { name: 'Drone 31', steps: ['evade', 'shoot', 'net', 'motor'] },
  { name: 'Rescue', steps: ['hook', 'slide', 'clip', 'clear'] },
  { name: 'Bridge', steps: ['bridge'] },
  { name: 'Flight home', steps: ['turn', 'return', 'land'] },
  { name: 'Workshop', steps: ['takeJoint', 'fitJoint', 'clamp', 'testDrive'] },
  { name: 'Mark II', steps: ['approachPost', 'sideBoost'] },
] as const
export const breaks = {
  burn: { title: 'First landing complete', next: '', action: 'Open workshop' },
  lead: { title: 'Pilot located', next: '', action: 'Fly to Pier 6' },
  land: { title: 'Back on deck', next: '', action: 'Open workshop' },
  testDrive: { title: 'Mark II', next: 'Pin intact', action: 'Test the side boost' },
} as const
export type Skill = (typeof syllabus)[number]['steps'][number]
export const skills: Skill[] = syllabus.flatMap(section => [...section.steps])
export const confirmation: Partial<Record<Skill, string>> = {
  steer: 'On course', dive: 'Diving', slow: 'Descent slowed', catch: 'Suit assembled',
  boost: 'Through the clouds', align: 'Over the pad', drift: 'Drift under control',
  burn: 'Landed', aim: 'On target', fire: 'Plate hit', lead: 'Moving plate hit',
  reverse: 'Slowed down', cross: 'Wake clear', shoot: 'Guns disabled', motor: 'Joint recovered',
  hook: 'Hook in hand', slide: 'In reach of the seat', clip: 'Hook secured', clear: 'Pilot safe',
  turn: 'Facing the ship', return: 'Over the landing pad', land: 'Landed', sideBoost: 'Post cleared',
}
export const benchTasks = {
  testBoot: 'Test the left boot',
  removePin: 'Remove the bent pin',
  fitPin: 'Fit the thicker pin',
  testPair: 'Test both heels',
  inspect: 'Inspect drone 31',
  takeJoint: 'Take the steering joint',
  fitJoint: 'Fit it between the boots',
  clamp: 'Hold the left boot still',
  testDrive: 'Turn the right boot',
} as const satisfies Partial<Record<Skill, string>>
export function onBench(skill?: Skill): skill is keyof typeof benchTasks {
  return !!skill && Object.hasOwn(benchTasks, skill)
}
// Approved Beacon cues. A hint replaces the first call after a miss or
// four seconds without progress. Device-specific bindings stay separate.
export const cues: Partial<Record<Skill, [string, string]>> = {
  steer: ['Steer toward the chest plate.', 'Ease off before the paths cross.'],
  dive: ['Dive after it.', 'Hold the dive till the gap shrinks.'],
  slow: ['Slow down.', 'Spread out till the needle’s in the band.'],
  catch: ['Steer into the socket. It’ll latch.', 'Keep steering. The latch closes by itself.'],
  boost: ['Hold boost through the clouds.', 'Hold boost past the cloud edge.'],
  align: ['Put the dot in the circle.', 'Steer the dot toward the middle.'],
  drift: ['Steer against the drift.', 'Shorten the arrow.'],
  burn: ['Burn now.', 'Wait for “Burn now.”'],
  testBoot: ['Test the left boot.', 'Use the highlighted part.'],
  aim: ['Aim at the plate.', 'Move the cross onto it.'],
  fire: ['Fire.', 'Shoot while the ring’s full.'],
  lead: ['Shoot into the white ring.', 'Aim at the ring, then fire.'],
  thrust: ['Hold thrust to the buoy.', 'Keep thrusting toward the buoy.'],
  reverse: ['Reverse thrust.', 'Hold reverse till the speed drops.'],
  cross: ['Slide across the wake.', 'Move sideways with the fins.'],
  evade: ['Slide out of the stripes.', 'Get outside the stripes.'],
  shoot: ['Shoot both gun mounts.', 'Aim for the open squares.'],
  net: ['Thrust to push it over the net.', 'Line it up between you and the net.'],
  motor: ['Shoot the lower red motor.', 'Aim below the joint.'],
  hook: ['Fly to the hook.', 'Use short bursts of thrust.'],
  slide: ['Slide toward the seat.', 'Move sideways with the seat.'],
  clip: ['Guide the hook through the loop.', 'Keep the yellow tips together.'],
  clear: ['Slide away from the cable.', 'Move toward open water.'],
  turn: ['Turn toward the H.', 'Follow the arrow to the ship.'],
  return: ['Fly back along the channel.', 'Thrust toward the deck lights.'],
  approachPost: ['Boost toward the post.', 'Keep the six in sight.'],
  sideBoost: ['Slide past the post. Stay on the six.', 'Keep boosting. Slide sideways.'],
}
export function sectionFor(skill: Skill) {
  const section = syllabus.find(group => (group.steps as readonly Skill[]).includes(skill))!
  const index = (section.steps as readonly Skill[]).indexOf(skill)
  return section.name + '   ' + (index + 1) + ' / ' + section.steps.length
}
