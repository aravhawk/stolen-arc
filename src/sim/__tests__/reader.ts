import { promptFor } from '../../coach'
import { controls } from '../../controls'
import type { Skill } from '../../content/training'
import { sequence } from '../campaign'
import { STEP, type Flight } from '../flight'
import { missionTick } from '../mission'

// This operator cannot see coordinates, acceleration, hit boxes or the
// recommended trajectory. It presses the named key and releases it when
// the prompt goes away. A two-button chord is a single action.
const names: Record<string, string> = {
  '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight',
  Shift: 'ShiftLeft', Space: 'Space', Ctrl: 'ControlLeft',
}
function bindings(text: string) {
  const keys: string[] = []
  for (const part of text.split(' + ')) {
    const name = /^(?:(?:Hold|Keep holding) )?(Shift|Space|Ctrl|W|A|S|D|K|↑|↓|←|→)(?: |$)/.exec(part)?.[1]
    if (name) keys.push(names[name] || 'Key' + name)
  }
  return keys
}

export function follow(from: Flight, until: Skill | 'save', seconds: number, delay: number, seed: number, trace = false) {
  const s = structuredClone(from)
  const random = sequence(seed * 433)
  const start = s.ticks
  const keys = new Set<string>()
  const device = controls(keys)
  const pending: { at: number, keys: string[] }[] = []
  const stages: {skill: Skill, time: number}[] = []
  const steps: (string | number)[][] = []
  let next = start, changes = 0, last = ''
  const elapsed = () => +((s.ticks - start) * STEP).toFixed(2)
  while (s.status === 'fall' && s.ticks - start < seconds / STEP && s.lesson!.skill !== until) {
    const skill = s.lesson!.skill
    if (stages.at(-1)?.skill !== skill) stages.push({ skill, time: elapsed() })
    if (s.ticks >= next) {
      const prompt = promptFor(s, 'keys')
      const instruction = prompt?.instruction || ''
      const at = s.ticks + Math.round(Math.max(0, delay + (random() - 0.5) * 0.06) / STEP)
      pending.push({at, keys: bindings(instruction)})
      if (last !== instruction) {
        if (trace) steps.push([elapsed(), skill, instruction, Math.round(s.x), Math.round(s.h), Math.round(s.z)])
        last = instruction
        changes++
      }
      next += 10 + Math.round(random() * 4)
    }
    while (pending[0]?.at <= s.ticks) {
      keys.clear()
      for (const key of pending.shift()!.keys) keys.add(key)
    }
    missionTick(s, device.read(s, STEP))
    s.events.length = 0
    if (s.mission) s.mission.cues.length = 0
  }
  return {
    delay, seed, changes, stages, steps,
    success: s.status === until || s.lesson!.skill === until,
    end: s.lesson!.skill, reason: s.mission?.reason,
    elapsed: elapsed(), rescued: s.mission?.rescued,
    touchdown: s.mission?.touchdown,
  }
}
