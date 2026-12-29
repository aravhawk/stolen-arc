import { chapterUI } from './view/chapterUI'
import { handFlying } from './sim/chapter'
import { breaks, onBench } from './content/training'
import { rememberFlight } from './maneuvers'
import { missionName, siteName } from './sim/sites'
import { liveFeedback } from './feedback'
import { briefing } from './briefing'
import './style.css'
import './compact.css'
import './challenge.css'
import './touch.css'
import './training.css'
import './chapter.css'
import { Checkpoints, rescuing, stageOf, checkpointLabels } from './sim/training'
import { limitLook } from './sim/look'
import { switches, type Switch } from './sim/assists'
import { promptFor, type Device } from './coach'
import { coachPanel } from './view/coach'
import { touchFlight } from './touch'
import { loadSettings, saveSettings, watchContext, type Quality } from './settings'
import { Sound } from './audio'
import { activeMission, clamp, Clock, fitted, launch, neutral, names, STEP } from './sim/flight'
import { record, ghostClock, type Sample } from './sim/ghost'
import { FlightRecorder } from './sim/recorder'
import { replayDesk } from './replay'
import { controls } from './controls'
import { firstFlight } from './sim/jump'
import { landingDrill, missionTick, sortie } from './sim/mission'
import { stock, theatres } from './sim/campaign'
import { hangar, type Entry } from './hangar'
import {
  compareRun,
  parseProfile,
  readRecord,
  readLegacyRecord,
  fitJoint,
  saveProfile,
  settle,
  writeRecord,
  type RecordBook,
} from './progress'
import { bestText, debrief } from './debrief'
import { againstGhost, ghostRace, type GhostRace } from './ghostRace'
import { stopwatch } from './share'
import { burnOffset, drillReport, finding, milestone, rejectionReason } from './readout'
import { visorDisplay } from './view/visor'
import { stage, survey } from './view/stage'
import { createScene } from './view/scene'

// Give the compositor one paint before building the scene on the CPU.
await new Promise<void>((start) => requestAnimationFrame(() => setTimeout(start, 0)))

const el = (id: string) => document.getElementById(id)!
const showGuide = briefing(() => device(), () => menu ? intro() : !!s.chapter)
const prefs = loadSettings()
const world = el('world') as HTMLCanvasElement
const sound = new Sound()
const hudLayer = el('hud')
const report = debrief()
const scene = await createScene(world, prefs.quality, () => !hudLayer.hidden, report.portrait)
scene.setReduced(!!prefs.reducedMotion)
const coach = coachPanel()
const story = chapterUI()
const replay = replayDesk(scene, world, sound)
let checkpoints = new Checkpoints()
let resumed = false
let continueExercise = false
const interlude = el('exercise')
function exercise() {
  const stop = s.lesson?.pause
  if (!stop) {
    interlude.hidden = true
    return
  }
  clearInput()
  sound.stop()
  const info = breaks[stop]
  el('exercise-name').textContent = info.title
  el('exercise-goal').textContent = info.next
  el('continue-label').textContent = info.action
  interlude.hidden = false
}
el('continue-exercise').onclick = () => {
  if (!s.lesson?.pause || menu || dialog.open) return
  clearInput()
  interlude.hidden = true
  continueExercise = true
  scene.reset()
  last = performance.now()
}
let pointer: Device = 'keys'
const intro = () => document.documentElement.dataset.entry === 'jump'
const device = (): Device => inputDevice.gamepad() ? 'pad' : touch.enabled ? 'touch' : pointer
const stageName = checkpointLabels
let recorder = new FlightRecorder()
const keys = new Set<string>()
const inputDevice = controls(keys)
const tactical = el('tactical') as HTMLCanvasElement
const display = visorDisplay(tactical, scene.project, scene.armor, scene.optics)
const dialog = document.querySelector('dialog')!
let s = launch(4000),
  clock = new Clock(),
  menu = true
let challenge: GhostRace | undefined
let archive: RecordBook | undefined
let showArchive = false
let openingGhost = 0
let samples: Sample[] = [],
  best: RecordBook | undefined,
  key = '',
  badge: string | undefined
const pending: { at: number; id: 'aria' | 'notice'; text: string }[] = []
let noticeUntil = 0,
  captionUntil = 0,
  last = performance.now(),
  time = 0
let split: ReturnType<typeof ghostClock> | undefined
const records = new Map<string, RecordBook>()
const hub = hangar(
  () => prepare('drop'),
  () => records.clear(),
  (unit, open) => sound.service(unit, open),
)
type Launch = Entry | 'jump'
function prepare(entry: Launch) {
  const next =
    entry === 'jump'
      ? { flight: firstFlight(), key: 'first-jump', badge: undefined, drill: false, armed: false }
      : hub.prepare(entry)
  s = next.flight
  key = next.key
  badge = next.badge
  if (!menu && next.drill) landingDrill(s)
  else if (!menu && next.armed) sortie(s, true)
  best = records.get(key) ?? readRecord(key)
  archive = readLegacyRecord(key)
  showArchive = false
  el('best').textContent = bestText(best)
}
function preserve(next: RecordBook) {
  best = next
  records.set(key, next)
  if (writeRecord(key, next)) return true
  hub.warn()
  return false
}
hub.select()
function reset(entry: Launch | 'menu' = 'drop', checkpoint = false) {
  const saved = checkpoint && checkpoints.retry()
  story.reset(saved || undefined)
  scene.storyTime(undefined, 0)
  delete document.documentElement.dataset.entry
  const toMenu = entry === 'menu'
  openingGhost++
  el('ghost-note').textContent = ''
  el('race-target').hidden = toMenu || !challenge
  replay.close()
  recorder = new FlightRecorder()
  if (!resumed && !saved && !challenge && !menu && !capture && s.status === 'fall' && s.assembly !== undefined) {
    const attempt = compareRun(best, s, 0, samples)
    if (attempt.faster) preserve(attempt.record)
  }
  continueExercise = false
  interlude.hidden = true
  if (!saved) checkpoints = new Checkpoints()
  resumed = !!saved
  report.reset()
  sound.stop()
  clearInput()
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  document.body.classList.toggle('play', !toMenu)
  menu = toMenu
  el('menu').hidden = !menu
  hudLayer.hidden = menu
  el('result').hidden = true
  pending.length = 0
  combatHints = 1
  el('aria').textContent = el('notice').textContent = ''
  if (saved) s = saved
  else if (entry === 'menu') {
    if (challenge) {
      clearGhostLink()
      challenge = undefined
      ghostSetting()
    }
    hub.select()
  } else if (challenge) {
    showArchive = false
    s = structuredClone(challenge.start)
    best = challenge.reference
    badge = challenge.legacy ? 'Legacy ghost' : 'Ghost race'
    key = 'ghost'
    ghostSetting()
  } else prepare(entry)
  clock = new Clock(!toMenu)
  samples = []
  split = best && !toMenu && !challenge?.legacy && !resumed ? ghostClock(best.samples, s) : undefined
  record(s, samples)
  scene.reset()
  last = performance.now()
}
function finish(still = false, incoming = false) {
  clearInput()
  const m = s.mission
  const save = s.status === 'save'
  const landed = save && m?.phase === 'deck'
  if (!still && !incoming) {
    sound.stop()
    if (save) sound.resolve(landed ? m.touchdown : undefined)
    else sound.impact(s)
  }
  // Imported flights and their rematches use the sender's equipment.
  // Both are exhibitions, isolated from local medals, ghosts and credits.
  const exhibition = still || !!challenge
  const result = settle(exhibition ? parseProfile(null) : hub.profile, s, resumed)
  if (landed && !exhibition && s.run.firstJump) {
    prefs.trained = true
    saveSettings(prefs)
  }
  const theatre = theatres[s.run.theatre]
  const previous = still ? undefined : best
  const attempt = compareRun(previous, s, result.score, samples)
  const jump = s.run.firstJump
  let stored = exhibition || (!!jump && !landed) || !!m?.drill || saveProfile(hub.profile)
  if (!resumed && !exhibition && attempt.changed) stored = preserve(attempt.record) && stored
  if (!resumed && !exhibition && !capture) stored = rememberFlight(recorder.log, s) && stored
  if (!stored) hub.warn()
  hudLayer.hidden = true
  el('result').inert = false
  el('result').hidden = false
  el('watch').hidden = still
  const won = !!landed && !challenge
  el('next').hidden = !won
  el('next').firstChild!.textContent = jump ? 'Open workshop ' : 'Choose a flight '
  el('exit').firstChild!.textContent = 'Menu '
  el('retry').classList.toggle('primary', !won)
  el('rehearse').hidden = true
  el('again').hidden = !!jump || !!challenge || won || s.run.mode !== 'campaign' || !!m?.quick || !!checkpoints.stage
  const endless = s.run.mode === 'endless'
  const race =
    challenge && !resumed && !incoming ? againstGhost(challenge.reference, s, result.score, result.flare) : undefined
  el('race-verdict').hidden = el('reference').hidden = !race
  if (race) {
    el('winner').textContent = race.verdict
    el('winner').toggleAttribute('data-win', race.verdict === 'You win')
    el('points-gap').textContent = race.points
    el('time-gap').textContent = race.time
  }
  const record = resumed ? 'Checkpoint retry · Unranked' : incoming ? 'Personal records unchanged' : race ? race.detail : milestone(previous, attempt)
  const log = !still && recorder.log
  const flight = s
  const levels = challenge?.levels ?? (jump || s.run.mode === 'daily' ? stock() : hub.profile.levels)
  report.show(
    {
      ...result,
      firstJump: jump,
      contact: jump && m?.phase === 'deck' ? landed
        ? [['Saved', 'Pilot'], ['Recovered', s.chapter?.choice === 'radar' ? 'Radar' : 'Recording']]
        : drillReport(s, m).slice(0, 2) : undefined,
      title: jump
        ? 'Chapter one'
        : endless
          ? 'Survival'
          : m?.drill
            ? s.run.site
              ? siteName(s.run.site) + ' drill'
              : 'Landing drill'
            : missionName(s.run) + (m?.quick ? ' (Quick)' : ''),
      drill: m?.drill ? drillReport(s, m) : undefined,
      timing: burnOffset(m?.ignitionTicks),
      ...finding(s),
      badge,
      exposed: !m || (!save && m.touchdown === undefined && m.reason !== 'Deck collision'),
      hull: m?.hull,
      armor: m?.armor,
      encounter: m?.wave,
      wave: endless ? m?.wave : undefined,
      time: s.ticks * STEP,
      targets: endless ? undefined : theatre.pods,
      parts: m ? undefined : fitted(s),
      assembly: attempt.assembly,
      local: challenge || resumed ? undefined : attempt.local,
      hover: !landed && save ? s.h : undefined,
    },
    key,
    record,
    stored,
    !!challenge,
    log ? async () => (await import('./ghostLink')).shareGhost(log, flight, levels) : undefined,
  )
  const retry = !save && checkpoints.stage
  if (retry) el('retry').firstChild!.textContent = 'Retry ' + stageName[retry] + ' '
  else if (jump && save) el('retry').firstChild!.textContent = 'Restart chapter '
  el('earned').textContent = ''
  if (won) {
    const pilots = m.rescued
    const saved = pilots ? 'Saved ' + pilots + (pilots === 1 ? ' pilot' : ' pilots') + ' and landed safely.' : 'Landed safely.'
    const reward = jump ? 'Recovered the joint and unlocked Mark II side boost.' : m.drill ? 'Landing drill complete.' :
      result.earned ? 'Earned ' + result.earned.toLocaleString('en-US') + ' credits.' : 'Checkpoint complete.'
    el('earned').textContent = saved + ' ' + reward
  }
}
const settings = el('settings')
const toolbar = settings.parentElement!
const volume = el('volume') as HTMLInputElement
const quality = el('quality') as HTMLSelectElement
quality.value = prefs.quality
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-switch]')) {
  const key = button.dataset.switch as Switch
  const show = () => {
    button.setAttribute('aria-pressed', String(!prefs[key]))
    button.querySelector('span')!.textContent = prefs[key] ? 'Off' : 'On'
  }
  button.onclick = () => {
    prefs[key] = prefs[key] ? undefined : true
    saveSettings(prefs)
    show()
  }
  show()
}
const motion = el('motion')
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)')
function motionSetting() {
  scene.setReduced(!!prefs.reducedMotion)
  motion.setAttribute('aria-pressed', String(scene.reduced))
  motion.querySelector('span')!.textContent = systemMotion.matches ? 'Reduced by device' : prefs.reducedMotion ? 'Reduced' : 'Standard'
  motion.toggleAttribute('disabled', systemMotion.matches)
}
motion.onclick = () => {
  prefs.reducedMotion = prefs.reducedMotion ? undefined : true
  saveSettings(prefs)
  motionSetting()
}
motionSetting()
systemMotion.addEventListener('change', motionSetting)
const ghost = el('ghost')
const hideGhost = () => challenge?.hidden ?? prefs.hideGhost
function ghostSetting() {
  ghost.setAttribute('aria-label', challenge ? 'Shared ghost' : 'Personal best ghost')
  ghost.setAttribute('aria-pressed', String(!hideGhost()))
  ghost.querySelector('span')!.textContent = hideGhost() ? 'Off' : 'On'
}
ghostSetting()
ghost.onclick = () => {
  if (challenge) challenge.hidden = !challenge.hidden
  else {
    prefs.hideGhost = prefs.hideGhost ? undefined : true
    saveSettings(prefs)
  }
  ghostSetting()
  if (dialog.open || capture) redraw()
}
const helmetView = el('helmet-view')
function setView() {
  scene.helmet.enabled = !!prefs.helmetView
  helmetView.setAttribute('aria-pressed', String(scene.helmet.enabled))
  helmetView.querySelector('span')!.textContent = scene.helmet.enabled ? 'Helmet' : 'Chase'
}
setView()
helmetView.onclick = () => {
  prefs.helmetView = prefs.helmetView ? undefined : true
  setView()
  saveSettings(prefs)
  if (dialog.open || capture) redraw()
  else if (!s.mission) {
    el('aria').classList.remove('in-score')
    el('aria').textContent = (prefs.helmetView ? 'Helmet' : 'Chase') + ' view'
    captionUntil = time + 1.3
  }
}
function showTier() {
  quality.options[0].text = 'Auto (' + scene.autoTier() + ')'
}
showTier()
quality.onchange = () => {
  prefs.quality = quality.value as Quality
  saveSettings(prefs)
  scene.quality(prefs.quality)
  showTier()
  quality.blur()
  if (dialog.open || capture) redraw()
}
function audioLevel() {
  const silent = prefs.muted || !prefs.volume
  volume.value = String(prefs.volume)
  volume.style.setProperty('--level', (silent ? 0 : prefs.volume) + '%')
  sound.setLevel(silent, prefs.volume)
  el('sound').setAttribute('aria-pressed', String(silent))
  el('sound').setAttribute('aria-label', silent ? 'Unmute sound' : 'Mute sound')
  el('wave').setAttribute('d', silent ? 'm16 9 6 6m0-6-6 6' : 'M16 8q4 4 0 8m3-11q7 7 0 14')
}
audioLevel()
function mute() {
  prefs.muted = !!prefs.volume && !prefs.muted
  if (!prefs.volume) prefs.volume = 65
  audioLevel()
  saveSettings(prefs)
}
volume.oninput = () => {
  prefs.volume = volume.valueAsNumber
  prefs.muted = false
  audioLevel()
  saveSettings(prefs)
}
volume.onpointerup = () => volume.blur()
dialog.onclose = () => {
  toolbar.append(settings)
  last = performance.now()
}
function help() {
  clearInput()
  sound.stop()
  el('pause-settings').append(settings)
  const mission = activeMission(s)
  showGuide(menu || !mission ? 'fall' : mission.phase === 'deck' ? 'deck' :
    mission.phase === 'return' || rescuing(mission) ? 'rescue' : 'flight')
  el('open-ghost').hidden = !menu || !!capture
  el('previous-ghost').hidden = !archive || !!challenge || menu
  if (archive && !challenge) {
    const tick = archive.samples.at(-1)![9] ?? (archive.samples.length - 1) * 12
    el('previous-ghost').textContent =
      (showArchive ? 'Hide earlier ghost' : 'Show earlier ghost') + ' · ' + archive.score.toLocaleString('en-US') +
      ' pts · ' + stopwatch(tick * STEP) + ' · Assisted run, unranked'
    el('previous-ghost').setAttribute('aria-pressed', String(showArchive))
  }
  el('watch-paused').hidden = !challenge
  el('leave').hidden = menu || !!capture
  el('card-copy').hidden = !intro() && (menu || !s.chapter)
  el('retry-stage').hidden = !checkpoints.stage || menu || s.status !== 'fall'
  if (checkpoints.stage) el('retry-stage').textContent = 'Retry ' + stageName[checkpoints.stage] + ' · Unranked'
  el('skip-training').hidden = menu || !s.lesson || s.status !== 'fall' || !!challenge
  el('training').hidden = !!capture
  el('training').textContent = !menu && s.lesson ? 'Restart chapter' : 'Replay chapter'
  el('skip-training').textContent = story.lessons ? 'Skip lessons' : 'Show lessons'
  el('pause-title').textContent = menu
    ? 'Controls'
    : s.status === 'fall'
      ? touch.enabled
        ? 'Paused'
        : 'Flight paused'
      : 'Controls'
  el('resume').firstChild!.textContent = menu ? 'Back ' : 'Resume '
  dialog.showModal()
  dialog.scrollTop = 0
}
el('previous-ghost').onclick = () => {
  showArchive = !showArchive
  if (showArchive && hideGhost()) ghost.click()
  const button = el('previous-ghost')
  button.setAttribute('aria-pressed', String(showArchive))
  button.textContent = button.textContent!.replace(/^(Show|Hide)/, showArchive ? 'Hide' : 'Show')
  redraw()
}
el('launch').onclick = () => reset()
function retry() {
  const checkpoint = !!checkpoints.stage && s.status !== 'save'
  reset(s.run.firstJump ? 'jump' : s.mission?.drill ? 'drill' : s.mission?.quick ? 'combat' : 'drop', checkpoint)
}
function startTraining(skip = false) {
  if (dialog.open) dialog.close()
  if (challenge) reset('menu')
  reset('jump')
  story.play(skip)
  if (skip) {
    prefs.trained = true
    saveSettings(prefs)
  }
}
function skipTraining() {
  startTraining(true)
}
el('start-training').onclick = el('training').onclick = () => startTraining()
el('chapter-select').onclick = () => {
  hub.select('campaign')
  document.documentElement.dataset.entry = 'jump'
  el('start-training').focus()
}
el('skip-training').onclick = () => {
  dialog.close()
  story.coaching(!story.lessons)
}
el('skip-intro').onclick = skipTraining
el('retry-stage').onclick = () => {
  dialog.close()
  retry()
}
el('retry').onclick = el('race').onclick = retry
function watch(recording: FlightRecorder) {
  if (menu || capture || replay.active || lost()) return
  const tape = recording.open()
  if (!tape) return
  if (dialog.open) dialog.close()
  clearInput()
  el('race').hidden = !challenge
  el('share-replay').hidden = !!challenge || !recording.log
  const source = recording === challenge?.source ? (s.status === 'fall' ? 'race' : 'ghost') : 'flight'
  replay.open(tape, time, source)
  last = performance.now()
}
el('watch').onclick = () => {
  if (s.status !== 'fall') watch(recorder)
}
el('watch-ghost').onclick =
  el('watch-paused').onclick =
  el('reference').onclick =
    () => {
      if (challenge) watch(challenge.source)
    }
el('quick').onclick = el('again').onclick = () => reset('combat')
el('practice').onclick = el('rehearse').onclick = () => reset('drill')
el('exit').onclick = () => reset('menu')
el('next').onclick = () => {
  const chapter = s.run.firstJump
  reset('menu')
  hub.select(chapter ? 'lab' : 'campaign')
  if (!chapter) el('choose').click()
}
el('sound').onclick = mute
el('help').onclick = help
el('leave').onclick = () => {
  dialog.close()
  reset('menu')
}
el('resume').onclick = () => dialog.close()
window.addEventListener('pointerdown', (e) => {
  inputDevice.indirect()
  if (e.pointerType !== 'mouse') touch.use(true)
  else if (active()) {
    touch.use(false)
    pointer = 'mouse'
  }
  sound.unlock()
})
const active = () => !story.watching && !s.lesson?.pause && !capture && !lost() && !menu && !dialog.open && !replay.active && s.status === 'fall'
const touch = touchFlight(active, () => s)
el('pause-flight').onclick = el('touch-pause').onclick = help
el('touch-retry').onclick = retry
function clearInput() {
  inputDevice.clear()
  touch.clear()
}
const combatActive = () => {
  const m = activeMission(s)
  return active() && (handFlying(s) || (m?.phase === 'combat' && !rescuing(m) && !onBench(s.lesson?.skill)))
}
window.addEventListener('contextmenu', (e) => {
  if (active()) e.preventDefault()
})
window.addEventListener('mousedown', (e) => {
  if (!active() || (e.target as Element).closest('button, #settings')) return
  if (!combatActive()) {
    if (e.button) inputDevice.press('Mouse' + e.button)
    else {
      inputDevice.release()
      inputDevice.press('Mouse0')
    }
    e.preventDefault()
    return
  }
  inputDevice.press('Mouse' + e.button)
  if (!document.pointerLockElement)
    void el('world')
      .requestPointerLock?.()
      ?.catch(() => {})
})
window.addEventListener('mouseup', (e) => {
  keys.delete('Mouse' + e.button)
  if (!e.button) inputDevice.release()
})
window.addEventListener('mousemove', (e) => {
  if (combatActive()) {
    if (!touch.enabled && (e.movementX || e.movementY)) pointer = 'mouse'
    inputDevice.mouse(e)
  }
  else if (active() && e.buttons & 1) inputDevice.drag(e.movementX, e.movementY)
})
function keyDown(e: KeyboardEvent, queued = false) {
  inputDevice.indirect()
  if (lost()) return
  if (e.code !== 'Escape' && e.code !== 'KeyH') {
    pointer = 'keys'
    touch.use(false)
  }
  if (intro() && !dialog.open) {
    if (e.repeat) return
    if (e.code === 'Enter' && e.target !== el('skip-intro')) startTraining()
    else if (e.code === 'Escape') skipTraining()
    else if (e.code === 'KeyH') help()
    else return
    e.preventDefault()
    return
  }
  if (replay.active) {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'KeyR' && !e.repeat) el('retry').click()
    else if (e.code === 'KeyG' && !e.repeat && !el('share-replay').hidden) el('share-replay').click()
    else if (e.code === 'KeyM' && !e.repeat) mute()
    else replay.key(e)
    return
  }
  if (e.target instanceof Element && e.target.matches('input,select')) return
  if (challenge && !e.repeat && e.code === 'KeyU' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    watch(challenge.source)
    return
  }
  if (menu && !capture && !e.repeat && e.code === 'KeyG' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    el('open-ghost').click()
    return
  }
  if (dialog.open && !e.repeat && e.code === 'KeyH') {
    dialog.close()
    e.preventDefault()
    return
  }
  if (dialog.open && e.code === 'KeyM' && !e.repeat) mute()
  if (
    dialog.open &&
    !menu &&
    !capture &&
    !e.repeat &&
    e.code === 'KeyR' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey
  ) {
    e.preventDefault()
    dialog.close()
    el('retry').click()
    return
  }
  if (
    !e.repeat &&
    (e.code === 'KeyO' || e.code === 'KeyZ') &&
    (dialog.open || active()) &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey
  ) {
    e.preventDefault()
    const control = e.code === 'KeyO' ? ghost : helmetView
    control.click()
    return
  }
  if (capture || dialog.open || (e.ctrlKey && !active()) || e.metaKey || e.altKey) return
  if (e.repeat) {
    if (keys.has(e.code)) e.preventDefault()
    return
  }
  sound.unlock()
  const k = e.code
  if (
    k === 'Enter' &&
    e.target instanceof HTMLButtonElement &&
    !e.target.closest('#altitudes, [data-mode][aria-pressed="true"]')
  ) {
    // The opening held the native Enter activation until this button was wired.
    if (queued) e.target.click()
    return
  }
  if (story.watching && (k === 'Enter' || k === 'Space')) story.dismiss()
  else if (s.lesson?.pause && !menu && k === 'Enter') el('continue-exercise').click()
  else if (active() && s.chapter && k === 'KeyP') story.practice()
  else if (k === 'KeyW' && !menu && s.status !== 'fall') el('watch').click()
  else if (k === 'KeyG' && !menu && s.status !== 'fall') el('share-ghost').click()
  else if (menu && hub.inMenu && k === 'Escape') {
    if (!hub.cancelErase()) hub.select('campaign')
  } else if (menu && hub.route && k.startsWith('Arrow'))
    hub.choose(['ArrowDown', 'ArrowRight'].includes(k) ? 1 : -1)
  else if (menu && hub.lab && k === 'KeyB') el('deploy').click()
  else if (menu && hub.lab && k === 'KeyV') el('unseal').click()
  else if (menu && hub.lab && ['ArrowUp', 'ArrowDown'].includes(k)) hub.scan(k === 'ArrowDown' ? 0.2 : -0.2)
  else if (menu && hub.inMenu && ['KeyR', 'KeyT', 'KeyB', 'Enter'].includes(k)) return
  else if (!challenge && k === 'KeyT' && (menu || s.status !== 'fall')) reset('combat')
  else if (!challenge && k === 'KeyB' && (menu || s.status !== 'fall') && s.run.mode === 'campaign')
    reset('drill')
  else if (!menu && k === 'Enter' && s.status !== 'fall' && !el('next').hidden) el('next').click()
  else if (!menu && (k === 'KeyR' || (k === 'Enter' && s.status !== 'fall'))) retry()
  else if (k === 'KeyM') mute()
  else if (k === 'KeyR' || (k === 'Enter' && (menu || s.status !== 'fall'))) reset()
  else if (k === 'Escape' && !menu) s.status === 'fall' ? help() : reset('menu')
  else if (menu && ['ArrowLeft', 'ArrowRight'].includes(k)) hub.cycle(k === 'ArrowRight' ? 1 : -1)
  else if (menu && /^Digit[123]$/.test(k)) hub.cycle(0, Number(k.slice(-1)) - 1)
  else if (menu && k === 'KeyL') hub.changeSite(e.shiftKey ? -1 : 1)
  else if (menu && k === 'KeyF') hub.changeFormation(e.shiftKey ? -1 : 1)
  else if (k === 'KeyH') help()
  else if (!menu) inputDevice.press(k)
  else return
  e.preventDefault()
}
window.addEventListener('keydown', keyDown)
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  clearInput()
  if (replay.active) replay.pause()
  else if (active()) help()
})
const prompts = [...document.querySelectorAll<HTMLElement>('kbd[data-pad]')].map(
  (k) => [k, k.textContent] as const,
)
let padActive = false
function pollPad(dt: number) {
  const pressed = inputDevice.poll()
  if (padActive !== inputDevice.gamepad()) {
    padActive = !padActive
    document.body.classList.toggle('pad', padActive)
    for (const [key, text] of prompts) key.textContent = padActive ? key.dataset.pad! : text
  }
  if (menu && hub.lab && !dialog.open && padActive)
    hub.inspect(inputDevice.axis(2) * dt, inputDevice.axis(3) * dt, inputDevice.axis(1) * dt)
  if (replay.active && padActive)
    replay.move(
      inputDevice.axis(2) * 2.7 * dt,
      -inputDevice.axis(3) * 1.82 * dt,
      -inputDevice.axis(1) * 1.53 * dt,
    )
  if (!pressed.size) return
  sound.unlock()
  if (replay.active) {
    if (pressed.has(8)) el('retry').click()
    else if (pressed.has(13) && !el('share-replay').hidden) el('share-replay').click()
    else replay.pad(pressed)
  } else if (dialog.open) {
    const side = +pressed.has(15) - +pressed.has(14)
    const guide = +pressed.has(5) - +pressed.has(4)
    const move = +pressed.has(13) - +pressed.has(12)
    if (pressed.has(9) || pressed.has(1)) dialog.close()
    else if (pressed.has(0)) {
      if (document.activeElement instanceof HTMLButtonElement) document.activeElement.click()
      else dialog.close()
    } else if (move) {
      const choices = [...dialog.querySelectorAll<HTMLButtonElement>('button:enabled')].filter(b => b.offsetWidth)
      const index = choices.findIndex(b => b === document.activeElement)
      choices[(index + move + choices.length) % choices.length]?.focus()
    }
    else if (pressed.has(8) && !menu) el('leave').click()
    else if (pressed.has(10) && challenge) watch(challenge.source)
    else if (pressed.has(3)) mute()
    else if (pressed.has(2)) ghost.click()
    else if (pressed.has(11)) helmetView.click()
    else if (side) {
      volume.valueAsNumber = clamp(prefs.volume + 10 * side, 0, 100)
      volume.dispatchEvent(new Event('input'))
    } else if (pressed.has(6) || pressed.has(7)) {
      quality.selectedIndex = (quality.selectedIndex + (pressed.has(7) ? 1 : -1) + quality.length) % quality.length
      quality.dispatchEvent(new Event('change'))
    } else if (guide) {
      const pages = [...document.querySelectorAll<HTMLButtonElement>('[data-guide]')]
      const current = pages.findIndex((el) => el.ariaPressed === 'true')
      pages[(current + guide + pages.length) % pages.length].click()
    }
  } else if (story.watching && pressed.has(0)) {
    story.dismiss()
    clearInput()
  } else if (active() && s.chapter && pressed.has(3)) {
    story.practice()
  } else if (s.lesson?.pause && !menu && pressed.has(0)) {
    el('continue-exercise').click()
  } else if (pressed.has(9)) {
    help()
  } else if (intro()) {
    if (pressed.has(0)) startTraining()
    else if (pressed.has(1)) skipTraining()
  } else if (menu) hub.pad(pressed)
  else if (s.status !== 'fall') {
    if (pressed.has(0)) el(el('next').hidden ? 'retry' : 'next').click()
    else if (pressed.has(8)) retry()
    else if (pressed.has(4)) el('watch').click()
    else if (pressed.has(5) && challenge) watch(challenge.source)
    else if (pressed.has(13)) el('share-ghost').click()
    else if (pressed.has(2) && !el('rehearse').hidden) el('rehearse').click()
    else if (pressed.has(2) && !el('again').hidden) el('again').click()
    else if (pressed.has(3) && !el('next').hidden) el('next').click()
    else if (pressed.has(1)) reset('menu')
  } else if (pressed.has(8)) retry()
}
function events() {
  liveFeedback(s, scene, sound)
  if (s.chapter) {
    s.events.length = 0
    return
  }
  for (const event of s.events) {
    if (event.kind === 'say') {
      pending.push({ at: s.ticks * STEP + (event.delay ?? 0), id: 'aria', text: event.line })
    } else {
      const lock = event.kind === 'lock'
      // The pressure call already identifies this seat. Keep the moving
      // seal clear of a second caption while it closes.
      if (lock && event.id === 4) continue
      const duration = lock ? (s.parts[event.id].coupling?.duration ?? 0) : 0
      const hit = s.parts[event.id].rejection
      pending.push({
        at: s.ticks * STEP + duration,
        id: 'notice',
        text: names[event.id] + (lock ? ' locked' : ' deflected' + (hit ? ', ' + rejectionReason(hit) : '')),
      })
    }
  }
  s.events.length = 0
  for (let j = 0; j < pending.length; j++) {
    const item = pending[j]
    if (s.ticks * STEP < item.at) continue
    const line = el(item.id)
    if (item.id === 'aria') {
      // Keep the live region available to assistive technology. A scored
      // call is already printed once by the visor alongside its award.
      const m = s.mission
      line.classList.toggle(
        'in-score',
        item.text === 'Burn' ||
          (!!m && m.phase === 'combat' && m.noticeTime > 0 && m.notice.startsWith(item.text + '  +')),
      )
      // Keep a crossed mark distinct from the live reading as the
      // tape runs on through the rest of the spoken phrase.
      if (item.text === 'Eighty meters' || item.text === 'Fifty') {
        captionUntil = time + 0.8
        item.text = item.text === 'Fifty' ? 'Passed 50 m' : 'Passed 80 m'
      } else captionUntil = time + 1.8
    } else noticeUntil = time + 1.3
    line.textContent = item.text
    pending.splice(j--, 1)
  }
  if (s.mission) {
    if ((s.mission.phase !== 'combat' || rescuing(s.mission)) && document.pointerLockElement) document.exitPointerLock()
  }
}
// Cache real overlay bounds. Visor markers yield to both the challenge
// target and radio captions without reading layout on each frame.
const raceTarget = el('race-target')
const radio = el('aria')
let raceBounds: DOMRect | undefined
let radioBounds: DOMRect | undefined
let radioText: string | null = null
const targetMoved = () => {
  raceBounds = radioBounds = undefined
}
window.addEventListener('resize', targetMoved)
const overlays = new ResizeObserver(targetMoved)
overlays.observe(raceTarget)
overlays.observe(radio)
function hud() {
  if ((time > noticeUntil || s.mission) && el('notice').textContent) el('notice').textContent = ''
  if (time > captionUntil && radio.textContent) radio.textContent = ''
  if (radioText !== radio.textContent) {
    radioText = radio.textContent
    radioBounds = undefined
  }
  story.draw(s, device(), scene.focusPart)
  tactical.hidden = !!s.lesson?.pause || story.watching
  if (s.lesson?.pause || story.watching) {
    coach()
    el('touch-flight').hidden = true
    const ctx = tactical.getContext('2d')!
    ctx.resetTransform()
    ctx.clearRect(0, 0, tactical.width, tactical.height)
    return
  }
  const prompt = capture ? undefined : promptFor(s, device(), story.retry)
  coach(s.chapter && !story.lessons && !prompt?.urgent ? undefined : prompt)
  display(
    s,
    s.gLoad,
    inputDevice.gamepad(),
    combatHints,
    showArchive ? undefined : split?.(s, hideGhost()),
    showArchive || challenge?.legacy ? undefined : best?.flare,
    challenge ? (raceBounds ??= raceTarget.getBoundingClientRect()) : undefined,
    capture ? undefined : touch.render(s, inputDevice.gamepad()),
    radioText && !radio.classList.contains('in-score')
      ? (radioBounds ??= radio.getBoundingClientRect())
      : undefined,
    prompt,
  )
}

let combatHints = 1
const params = new URLSearchParams(location.search)
// Pose the live menu at a repeatable wave phase for image comparisons.
// The animation-frame clock, input and simulation keep their real timing.
const menuExposure =
  params.has('debug') && params.has('menuTick')
    ? clamp(Number(params.get('menuTick')) || 0, 0, 1200) * STEP
    : undefined
const shot = params.get('shot')
const capture = stage(
  shot,
  params.has('advance')
    ? clamp(Number(params.get('advance')), 0, shot === 'intercept' || shot === 'reacquire' ? 40 / STEP : 1200)
    : undefined,
  params.has('debug') ? params : undefined,
)
const station = capture?.history && capture.shot !== 'lockon' ? undefined : capture?.shot
function redraw() {
  if (replay.active) return replay.frame(0, true)
  scene.draw(s, menu, time, 0, hideGhost() ? undefined : showArchive ? archive : best, station, menu ? hub.lab : undefined)
  if (!menu && s.status === 'fall' && !hudLayer.hidden) hud()
}
const recovery = el('recovery') as HTMLDialogElement
const lost = watchContext(
  world,
  () => {
    clearInput()
    sound.stop()
    const flight = replay.inspect()?.flight ?? s
    el('held').textContent = menu
      ? 'Flight deck on standby'
      : 'Flight held at ' +
        stopwatch(flight.ticks * STEP) +
        '\u2003' +
        Math.max(0, Math.round(flight.h)).toLocaleString('en-US') +
        ' m'
    recovery.showModal()
  },
  () => {
    redraw()
    last = performance.now()
    recovery.close()
  },
)
recovery.oncancel = (event) => event.preventDefault()
window.addEventListener('resize', () => {
  if (!lost() && (dialog.open || capture || replay.active)) redraw()
})
if (capture || params.has('debug')) {
  Object.assign(window, {
    __hardDeckDebug: {
      stats: scene.stats,
      armor: () => scene.armor(innerWidth, innerHeight, scene.optics.helmet).map((disc) => ({ ...disc })),
      audio: () => sound.diagnostics(),
      flight: () => structuredClone(s),
      replay: replay.inspect,
      inspection: () => hub.lab && { ...hub.lab },
    },
  })
}
// Drain title inputs through the same controls as the running game.
window.dispatchEvent(
  new CustomEvent('deck-controls', {
    detail(input: HTMLButtonElement | KeyboardEvent) {
      if (capture || !menu || document.documentElement.dataset.entry === 'race') return
      if (input instanceof KeyboardEvent) keyDown(input, true)
      else if (input.offsetWidth) {
        sound.unlock()
        input.click()
      }
    },
  }),
)
if (capture) {
  el('opening').remove()
  reset()
  s = capture.s
  time = capture.elapsed
  hudLayer.hidden =
    s.status !== 'fall' ||
    (!s.mission &&
      !!station &&
      station !== 'helmet-hud' &&
      station !== 'escape' &&
      station !== 'aux-cycle' &&
      station !== 'single-boot') ||
    !!survey[capture.shot]
  await scene.ready
  if (s.status !== 'fall') finish(true)
  if (!lost()) {
    for (const frame of capture.history ?? []) scene.prime(frame, 2 * STEP)
    scene.draw(
      s,
      false,
      time,
      capture.history ? 2 * STEP : 0.06,
      undefined,
      station,
      undefined,
      capture.deceleration,
    )
  }
  document.querySelector('header')!.hidden = true
  combatHints = 0
  if (s.status !== 'fall') {
    report.afterDraw(world, true)
  } else if (!hudLayer.hidden) hud()
  // Advance the isolated mission with real physics for video and timed
  // captures. Never settle a staged run or write it to the score table.
  if (params.has('live') && s.mission) {
    last = performance.now()
    const controls = { ...neutral, burn: s.mission.phase === 'deck' }
    const animate = (now: number) => {
      const dt = clamp((now - last) / 1000, 0, 0.25)
      last = now
      if (!lost() && !dialog.open) {
        clock.advance(dt, () => missionTick(s, controls))
        time = s.ticks * STEP
        scene.draw(s, false, time, dt, undefined, capture.shot)
        hud()
      }
      if (s.status === 'fall') requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)
  }
}

function frame(now: number) {
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000))
  last = now
  if (lost()) {
    requestAnimationFrame(frame)
    return
  }
  if (menu) hub.refreshDate()
  pollPad(dt)
  if (replay.active) replay.frame(dt)
  else if (!dialog.open) {
    if (scene.tune(dt)) showTier()
    time += dt
    if (!menu && s.chapter) story.advance(s, dt)
    if (!menu && s.status === 'fall' && !story.watching) {
      let input: ReturnType<typeof inputDevice.read> | undefined
      clock.advance(dt, (simulatedSeconds) => {
        if (s.status !== 'fall' || (s.lesson?.pause && !continueExercise)) return
        const leaving = continueExercise
        continueExercise = false
        if (!input) {
          input = inputDevice.read(s, simulatedSeconds)
          if (device() === 'touch') touch.read(s, input, simulatedSeconds)
          for (const name of switches) if (prefs[name]) input[name] = true
          if (s.chapter && story.read(s)) input.use = true
          limitLook(input, scene.reduced)
        }
        const loading = s.mission && !activeMission(s)
        const previous = stageOf(s)
        const fitting = s.lesson?.skill === 'fitJoint'
        recorder.step(s, input)
        if (fitting && !challenge && s.chapter?.upgraded && fitJoint(hub.profile, s) && !saveProfile(hub.profile))
          hub.warn()
        checkpoints.observe(s)
        if (s.lesson?.pause) exercise()
        const stage = stageOf(s)
        // A held throttle survives the last deck light and the harbor
        // wall. Clear only when the binding actually changes meaning.
        if (leaving || (stage !== previous && s.status === 'fall' &&
          (stage === 'land' || stage === 'boost' || stage === 'range' || stage === 'workshop' ||
            (!s.chapter && stage !== 'catch')))) {
          clearInput()
          input = undefined
        }
        if (loading && activeMission(s)) {
          inputDevice.handoff()
          // A long render frame can contain both control modes.
          input = undefined
        }
        record(s, samples)
        events()
      })
      if (input && (input.fire || input.paint || input.boost) && activeMission(s))
        combatHints = 0
      if (s.status !== 'fall') finish()
    }
    scene.storyTime(story.elapsed, story.paused)
    const hold = menu && menuExposure !== undefined
    scene.draw(
      s,
      menu,
      hold ? menuExposure : time,
      hold ? 1 : dt,
      hideGhost() ? undefined : showArchive ? archive : best,
      undefined,
      menu ? hub.lab : undefined,
    )
    if (!menu && s.status === 'fall') {
      if (story.elapsed !== undefined) sound.cabin(story.elapsed)
      else if (!s.lesson?.pause) sound.update(s, scene.portFlow, scene.starboardFlow)
      hud()
    } else if (!menu) report.afterDraw(world)
  }
  requestAnimationFrame(frame)
}
function clearGhostLink() {
  if (location.hash.startsWith('#ghost='))
    history.replaceState(history.state, '', location.pathname + location.search)
}
async function openGhost(source: string | File) {
  const link = typeof source === 'string'
  if (capture || (!menu && !link)) return
  const request = ++openingGhost
  const current = () => openingGhost === request && (!link || location.hash === source)
  const note = el('ghost-note')
  note.textContent = 'Opening shared flight…'
  if (!link) {
    if (dialog.open) dialog.close()
    clearGhostLink()
  }
  try {
    const { readGhost } = await import('./ghostLink')
    if (!current()) return
    const [shared] = await Promise.all([readGhost(source, current), scene.ready])
    if (!current()) return
    if (dialog.open) dialog.close()
    challenge = ghostRace(shared)
    el('race-target').querySelector('strong')!.textContent = challenge.legacy ? 'Legacy ghost' : 'Beat'
    el('target-score').textContent = challenge.legacy ? 'Unranked' : challenge.reference.score.toLocaleString('en-US') + ' pts'
    el('target-time').textContent = challenge.legacy ? '' : stopwatch(challenge.reference.ticks * STEP)
    targetMoved()
    reset()
    // A URL is an invitation to fly. Opening a local file starts in
    // the viewer, with the same race controls available at any time.
    if (link) return
    s = shared.flight
    samples = shared.samples
    recorder = shared.recorder
    badge = 'Shared flight'
    finish(false, true)
    el('watch').click()
  } catch {
    if (!current()) return
    clearGhostLink()
    if (!menu) {
      note.textContent = ''
      el('aria').textContent = 'Could not open ghost'
      captionUntil = time + 3
      return
    }
    note.textContent = 'Could not open ghost. Check the recording or request a new link.'
    setTimeout(() => {
      if (openingGhost === request) note.textContent = ''
    }, 7000)
  }
}
if (!capture) {
  const file = el('ghost-file') as HTMLInputElement
  el('open-ghost').onclick = () => file.click()
  file.onchange = () => {
    const source = file.files?.[0]
    file.value = ''
    if (source) void openGhost(source)
  }
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
  })
  window.addEventListener('drop', (e) => {
    const source = e.dataTransfer?.files[0]
    if (!source) return
    e.preventDefault()
    if (source.name.endsWith('.hdghost')) void openGhost(source)
  })
  const followLink = () => {
    if (location.hash.startsWith('#ghost=')) {
      void openGhost(location.hash)
      return
    }
    // Back from an invitation restores the underlying route. A decode
    // still in progress must not be able to take over the restored run.
    openingGhost++
    el('ghost-note').textContent = ''
    if (challenge) {
      if (dialog.open) dialog.close()
      reset('menu')
      if (params.has('jump')) document.documentElement.dataset.entry = 'jump'
    }
  }
  window.addEventListener('hashchange', followLink)
  const invitation = location.hash.startsWith('#ghost=')
  const route = invitation ? openGhost(location.hash) : undefined
  // Prime all three instrument layouts while the renderer links the scene.
  // Use a throwaway flight so the title keeps its own loadout and seed.
  // A pilot who launched during loading already owns the canvas.
  void document.fonts.ready.then(() => {
    if (!menu) return
    const sample = launch(4000)
    sortie(sample, true)
    display(sample, 1, false, 1)
    landingDrill(sample)
    display(sample, 1, false, 1)
    display(s, 1, false, 1)
  })
  await Promise.all([scene.ready, route])
  last = performance.now()
  requestAnimationFrame((now) => {
    if (invitation) delete document.documentElement.dataset.entry
    if (dialog.open && !lost()) redraw()
    frame(now)
    el('opening').remove()
  })
}
