import type { Mission } from './mission'
import { clamp, STEP, harness, type Flight } from './flight'
import { unit, orient, point, offset } from './navigation'
import { diveFraction, fieldStrength, rollAngle } from './emitters'
import { gripLoad } from './rescue'
import { ramWeight } from './ram'

const smooth = (t: number) => t * t * (3 - 2 * t)
export const carriageTip = 0.057

// A palm strike or a pulse changes the actual frame carrying both rails.
// Resolve the same torso angles for projectile separation and the rig.
export function upperBody(s: Flight, m: Mission) {
  // A commanded pulse can bring the hands out of the slipstream
  // before the leg servos finish. Express reach relative to the part
  // already airborne so blending the two poses applies it just once.
  const stroke = smooth(m.extension)
  const wind = m.transfer && !m.transfer.armed ? (1 - m.transfer.travel) * (1 - stroke) : 0
  const load = stroke ? stroke / (1 - wind) : 0
  const beam = smooth(m.beamStroke) * (1 - load)
  const hold = gripLoad(s, m)
  const dive = diveFraction(s, m, hold) * (1 - beam)
  const flare = 1 - dive
  const compress = flare * 0.88
  const squat = 0.42 * beam
  const brace = (1 - dive) * load
  const fold = (1 - beam) * ramWeight(s, m, 0.109, 0.14) * (1 - load)
  // Counter-rotate the shoulders as the palm valves come over. The
  // cassettes, body and separation point must share this attitude.
  const upright = m.ram ? 1 - dive : (1 - fold) * (1 - smooth(clamp((dive - 0.21) / 0.79, 0, 1)))
  // Blend the trim jets out before the hands engage, then return control
  // to the wrists as the harness takes the load. The firing interlock
  // still covers the entire approach and departure.
  const trim = 1 - hold
  const support = beam === 1 || dive === 1 ? 0 : (1 - beam) * upright * trim
  const hover = support * (1 - load) * (1 - fieldStrength(s))
  const reverse = smooth(m.reverseStroke) * hover
  const lean = 1.41 * dive + compress * (0.209 + 0.27 * squat) + brace * 0.408 + 0.31 * reverse
  const pitch = lean * (1 - beam) - 0.165 * beam
  const yaw = Math.PI + 0.29 * fold - 0.105 * brace + 0.195 * reverse
  const roll = s.bank * 0.57 * (1 - 0.76 * load) - 0.082 * reverse
  return {
    load,
    beam,
    wind,
    dive,
    flare,
    compress,
    squat,
    brace,
    fold,
    pitch,
    yaw,
    roll,
    support,
    hover,
    reverse,
  }
}

// Carry the last freefall attitude into the powered pose. Both the
// renderer and the ejection model use this transform during the slew.
export function departure(s: Flight, m: Mission, body: ReturnType<typeof upperBody>) {
  const entry = m.transfer
  if (!entry || !body.wind) return
  const { brace } = entry
  const wind = 1 - brace
  const pitch = wind * harness.pitch(entry.pose) + brace * 0.209
  const yaw = Math.PI + entry.yaw + wind * harness.slip(s)
  const roll = harness.roll(s.bank) + wind * harness.buffet(s.ticks * STEP)
  return {
    pitch: body.pitch + (pitch - body.pitch) * body.wind,
    yaw: body.yaw + (yaw - body.yaw) * body.wind,
    roll: body.roll + (roll - body.roll) * body.wind,
    cant: entry.cant * body.wind,
    compress: body.compress + (brace - body.compress) * body.wind,
  }
}

export function launcher(travel: number, dive: number, elapsed: number, side: number, load: number) {
  // Unlock the carrier, clear the rim and only then train the pod.
  // When a pulse raises the elbow, lift above it and narrow the fan.
  const free = smooth(clamp((travel - 0.55) / 0.285, 0, 1))
  const lift = smooth(clamp((travel - 0.09) / 0.91, 0, 1))
  const lead = smooth(clamp((travel - 0.55) / 0.26, 0, 1))
  const aim = free * Math.atan(-0.05 + (0.05 * side - 0.15) * load)
  const slew = -free * Math.atan(-side * (0.36 + 0.09 * side) * load * Math.cos(aim))
  const u = (elapsed + STEP) / 0.024
  const kick = u < 12 ? 0.016 * u * Math.exp(1 - u) : 0
  return {
    x: side * (0.138 + (0.072 + 0.01 * load) * lift * lift),
    y: 0.168 + (0.222 + 0.118 * load + 0.028 * dive) * (1 - (1 - lift) ** 1.36),
    z: -0.153 + 0.018 * lead,
    turn: -side * 0.26 * lift,
    pitch: (0.999 - 1.09 * dive) * smooth(clamp((travel - 0.54) / 0.46, 0, 1)),
    yaw: side * (0.578 * lift - 0.264),
    kick,
    aim,
    slew,
  }
}

export const bankSize = (capacity: number, bank: number) => Math.ceil((capacity - bank) / 2)
export function outlet(index: number, count: number) {
  const row = index >= 4 ? 0 : index >= 2 ? 1 : -1
  const across = index === 4 && count === 5 ? 0 : index % 2 === 0 ? -1 : 1
  return { row, across, x: across * 0.021, z: row * (count === 6 ? 0.022 : 0.0165) }
}

// Rigid transforms in the rig's right-handed axes. The local back axis
// points opposite flight. A salvo inherits the barrel's motion only up to
// separation. Every subsequent trail sample stays in inertial space.
export function separation(s: Flight, m: Mission, station: number) {
  const bank = station % 2,
    side = bank ? -1 : 1
  const cell = outlet(station >> 1, bankSize(s.run.suit.capacity, bank))
  const body = upperBody(s, m)
  const entry = departure(s, m, body)
  const attitude = entry ?? body
  const mount = launcher(m.railTravel, body.dive, s.run.suit.reload - m.reload, side, body.load)
  const f = { right: { ...m.axes.right }, up: { ...m.axes.up }, forward: offset(point(), m.axes.forward, -1) }
  orient(f, 0, 0, -rollAngle(m) - (entry?.cant ?? 0))
  const pelvis = offset(s, f.up, 0.12)
  pelvis.h -= attitude.compress * (0.053 + 0.178 * body.squat)
  orient(f, attitude.yaw, -attitude.pitch, -attitude.roll)
  const pivot = offset(offset(offset(pelvis, f.right, mount.x), f.up, mount.y), f.forward, mount.z)
  orient(f, 0, 0, -mount.turn)
  orient(f, mount.yaw, -mount.pitch, 0)
  orient(f, 0, -mount.aim, -mount.slew)
  const at = offset(offset(offset(pivot, f.up, carriageTip - mount.kick), f.right, cell.x), f.forward, cell.z)
  const load = body.load
  const direction = unit(
    offset(
      offset(f.up, f.right, cell.across * (0.19 * (1 - 0.9 * load))),
      f.forward,
      cell.row * (0.212 * (1 - 0.5 * load)),
    ),
  )
  return { ...at, direction }
}
