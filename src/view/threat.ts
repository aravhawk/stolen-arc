import { defense, type Threat } from '../sim/conflict'
import type { Flight } from '../sim/flight'
import type { Mission } from '../sim/mission'
import { amber, metal, mint, rule, white, type Instruments } from './instruments'

export function warning(
  hud: Instruments,
  s: Flight,
  m: Mission,
  alert: Threat,
  pad: boolean,
  cx: number,
  y: number,
  ram: boolean,
) {
  const { text, label, line, prompt } = hud
  const { time, kind } = alert
  const action = ram ? 'ram' : defense(s, m, alert)
  const color = action === 'covered' || action === 'evading' ? mint : amber
  text(kind.toUpperCase(), cx - 21, y, 15, color, 'right')
  line(cx - 5, y - 9, cx - 5, y + 9, metal, 1.2)
  if (action === 'ram') prompt(pad ? 'X' : 'C', 'Ram', cx + 56, y, color)
  else if (action === 'wait') {
    const delay = Math.ceil((time - s.run.suit.parry) * 10) / 10
    label((hud.touch ? 'Guard in ' : 'Shield in ') + delay.toFixed(1) + ' s', cx + 12, y, 16, white, 'left')
  } else if (action === 'shield')
    prompt(pad ? 'R3' : 'V', hud.touch ? 'Guard now' : 'Shield now', cx + (pad ? 80 : 74), y, color)
  else if (action === 'evade')
    prompt(pad ? 'LB / RB' : 'Q / E', hud.touch ? 'Swipe to evade' : 'Evade', cx + (pad ? 87 : 80), y, color)
  else
    label(
      action === 'covered' ? 'Shielded' : action === 'evading' ? 'Evading' : 'Break away',
      cx + 12,
      y,
      16,
      color,
      'left',
    )
  // Two closing marks reach the stops when a shield press can first
  // survive the intercept. Keep the pilot and gunsight unobstructed.
  const extent = kind === 'Collision' ? 1 : 1.55
  const scale = 80 / extent
  // Move the closing marks below the warning when the gauges flank
  // the prompt. Both still meet the inner stops at the same instant.
  const narrow = cx < 455
  if (narrow) y += 24
  for (const side of [-1, 1]) {
    const at = cx + side * (narrow ? 9 : 168),
      gap = side * scale * s.run.suit.parry
    line(at, y, at + 80 * side, y, rule, 1)
    const bar = at + side * scale * time
    line(at, y, bar, y, color, 2)
    if (!m.guard && !ram) line(at + gap, y - 5, at + gap, y + 5, white, 1.5)
    line(bar, y - 4, bar, y + 4, color, 2)
  }
}
