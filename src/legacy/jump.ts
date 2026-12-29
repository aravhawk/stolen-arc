// Replay-only v1 physics at 462b30c. Never used to advance a live player.
import { clamp, launch, releaseStation, type Flight } from './flight'
import { command, dropCue } from './guidance'
import type { Controls } from './mission'

export const initialFormation = 2
export function firstFlight() {
  return launch(4000, { firstJump: true, formation: initialFormation }, releaseStation(0))
}

// Aim for a clean intercept at reduced trim. Following a cue by hand
// increases steering authority, and only a pilot can initiate a dive or burn.
// All inputs still pass through drag, thrust, torque and the capture probe.
export function guidedInput(s: Flight, input: Controls): Controls {
  const { focus } = dropCue(s)
  if (!focus) return input
  const cue = command(s, focus)
  // A 120 Hz servo alternates axes as it trims. Offer one human-sized
  // bank and one dive per approach, without asking for each correction.
  // Bound the bank by predicted drift, including the pilot's follow-through.
  const guide = (s.legacyInput ??= { id: -1, x: 0, dive: false, pilotX: 0, pilotDive: 0 })
  if (guide.id !== focus.part.id) {
    guide.id = focus.part.id
    guide.x = Math.abs(focus.x) > 10 ? Math.sign(focus.x) : 0
  }
  if (focus.r.y < 14 || guide.x * focus.x <= 9) guide.x = 0
  guide.dive = !guide.x && focus.r.y > 31 && !focus.slow
  guide.pilotX = input.x
  guide.pilotDive = input.pose
  // Ramp from assisted deflection to direct control as the capture cone
  // widens up-course. Inside ten metres, the jaws need a steady target.
  const room = clamp((focus.r.y - 10) / 12, 0, 1)
  const axis = (held: number, requested: number, error: number) => {
    if (!held) return 0.56 * requested
    const limit = held * error < 0 ? clamp(1 - Math.abs(error) / 6, 0, 1) : 1
    return room * limit * held + (1 - room * limit) * 0.56 * requested
  }
  return {
    ...input,
    x: axis(input.x, cue.x, focus.x),
    z: axis(input.z, cue.z, focus.z),
    pose: cue.pose > 0 ? Math.max(0, input.pose) : cue.pose,
  }
}
