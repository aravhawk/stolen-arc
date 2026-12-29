import type { Vector4 } from 'three'
import { has, SAFE, type Flight } from '../sim/flight'
import { dropCue, ignition } from '../sim/guidance'
import { speed } from '../sim/navigation'
import { burnScale, captureScale, opening, sweep } from './closure'
import { tapeValues } from './scales'

// Mirror the working director inside the laminate. Use the phase of
// each five-tick group and the unit vector of one closing jaw. Negative
// cosine is outside the sweep and blanks an unpowered or hidden lens.
export function combiner(out: Vector4, s: Flight, stand: boolean, visible: boolean) {
  if (!stand && (!visible || !has(s, 4))) return out.set(0, 0, 0, -1)
  if (stand) return out.set(0, 0, Math.sin(sweep / 2), Math.cos(sweep / 2))
  const { altitude, velocity, metres, rate } = tapeValues(s, speed(s))
  const m = s.mission
  let gap = 0
  if (m?.phase === 'combat') gap = sweep * (1 - m.locks.length / s.run.suit.capacity)
  else if (m?.phase === 'deck') {
    if (!s.thrust || velocity > SAFE || m.flare === undefined) gap = opening(ignition(s).available, burnScale)
  } else if (!m) {
    const { focus, braking } = dropCue(s)
    if (focus) gap = opening(focus.gap, captureScale)
    else if (braking) gap = opening(ignition(s).available, burnScale)
  }
  return out.set((altitude / metres) % 5, (velocity / rate) % 5, Math.sin(gap), Math.cos(gap))
}
