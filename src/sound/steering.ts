import type { bank } from './bank'

// The valve opens on command. The nozzle only takes full pressure once
// the wrist has turned far enough for the exhaust to clear the pilot.
export function steeringValve(
  ctx: AudioContext,
  noise: AudioBuffer,
  outside: AudioNode,
  master: AudioNode,
  samples: ReturnType<typeof bank> | undefined,
  side: -1 | 1,
) {
  const source = ctx.createBufferSource()
  source.buffer = noise
  source.loop = true
  // Share the wind buffer but play uncorrelated sections in each hand.
  source.start(ctx.currentTime, side < 0 ? 0.152 : 1.439)
  const pan = side * 0.82
  function path(target: AudioNode, frequency: number, q: number) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    source.connect(filter).connect(gain).connect(stereo).connect(target)
    return { pitch: filter.frequency, level: gain.gain }
  }

  // Closing the visor attenuates the air path. Vibration transmitted
  // through the arm still reaches the pilot after the acoustic seal.
  const jet = path(outside, 737, 1.144)
  const frame = path(master, 136, 1.08)
  let open = false
  let pressure = 0
  let last = -1

  function update(demand: boolean, flow: number) {
    if (!demand) flow = 0
    const changed = open !== demand
    if (!changed && flow === pressure) return
    const now = ctx.currentTime
    open = demand
    pressure = flow
    jet.level.cancelScheduledValues(now)
    frame.level.cancelScheduledValues(now)
    // Air responds even to very short taps. Don't pile up overlapping
    // mechanical reports when the pilot feathers the valve.
    const strike = changed && now - last > 0.137
    if (strike) {
      last = now
      const rate = (open ? 0.81 : 1.46) * (1 + side * 0.034)
      samples?.hit(open ? 'engage' : 'release', open ? 0.387 : 0.154, 0, rate, pan)
      jet.pitch.setValueAtTime(open ? 3470 : 674, now)
      jet.level.setTargetAtTime(open ? 0.69 : 0.251, now, 0.0009)
      frame.pitch.setValueAtTime(open ? 455 : 380, now)
      frame.level.setTargetAtTime(open ? 0.315 : 0.142, now, 0.0008)
    }
    if (changed) frame.pitch.setTargetAtTime(open ? 136 : 88, now, 0.017)
    jet.pitch.setTargetAtTime(open ? 737 * (1 + 1.17 * flow) : 570, now, changed ? 0.021 : 0.076)
    const settle = strike ? now + 0.003 : now
    jet.level.setTargetAtTime(open ? 0.075 + 0.61 * flow : 0, settle, changed ? 0.019 : 0.006)
    frame.level.setTargetAtTime(open ? 0.025 + 0.045 * flow : 0, settle, changed ? 0.022 : 0.01)
  }

  function stop() {
    const now = ctx.currentTime
    for (const { level } of [jet, frame]) {
      level.cancelScheduledValues(now)
      level.setTargetAtTime(0, now, 0.009)
    }
    source.stop(now + 0.08)
  }
  return {
    update,
    stop,
    diagnostics: () => ({ pressure, pan, gain: jet.level.value }),
  }
}
