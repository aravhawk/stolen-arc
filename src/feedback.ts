import { dot } from './sim/navigation'
import type { Sound } from './audio'
import type { Flight } from './sim/flight'
import type { FlightScene } from './view/scene'

// A live tick owns its sound queue. Replay can repeat a past visual
// impulse, but an earlier shot must never play on a later live tick.
export function liveFeedback(...args: Parameters<typeof feedback>) {
  feedback(...args)
  const mission = args[0].mission
  if (mission) mission.cues.length = 0
}

// Live and recorded flight share the same mechanical cues. Seeking
// reconstructs the visual impulse without scheduling sound in the past.
export function feedback(
  s: Flight,
  scene: Pick<FlightScene, 'hit' | 'bounce'>,
  sound?: Pick<Sound, 'combat' | 'latch' | 'speak'>,
) {
  for (const e of s.events) {
    if (e.kind === 'say') sound?.speak(e.line, e.delay)
    else {
      sound?.latch(e.kind === 'lock', e.id, s.parts[e.id].coupling?.duration)
      if (e.kind === 'bounce') scene.bounce(e.id)
    }
  }
  const m = s.mission
  if (!m) return
  for (const cue of m.cues) {
    let wave = cue === 'pressure' ? m.wreck?.arrival : undefined
    if (cue === 'strike' && m.strike)
      wave = {
        level: Math.min(1, 0.18 + m.strike.speed / 395),
        pan: dot(m.axes.right, m.strike.axis),
      }
    if (cue === 'collision' && m.airframeImpact)
      wave = {
        level: Math.min(1, 0.12 + m.airframeImpact.speed / 355),
        pan: -dot(m.axes.right, m.airframeImpact.normal),
      }
    if (cue === 'pulse') sound?.combat(cue, undefined, s.heat)
    else sound?.combat(cue, wave)
    if (wave) scene.hit(1.33 * wave.level)
    else if (cue === 'damage') scene.hit()
    else if (cue === 'ram') scene.hit(0.42)
    else if (cue === 'pulse') scene.hit(0.37)
    else if (cue === 'parry') scene.hit(0.52)
    else if (cue === 'redirect') scene.hit(0.83)
  }
}
