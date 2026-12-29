import { title } from './content/game'
import { crest } from './content/identity'
import type { LocalRank, settle } from './progress'
import type { Measurement } from './readout'
import { readback } from './view/readback'

export function saveBlob(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
export function saveImage(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (blob) saveBlob(blob, filename)
  }, 'image/png')
}

export type Card = ReturnType<typeof settle> & {
  title: string
  outcome?: string
  badge?: string
  wave?: number
  encounter?: number
  hull?: number
  armor?: number
  targets?: number
  firstJump?: true
  contact?: [string, string][]
  assembly?: number
  time?: number
  hover?: number
  parts?: number
  local?: LocalRank
  drill?: [string, string][]
  timing?: string
  primary?: Measurement
  note?: string
  failed?: boolean
  exposed?: boolean
  portrait?: { top: number; bottom: number }
}
const points = (c: Card) => c.score.toLocaleString('en-US')
const length = (n?: number) => (n === undefined ? '—' : n.toFixed(2) + ' m')
export function stopwatch(seconds: number) {
  const t = Math.round(seconds * 100)
  const pad = (n: number) => String(n).padStart(2, '0')
  return pad(Math.floor(t / 6000)) + ':' + pad(Math.floor(t / 100) % 60) + '.' + pad(t % 100)
}
export function standing(c: Card) {
  return c.local ? 'Local #' + c.local.place + ' of ' + c.local.total : undefined
}
export function summary(c: Card) {
  if (c.drill && c.primary) {
    return [
      title,
      c.title,
      c.badge,
      c.outcome,
      [c.primary.label, c.primary.value, c.primary.unit].join(' '),
      c.timing,
      ...c.drill.map(([name, value]) => name + ' ' + value),
    ]
      .filter(Boolean)
      .join('\n')
  }
  return [
    title,
    c.title,
    c.badge,
    standing(c),
    c.wave && 'Wave ' + c.wave,
    'Mark ' + c.mark,
    c.outcome,
    c.failed && c.primary && [c.primary.label, c.primary.value, c.primary.unit].join(' '),
    !c.firstJump && 'Rank ' + c.rank,
    points(c) + ' pts',
    !c.firstJump && c.rescued + ' rescued',
    c.firstJump && c.timing,
    c.assembly !== undefined && 'Suit-up ' + c.assembly.toFixed(2) + ' s',
    c.hover !== undefined
      ? 'Hover ' + length(c.hover)
      : c.flare !== undefined && 'Lowest flare ' + length(c.flare),
    c.time !== undefined && 'Time ' + stopwatch(c.time),
  ]
    .filter(Boolean)
    .join('  /  ')
}
export function metrics(c: Card): [string, string][] {
  return [
    ['Grade', c.rank],
    ['Rescued', c.targets && c.rescued === c.targets ? 'All ' + c.rescued : String(c.rescued)],
    c.assembly !== undefined
      ? ['Suit-up', c.assembly.toFixed(2) + ' s']
      : c.parts !== undefined
        ? ['Parts', c.parts + ' fitted']
        : ['Armor', 'Mk ' + c.mark],
    c.wave
      ? ['Wave', String(c.wave)]
      : c.hover !== undefined
        ? ['Hover', length(c.hover)]
        : ['Flare', length(c.flare)],
  ]
}
export function instrumentsFor(c: Card) {
  if (c.drill && c.primary) return { primary: c.primary, fields: c.drill }
  const [grade, crew, suit, result] = metrics(c)
  const score: [string, string] = ['Score', points(c)]
  if (c.firstJump && c.primary && c.contact) {
    return { primary: c.primary, fields: [score, suit, ...c.contact] }
  }
  const combat: [string, string] = ['Combat grade', grade[1]]
  const resource: [string, string] =
    c.assembly !== undefined || c.hull === undefined
      ? suit
      : c.hull > 0
        ? ['Hull', Math.round(c.hull) + '%']
        : ['Armor', Math.round(c.armor ?? 0) + '%']
  const ending: [string, string] = c.failed && c.encounter ? ['Wave', String(c.encounter)] : result
  const primary = c.primary ?? { value: points(c), unit: 'pts', label: '' }
  const fields: [string, string][] =
    c.parts !== undefined
      ? [score, suit, ['Time aloft', stopwatch(c.time ?? 0)]]
      : c.primary
        ? [score, combat, crew, resource]
        : [combat, crew, resource, ending]
  return { primary, fields }
}
// Retain one copy until the worker finishes so a blocked worker, web font
// or encoder can fall back to the same shot on the main thread.
export async function exportCard(
  canvas: HTMLCanvasElement,
  data: Card,
  frame: HTMLCanvasElement,
  filename: string,
) {
  const gl = frame.getContext('webgl2')
  if (!gl || !globalThis.createImageBitmap) {
    paintCard(canvas, data, frame)
    saveImage(canvas, filename)
    return
  }
  const pixels = await readback(gl)
  if (!pixels) return
  let worker: Worker | undefined
  try {
    if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
      worker = new Worker(new URL('./poster.worker.ts', import.meta.url), { type: 'module' })
      const encoder = worker
      const blob = await new Promise<Blob | undefined>((resolve) => {
        encoder.onmessage = (event) => resolve(event.data)
        encoder.onerror = () => resolve(undefined)
        encoder.postMessage({ data, pixels })
      })
      if (blob) {
        saveBlob(blob, filename)
        return
      }
    }
  } catch {
    // The same compositor also works on browsers without worker canvases.
  } finally {
    worker?.terminate()
  }
  // On the main thread a cold variable font can cost several ms per
  // weight. Give the live camera a frame between expensive layers. This
  // canvas belongs to the request, so overlapping saves cannot mix data.
  const poster = document.createElement('canvas')
  poster.getContext('2d', { willReadFrequently: true })
  const bitmap = await createImageBitmap(pixels, { imageOrientation: 'flipY' })
  try {
    const job = layers(poster, data, bitmap)
    let start = performance.now()
    while (!job.next().done) {
      if (performance.now() - start < 2) continue
      await new Promise(requestAnimationFrame)
      start = performance.now()
    }
    saveImage(poster, filename)
  } finally {
    bitmap.close()
  }
}

export function paintCard(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  c: Card,
  frame: HTMLCanvasElement | ImageBitmap,
) {
  // Workers and still captures can composite the entire poster in one pass.
  const job = layers(canvas, c, frame)
  while (!job.next().done) continue
}

function* layers(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  c: Card,
  frame: HTMLCanvasElement | ImageBitmap,
) {
  canvas.width = 1200
  canvas.height = 630
  const g = canvas.getContext('2d')!
  const paper = '#f7f5ee',
    signal = '#ff622d',
    muted = '#c5cdcf'
  g.fillStyle = c.portrait ? '#070d11' : '#0c1217'
  g.fillRect(0, 0, 1200, 630)
  // Expand the phone's unobstructed portrait back to poster height.
  const top = (c.portrait?.top ?? 0) * frame.height
  const height = (c.portrait?.bottom ?? 1) * frame.height - top
  const width = (630 * frame.width) / height
  const offset = c.portrait ? 887 - width / 2 : Math.min(0, 887 - width * 0.731)
  const left = Math.max(1200 - width, offset)
  g.drawImage(frame, 0, top, frame.width, height, left, 0, width, 630)
  const wash = c.portrait
    ? g.createLinearGradient(Math.max(0, left), 0, Math.max(754, left + 128), 0)
    : g.createLinearGradient(0, 0, 1050, 0)
  wash.addColorStop(0, c.portrait ? '#070d11' : '#070d11fc')
  wash.addColorStop(0.28, '#070d11ea')
  wash.addColorStop(0.54, '#070d11a9')
  wash.addColorStop(0.82, '#070d1106')
  g.fillStyle = wash
  g.fillRect(0, 0, 1200, 630)
  function label(text: string, x: number, y: number, size: number, weight = 500, color = paper, width = 624) {
    const mono = weight === 500
    g.font =
      weight + ' ' + size + 'px ' + (mono ? '"IBM Plex Mono",monospace' : '"Archivo Variable",sans-serif')
    g.letterSpacing = (mono ? size * 0.065 : -size * 0.043) + 'px'
    g.fillStyle = color
    g.fillText(text, x, y, width)
    return Math.min(width, g.measureText(text).width)
  }
  g.save()
  g.translate(60, 52)
  g.scale(0.85, 0.85)
  g.fillStyle = paper
  g.fill(new Path2D(crest[0]))
  g.fillStyle = signal
  g.fill(new Path2D(crest[1]))
  g.restore()
  yield
  const { primary, fields } = instrumentsFor(c)
  label(title.toUpperCase(), 127, 76, 30, 880, paper, 197)
  yield
  label(c.title, 349, 75, 21, 610, muted, 351)
  yield
  label(c.outcome ?? 'Flight report', 57, 178, 52, 720, c.failed ? '#ff865a' : paper, 630)
  yield
  const extent = label(primary.value, 53, 343, 159, 835, paper, primary.label ? 447 : 509)
  yield
  if (primary.label) label(primary.label.toUpperCase(), extent + 78, 279, 15, 500, muted, 152)
  label(primary.unit, extent + 75, 341, 40, 500, paper, 105)
  g.fillStyle = '#e4ece851'
  g.fillRect(61, 387, 594, 1)
  const x =
    fields.length === 3
      ? [61, 247, 461, 674]
      : c.primary
        ? [61, 221, 419, 547, 674]
        : [61, 252, 401, 550, 674]
  fields.forEach(([name, value], i) => {
    const width = x[i + 1] - x[i] - 19
    label(name.toUpperCase(), x[i], 432, 14, 500, muted, width)
    label(value, x[i] - 1, 477, 30, 675, paper, width)
  })
  yield
  g.fillStyle = '#e4ece851'
  g.fillRect(61, 516, 594, 1)
  label(
    [
      c.badge ?? (c.drill ? 'PRACTICE' : c.wave ? 'SURVIVAL' : 'CAMPAIGN'),
      standing(c)?.toUpperCase(),
      c.timing?.toUpperCase(),
      'MK ' + c.mark,
      c.time === undefined || c.parts !== undefined ? '' : stopwatch(c.time),
    ]
      .filter(Boolean)
      .join('   '),
    61,
    568,
    14,
    500,
    muted,
    610,
  )
  yield
}
