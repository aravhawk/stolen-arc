import hardware from './hardware.mp3?url'
import turbine from './turbine.mp3?url'

// Offset and playable duration, in seconds. One decoded buffer per stem
// keeps the exact same callouts available in browsers with no system voices.
export const lines = {
  'Seal confirmed': [0.035, 1.155],
  'Suit online': [1.24, 1.21],
  'Pilot secured': [2.5, 1.125],
  'On final': [3.675, 0.86],
  // Skip the 30 ms of silence before the vowel. Keep the original tail.
  'Eighty meters': [4.615, 0.8],
  Burn: [5.465, 0.575],
  'Deck secure': [6.09, 1.04],
  'Approaching limit': [7.18, 1.18],
  'Missile inbound': [8.41, 1.25],
  'Carrier hit': [10.915, 1.165],
  Fifty: [12.13, 0.745],
} as const
export const shots = {
  hook: [0.16, 0.77],
  // The two short valve stops are cut from the actuator stroke.
  engage: [3.384, 0.181],
  release: [3.648, 0.181],
  ratchet: [2.75, 0.54],
  seal: [4.961, 0.54],
  light: [7.928, 1.65],
  kick: [8.351, 0.535],
  crack: [11.34, 1.94],
  hammer: [11.58, 0.246],
  echo: [11.824, 0.735],
  thunder: [15.47, 4.05],
} as const
export type Callout = keyof typeof lines
export type Effect = keyof typeof shots

export function bank(
  ctx: AudioContext,
  master: AudioNode,
  effects: GainNode,
  engine: AudioNode,
  cues: Set<AudioScheduledSourceNode>,
  voice?: string,
) {
  const decode = async (url: string) => {
    const response = await fetch(url)
    if (!response.ok) throw Error('Audio unavailable')
    return ctx.decodeAudioData(await response.arrayBuffer())
  }
  let hardwareBuffer: AudioBuffer | undefined
  let narration: AudioBuffer | undefined
  let speaking: (ReturnType<typeof play> & { line: Callout }) | undefined
  let pendingFinal: number | undefined
  let available = 0
  let loop: AudioBufferSourceNode | undefined
  // Oscillator and filtered-noise layers remain live if a media codec
  // isn't available, or a download is interrupted.
  if (voice) void decode(voice)
    .then((b) => {
      narration = b
      // A drill can start on the gesture that unlocks audio. Its first
      // altitude call leaves at least 70 ms of slack after this phrase.
      if (pendingFinal !== undefined && ctx.currentTime - pendingFinal <= 0.06) radio.say('On final', 0)
      pendingFinal = undefined
    })
    .catch(() => {})
  void decode(hardware)
    .then((b) => (hardwareBuffer = b))
    .catch(() => {})
  void decode(turbine)
    .then((b) => {
      loop = ctx.createBufferSource()
      loop.buffer = b
      loop.loop = true
      loop.connect(engine)
      loop.start()
    })
    .catch(() => {})
  function play(
    buffer: AudioBuffer,
    [start, length]: readonly [number, number],
    weight: number,
    delay: number,
    rate: number,
    pan: number,
    output: AudioNode = effects,
  ) {
    const src = ctx.createBufferSource()
    const gain = ctx.createGain()
    const t = ctx.currentTime + delay
    src.buffer = buffer
    src.playbackRate.value = rate
    gain.gain.setValueAtTime(0.00001, t)
    gain.gain.linearRampToValueAtTime(weight, t + 0.005)
    gain.gain.setValueAtTime(weight, t + length / rate - 0.06)
    gain.gain.exponentialRampToValueAtTime(0.00001, t + length / rate)
    src.connect(gain)
    if (pan) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = pan
      gain.connect(stereo).connect(output)
    } else gain.connect(output)
    cues.add(src)
    src.onended = () => cues.delete(src)
    src.start(t, start, length)
    return { src, level: gain.gain }
  }
  const radio = {
    loaded: () => +!!narration + +!!hardwareBuffer + +!!loop,
    stop() {
      available = 0
      speaking = undefined
      pendingFinal = undefined
      effects.gain.cancelScheduledValues(ctx.currentTime)
      effects.gain.setTargetAtTime(1, ctx.currentTime, 0.01)
    },
    spool(rpm: number) {
      loop?.playbackRate.setTargetAtTime(rpm, ctx.currentTime, 0.18)
    },
    say(line: Callout, delay: number) {
      if (!voice) return
      if (!narration) {
        pendingFinal = line === 'On final' ? ctx.currentTime : undefined
        return
      }
      const at = ctx.currentTime + delay
      if (available > at && line !== 'Burn' && line !== 'Eighty meters' && line !== 'On final') return
      // Depending on sink rate the ignition window can open on either
      // side of 80 m. Let the tail decay without delaying either cue.
      if (speaking && cues.has(speaking.src)) {
        const trail =
          (speaking.line === 'Eighty meters' && line === 'Burn') ||
          (speaking.line === 'Burn' && line === 'Eighty meters')
        speaking.level.cancelScheduledValues(at)
        speaking.level.setTargetAtTime(0, at, trail ? 0.052 : 0.002)
        if (!trail) speaking.src.stop(at + 0.014)
      }
      // Preserve the ignition transient and valve timing. Dip the effects
      // bus just through the spoken word, releasing over the recorded tail.
      if (line === 'Burn' || line === 'On final') {
        const burn = line === 'Burn'
        effects.gain.cancelScheduledValues(at)
        effects.gain.setTargetAtTime(burn ? 0.24 : 0.56, at, 0.012)
        effects.gain.setTargetAtTime(1, at + lines[line][1] - 0.12, 0.095)
      }
      speaking = { ...play(narration, lines[line], 1.35, delay, 1, 0, master), line }
      available = at + lines[line][1] - 0.07
    },
    hit(name: Effect, weight: number, delay = 0, rate = 1, pan = 0) {
      if (hardwareBuffer) play(hardwareBuffer, shots[name], weight, delay, rate, pan)
    },
  }
  return radio
}
