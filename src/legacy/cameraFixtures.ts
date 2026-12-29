// Historical cinematography checks exercise assisted tapes at their original
// tick numbers. Only tests import these fixtures. Live flight uses flightCamera.
import { approachHistory } from '../view/intercept'
import { launch, neutral, releaseZ, type Flight } from './flight'
import { missionTick, sortie } from './mission'
import { command, solution } from './guidance'

export function recordedIntercept(end: number, route?: URLSearchParams) {
  const formation = Number(route?.get('formation') ?? 0)
  const s = launch(4000, { formation }, releaseZ)
  const history: Flight[] = []
  let input = neutral
  while (s.status === 'fall' && s.ticks < end) {
    if (s.ticks % 24 === 0) {
      const cue = solution(s)
      input = cue ? { ...neutral, ...command(s, cue) } : neutral
    }
    missionTick(s, input)
    s.events.length = 0
    const age = end - s.ticks
    if (age > 0 && age <= approachHistory && age % 2 === 0) history.push(structuredClone(s))
  }
  return { s, history }
}

export function recordedIngress() {
  const s = launch(4000)
  const m = sortie(s, true)
  m.targets = []
  m.pod = undefined
  m.phase = 'return'
  m.rescued = 2
  m.score = 23640
  m.approach = { x: 5, h: 214, z: -19 }
  Object.assign(s, { ticks: 4900, x: 174, z: -664, h: 3578 })
  for (let i = 0; i < 189; i++) missionTick(s, neutral)
  return s
}
