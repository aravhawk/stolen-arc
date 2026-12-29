import { fitted, launch, STEP, type Flight } from './sim/flight'
import { firstFlight } from './sim/jump'
import { landingDrill, sortie } from './sim/mission'
import type { readGhost } from './ghostLink'

export function ghostRace(shared: Awaited<ReturnType<typeof readGhost>>) {
  const { flight, recorder, levels, samples } = shared
  const clear = flight.status === 'save' && flight.mission?.phase === 'deck'
  const score = flight.mission?.score ?? fitted(flight) * 100
  const original = recorder.log!.start
  const legacy = recorder.version === 1
  // Never clone a guided launch into the live game. Use its recipe only.
  let start = original
  if (legacy) {
    start = original.run.firstJump ? firstFlight() : launch(original.drop, original.run, original.z)
    if (original.mission?.drill) landingDrill(start)
    else if (original.mission?.quick) sortie(start, true)
  }
  return {
    start,
    legacy,
    source: recorder,
    levels,
    hidden: false,
    reference: {
      legacy,
      score,
      samples,
      clear,
      flare: clear ? flight.mission?.flare : undefined,
      saved: flight.status === 'save',
      ticks: flight.ticks,
    },
  }
}

export type GhostRace = ReturnType<typeof ghostRace>

// Completing a flight always beats an impact. Compare points next, then
// time to safety. In survival a longer flight wins a points tie.
export function againstGhost(target: GhostRace['reference'], s: Flight, score: number, flare?: number) {
  if (target.legacy) return {
    verdict: 'Legacy ghost', points: '', time: '', detail: 'Recorded with the former flight assists. Scores stay separate.',
  }
  const saved = s.status === 'save'
  const clear = saved && s.mission?.phase === 'deck'
  const delta = score - target.score
  const ticks = s.ticks - target.ticks
  const bothMissed = s.mission?.drill && !clear && !target.clear
  const result =
    Number(clear) - Number(target.clear) ||
    Number(saved) - Number(target.saved) ||
    delta ||
    (saved ? -ticks : ticks)
  const verdict = bothMissed ? 'No landing' : result > 0 ? 'You win' : result < 0 ? 'Ghost wins' : 'Draw'
  const points = (delta > 0 ? '+' : '') + delta.toLocaleString('en-US') + ' pts'
  // Subtract the values shown on the clocks. A 120 Hz photo finish
  // can still differ by one simulation step within a single hundredth.
  const difference = Math.abs(Math.round(s.ticks * STEP * 100) - Math.round(target.ticks * STEP * 100))
  const time =
    ticks === 0
      ? 'Same time'
      : (difference ? (difference / 100).toFixed(2) + ' s ' : '8 ms ') +
        (saved && target.saved ? (ticks > 0 ? 'slower' : 'faster') : ticks > 0 ? 'longer' : 'shorter')
  let detail = ''
  if (target.flare !== undefined && flare === undefined)
    detail = 'Ghost landed with a ' + target.flare.toFixed(2) + ' m flare'
  else if (target.flare === undefined && flare !== undefined) detail = 'You landed. Ghost missed.'
  else if (target.flare !== undefined && flare !== undefined) {
    const gap = Number(flare.toFixed(2)) - Number(target.flare.toFixed(2))
    if (gap) detail = Math.abs(gap).toFixed(2) + ' m ' + (gap > 0 ? 'higher' : 'lower') + ' than ghost'
  }
  return { verdict, points, time, detail }
}
