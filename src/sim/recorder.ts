import { clamp, names, STEP, type Flight } from './flight'
import { missionTick, type Controls } from './mission'
import { manualVersion } from './rules'

export type Moment = { tick: number; name: string; part?: number }
type Segment = { state: Flight; inputs: Controls[]; moments: Moment[]; altitudes: number[] }
const second = Math.round(1 / STEP)
const period = 10 // One height sample per 10 physics ticks, 12 Hz.
export const shareSeconds = 15 * 60
export type Altitude = { tick: number; height: number }

function unchanged(a: Controls, b: Controls) {
  for (const k in a) if (a[k as keyof Controls] !== b[k as keyof Controls]) return false
  for (const k in b) if (!(k in a)) return false
  return true
}

// A snapshot per second bounds the work for an arbitrary seek. Between
// snapshots only the flight controls are needed, even in an active salvo.
// This tape is ephemeral. The lower-rate personal best owns persistent storage.
export class FlightRecorder {
  private segments: Segment[] = []
  private current?: Segment
  private height = 0
  private commands?: Controls[][] = []
  private start?: Flight

  constructor(
    private readonly historySeconds = 180,
    private readonly integrate: typeof missionTick = missionTick,
  ) {}

  get version() {
    return this.integrate === missionTick ? manualVersion : 1
  }

  // Sharing needs the original launch, even when an endurance run has
  // outlived the local scrubber. Only retain the evicted input arrays.
  get log() {
    if (this.start?.ticks === 0 && this.commands) return { start: this.start, commands: this.commands, version: this.version }
  }

  step(s: Flight, input: Controls) {
    if (s.status !== 'fall') return
    if (!this.current || this.current.inputs.length === second) {
      this.current = { state: structuredClone(s), inputs: [], moments: [], altitudes: [] }
      this.segments.push(this.current)
      this.start ??= this.current.state
      if (this.commands?.length === shareSeconds) this.commands = undefined
      this.commands?.push(this.current.inputs)
      if (this.segments.length > this.historySeconds) this.segments.shift()
    }
    const segment = this.current
    if (segment.inputs.length % period === 0) segment.altitudes.push(s.h)
    const previous = segment.inputs.at(-1)
    segment.inputs.push(previous && unchanged(previous, input) ? previous : { ...input })
    const phase = s.mission?.phase
    const wave = s.mission?.wave
    const rescued = s.mission?.rescued
    const thrust = s.thrust
    this.integrate(s, input)
    this.height = s.h
    for (const event of s.events) {
      if (event.kind !== 'lock') continue
      const c = s.parts[event.id].coupling!
      segment.moments.push({
        tick: c.at + Math.round((0.61 * c.duration) / STEP),
        name: names[event.id],
        part: event.id,
      })
    }
    const m = s.mission
    if (!m) return
    if (m.phase === 'combat' && m.wave !== wave)
      segment.moments.push({ tick: s.ticks + 60, name: 'Wave ' + m.wave })
    if (m.rescued && m.rescued !== rescued)
      segment.moments.push({ tick: s.ticks, name: 'Rescue ' + m.rescued })
    if (m.strike?.tick === s.ticks) segment.moments.push({ tick: s.ticks, name: 'Ram' })
    if (m.wreck?.age === 0) segment.moments.push({ tick: s.ticks + 30, name: 'Gunship' })
    // The final core and the return may trigger in one tick. Frame the
    // ingress once the camera has swung clear of the separating wings.
    if (m.phase !== phase && m.phase === 'return')
      segment.moments.push({ tick: s.ticks + second, name: 'Return' })
    if (m.phase === 'deck' && !thrust && s.thrust) segment.moments.push({ tick: s.ticks, name: 'Burn' })
  }

  open() {
    if (!this.current) return
    const first = this.segments[0].state.ticks
    const last = this.current.state.ticks + this.current.inputs.length
    // No second simulation on open. Preserve the real end of a partial
    // second, including a landing between two regular height samples.
    const profile: Altitude[] = this.segments.flatMap(({ state, altitudes }) =>
      altitudes.map((height, i) => ({ tick: state.ticks + i * period, height })),
    )
    profile.push({ tick: last, height: this.height })
    const moments = this.segments.flatMap((p) => p.moments).filter((p) => p.tick < last)
    moments.sort((a, b) => a.tick - b.tick)
    const at = (tick: number) => this.segments[Math.floor((tick - first) / second)]
    let state = structuredClone(this.segments[0].state)
    const integrate = this.integrate
    function seek(tick: number, onStep?: (s: Flight) => void) {
      const end = clamp(Math.round(tick), first, last)
      if (end < state.ticks || (end - state.ticks > second && !onStep))
        state = structuredClone(at(Math.min(end, last - 1)).state)
      while (state.ticks < end) {
        const segment = at(state.ticks)
        const command = segment.inputs[state.ticks - segment.state.ticks]
        integrate(state, command)
        onStep?.(state)
        // Draining the same event queues as the live loop matters. An old
        // bounce left in the queue, for example, invalidates a clean lock.
        state.events.length = 0
        if (state.mission) state.mission.cues.length = 0
      }
      return state
    }
    return {
      first,
      last,
      moments,
      profile,
      seek,
      get flight() {
        return state
      },
    }
  }
}
export type Playback = NonNullable<ReturnType<FlightRecorder['open']>>
