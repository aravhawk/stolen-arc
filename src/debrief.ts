import { slug } from './content/game'
import type { RecordBook } from './progress'
import {
  exportCard,
  instrumentsFor,
  paintCard,
  saveBlob,
  saveImage,
  standing,
  stopwatch,
  summary,
  type Card,
} from './share'

const el = (id: string) => document.getElementById(id)!
const points = (n: number) => n.toLocaleString('en-US')
type ExportGhost = () => Promise<string | Blob>
export function bestText(b?: RecordBook) {
  if (!b) return ''
  return [
    b.score ? 'Best ' + points(b.score) + ' pts' : '',
    b.assembly !== undefined ? 'Suit-up ' + b.assembly.toFixed(2) + ' s' : '',
    b.flare !== undefined
      ? 'Flare ' + b.flare.toFixed(2) + ' m'
      : b.hover !== undefined
        ? 'Hover ' + b.hover.toFixed(2) + ' m'
        : '',
  ]
    .filter(Boolean)
    // A narrow record can wrap between results, never between a value and its unit.
    .map((field) => field.replaceAll(' ', '\u00a0'))
    .join('\u2003')
}
export function debrief() {
  const card = el('card') as HTMLCanvasElement
  const summaryText = el('summary') as HTMLTextAreaElement
  const download = el('download') as HTMLButtonElement
  let pending = false
  let data: Card
  const bar = document.querySelector<HTMLElement>('#result .record-bar')!
  const sheet = document.querySelector<HTMLElement>('#result .record-sheet')!
  // Measure on entry and when wrapping, the verdict or the viewport
  // changes. Keep layout reads out of the animated report loop.
  let area: Card['portrait']
  const invalidate = () => (area = undefined)
  const resize = new ResizeObserver(invalidate)
  resize.observe(bar)
  resize.observe(sheet)
  window.addEventListener('resize', invalidate)
  function portrait() {
    if (area || el('result').hidden) return area
    const top = bar.getBoundingClientRect().bottom / innerHeight
    const bottom = sheet.getBoundingClientRect().top / innerHeight
    if (bottom > top) area = { top, bottom }
    return area
  }
  let filename = ''
  const copy = el('copy')
  const share = el('share-ghost')
  const shareReplay = el('share-replay')
  let pack: ExportGhost | undefined
  let fallback = copy
  const ghostLabel = (text: string) => {
    for (const button of [share, shareReplay]) button.querySelector('span')!.textContent = text
  }
  let request = 0
  summaryText.onblur = () => {
    summaryText.hidden = true
    summaryText.value = summary(data)
    summaryText.ariaLabel = 'Score summary'
    copy.textContent = 'Copy score'
    ghostLabel('Share ghost')
  }
  summaryText.onkeydown = (event) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    fallback.focus()
  }
  async function write(text: string, current: number, link = false) {
    try {
      await navigator.clipboard.writeText(text)
      if (current !== request) return
      if (link) ghostLabel('Link copied')
      else copy.textContent = 'Copied'
    } catch {
      if (current !== request) return
      if (!el('replay').hidden) el('end-replay').click()
      fallback = link ? share : copy
      summaryText.value = text
      summaryText.ariaLabel = link ? 'Ghost replay link' : 'Score summary'
      summaryText.hidden = false
      summaryText.focus()
      summaryText.select()
      const hint = navigator.platform.startsWith('Mac') ? 'Press ⌘C' : 'Press Ctrl+C'
      if (link) ghostLabel(hint)
      else copy.textContent = hint
    }
  }
  copy.onclick = () => write(summary(data), ++request)
  share.onclick = shareReplay.onclick = async () => {
    if (!pack) return
    const current = ++request
    try {
      const source = await pack()
      if (current !== request) return
      if (typeof source === 'string')
        return write(location.origin + location.pathname + source, current, true)
      saveBlob(source, filename.replace(/\.png$/, '.hdghost'))
      ghostLabel('Ghost saved')
    } catch {
      if (current === request) ghostLabel('Try again')
    }
  }
  download.onclick = () => {
    pending = true
  }
  function afterDraw(frame: HTMLCanvasElement, preview = false) {
    if (!pending && !preview) return
    data.portrait = area
    if (preview) {
      paintCard(card, data, frame)
      // Still fixtures stop rendering after this frame.
      download.onclick = () => saveImage(card, filename)
    } else void exportCard(card, data, frame, filename)
    pending = false
  }
  function show(
    c: Card,
    key: string,
    record: string,
    stored: boolean,
    challenge = false,
    exportGhost?: ExportGhost,
  ) {
    request++
    pack = exportGhost
    share.hidden = !pack
    shareReplay.hidden = !pack || challenge
    el('race').hidden = !challenge
    el('retry').firstChild!.textContent = challenge ? 'Race ghost ' : 'Retry '
    ghostLabel('Share ghost')
    data = c
    invalidate()
    filename = slug + '-' + key.replace(/^HARD-DECK-/, 'daily-') + '.png'
    const { primary, fields } = instrumentsFor(c)
    el('result').toggleAttribute('data-failed', !!c.failed)
    el('result').toggleAttribute('data-exposed', !!c.exposed)
    el('outcome').textContent = c.outcome!
    el('readout').textContent = primary.value
    el('readout').toggleAttribute('data-long', primary.value.length > 6)
    el('unit').textContent = primary.unit
    el('measure').textContent = primary.label
    el('flight-note').textContent = c.note || ''
    el('context').textContent = c.title
    el('flight-meta').textContent = [c.badge, 'Mark ' + c.mark, c.parts === undefined ? stopwatch(c.time!) : '']
      .filter(Boolean)
      .join('\u2003')
    const columns = el('metrics')
    columns.replaceChildren()
    for (const [name, value] of fields) {
      const pair = document.createElement('div')
      const dt = document.createElement('dt')
      dt.textContent = name
      const dd = document.createElement('dd')
      dd.textContent = value
      pair.append(dt, dd)
      columns.append(pair)
    }
    const stats = el('stats')
    stats.replaceChildren()
    for (const value of [
      standing(c),
      record,
      c.drill || c.firstJump ? c.timing : c.failed && !challenge && c.earned > 0 && '+' + points(c.earned) + ' credits',
      !stored && 'Couldn’t save on this device.',
    ]) {
      if (!value) continue
      const item = document.createElement('span')
      item.textContent = value
      stats.append(item)
    }
    el('medals').hidden = !c.stars
    el('medals').setAttribute('aria-label', c.stars + ' out of 3 medals')
    el('medals').dataset.count = String(c.stars)
    summaryText.value = summary(c)
    summaryText.hidden = true
    el('copy').textContent = 'Copy score'
  }
  return {
    show,
    portrait,
    afterDraw,
    reset() {
      request++
      pack = undefined
      pending = false
    },
  }
}
