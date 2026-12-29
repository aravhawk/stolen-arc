import {
  dailyFormation,
  formations,
  loadout,
  theatres,
  type LandingSite,
  type Levels,
  type Theatre,
} from './sim/campaign'
import { drops, launch, neutral, releaseStation, STEP, type Drop, type Flight } from './sim/flight'
import { firstFlight, initialFormation, jumpHeight } from './sim/jump'
import { record, type Sample } from './sim/ghost'
import { landingDrill, sortie, type Controls } from './sim/mission'
import { FlightRecorder, shareSeconds } from './sim/recorder'
import { manualVersion } from './sim/rules'
import { switches } from './sim/assists'

// The wire format carries only a launch recipe and controls. Scores and
// checkpoints always come from running the same collision and flight model.
const modes = ['campaign', 'daily', 'endless'] as const
const oldButtons = [
  'left',
  'right',
  'burn',
  'fire',
  'paint',
  'beam',
  'shield',
  'ram',
  'boost',
  'assist',
  'track',
] as const
const manualButtons = [
  'left', 'right', 'burn', 'fire', 'paint', 'beam', 'shield', 'ram', 'boost', ...switches, 'touchAim', 'use',
] as const
const limits = { x: 1, z: 1, pose: 1, yaw: 5, pitch: 4, roll: 2.7, lift: 1, throttle: 1 }
const axes = Object.keys(limits) as (keyof typeof limits)[]
// The top bit of the plane mask is outside the 31 inputs.
// V3 can store a digital plane as intervals between presses.
const runsBit = 1 << 31
const header = 36
const maxPlanes = manualButtons.length + axes.length * 2
const maxTicks = Math.round(shareSeconds / STEP)
const capacity = (ticks: number) => header + Math.ceil(ticks / 8) * maxPlanes + ticks * axes.length * 8
const maxBytes = capacity(maxTicks)
const linkLimit = 8192
const signature = '#ghost='

function check(valid: boolean) {
  if (!valid) throw Error('Invalid or incompatible ghost')
}

function encode(log: NonNullable<FlightRecorder['log']>, end: Flight, levels: Levels) {
  const { start, commands, version } = log
  const buttons = version === 1 ? oldButtons : manualButtons
  const planes = buttons.length + axes.length * 2
  const run = start.run
  const entry = run.firstJump ? 3 : start.mission?.drill ? 2 : start.mission?.quick ? 1 : 0
  check(end.status !== 'fall' && Number.isInteger(end.ticks) && end.ticks > 0 && end.ticks <= maxTicks)
  const bytes = new Uint8Array(capacity(end.ticks))
  const view = new DataView(bytes.buffer)
  bytes.set([
    version,
    entry,
    modes.indexOf(run.mode),
    run.theatre,
    run.site ?? 0,
    run.formation ?? 0,
    ...levels,
    Number(end.status === 'save'),
  ])
  view.setUint32(12, run.seed)
  view.setUint32(16, start.drop)
  view.setUint32(20, end.ticks)
  view.setUint32(24, end.mission?.score ?? 0)
  view.setInt32(28, Math.round(end.h * 100))

  // Store one bit per tick for a switch, two for an axis (0, +1, -1
  // or a precise analog value). Group each bit's history separately:
  // correcting a crosswind doesn't interrupt a long, steady burn.
  const stride = Math.ceil(end.ticks / 8)
  const analog = header + stride * planes
  let offset = analog,
    tick = 0,
    used = 0
  function set(plane: number) {
    used |= 1 << plane
    bytes[header + plane * stride + (tick >> 3)] |= 1 << (tick & 7)
  }
  for (const second of commands) {
    for (const input of second) {
      for (let i = 0; i < buttons.length; i++) if (input[buttons[i]]) set(i)
      for (let i = 0; i < axes.length; i++) {
        const value = input[axes[i]] ?? 0
        if (!value) continue
        const plane = buttons.length + 2 * i
        if (value !== -1) set(plane)
        if (value !== 1) set(plane + 1)
        if (Math.abs(value) !== 1) {
          view.setFloat64(offset, value)
          offset += 8
        }
      }
      tick++
    }
  }
  check(tick === end.ticks)
  view.setUint32(32, used)
  let at = header
  for (let p = 0; p < planes; p++) {
    if (!(used & (1 << p))) continue
    const start = header + p * stride
    bytes.copyWithin(at, start, start + stride)
    at += stride
  }
  bytes.copyWithin(at, analog, offset)
  return bytes.subarray(0, at + offset - analog)
}

// Repeated taps against a crosswind produce near-periodic pulses. Store
// the change in ticks between presses. Zero then represents a hold or an
// unchanged rhythm. A final virtual press at the end delimits each plane.
function digitalRuns(raw: Uint8Array<ArrayBuffer>, ticks: number) {
  const stride = Math.ceil(ticks / 8)
  const used = new DataView(raw.buffer).getUint32(32)
  let n = 0
  for (let mask = used; mask; mask &= mask - 1) n++
  if (!n || raw.length !== header + stride * n) return
  const compact = new Uint8Array(header + (ticks + 1) * n * 3)
  compact.set(raw.subarray(0, header))
  new DataView(compact.buffer).setUint32(32, used | runsBit)
  let at = header
  for (let i = 0; i < n; i++) {
    let start = 0, last = 0
    for (let t = 0; t <= ticks; t++) {
      if (t < ticks && !(raw[header + i * stride + (t >> 3)] & (1 << (t & 7)))) continue
      const interval = t - start
      const change = interval - last
      let value = change < 0 ? -change * 2 - 1 : change * 2
      do {
        compact[at++] = (value & 127) | (value > 127 ? 128 : 0)
        value >>>= 7
      } while (value)
      last = interval
      start = t + 1
    }
  }
  return compact.subarray(0, at)
}

function expandRuns(raw: Uint8Array, used: number, ticks: number) {
  const stride = Math.ceil(ticks / 8)
  let planes = 0
  for (let mask = used; mask; mask &= mask - 1) planes++
  const result = new Uint8Array(header + planes * stride)
  result.set(raw.subarray(0, header))
  let at = header
  for (let i = 0; i < planes; i++) {
    let t = 0, interval = 0
    while (t <= ticks) {
      let value = 0, shift = 0, byte
      do {
        check(at < raw.length && shift <= 14)
        byte = raw[at++]
        value |= (byte & 127) << shift
        shift += 7
      } while (byte & 128)
      interval += (value >>> 1) ^ -(value & 1)
      t += interval
      check(interval >= 0 && t <= ticks)
      if (t < ticks) result[header + i * stride + (t >> 3)] |= 1 << (t & 7)
      t++
    }
  }
  check(at === raw.length)
  return result
}

export async function shareGhost(log: NonNullable<FlightRecorder['log']>, end: Flight, levels: Levels) {
  const raw = encode(log, end, levels)
  const pack = (input: Uint8Array<ArrayBuffer>) =>
    new Response(new Blob([input]).stream().pipeThrough(new CompressionStream('deflate'))).blob()
  let packed = await pack(raw)
  if (log.version === manualVersion && packed.size > 100) {
    const digital = digitalRuns(raw, end.ticks)
    if (digital && digital.length <= capacity(end.ticks)) {
      const alternative = await pack(digital)
      if (alternative.size < packed.size) packed = alternative
    }
  }
  // Fine analog input can exceed common link limits. Keep the exact
  // recording as a file in that case, using the same decoder for both.
  if (packed.size > (linkLimit * 3) / 4) return packed
  const bytes = new Uint8Array(await packed.arrayBuffer())
  const body = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  return signature + body
}

async function unpack(source: Blob | string, current: () => boolean) {
  if (typeof source === 'string') {
    check(source.startsWith(signature) && source.length <= linkLimit + signature.length)
    const body = source.slice(signature.length)
    check(/^[\w-]+$/.test(body))
    const raw = atob(body.replaceAll('-', '+').replaceAll('_', '/'))
    source = new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))])
  }
  // Allow a little room for deflate overhead on incompressible input.
  // Enforce the expanded limit while streaming, before buffering the file.
  if (source.size > maxBytes * 1.01) throw Error('Ghost file too large')
  check(source.size > 0 && current())
  const stream = source.stream().pipeThrough(new DecompressionStream('deflate'))
  const reader = stream.getReader()
  let size = 0
  const parts: Uint8Array<ArrayBuffer>[] = []
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      size += part.value.length
      if (size > maxBytes) throw Error('Ghost file too large')
      check(current())
      parts.push(part.value)
    }
  } finally {
    await reader.cancel()
  }
  check(size >= header)
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

export async function readGhost(source: Blob | string, current = () => true) {
  let bytes = await unpack(source, current)
  check(current())
  const data = new DataView(bytes.buffer)
  const [version, entry, modeId, id, site, formation] = bytes
  const mode = modes[modeId],
    theatre = id as Theatre
  const levels: Levels = [bytes[6], bytes[7], bytes[8], bytes[9], bytes[10]]
  const seed = data.getUint32(12)
  const drop = data.getUint32(16) as Drop
  const ticks = data.getUint32(20)
  check((version === 1 || version === manualVersion) && entry <= 3 && !!mode && id < (version === 1 ? 4 : theatres.length) && site <= 2)
  const buttons = version === 1 ? oldButtons : manualButtons
  const planes = buttons.length + axes.length * 2
  check(!site || mode === 'campaign')
  check(formation < formations.length && levels.every((n) => n >= 1 && n <= 5) && bytes[11] <= 1)
  check(ticks > 0 && ticks <= maxTicks && bytes.length <= capacity(ticks))
  check(entry === 3 || drop === theatres[id].altitude || (mode === 'campaign' && !id && drops.some((n) => n === drop)))
  if (entry === 3) {
    check(
      mode === 'campaign' &&
        !id &&
        !site &&
        !seed &&
        drop === (version === 1 ? 4000 : jumpHeight) &&
        formation === initialFormation &&
        levels.every((n) => n === 1),
    )
  } else if (mode === 'daily') {
    check(
      !!seed &&
        id === seed % (version === 1 ? 4 : theatres.length) &&
        formation === dailyFormation(seed) &&
        !entry &&
        levels.every((n) => n === 1),
    )
  } else check(!seed && (!entry || !formation) && (mode !== 'endless' || (entry === 1 && !id)))

  const run = { mode, theatre, seed, site: site as LandingSite, formation, suit: loadout(levels) }
  const sim = version === 1 ? await import('./legacy') : { firstFlight, launch, sortie, landingDrill }
  check(current())
  const flight = entry === 3 ? sim.firstFlight() : sim.launch(drop, run, entry ? 0 : releaseStation(run.site))
  if (entry === 1) sim.sortie(flight, true)
  if (entry === 2) sim.landingDrill(flight)
  const samples: Sample[] = []
  record(flight, samples)
  const recorder = new FlightRecorder(shareSeconds, 'missionTick' in sim ? sim.missionTick : undefined)
  const input: Controls = { ...neutral }
  let offset = header
  const mask = data.getUint32(32)
  const runs = version === manualVersion && !!(mask & runsBit)
  const used = runs ? mask ^ runsBit : mask
  check(!(used >>> planes))
  if (runs) bytes = expandRuns(bytes, used, ticks)
  const positions = new Int32Array(planes).fill(-1)
  for (let p = 0; p < planes; p++) {
    if (!(used & (1 << p))) continue
    positions[p] = offset
    offset += Math.ceil(ticks / 8)
  }
  check(offset <= bytes.length && (bytes.length - offset) % 8 === 0)
  const on = (p: number, t: number) =>
    positions[p] >= 0 && !!(bytes[positions[p] + (t >> 3)] & (1 << (t & 7)))
  let slice = performance.now()
  for (let t = 0; t < ticks; t++) {
    check(flight.status === 'fall')
    for (let i = 0; i < buttons.length; i++) input[buttons[i]] = on(i, t)
    for (let i = 0; i < axes.length; i++) {
      const p = buttons.length + i * 2
      const plus = on(p, t)
      const minus = on(p + 1, t)
      const axis = axes[i]
      if (plus && minus) {
        const value = data.getFloat64(offset)
        check(Math.abs(value) <= limits[axis])
        input[axis] = value
        offset += 8
      } else input[axis] = Number(plus) - Number(minus)
    }
    recorder.step(flight, input)
    record(flight, samples)
    flight.events.length = 0
    if (flight.mission) flight.mission.cues.length = 0
    if (!(flight.ticks % 120) && performance.now() - slice > 5) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      check(current())
      slice = performance.now()
    }
  }
  check(offset === bytes.length)
  check(flight.ticks === ticks && flight.status === (bytes[11] ? 'save' : 'impact'))
  check(
    (flight.mission?.score ?? 0) === data.getUint32(24) && Math.round(flight.h * 100) === data.getInt32(28),
  )
  return { flight, samples, recorder, levels }
}
