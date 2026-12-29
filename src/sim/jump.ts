import { chapter } from '../content/chapter'
import { say } from './chapter'
import { launch } from './flight'

export const initialFormation = 2
export const jumpHeight = chapter.jump.altitude
export function firstFlight() {
  const s = launch(jumpHeight, { firstJump: true, formation: initialFormation }, -66)
  s.chapter = {}
  say(s, 'guidance', 'release')
  return s
}
