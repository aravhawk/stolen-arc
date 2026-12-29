import { breaks, onBench, skills, type Skill } from '../content/training'
import { chapter } from '../content/chapter'
import { activeMission, count, STEP, type Flight } from './flight'
import { hitRadius } from './encounter'
import { lead } from './guidance'
import { mapAxes } from './handling'
import { withinReach } from './cable'
import { attackHits, deckH, firedAt, netCatch, onStrip, say } from './chapter'
import { delta, dot, norm, unit } from './navigation'
import type { Controls, Mission } from './mission'

export { skills, type Skill }
export type Lesson = {
  skill: Skill
  start: number
  progress?: number
  confirmed?: number
  pause?: keyof typeof breaks
}
export function lesson(skill: Skill, start: number): Lesson {
  return { skill, start }
}
export function atRange(s: Flight) {
  const skill = s.lesson?.skill
  return skill === 'aim' || skill === 'fire' || skill === 'lead'
}
export function practiceSight(s: Flight, target = s.mission?.targets[0]) {
  const m = s.mission!
  if (!target) return
  const at = lead(s, target, target.velocity) ?? target
  const d = delta(s, at)
  const forward = dot(d, m.axes.forward)
  const miss = Math.sqrt(Math.max(0, norm(d) ** 2 - forward ** 2))
  return { at, aligned: forward > 0 && miss < hitRadius(s, target) - 0.5 }
}

function next(s: Flight, skill: Skill) {
  const following = skills[skills.indexOf(skill) + 1]
  if (following) s.lesson = lesson(following, s.ticks)
}

function bench(s: Flight, use: boolean) {
  const c = s.chapter!, l = s.lesson!
  const pressed = use && !c.used
  c.used = use
  if (!pressed) return
  c.actionAt = s.ticks
  c.lastAction = l.skill
  switch (l.skill) {
    case 'testBoot': say(s, 'twist'); break
    case 'removePin': say(s, 'drawer'); break
    case 'testPair': say(s, 'heels', 'photo'); break
    case 'inspect': say(s, 'missile'); break
    case 'fitJoint': c.upgraded = true; break
    case 'testDrive':
      l.pause = 'testDrive'
      say(s, 'intact')
      return
  }
  next(s, l.skill)
}

// Completions depend on what the player actually achieved. No generated
// steering, throttle or firing command leaves the training state machine.
export function learn(s: Flight, input: Controls) {
  const l = s.lesson
  if (!l || l.pause || s.status === 'impact') return
  const m = activeMission(s)
  if (onBench(l.skill)) return bench(s, !!input.use)
  if (input.use && (l.skill === 'steer' || l.skill === 'dive' || l.skill === 'slow')) {
    s.lesson = lesson('catch', s.ticks)
    return
  }
  if (l.skill === 'cross' && input.use && s.chapter?.skippedPractice && !s.chapter.used) {
    s.chapter.skippedPractice = false
    s.chapter.resumedPractice = s.chapter.used = true
    m!.wave = 0
    m!.range = true
    s.lesson = lesson('aim', s.ticks)
    return
  }
  if (l.confirmed !== undefined) {
    const wait = l.skill === 'align' ? 0.16 : l.skill === 'clear' || l.skill === 'turn' ? 0 : 0.82
    if (s.ticks - l.confirmed >= wait / STEP) next(s, l.skill)
    return
  }
  if (!input.use && s.chapter) s.chapter.used = false
  if (atRange(s) && input.use && !s.chapter?.used) {
    // The skip button sends one use edge in the input tape. Ordinary
    // aiming and firing never set it, including a left mouse click.
    s.chapter!.skippedPractice = true
    l.skill = 'lead'
    m!.targets.length = m!.rounds.length = 0
  }
  let done = false
  const c = s.chapter
  switch (l.skill) {
    case 'steer':
      done = input.x < 0 && s.x <= -3
      break
    case 'dive':
      done = input.pose > 0 && s.pose > 0.42
      break
    case 'slow':
      done = input.pose < 0 && s.pose < -0.35
      break
    case 'catch':
      done = count(s) === 7 && !!m
      break
    case 'boost':
      if (s.boost && input.boost) l.progress = (l.progress ?? 0) + 1
      done = (l.progress ?? 0) >= 30
      break
    case 'align':
      done = Math.hypot(s.x, s.z) < 9
      break
    case 'drift': {
      const v = mapAxes(m!, s.vx, s.vz)
      done = Math.hypot(s.x, s.z) <= 9 && Math.hypot(v.x, v.z) <= 6
      break
    }
    case 'burn':
    case 'land':
      done = s.status === 'save'
      break
    case 'aim':
      if (practiceSight(s)?.aligned) l.progress = (l.progress ?? 0) + 1
      else l.progress = 0
      done = l.progress >= 12
      break
    case 'fire':
    case 'lead':
      done = !!m && (m.wave > 0 || !!c?.skippedPractice) && !m.targets.length
      break
    case 'evade':
      if (c?.attack?.passes) next(s, 'evade')
      return
    case 'shoot':
      if (c?.attack?.mode === 'disarmed') next(s, 'shoot')
      return
    case 'motor':
      if (c?.recovered) next(s, 'motor')
      return
    case 'hook':
      done = m?.cable?.state === 'held'
      break
    case 'slide':
      done = withinReach(s)
      break
    case 'clip':
      done = m?.cable?.state === 'clipped'
      break
    case 'clear':
      done = !!m?.rescued
      break
    case 'bridge':
      if (c?.choice) next(s, 'bridge')
      return
    case 'turn':
      done = dot(unit(delta(s, deckH)), m!.axes.forward) > 0.995
      break
    default:
      return // Physical crossings advance inside harborStep.
  }
  if (!done) return
  l.confirmed = s.ticks
  if (l.skill === 'burn' || l.skill === 'lead' || l.skill === 'land') {
    if (l.skill === 'burn') say(s, 'chute')
    if (l.skill === 'lead' && c?.resumedPractice) {
      c.resumedPractice = false
      c.skippedPractice = false
      c.wake = s.x
      m!.range = false
      m!.rounds.length = 0
      s.lesson = lesson('cross', s.ticks)
      return
    }
    if (l.skill === 'lead') say(s, 'crane', 'winch')
    if (l.skill === 'land') {
      c!.returned = s.ticks
      c!.landing = { x: s.x, h: s.h, z: s.z, touchdown: m!.touchdown, flare: m!.flare, reserve: m!.reserve }
    }
    l.pause = l.skill
    s.status = 'fall'
  }
}

export function rescuing(m: Mission) {
  return m.phase === 'combat' && !!m.pod && !m.targets.length && m.barrage !== 1
}

export const checkpointLabels = {
  catch: 'this catch', boost: 'boost', rescue: 'rescue', return: 'flight home',
  land: 'landing', range: 'practice', pursuit: 'launch', open: 'open flight',
  approach: 'the approach', attack: 'the attack', net: 'the net catch', bridge: 'the bridge',
  workshop: 'this repair', test: 'the flight test',
}
export type Checkpoint = keyof typeof checkpointLabels
export function stageOf(s: Flight): Checkpoint | undefined {
  const m = activeMission(s)
  if (s.status !== 'fall') return
  const skill = s.lesson?.skill
  if (skill && !m && count(s) > 0 && count(s) < 7) return 'catch'
  if (!m || m.drill) return
  if (onBench(skill)) return 'workshop'
  if (atRange(s)) return 'range'
  if (skill === 'thrust') return 'pursuit'
  if (skill === 'open') return 'open'
  if (skill === 'reverse' || skill === 'cross') return 'approach'
  if (firedAt(skill)) return 'attack'
  if (netCatch(skill)) return 'net'
  if (skill === 'bridge') return 'bridge'
  if (onStrip(s)) return 'test'
  if (m.cable || rescuing(m)) return 'rescue'
  if (m.phase === 'return') return 'return'
  if (m.phase === 'deck') return 'land'
  if (skill === 'boost') return 'boost'
}

function marker(s: Flight, stage?: Checkpoint) {
  const c = s.chapter
  switch (stage) {
    case 'catch': return String(count(s))
    case 'workshop': case 'approach': return s.lesson!.skill
    case 'range': return String(s.mission!.wave)
    case 'attack': return String(attackHits(c!.attack!))
    case 'return': return c?.headingHome ? 'inbound' : 'outbound'
    case 'rescue': return s.mission?.cable?.state ?? ''
    default: return ''
  }
}

// Keep this outside Flight. A recorder snapshot never recursively copies a
// checkpoint. Restore the exact target poses, deck phase, motion and reserve.
export class Checkpoints {
  private saved?: Flight
  private current?: Checkpoint
  private last?: Checkpoint
  private final = false
  private mark = ''

  observe(s: Flight) {
    const stage = stageOf(s)
    const final = stage === 'land' && s.h <= 290
    const mark = marker(s, stage)
    if (stage && (stage !== this.last || mark !== this.mark || (final && !this.final)) && !s.lesson?.pause) {
      const save = this.saved = structuredClone(s)
      save.events.length = 0
      if (save.mission) save.mission.cues.length = 0
      if (save.chapter) {
        save.chapter.track = undefined
        save.chapter.used = false
        if (stage === 'attack') {
          save.chapter.attack!.health = chapter.fight.bars
          save.mission!.armor = 100
        }
      }
      if (s.lesson) {
        if (stage === 'catch' || stage === 'boost') save.lesson = lesson(stage, s.ticks)
        else if (stage === 'rescue') save.lesson = lesson(mark === 'clipped' ? 'clear' : mark === 'held' ? 'slide' : 'hook', s.ticks)
        else if (stage === 'land') save.lesson = lesson(s.chapter?.rescued ? 'land' : final ? 'burn' : 'align', s.ticks)
      }
      this.current = stage
    }
    this.mark = mark
    this.final = final
    this.last = stage
  }
  get stage() { return this.current }
  get tick() { return this.saved?.ticks }
  retry() {
    if (!this.saved) return
    this.last = this.current
    this.final = this.current === 'land' && this.saved.h <= 290
    this.mark = marker(this.saved, this.current)
    return structuredClone(this.saved)
  }
}
