import type { Arrival } from './sim/gunship'
import type { Skill } from './content/training'
import { steeringValve } from './sound/steering'
import { soundSpeed } from './sim/air'
import { bank, type Callout } from './sound/bank'
import type { Cue } from './sim/encounter'
import { activeMission, boots, clamp, count, relative, powered, type Flight } from './sim/flight'

export function mixState(s: Flight) {
  const flight = activeMission(s)
  const manual = !flight
  const steering = manual ? s.boost : 0
  const gust = manual ? s.airflow : undefined
  const speed = Math.hypot(s.v, s.vx - (gust?.vx ?? 0), s.vz - (gust?.vz ?? 0))
  const c = soundSpeed(s.h)
  const sealed = powered(s, 4)
  const boost = !manual && !!s.boost
  // Follow the measured load even after the boost valve shuts.
  // A hard stop puts the braking jets back under pressure.
  let pressure = 0
  if (s.thrust) {
    if (flight && flight.phase !== 'deck') {
      // Full Mark I boost is about 43 g. Leave an audible idle in hover.
      const load = Math.sqrt(Math.max(0, flight.twr) / 43)
      pressure = Math.min(1, 0.15 + 0.66 * load + (boost ? 0.19 : 0.08) * Math.min(speed / c, 1))
    } else pressure = Math.sqrt(clamp((flight?.twr ?? 2 * boots(s)) / 4, 0, 1))
  }
  let distance = 45,
    closing = 0,
    pan = 0,
    above = 0,
    depth = 0
  for (const p of s.parts) {
    if (p.locked || p.h <= 0) continue
    const r = relative(s, p)
    if (r.distance >= distance) continue
    distance = r.distance
    closing = r.closing
    pan = r.x / Math.max(1, distance)
    above = r.z / Math.max(1, distance)
    depth = -r.y / Math.max(1, distance)
  }
  return {
    speed,
    shear: gust ? clamp(-gust.vx / 12, -0.7, 0.7) : 0,
    sealed,
    pan,
    above,
    depth,
    manual,
    left: steering === -1 || steering === 2,
    right: steering > 0,
    boost,
    pressure,
    beam: flight?.beam ? flight.beamStroke : 0,
    // Leave room for the pressure burst, including in an opposing gust.
    wind:
      (steering ? 0.74 : 1) *
      (sealed ? 0.014 * clamp(speed / 75, 0.55, 1.62) : 0.49 * clamp(speed / 75, 0.1, 1.36)),
    doppler: c / (c - clamp(closing, -110, 110)),
    proximity: (1 - distance / 45) ** 2,
    power: count(s) / 7,
    urgent: s.h < 500,
    // A stylized compression cue at the top of the playable dive envelope.
    dive: manual && speed >= 104,
    mach: speed >= c,
    machClear: speed < 0.969 * c,
  }
}

export class Sound {
  private ctx?: AudioContext
  private idle?: AudioContext
  private master!: GainNode
  private effects!: GainNode
  private outside!: BiquadFilterNode
  private wind!: GainNode
  private crosswind!: StereoPannerNode
  private engine!: GainNode
  private frame!: BiquadFilterNode
  private bleed!: BiquadFilterNode
  private wash!: GainNode
  private lastAlert = -1
  private lastHit = -1
  private lastBreak = -1
  private lastFire = -1
  private lastBoost = -1
  private pass!: GainNode
  private panner!: PannerNode
  private samples?: ReturnType<typeof bank>
  private meter?: AnalyserNode
  private seal = false
  private whistle!: OscillatorNode
  private rumble!: OscillatorNode
  private noise!: AudioBuffer
  private cues = new Set<AudioScheduledSourceNode>()
  private burning = false
  private boost = false
  private left?: ReturnType<typeof steeringValve>
  private right?: ReturnType<typeof steeringValve>
  private diving = false
  private supersonic = false
  private beam = false
  private caution = 0
  private activity?: Skill
  private film = -1
  private volume = 0.65
  private muted = false

  // Asking the host for its output device can block a fresh browser for
  // several frames. Open the context while geometry is loading, but keep
  // it suspended and free of sources until a user gesture.
  constructor() {
    if (typeof window === 'undefined' || !window.AudioContext) return
    try {
      const ctx = (this.idle = new AudioContext())
      void ctx
        .suspend()
        .then(() => this.prepareWind(ctx))
        .catch(() => {})
    } catch {
      // Some hosts require the gesture even for construction.
    }
  }
  private prepareWind(ctx: AudioContext) {
    if (this.noise) return
    const noise = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate)
    for (let i = 0; i < 2; i++) {
      const data = noise.getChannelData(i)
      for (let j = 0; j < data.length; j++) data[j] = Math.random() * 2 - 1
    }
    this.noise = noise
  }
  unlock() {
    if (!window.AudioContext) return
    if (this.ctx) {
      void this.ctx.resume().catch(() => {})
      return
    }
    let ctx: AudioContext
    try {
      ctx = this.ctx = this.idle ?? new AudioContext()
      this.idle = undefined
      void ctx.resume().catch(() => {})
    } catch {
      return
    }
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : this.volume
    this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
    this.effects = ctx.createGain()
    this.effects.connect(this.master)
    this.outside = ctx.createBiquadFilter()
    this.outside.connect(this.effects)
    this.prepareWind(ctx)
    const gain = (out: AudioNode) => {
      const g = ctx.createGain()
      g.gain.value = 0
      g.connect(out)
      return g
    }
    const noise = ctx.createBufferSource()
    noise.buffer = this.noise
    noise.loop = true
    noise.start()
    this.wind = gain(this.outside)
    const shearNoise = ctx.createBiquadFilter()
    shearNoise.type = 'highpass'
    shearNoise.frequency.value = 88
    this.crosswind = ctx.createStereoPanner()
    noise.connect(shearNoise).connect(this.crosswind).connect(this.wind)
    if (new URLSearchParams(location.search).has('debug')) {
      this.meter = ctx.createAnalyser()
      this.meter.fftSize = 2048
      this.wind.connect(this.meter)
    }
    this.engine = gain(this.outside)
    // A low structural resonance carries even through the acoustic seal.
    this.frame = ctx.createBiquadFilter()
    this.frame.frequency.value = 128
    this.frame.Q.value = 6
    noise.connect(this.frame).connect(this.engine)
    const vibration = ctx.createGain()
    vibration.gain.value = 0.073
    this.rumble = ctx.createOscillator()
    this.rumble.type = 'sine'
    this.rumble.connect(vibration).connect(this.engine)
    this.bleed = ctx.createBiquadFilter()
    this.bleed.type = 'bandpass'
    this.bleed.frequency.value = 512
    this.bleed.Q.value = 0.83
    this.wash = gain(this.effects)
    noise.connect(this.bleed).connect(this.wash)
    this.rumble.start()
    this.samples = bank(ctx, this.master, this.effects, this.engine, this.cues)
    this.panner = ctx.createPanner()
    this.panner.panningModel = 'HRTF'
    this.panner.rolloffFactor = 0
    this.panner.connect(this.outside)
    this.pass = gain(this.panner)
    this.whistle = ctx.createOscillator()
    this.whistle.connect(this.pass)
    this.whistle.start()
    const shear = ctx.createBiquadFilter()
    shear.type = 'bandpass'
    shear.frequency.value = 960
    noise.connect(shear).connect(this.pass)
  }
  setLevel(muted: boolean, volume: number) {
    this.muted = muted
    this.volume = volume / 100
    if (this.master) this.target(this.master.gain, this.muted ? 0 : this.volume, 0.012)
  }
  stop() {
    if (!this.ctx) return
    this.activity = undefined
    this.film = -1
    this.burning = this.boost = this.diving = this.seal = this.supersonic = false
    this.beam = false
    this.lastAlert = this.lastHit = this.lastBreak = this.lastFire = this.lastBoost = -1
    this.caution = 0
    this.stopValves()
    this.samples?.stop()
    for (const node of this.cues) node.stop()
    this.cues.clear()
    for (const g of [this.wind, this.pass, this.engine, this.wash]) this.target(g.gain, 0, 0.035)
  }
  private stopValves() {
    this.left?.stop()
    this.right?.stop()
    this.left = this.right = undefined
  }
  diagnostics() {
    const meter = this.meter
    if (!meter) return
    const data = new Float32Array(meter.fftSize)
    meter.getFloatTimeDomainData(data)
    const rms = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)
    return {
      rms,
      valves: [this.left?.diagnostics(), this.right?.diagnostics()],
      decoded: this.samples?.loaded(),
      sealed: this.seal,
      muted: this.muted,
      engine: this.engine.gain.value,
      level: this.master.gain.value,
    }
  }
  speak(line: Callout, delay = 0) {
    if (!this.muted && this.volume) this.samples?.say(line, delay)
  }
  private target(param: AudioParam, value: number, delay = 0.09) {
    param.setTargetAtTime(value, this.ctx!.currentTime, delay)
  }
  private voice(
    from: number,
    to: number,
    delay: number,
    duration: number,
    level: number,
    type: OscillatorType | 'noise' = 'sine',
    attack = 0.006,
  ) {
    const ctx = this.ctx
    if (!ctx || this.muted) return
    const t = ctx.currentTime + delay
    const g = ctx.createGain()
    let src: AudioBufferSourceNode | OscillatorNode
    let pitch: AudioParam
    if (type === 'noise') {
      src = ctx.createBufferSource()
      src.buffer = this.noise
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 0.72
      pitch = filter.frequency
      src.connect(filter).connect(g)
    } else {
      src = ctx.createOscillator()
      src.type = type
      pitch = src.frequency
      src.connect(g)
    }
    pitch.setValueAtTime(from, t)
    pitch.exponentialRampToValueAtTime(to, t + duration)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(level, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    g.connect(this.effects)
    this.cues.add(src)
    src.onended = () => this.cues.delete(src)
    // Avoid replaying the same noise transient on each discharge.
    if ('buffer' in src) src.start(t, (t * 1.3) % Math.max(0.01, this.noise.duration - duration))
    else src.start(t)
    src.stop(t + duration)
  }
  service(unit: 'helmet' | 'rails', open: boolean) {
    if (this.muted || !this.volume) return
    const helmet = unit === 'helmet'
    this.samples?.hit('ratchet', 0.49, 0, helmet ? 1.61 : 1.28)
    this.voice(open ? 860 : 1850, open ? 1350 : 540, 0, helmet ? 0.35 : 0.49, 0.38, 'noise', 0.063)
    this.voice(174, 138, 0, 0.39, 0.061, 'triangle', 0.039)
    const seat = helmet ? (open ? 0.215 : 0.154) : 0.255
    this.samples?.hit(helmet && !open ? 'seal' : 'release', helmet ? 0.54 : 0.41, seat, helmet ? 1.07 : 0.83)
    this.voice(82, 53, seat + 0.021, 0.285, 0.19)
  }
  // Drive the jet and bench effects from the same elapsed time as their
  // visible mechanisms. A skipped opening schedules no delayed strike.
  cabin(elapsed: number) {
    if (!this.ctx) return
    const crossing = (at: number) => this.film < at && elapsed >= at
    if (crossing(0)) {
      this.target(this.frame.frequency, 135)
      this.target(this.engine.gain, .22)
      this.target(this.wind.gain, .095)
    }
    if (crossing(3.6)) {
      this.samples?.hit('engage', .37, 0, 1.26, -.43)
      this.voice(1220, 173, .01, .389, .18, 'noise')
    }
    if (crossing(4.42)) this.voice(171, 3051, 0, 1.47, .82, 'noise', 1.3)
    if (crossing(5.87)) {
      this.samples?.hit('crack', .87, 0, 1.17, .78)
      this.samples?.hit('thunder', .53, .03, 1.34, -.18)
      this.voice(117, 29, 0, .8, .52)
      this.voice(2907, 418, .02, .91, .68, 'noise')
    }
    this.film = elapsed
  }

  private chapterSounds(skill?: Skill) {
    if (this.activity === skill) return
    this.activity = skill
    switch (skill) {
      case 'removePin': case 'inspect': case 'testDrive':
        this.service('rails', true)
        break
      case 'fitPin': case 'fitJoint':
        this.samples?.hit('ratchet', .58, 0, .94, -.32)
        this.samples?.hit('engage', .4, .21, 1.51)
        break
      case 'testPair': case 'clamp':
        this.service('rails', false)
        break
      case 'thrust':
        this.samples?.hit('hammer', .63, 0, .67)
        this.voice(81, 32, 0, 1.08, .19)
        this.voice(431, 641, 0, 1.21, .51, 'noise', .36)
        break
      case 'open':
        this.voice(1812, 298, 0, 1.32, .61, 'noise', .16)
        this.samples?.hit('echo', .59, .046, .74)
        break
      case 'net': case 'motor': case 'slide': case 'clear':
        this.samples?.hit('hook', .66, 0, skill === 'slide' ? .91 : 1.18)
        this.voice(362, 119, .03, .29, .17, 'noise')
        break
      case 'bridge':
        this.samples?.hit('ratchet', .44, 0, .61, -.52)
        this.voice(276, 139, 0, 1.86, .24, 'noise', .25)
        break
    }
  }
  latch(lock: boolean, id: number, stroke = 0.27) {
    const side = id === 0 || id === 5 ? -0.76 : id === 1 || id === 6 ? 0.76 : 0
    if (!lock) {
      this.samples?.hit('hook', 0.72, 0, 1.37, side)
      this.samples?.hit('release', 0.37, 0.045, 1.23, -side)
      this.voice(2300, 304, 0, 0.61, 0.29, 'noise')
      this.voice(132, 58, 0, 0.26, 0.22)
      return
    }
    // Spread the teeth along the measured cable stroke. The stop hits
    // on seat even if the winch hauled in a little faster this time.
    this.samples?.hit('ratchet', 0.53, 0, 0.54 / stroke, side)
    this.samples?.hit(id === 4 ? 'seal' : 'hook', 0.85, Math.max(0, stroke - 0.046), 1.16 - 0.034 * id, side)
    this.voice(1280, 2570, 0, stroke + 0.034, 0.242, 'noise', stroke * 0.45)
    this.voice(175, 201, 0, stroke, 0.038, 'triangle', stroke * 0.46)
    this.voice(3100, 276, stroke, 0.139, 0.261, 'noise', 0.001)
    this.voice(99, 46, stroke, 0.37, 0.26)
    for (const n of [528, 1314, 1862]) this.voice(n, n * 0.986, stroke + 0.012, 0.182, 0.021)
  }
  combat(cue: Cue, wave?: Arrival, heat = 0) {
    if (!this.ctx || this.muted || !this.volume) return
    const at = this.ctx.currentTime
    switch (cue) {
      case 'interlock':
        // A short hard centre impact inside the sealed mask. The return
        // of each pawl is audible on its own side of the head.
        this.samples?.hit('hook', 0.48, 0, 1.58)
        this.samples?.hit('ratchet', 0.349, 0.007, 2.42, -0.51)
        this.samples?.hit('ratchet', 0.327, 0.018, 2.52, 0.51)
        this.voice(285, 73, 0, 0.169, 0.28)
        this.voice(2257, 945, 0.007, 0.072, 0.17, 'noise', 0.0006)
        break
      case 'thunder':
        this.samples?.hit('thunder', 0.91, 0.04)
        this.voice(153, 32, 0, 1.1, 0.26, 'noise')
        break
      case 'paint':
        this.voice(1780, 1780, 0, 0.064, 0.097, 'sine', 0.002)
        this.voice(3570, 3570, 0.001, 0.034, 0.039)
        this.voice(3450, 1120, 0, 0.083, 0.154, 'noise', 0.001)
        break
      case 'launch':
        this.samples?.hit('engage', 0.42, 0, 0.85)
        this.samples?.hit('hammer', 0.46, 0.013, 0.78)
        this.voice(2900, 325, 0, 0.89, 0.558, 'noise')
        this.voice(82, 40, 0, 0.62, 0.31)
        this.voice(317, 1510, 0.014, 0.69, 0.29, 'noise', 0.08)
        break
      case 'charge':
        this.samples?.hit('engage', 0.41, 0, 1.18)
        this.voice(1310, 3150, 0, 0.17, 0.25, 'noise', 0.063)
        this.voice(294, 334, 0.011, 0.129, 0.064, 'triangle', 0.05)
        break
      case 'pulse': {
        // The valve clicks shut before the pressure wave decays.
        // Its air path darkens as the emitter heats.
        const pitch = 1 - 0.22 * heat
        this.voice(147, 42, 0, 0.34, 0.232, 'sine', 0.003)
        this.voice(990, 4280 * pitch, 0, 0.28, 0.403, 'noise', 0.026)
        this.voice(3180, 655, 0.003, 0.505, 0.216, 'noise', 0.017)
        this.voice(5600, 1530 * pitch, 0, 0.039, 0.31, 'noise', 0.001)
        this.voice(993 * pitch, 487 * pitch, 0.027, 0.061, 0.09, 'triangle', 0.001)
        break
      }
      case 'beam':
        this.samples?.hit('kick', 0.67, 0, 0.76)
        this.voice(130, 43, 0, 0.61, 0.356, 'triangle', 0.028)
        this.voice(1670, 3980, 0, 0.58, 0.45, 'noise', 0.053)
        break
      case 'alert':
        if (at - this.lastAlert < 0.219) break
        this.lastAlert = at
        this.voice(887, 887, 0, 0.156, 0.068, 'triangle')
        this.voice(1774, 1774, 0.058, 0.12, 0.039)
        break
      case 'hit':
        if (at - this.lastHit < 0.043) break
        this.lastHit = at
        this.voice(3900, 545, 0, 0.135, 0.199, 'noise', 0.001)
        this.voice(1540, 1518, 0, 0.081, 0.046)
        break
      case 'rupture':
        this.samples?.hit('release', 0.47, 0, 1.38)
        this.voice(690, 680, 0, 0.126, 0.074)
        break
      case 'pressure':
        if (wave) {
          const { level, pan } = wave
          this.samples?.hit('thunder', 0.61 * level, 0.008, 1.29, pan)
          this.samples?.hit('echo', 0.67 * level, 0, 0.73, pan)
          this.voice(98, 29, 0, 1.55, 0.39 * level)
          this.voice(2110, 64, 0, 1.92, 0.77 * level, 'noise')
          this.voice(465, 68, 0.12, 1.28, 0.58 * level, 'noise', 0.086)
          this.voice(1240, 85, 0.32, 0.88, 0.48 * level, 'noise')
        }
        break
      case 'break':
        if (at - this.lastBreak < 0.053) break
        this.lastBreak = at
        this.samples?.hit('echo', 0.36, 0, 1.17)
        this.voice(115, 31, 0, 0.76, 0.26)
        this.voice(1570, 106, 0, 0.97, 0.371, 'noise', 0.009)
        break
      case 'damage':
        this.samples?.hit('hammer', 0.63, 0, 0.81, -0.34)
        this.samples?.hit('release', 0.59, 0.046, 0.826, 0.37)
        this.voice(126, 27, 0, 0.93, 0.52, 'triangle')
        this.voice(2210, 105, 0, 0.61, 0.62, 'noise', 0.002)
        break
      case 'parry':
        this.samples?.hit('engage', 0.42, 0, 0.91)
        this.voice(216, 187, 0, 0.33, 0.153, 'sine', 0.014)
        this.voice(427, 2830, 0, 0.411, 0.35, 'noise', 0.062)
        this.voice(1210, 1298, 0.008, 0.285, 0.034)
        break
      case 'redirect':
        this.samples?.hit('echo', 0.64, 0, 1.31)
        this.voice(108, 42, 0, 0.54, 0.388)
        this.voice(4850, 700, 0.002, 0.414, 0.57, 'noise')
        this.voice(1425, 1390, 0.015, 0.35, 0.046)
        break
      case 'ram':
        this.samples?.hit('engage', 0.41, 0, 0.93)
        this.voice(104, 68, 0, 0.327, 0.216)
        this.voice(240, 1652, 0, 0.41, 0.52, 'noise', 0.097)
        break
      case 'collision':
      case 'strike':
        if (wave) {
          const { level, pan } = wave
          this.samples?.hit('hammer', 0.86 * level, 0, 0.82 + 0.43 * (1 - level), pan)
          this.samples?.hit('echo', 0.51 * level, 0.062, 0.817, pan)
          this.voice(108, 33, 0, 0.426, 0.39 * level)
          this.voice(3850, 123, 0.004, 0.56, 0.51 * level, 'noise')
        }
        break
      case 'roll':
        this.voice(180, 1950, 0, 0.5, 0.53, 'noise', 0.14)
        break
      case 'catch':
      case 'clear':
        this.resolve()
        break
    }
  }
  impact(s: Flight) {
    if (s.h <= 0) {
      const force = clamp(Math.hypot(s.v, s.vx, s.vz) / 81, 0.34, 1.25)
      // The initial slap is followed by the much lower cavity collapse
      // and the spray landing back on the swell.
      this.voice(121, 27, 0, 0.77, 0.54 * force, 'sine')
      this.voice(2750, 380, 0, 0.68, 0.89 * force, 'noise')
      this.voice(492, 90, 0.072, 1.7, 0.85 * force, 'noise', 0.091)
      this.voice(5200, 735, 0.16, 1.94, 0.24 * force, 'noise', 0.22)
      return
    }
    this.samples?.hit('crack', 0.93, 0, 0.67)
    this.voice(184, 24, 0, 1.2, 0.85, 'triangle')
    this.voice(2600, 180, 0, 1.75, 1.1, 'noise')
  }
  resolve(sink?: number) {
    if (sink !== undefined) {
      const energy = clamp(sink / 6, 0, 1) ** 2
      this.samples?.hit('echo', 0.54 + 0.31 * energy, 0, 0.78 - 0.135 * energy)
      this.voice(96, 32, 0, 0.42, 0.17 + 0.34 * energy, 'triangle')
      this.voice(1850, 248, 0.029, 0.33, 0.15 + 0.21 * energy, 'noise', 0.034)
      this.samples?.hit('ratchet', 0.437 + 0.17 * energy, 0.025, 1.91, 0.21)
      this.samples?.hit('hook', 0.578, 0.239, 0.866)
      this.speak('Deck secure', 0.45)
    } else this.samples?.hit('hook', 0.49, 0, 1.24)
    this.voice(1335, 1320, 0.077, 0.259, 0.031)
    this.voice(327, 301, 0.011, 0.182, 0.044)
  }
  update(s: Flight, leftFlow: number, rightFlow: number) {
    if (!this.ctx) return
    if (s.chapter) this.chapterSounds(s.lesson?.skill)
    const m = mixState(s)
    const spray = s.lesson?.skill === 'open'
      ? clamp((m.speed - 48) / 125, 0, 1) * clamp(1 - s.h / 135, 0, 1) : 0
    const cutoff = m.sealed && !this.seal
    this.seal = m.sealed
    this.target(this.outside.frequency, m.sealed ? 412 : 920 + m.speed * 25, cutoff ? 0.008 : 0.068)
    this.target(this.wind.gain, m.wind + .17 * spray, cutoff ? 0.009 : 0.04)
    this.target(this.crosswind.pan, m.shear, 0.075)
    this.target(this.panner.positionX, m.pan, 0.027)
    this.target(this.panner.positionY, m.above, 0.027)
    this.target(this.panner.positionZ, m.depth, 0.027)
    const at = this.ctx.currentTime
    const ram = clamp(m.speed / 425, 0, 1)
    const power = m.pressure
    this.samples?.spool(0.51 + 0.65 * ram + 0.51 * power)
    this.target(this.frame.frequency, 108 + 79 * power + 52 * ram + 141 * m.beam, 0.056)
    this.target(this.bleed.frequency, 490 + 1280 * power + 420 * ram + 967 * m.beam + 1350 * spray, 0.051)
    // Sustain the discharge only while it can do work. A catch
    // cuts it short, and a replay can enter the beam mid-stroke.
    const jets = power * (0.034 + 0.052 * power + (m.boost ? 0.071 : 0))
    this.target(this.wash.gain, jets + .31 * spray + (0.306 - 0.137 * power) * m.beam, 0.043)
    this.target(this.whistle.frequency, 740 * m.doppler, 0.03)
    this.target(this.pass.gain, m.proximity * 0.136)
    if (!m.beam && this.beam) {
      this.samples?.hit('release', 0.38, 0, 0.73)
      this.voice(1580, 423, 0, 0.61, 0.31, 'noise', 0.032)
      this.voice(87, 46, 0, 0.32, 0.19, 'sine', 0.024)
    }
    this.beam = !!m.beam
    if ((m.dive && !this.diving) || (m.mach && !this.supersonic)) {
      if (m.mach) {
        this.samples?.hit('hammer', 0.72, 0, 0.83)
        this.samples?.hit('thunder', 0.348, 0.009, 1.43, 0.152)
        this.voice(2500, 179, 0, 1.4, 0.52, 'noise', 0.047)
      }
      this.voice(147, 27, 0, 0.73, m.mach ? 0.37 : 0.14, 'triangle')
      this.voice(990, 85, 0.056, 0.68, 0.64, 'noise')
    }
    if (m.dive || m.speed < 96) this.diving = m.dive
    if (m.mach || m.machClear) this.supersonic = m.mach
    if (s.thrust && !this.burning && at - this.lastFire > 0.24) {
      this.lastFire = at
      this.samples?.hit('light', 0.56, 0, 1.36)
      this.voice(102, 38, 0, 0.55, 0.29)
      this.voice(2180, 170, 0, 0.77, 0.56, 'noise')
    }
    if (m.left)
      this.left ??= steeringValve(this.ctx, this.noise, this.outside, this.effects, this.samples, -1)
    if (m.right)
      this.right ??= steeringValve(this.ctx, this.noise, this.outside, this.effects, this.samples, 1)
    this.left?.update(m.left, leftFlow)
    this.right?.update(m.right, rightFlow)
    if (!m.manual && (this.left || this.right)) this.stopValves()
    if (m.boost !== this.boost && at - this.lastBoost > 0.173) {
      this.lastBoost = at
      if (m.boost) {
        this.samples?.hit('kick', 0.54, 0, 1.08)
        this.voice(86, 39, 0.002, 0.462, 0.252)
        this.voice(1880, 211, 0, 0.586, 0.461, 'noise', 0.012)
      } else {
        this.samples?.hit('release', 0.38, 0, 0.91)
        this.voice(2950, 650, 0, 0.344, 0.279, 'noise')
      }
    }
    this.burning = s.thrust
    this.boost = m.boost
    this.target(this.rumble.frequency, 31 + 29 * power + 18 * ram + m.beam * 72, 0.073)
    this.target(this.engine.gain, power + 0.425 * m.beam * (1 - power), s.thrust ? 0.037 : 0.06)
    if (m.urgent && s.mission?.phase !== 'combat' && !s.thrust && at >= this.caution) {
      this.caution = at + clamp(s.h / 540, 0.196, 0.89)
      this.voice(716, 693, 0, 0.102, 0.052)
    }
  }
}
