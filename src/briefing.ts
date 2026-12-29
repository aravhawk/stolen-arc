import type { Device } from './coach'
import { plan, reticle } from './view/coach'
import { amber, instruments, metal, mint, white, type Instruments } from './view/instruments'

type Row = [keyboard: string, touch: string, gamepad: string, action: string]
type Page = { brief: string; rows: Row[] }
type Phase = 'fall' | 'flight' | 'rescue' | 'deck'
const guides: Record<Phase, Page> = {
  fall: {
    brief: 'Steer toward the gold dot. Keep it inside the ring as you reach each part. If you pass one, slow down and try again.',
    rows: [
      ['Arrows or drag', 'Drag left stick', 'Left stick', 'Line up with a part'],
      ['W or middle click', 'Dive', 'RT', 'Dive to catch up'],
      ['S or right click', 'Flare', 'LT', 'Slow your fall'],
      ['Q or E', 'Left or right jet', 'LB or RB', 'Fire a gauntlet jet'],
      ['Space', 'Burn', 'A', 'Brake with the boots'],
    ],
  },
  flight: {
    brief: 'Aim at the diamond ahead of a moving drone. Fire when the sight turns green. On a large ship, destroy both engines first.',
    rows: [
      ['Mouse or arrows', 'Drag right side', 'Right stick', 'Aim'],
      ['Left click or K', 'Hold and drag Pulse', 'RT', 'Fire pulses'],
      ['W A S D', 'Drag left stick', 'Left stick', 'Move'],
      ['Space or Ctrl', '', 'A or B', 'Climb or descend'],
      ['Shift', 'Boost', 'L3', 'Boost forward'],
      ['Q or E', 'Swipe left stick', 'LB or RB', 'Dodge sideways'],
      ['Right click or P', 'Lock', 'LT', 'Hold to lock, release to fire'],
      ['F or C', 'Beam or Ram', 'Y or X', 'Charge a beam or ram'],
      ['V', 'Shield', 'R3', 'Reflect an incoming shot'],
      ['J or L', '', 'D-pad ← or →', 'Roll'],
    ],
  },
  rescue: {
    brief: 'After combat, fly to the pilot and match their height. At home, center the dot above the pad and descend slowly through 225 m.',
    rows: [
      ['W A S D or drag', 'Drag left stick', 'Left stick', 'Steer toward the dot'],
      ['Space or middle click', 'Up', 'A', 'Climb'],
      ['X or right click', 'Down', 'B', 'Descend'],
      ['Shift + direction', 'Boost + direction', 'L3 + direction', 'Cover ground faster'],
      ['17 m/s', '17 m/s', '17 m/s', 'Maximum speed past a pilot'],
      ['R', 'Retry', 'Back', 'Retry from the last checkpoint'],
    ],
  },
  deck: {
    brief: 'Center the dot. Start braking on amber. Release the burn control if you start too early.',
    rows: [
      ['W A S D or drag', 'Drag left stick', 'Left stick', 'Stay over the pad'],
      ['Space or right click', 'Burn', 'A', 'Slow down for touchdown'],
      ['6 m/s', '6 m/s', '6 m/s', 'Maximum descent and drift'],
      ['R', 'Retry', 'Back', 'Retry the landing'],
    ],
  },
}

const chapterGuides: Record<Phase, Page> = {
  fall: {
    brief: 'Keep the dot inside the circle. Dive if the part is below you. If it passes you, slow down to let it catch up.',
    rows: [
      ['A D ↑ ↓ or left drag', 'Drag', 'Left stick', 'Steer'],
      ['W or middle button', 'Dive', 'RT', 'Dive'],
      ['S or right button', 'Flare', 'LT', 'Slow down'],
      ['Hold Shift', 'Hold Boost', 'Hold L3', 'Boost after the last catch'],
    ],
  },
  flight: {
    brief: 'Aim at the ring ahead of a moving target. Slide outside the red stripes, then shoot the open gun mounts.',
    rows: [
      ['Enter or left click', 'Tap the part', 'A / ×', 'Use the highlighted part'],
      ['Arrows or mouse', 'Drag on the right', 'Right stick', 'Aim or turn'],
      ['K or left button', 'Hold and drag Pulse', 'RT', 'Fire'],
      ['W or S', 'Thrust or Reverse', 'Left stick ↑ ↓', 'Fly forward or reverse'],
      ['A or D', 'Drag on the left', 'Left stick ← →', 'Slide sideways'],
      ['Space or Ctrl', 'Drag up or down on the left', 'A or B', 'Climb or descend'],
      ['Hold Shift', 'Hold and drag Boost', 'Hold L3', 'Boost and steer'],
      ['P', 'Skip practice', 'Y / △', 'Skip or resume practice'],
    ],
  },
  rescue: {
    brief: 'Reach the hook. Slide to the seat and match the yellow tips at 2 m/s or less. Once the clip shuts, slide clear.',
    rows: [
      ['W or S', 'Thrust or Reverse', 'Left stick ↑ ↓', 'Approach or back away'],
      ['A or D', 'Drag on the left', 'Left stick ← →', 'Slide sideways'],
      ['Space or Ctrl', 'Drag up or down on the left', 'A or B', 'Climb or descend'],
      ['Arrows or mouse', 'Drag on the right', 'Right stick', 'Turn toward the H'],
      ['S', 'Reverse', 'Left stick ↓', 'Slow down over the ship'],
      ['R', 'Curved arrow', 'Back / View', 'Retry this step'],
    ],
  },
  deck: {
    brief: 'Steer the dot into the circle. Steer against the arrow to slow your drift. Start braking on amber.',
    rows: [
      ['A D ↑ ↓ or left drag', 'Drag', 'Left stick', 'Stay over the pad'],
      ['Space or right button', 'Burn', 'A / ×', 'Brake'],
      ['6 m/s', '6 m/s', '6 m/s', 'Maximum descent and drift'],
      ['R', 'Curved arrow', 'Back / View', 'Retry landing'],
    ],
  },
}

export function guideFor(phase: Phase, device: Device, chapter = false) {
  const column = device === 'touch' ? 1 : device === 'pad' ? 2 : 0
  const page = chapter ? chapterGuides[phase] : guides[phase]
  const rows = page.rows.filter(row => row[column]).map(row => [row[column], row[3]])
  if (!chapter && device === 'touch' && phase === 'flight') rows[2][1] = 'Strafe, climb or descend'
  return { rows, brief: page.brief }
}

function example(hud: Instruments, phase: Phase) {
  const { c, line, text, arc } = hud
  c.setTransform(2.5, 0, 0, 2.5, 0, 0)
  c.clearRect(0, 0, 400, 240)
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  if (phase === 'flight') {
    reticle(hud, 110, 127, 1.6, false)
    text('SIGHT', 110, 74, 14, white)
    c.save()
    c.translate(273, 116)
    c.rotate(Math.PI / 4)
    c.strokeStyle = amber
    c.lineWidth = 3
    c.strokeRect(-9, -9, 18, 18)
    c.restore()
    text('AIM HERE', 273, 74, 14, amber)
    c.setLineDash([6, 6])
    line(146, 126, 249, 117, metal, 2)
    c.setLineDash([])
    return
  }
  const deck = phase === 'deck'
  plan(hud, 200, 124, 1.3, { x: deck ? 0.24 : 2.4, z: deck ? 0.6 : 2.4, reach: 1 })
  line(168, 124, 114, 124, metal, 1.5)
  text('RING', 104, 124, 14, white, 'right')
  if (deck) {
    arc(206, 105, 12, mint, 1.5)
    line(224, 94, 279, 64, metal)
    text('ALIGNED', 290, 62, 14, mint, 'left')
  } else {
    line(258, 68, 286, 43, metal)
    text(phase === 'fall' ? 'PART' : 'PILOT', 298, 43, 14, amber, 'left')
  }
}

export function briefing(device: () => Device, chapter: () => boolean) {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-guide]')
  const detail = document.getElementById('guide')!
  const canvas = document.getElementById('guide-display') as HTMLCanvasElement
  const hud = instruments(canvas, () => ({ x: 0, y: 0, behind: false }))
  function show(phase: Phase) {
    const input = device()
    const { rows, brief } = guideFor(phase, input, chapter())
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.guide === phase))
    document.getElementById('guide-tip')!.textContent = brief
    detail.replaceChildren(...rows.flatMap(([label, action]) => {
      const dt = document.createElement('dt'), dd = document.createElement('dd')
      dt.textContent = label
      dd.textContent = action
      return [dt, dd]
    }))
    document.getElementById('shortcuts')!.textContent = input === 'touch'
      ? 'Use both thumbs to steer and fire together.'
      : input === 'pad' ? 'D-pad moves · A selects · LB or RB changes page · B closes'
        : 'Esc to close · M to mute · H for controls'
    example(hud, phase)
  }
  for (const b of buttons) b.onclick = () => show(b.dataset.guide as Phase)
  return show
}
