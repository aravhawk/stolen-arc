import type { Device } from '../coach'
import { benchTasks, onBench } from '../content/training'
import {
  captions,
  documentText,
  flightCard,
  recovered,
  opening,
  resolveNames,
  type LineId,
} from '../content/chapter'
import { captionAt, currentLine } from '../sim/chapter'
import type { Flight } from '../sim/flight'
import { atRange } from '../sim/training'

// A reading clock runs only while the player is watching. Physics, the
// race clock and the input recording stay still. Mute never hides a line.
export function chapterUI() {
  const el = (id: string) => document.getElementById(id)!
  const layer = el('chapter-overlay')
  const caption = el('story-caption')
  const skip = el('skip-opening')
  const focus = el('focus-part')
  const pick = el('pick-part')
  const practice = el('range-toggle')
  const dossier = el('bench-file')
  const route = el('chapter-route')
  const file = dossier.lastElementChild as HTMLElement
  const tab = el('document-tab')
  const card = el('flight-card')
  card.firstElementChild!.textContent = resolveNames(flightCard.inventor)
  card.lastElementChild!.textContent = flightCard.test
  el('card-copy').textContent = resolveNames(flightCard.inventor) + '\n' + flightCard.test
  file.children[0].textContent = resolveNames(documentText.title)
  file.children[1].textContent = documentText.sale
  file.children[2].textContent = documentText.stamp
  function fileOpen(value: boolean) {
    file.hidden = !value
    tab.setAttribute('aria-expanded', String(value))
  }
  tab.onclick = () => fileOpen(!!file.hidden)
  let openingTime: number | undefined
  let paused = 0
  let previous: LineId | undefined
  let edge = false
  let skipLessons = false
  let retryStart: number | undefined
  const shown = new Set<LineId>()
  function line(id?: LineId) {
    if (id === previous) return
    previous = id
    caption.hidden = true
    if (!id || (shown.has(id) && id !== 'choice')) return
    shown.add(id)
    const [role, text] = captions[id]
    const speaker = resolveNames(role) + (id === 'lights' ? ' · Co-founder' : '')
    caption.firstElementChild!.textContent = speaker
    caption.lastElementChild!.textContent = resolveNames(text)
    caption.hidden = false
  }
  const dismiss = () => {
    openingTime = undefined
    skip.hidden = true
    line()
  }
  skip.onclick = dismiss
  pick.onclick =
    focus.onclick =
    practice.onclick =
      () => {
        edge = true
      }
  function hide(button: HTMLElement, hidden: boolean) {
    if (button.hidden !== hidden) button.hidden = hidden
  }
  return {
    get watching() {
      return openingTime !== undefined
    },
    get elapsed() {
      return openingTime
    },
    get paused() {
      return paused
    },
    get lessons() {
      return !skipLessons
    },
    get retry() {
      return retryStart !== undefined
    },
    reset(checkpoint?: Flight) {
      dismiss()
      paused = 0
      edge = false
      layer.hidden = true
      retryStart = checkpoint?.lesson?.start
      if (!checkpoint) {
        shown.clear()
        skipLessons = false
        fileOpen(false)
      }
    },
    play(skipCoaching: boolean) {
      skipLessons = skipCoaching
      openingTime = 0
      skip.hidden = layer.hidden = false
      line(opening[0])
    },
    dismiss,
    coaching(value: boolean) {
      skipLessons = !value
    },
    practice() {
      if (!practice.hidden && !layer.hidden) edge = true
    },
    read(s: Flight) {
      const requested = edge
      edge = false
      if (requested) return true
      if (!skipLessons || s.chapter?.used || s.chapter?.resumedPractice) return false
      const skill = s.lesson?.skill
      return skill === 'steer' || skill === 'dive' || skill === 'slow' || atRange(s)
    },
    advance(s: Flight, dt: number) {
      if (s.lesson?.start !== retryStart || (s.chapter?.lastCatch ?? -1) > (retryStart ?? Infinity))
        retryStart = undefined
      if (openingTime !== undefined) {
        openingTime += dt
        if (!captionAt(opening, openingTime)) dismiss()
      }
      paused = s.lesson?.pause ? paused + dt : 0
    },
    draw(s: Flight, device: Device, point?: { x: number; y: number }) {
      const c = s.chapter
      hide(layer, !c)
      if (!c) return
      const l = s.lesson!
      const watching = openingTime !== undefined
      const skill = l.skill
      const task = onBench(skill) && !l.pause ? benchTasks[skill] : undefined
      const range = atRange(s)
      const resume = skill === 'cross' && !!c.skippedPractice
      line(watching ? captionAt(opening, openingTime!) : currentLine(s, paused))
      if (layer.dataset.mode !== skill) layer.dataset.mode = skill
      if (layer.dataset.input !== device) layer.dataset.input = device
      layer.classList.toggle('rest', !!l.pause)
      layer.classList.toggle('film', watching)
      hide(focus, !task)
      hide(pick, !task || !point)
      if (point && task) {
        const pos =
          'translate(' + Math.round(point.x) + 'px,' + Math.round(point.y) + 'px) translate(-50%,-50%)'
        if (pick.style.transform !== pos) pick.style.transform = pos
        if (pick.ariaLabel !== task) pick.ariaLabel = task
      }
      if (task && focus.firstElementChild!.textContent !== task) focus.firstElementChild!.textContent = task
      hide(practice, !!l.pause || (!range && !resume))
      const label =
        (resume ? 'Resume practice' : 'Skip practice') +
        (device === 'keys' ? ' · P' : device === 'pad' ? ' · Y / △' : '')
      if (!practice.hidden && practice.textContent !== label) practice.textContent = label
      hide(dossier, !(range && !c.resumedPractice && !l.pause))
      hide(route, !c.choice || !task || skill === 'takeJoint')
      if (!route.hidden && c.choice && route.textContent !== recovered[c.choice])
        route.textContent = recovered[c.choice]
    },
  }
}
