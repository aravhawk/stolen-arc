import { STEP } from '../sim/flight'
import type { Mission } from '../sim/mission'

// Input and the flight director both run at 120 Hz. A brief correction
// between two stick samples need not ask the player to dive and release.
// Steering, braking and hazard warnings never go through this filter.
export function postureAdvice() {
  let last = -1,
    diveSince = Infinity,
    coastUntil = -1
  return (tick: number, action: 'dive' | 'coast' | 'steer' | 'idle') => {
    if (tick < last || (tick - last) * STEP > 0.2 || action === 'steer') {
      diveSince = Infinity
      coastUntil = -1
    }
    last = tick
    if (action === 'steer') return action
    if (action === 'dive') {
      diveSince = Math.min(diveSince, tick)
      if ((tick - diveSince) * STEP >= 1 / 15) return action
    } else diveSince = Infinity
    // Advise release immediately. Bridge the short neutral samples of
    // a stick crossing its centre, but never hold over a steering cue.
    if (action === 'coast') coastUntil = tick + 0.1 / STEP
    return tick < coastUntil ? 'coast' : 'idle'
  }
}

// Keep the score live. Group closely spaced weapon hits in the detail
// line, updating it at most four times a second. Awards, damage and
// rescue notifications interrupt a burst immediately.
export function combatNotice() {
  let previous = -1,
    base = 0,
    changed = 0,
    lastHit = 0,
    last = -1
  let line = ''
  return (tick: number, { notice, noticeTime, score }: Pick<Mission, 'notice' | 'noticeTime' | 'score'>) => {
    const reset = tick < last || score < previous || (tick - last) * STEP > 0.5
    last = tick
    if (!noticeTime || !notice.includes(' / ')) {
      line = ''
      previous = score
      return noticeTime ? notice : ''
    }
    if (reset || !line || (score !== previous && (tick - lastHit) * STEP > 0.4)) {
      line = notice
      // A seek can land on an existing notice with no previous score.
      const amount = Number(notice.slice(notice.lastIndexOf('+') + 1))
      base = previous < 0 || reset ? score - amount : previous
      changed = lastHit = tick
    }
    if (score !== previous) lastHit = tick
    if (lastHit > changed && (tick - changed) * STEP >= 0.25) {
      line = 'Multiple hits  +' + (score - base)
      changed = tick
    }
    previous = score
    return line
  }
}
