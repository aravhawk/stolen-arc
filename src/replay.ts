import { slug } from './content/game'
import { approachHistory } from './view/intercept'
import { feedback } from './feedback'
import type { Sound } from './audio'
import { saveImage, stopwatch } from './share'
import { STEP, clamp, type Flight } from './sim/flight'
import type { Playback } from './sim/recorder'
import type { FlightScene } from './view/scene'

const el = (id: string) => document.getElementById(id)!
const rates = [1, 0.5, 0.25]

// Playback has its own flight and clock. It never enters the live loop,
// which is the only place that can settle a mission or award credits.
export function replayDesk(scene: FlightScene, world: HTMLCanvasElement, sound: Sound) {
  const panel = el('replay')
  const timeline = el('seek') as HTMLInputElement
  const track = el('marks-track')
  const play = el('play')
  const lens = el('lens')
  const mount = scene.suitCamera
  const helmet = el('helmet-replay')
  let flightView = false
  const rate = el('rate')
  const chapter = el('chapter')
  const current = el('position')
  const plot = el('height-line')
  const altitude = el('plot-height')
  const vertical = el('plot-speed')
  const instrument = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
  let activeMark: Element | undefined
  let tape: Playback | undefined
  let resumeRace = false
  let cursor = 0,
    speed = 1,
    playing = false,
    pending = false,
    repaint = false,
    still = false
  let started = 0

  function pause() {
    if (playing) sound.stop()
    playing = false
    play.ariaLabel = 'Play replay'
    play.querySelector('path')!.setAttribute('d', 'M5 3v18l16-9Z')
  }
  function resume() {
    if (!tape) return
    if (cursor >= tape.last) jump(tape.first)
    playing = true
    play.ariaLabel = 'Pause replay'
    play.querySelector('path')!.setAttribute('d', 'M5 4h5v16H5ZM14 4h5v16h-5Z')
  }
  function jump(tick: number) {
    if (!tape) return
    pause()
    cursor = clamp(Math.round(tick), tape.first, tape.last)
    pending = true
  }
  function jog(ticks: number) {
    if (tape) jump(Math.min(cursor, tape.last) + ticks)
  }
  function next(direction: number) {
    if (!tape) return
    const tick = Math.round(cursor)
    const to =
      direction > 0 ? tape.moments.find((m) => m.tick > tick) : tape.moments.findLast((m) => m.tick < tick)
    jump(to?.tick ?? (direction > 0 ? tape.last : tape.first))
  }
  function close() {
    if (!tape) return
    pause()
    tape = undefined
    scene.helmet.enabled = flightView
    panel.hidden = true
    el('result').hidden = resumeRace
    el('hud').hidden = !resumeRace
    scene.reset(resumeRace ? undefined : { settledAt: started - 1.5 })
    resumeRace = false
    track.replaceChildren()
    still = pending = false
  }
  function arrange() {
    if (!tape) return
    // A last boot lock or rescue can precede the next wave by only a
    // fraction of a second. Give both events independent hit targets.
    const lanes: number[] = []
    const width = track.clientWidth
    for (const [i, { tick }] of tape.moments.entries()) {
      const fraction = (tick - tape.first) / (tape.last - tape.first)
      const mark = track.children[i] as HTMLElement
      const x = fraction * width
      let lane = 0
      while (lane < lanes.length && x - lanes[lane] < 16) lane++
      lanes[lane] = x
      mark.style.left = 100 * fraction + '%'
      mark.style.bottom = 'calc(100% + ' + (2 + 19 * lane) + 'px)'
    }
  }
  window.addEventListener('resize', arrange)
  function open(run: Playback, time: number, source: 'flight' | 'ghost' | 'race' = 'flight') {
    tape = run
    resumeRace = source === 'race'
    panel.querySelector('.replay-title')!.textContent = source === 'flight' ? 'Replay' : 'Shared flight'
    el('end-replay').firstChild!.textContent = resumeRace ? 'Resume ' : 'Debrief '
    el('hud').hidden = true
    flightView = scene.helmet.enabled
    started = time
    el('result').hidden = true
    panel.hidden = false
    panel.removeAttribute('data-clean')
    setLens(false)
    sound.stop()
    // Generate the whole profile once. Only the cursor and readings
    // change during playback, and the vertical scale stays fixed on seek.
    const top = run.profile.reduce((highest, p) => Math.max(highest, p.height), 1)
    const path = run.profile.map(({ tick, height }, i) => {
      const x = (1000 * (tick - run.first)) / (run.last - run.first)
      const y = 38 - (36 * Math.max(0, height)) / top
      return (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2)
    })
    plot.setAttribute('d', path.join(''))
    activeMark = undefined
    timeline.min = String(run.first)
    timeline.max = String(run.last)
    el('duration').textContent = stopwatch(run.last * STEP)
    speed = 1
    rate.textContent = '1×'
    const fragment = document.createDocumentFragment()
    for (const { tick, name } of run.moments) {
      const mark = document.createElement('button')
      mark.ariaLabel = name
      mark.onclick = () => jump(tick)
      fragment.append(mark)
    }
    track.replaceChildren(fragment)
    arrange()
    jump(run.first)
    resume()
  }
  function display(run: Playback) {
    const tick = run.flight.ticks
    timeline.valueAsNumber = tick
    timeline.style.setProperty('--at', (100 * (tick - run.first)) / (run.last - run.first) + '%')
    const { h, v } = run.flight
    const height = instrument.format(Math.max(0, h)) + ' m'
    const speed = (Math.abs(v) < 0.05 ? '' : v > 0 ? '−' : '+') + Math.abs(v).toFixed(1) + ' m/s'
    if (altitude.textContent !== height) altitude.textContent = height
    if (vertical.textContent !== speed) vertical.textContent = speed
    const clock = stopwatch(tick * STEP)
    current.textContent = clock
    timeline.setAttribute('aria-valuetext', clock + ', altitude ' + height + ', vertical speed ' + speed)
    const lastMark = run.moments.findLastIndex((m) => m.tick <= tick)
    const mark = track.children[lastMark]
    if (mark !== activeMark) {
      activeMark?.removeAttribute('aria-current')
      mark?.setAttribute('aria-current', 'step')
      activeMark = mark
    }
    const label =
      tick === run.last
        ? run.flight.status === 'save'
          ? 'Recovery'
          : 'Impact'
        : (run.moments[lastMark]?.name ?? (run.flight.mission ? 'In flight' : 'Freefall'))
    if (chapter.textContent !== label) chapter.textContent = label
  }

  function effects(s: Flight, audible: boolean) {
    feedback(s, scene, audible ? sound : undefined)
    if (audible && s.status !== 'fall') {
      sound.stop()
      if (s.status === 'save') sound.resolve(s.mission?.touchdown)
      else sound.impact(s)
    }
  }
  function reconstruct(run: Playback) {
    scene.reset({ replay: true })
    // A pass above the pilot can take the camera through half an
    // orbit. Rebuild that turn at 60 Hz. After assembly only the short
    // jet, blast and control-surface histories are needed.
    let start = run.seek(cursor - 108)
    if (!start.mission && start.ticks > run.first) start = run.seek(cursor - approachHistory)
    scene.prime(start, 0)
    let previous = start.ticks
    run.seek(cursor, (s) => {
      effects(s, false)
      // Keep the samples on a fixed grid while stepping one tick at a time.
      // Resolve both ends of each stroke exactly, including the spark origin.
      const contact =
        s.ticks === cursor ||
        s.events.some((e) => e.kind === 'lock') ||
        s.parts.some(({ coupling: c }) => c && s.ticks === c.at + Math.ceil(c.duration / STEP))
      if (contact || s.ticks % (s.mission ? 6 : 2) === 0) {
        scene.prime(s, (s.ticks - previous) * STEP, !contact)
        previous = s.ticks
      }
    })
  }
  function frame(dt: number, force = false) {
    if (!tape || (!playing && !pending && !still && !force && !repaint)) return
    repaint = false
    let delta = 0
    if (pending) {
      reconstruct(tape)
      pending = false
    } else if (playing) {
      delta = speed * dt
      cursor += delta / STEP
      tape.seek(Math.floor(cursor), (s) => effects(s, speed === 1))
      // Let the struts settle and the recovery call finish at the last tick.
      if ((cursor - tape.last) * STEP >= 1.72) pause()
    }
    scene.draw(tape.flight, false, cursor * STEP, delta)
    if (delta > 0 && speed === 1 && tape.flight.status === 'fall')
      sound.update(tape.flight, scene.portFlow, scene.starboardFlow)
    display(tape)
    if (still) {
      saveImage(world, slug + '-frame-' + tape.flight.ticks + '.png')
      still = false
    }
  }
  play.onclick = () => (playing ? pause() : resume())
  rate.onclick = () => {
    sound.stop()
    speed = rates[(rates.indexOf(speed) + 1) % rates.length]
    rate.textContent = speed + '×'
  }
  timeline.oninput = () => jump(timeline.valueAsNumber)
  el('prev').onclick = () => next(-1)
  el('forward').onclick = () => next(1)
  el('end-replay').onclick = close
  el('hide').onclick = () => panel.toggleAttribute('data-clean')
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined
  function setLens(enabled: boolean) {
    mount.follow(enabled ? tape?.moments : undefined)
    lens.setAttribute('aria-pressed', String(enabled))
    helmet.setAttribute('aria-pressed', String(!enabled && scene.helmet.enabled))
    panel.toggleAttribute('data-mounted', enabled)
    repaint = true
  }
  lens.onclick = () => setLens(!mount.active)
  helmet.onclick = () => {
    scene.helmet.enabled = mount.active || !scene.helmet.enabled
    setLens(false)
  }
  function move(x: number, y: number, zoom: number) {
    if (!tape || !(x || y || zoom)) return
    if (!mount.active) setLens(true)
    mount.move(x, y, zoom)
    repaint = true
  }
  panel.onpointerdown = (e) => {
    if (e.target !== panel || e.button || !e.isPrimary) return
    panel.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
  }
  panel.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y
    if (!drag.moved && Math.hypot(x, y) < 4) return
    drag.moved = true
    drag.x = e.clientX
    drag.y = e.clientY
    move((-4 * x) / innerHeight, (3 * y) / innerHeight, 0)
  }
  panel.onpointerup = (e) => {
    if (drag?.id === e.pointerId && !drag.moved) el('hide').click()
  }
  panel.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) drag = undefined
  }
  panel.onwheel = (e) => {
    if (e.target !== panel || e.ctrlKey) return
    e.preventDefault()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1
    move(0, 0, clamp(-e.deltaY * unit * 0.0025, -0.5, 0.5))
  }
  el('still').onclick = () => {
    pause()
    still = true
  }
  function key(e: KeyboardEvent) {
    if (!tape) return
    const k = e.code
    if (k === 'Tab') panel.removeAttribute('data-clean')
    else if (k === 'ArrowRight' || k === 'ArrowLeft')
      jog((k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 600 : 120))
    else if (k === 'Period' || k === 'Comma') jog(k === 'Period' ? 1 : -1)
    else if (k === 'Home') jump(tape.first)
    else if (k === 'End') jump(tape.last)
    else if (k === 'BracketLeft' || k === 'BracketRight') next(k === 'BracketRight' ? 1 : -1)
    else if (k === 'Escape') close()
    else if (k === 'Space') {
      if (!e.repeat) play.click()
    } else if (k === 'KeyV' && !e.repeat) el('hide').click()
    else if (k === 'KeyC' && !e.repeat) lens.click()
    else if (k === 'KeyZ' && !e.repeat) helmet.click()
    else if (k === 'KeyJ' || k === 'KeyL') move(k === 'KeyJ' ? -0.096 : 0.096, 0, 0)
    else if (k === 'KeyI' || k === 'KeyK') move(0, k === 'KeyI' ? 0.08 : -0.08, 0)
    else if (k === 'Minus' || k === 'Equal') move(0, 0, k === 'Minus' ? -0.152 : 0.152)
    else if (k === 'KeyS' && !e.repeat) rate.click()
    else return
    e.preventDefault()
  }
  function pad(pressed: Set<number>) {
    if (pressed.has(1)) close()
    else if (pressed.has(0) || pressed.has(9)) play.click()
    else if (pressed.has(2)) el('hide').click()
    else if (pressed.has(3)) rate.click()
    else if (pressed.has(4) || pressed.has(5)) next(pressed.has(5) ? 1 : -1)
    else if (pressed.has(14) || pressed.has(15)) jog(pressed.has(15) ? 120 : -120)
    else if (pressed.has(11)) lens.click()
    else if (pressed.has(10)) helmet.click()
    else if (pressed.has(12)) el('still').click()
  }
  return {
    open,
    close,
    key,
    pad,
    move,
    frame,
    pause,
    get active() {
      return !!tape
    },
    inspect() {
      return (
        tape && {
          flight: structuredClone(tape.flight),
          playing,
          mounted: mount.active,
          speed,
          cursor,
          moments: tape.moments.slice(),
        }
      )
    },
  }
}
